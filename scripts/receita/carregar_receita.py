#!/usr/bin/env python3
"""
Carga mensal da base aberta de CNPJ da Receita Federal -> Supabase (condomínios prediais do Brasil).

O que faz (sempre do mesmo jeito, sem custo):
  1. Acha no servidor da Receita a pasta do mês mais recente (WebDAV público).
  2. Lê os arquivos Estabelecimentos*.zip um a um (baixa, lê, apaga) e guarda só os estabelecimentos
     ATIVOS com CNAE principal 8112-5/00 (condomínios prediais).
  3. Lê Empresas*.zip e confere a natureza jurídica (308-5 = condomínio edilício), razão social, capital e porte.
  4. Grava no Supabase:
       receita_resumo        -> uma linha por município do BRASIL INTEIRO (para você escolher a região)
       receita_condominios   -> o detalhe (endereço, telefone, e-mail...) só dos estados escolhidos (UFS)
       radar_config          -> registro da carga (mês, estados, quantidades)

Variáveis de ambiente:
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (obrigatórias, exceto em DRY_RUN)
  UFS            "RJ" (padrão), "RJ,SP,MG" ou "TODOS"
  RECEITA_MES    "AAAA-MM" (vazio = o mais recente que estiver completo)
  FORCAR         "1" para recarregar mesmo que o mês já esteja carregado
  DRY_RUN        "1" grava arquivos NDJSON em ./saida em vez de enviar ao Supabase
  RECEITA_ROOT, RECEITA_TOKENS, RECEITA_BASES   (só se a Receita mudar o endereço de novo)
"""
import csv, io, json, os, re, sys, tempfile, time, unicodedata, zipfile
from datetime import date, datetime
from urllib.parse import unquote
import requests

ROOT = os.environ.get("RECEITA_ROOT", "https://arquivos.receitafederal.gov.br").rstrip("/")
TOKENS = [t.strip() for t in os.environ.get("RECEITA_TOKENS", "YggdBLfdninEJX9,gn672Ad4CF8N6TK").split(",") if t.strip()]
BASES = [b.strip("/") for b in os.environ.get("RECEITA_BASES", "Dados/Cadastros/CNPJ,").split(",")]
SB_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SB_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
UFS_ENV = os.environ.get("UFS", "RJ").upper().replace(" ", "")
MES_PEDIDO = os.environ.get("RECEITA_MES", "").strip()
FORCAR = os.environ.get("FORCAR", "") == "1"
DRY = os.environ.get("DRY_RUN", "") == "1"
CNAE = "8112500"
ANO = date.today().year
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) PORTIBRAS-Radar/1.0"}

UFS_TODAS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split()
UFS = UFS_TODAS if UFS_ENV in ("TODOS", "TODAS", "BRASIL", "ALL", "*") else [u for u in UFS_ENV.split(",") if u]


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def norm(s):
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


_MIN = {"de", "da", "do", "das", "dos", "e", "a", "o", "em", "no", "na"}
_ROMANO = re.compile(r"^(i{1,3}|iv|v|vi{0,3}|ix|x{1,3})$", re.I)


def titulo(s):
    out = []
    for i, w in enumerate((s or "").lower().split()):
        if i > 0 and w in _MIN:
            out.append(w)
        elif _ROMANO.match(w) or w in ("rj", "sp", "mg", "bh", "ltda", "me"):
            out.append(w.upper())
        else:
            out.append(w[:1].upper() + w[1:])
    return " ".join(out)


_COMERCIAL = re.compile(r"\b(COMERCIAL|COMERCIAIS|EMPRESARIAL|OFFICE|OFFICES|CORPORATE|BUSINESS|SHOPPING|CENTER|SALAS|MEDICAL|EXECUTIVE|TRADE)\b")
_NOME_COND = re.compile(r"^(CONDOMINIO|COND\b|EDIFICIO|EDIF\b|ED\b|RESIDENCIAL|CENTRO EMPRESARIAL)")


def tipo_de(txt):
    t = norm(txt).upper()
    return "comercial" if _COMERCIAL.search(t) else "condominio"


def fone(ddd, num):
    d = re.sub(r"\D", "", (ddd or "")) ; n = re.sub(r"\D", "", (num or ""))
    if len(d) < 2 or len(n) not in (8, 9):
        return None
    d = d[-2:]
    if len(n) == 8 and n[0] in "01":
        return None
    return f"({d}) {n[:-4]}-{n[-4:]}"


def data_iso(v):
    v = (v or "").strip()
    if len(v) == 8 and v.isdigit() and v != "00000000":
        y, m, d = int(v[:4]), int(v[4:6]), int(v[6:])
        if 1900 < y <= ANO + 1 and 1 <= m <= 12 and 1 <= d <= 31:
            return f"{y:04d}-{m:02d}-{d:02d}"
    return None


PORTE = {"01": "MICRO EMPRESA", "03": "EMPRESA DE PEQUENO PORTE", "05": "DEMAIS"}


# ── acesso à Receita (WebDAV) ───────────────────────────────────────────────
class Receita:
    def __init__(self):
        self.s = requests.Session()
        self.s.headers.update(UA)
        self.token = None
        self.base = None

    def _url(self, *partes):
        p = "/".join(x.strip("/") for x in partes if x and x.strip("/"))
        return f"{ROOT}/public.php/webdav/{p}"

    def _propfind(self, url, token):
        r = self.s.request("PROPFIND", url, headers={"Depth": "1"}, auth=(token, ""), timeout=(30, 90))
        if r.status_code not in (200, 207):
            raise RuntimeError(f"PROPFIND {r.status_code}")
        nomes = []
        for h in re.findall(r"<[A-Za-z0-9]*:?href>([^<]+)</[A-Za-z0-9]*:?href>", r.text):
            nome = unquote(h).rstrip("/").split("/")[-1]
            if nome:
                nomes.append(nome)
        return nomes

    def descobrir(self, mes_pedido=""):
        """Devolve (mes, {zips}) do mês mais recente COMPLETO (ou o pedido)."""
        erros = []
        for tk in TOKENS:
            for base in BASES:
                try:
                    itens = self._propfind(self._url(base), tk)
                except Exception as e:
                    erros.append(f"{tk[:4]}…/{base or '(raiz)'}: {e}")
                    continue
                meses = sorted({i for i in itens if re.fullmatch(r"\d{4}-\d{2}", i)}, reverse=True)
                if not meses:
                    erros.append(f"{tk[:4]}…/{base or '(raiz)'}: nenhuma pasta AAAA-MM")
                    continue
                if mes_pedido:
                    meses = [m for m in meses if m == mes_pedido]
                for mes in meses:
                    zips = [i for i in self._propfind(self._url(base, mes), tk) if i.lower().endswith(".zip")]
                    ok = (any("estabelec" in z.lower() for z in zips) and any("empresa" in z.lower() for z in zips)
                          and any("municip" in z.lower() for z in zips))
                    if ok:
                        self.token, self.base = tk, base
                        return mes, zips
                    log(f"pasta {mes} ainda incompleta ({len(zips)} arquivos), tentando o mês anterior")
        raise RuntimeError("Não consegui achar os arquivos da Receita. " + " | ".join(erros) +
                           " — a Receita pode ter trocado o endereço; veja README em scripts/receita.")

    def baixar(self, mes, nome, destino):
        urls = [self._url(self.base, mes, nome),
                f"{ROOT}/public.php/dav/files/{self.token}/{(self.base + '/') if self.base else ''}{mes}/{nome}"]
        ultimo = None
        for tentativa in range(4):
            for u in urls:
                try:
                    with self.s.get(u, auth=(self.token, ""), stream=True, timeout=(30, 180)) as r:
                        if r.status_code != 200:
                            ultimo = f"HTTP {r.status_code}"
                            continue
                        with open(destino, "wb") as f:
                            for ch in r.iter_content(1 << 20):
                                f.write(ch)
                    return
                except Exception as e:
                    ultimo = str(e)
            time.sleep(5 * (tentativa + 1))
        raise RuntimeError(f"falha ao baixar {nome}: {ultimo}")


# ── leitura dos CSV dentro dos zips ─────────────────────────────────────────
def linhas_bytes(zip_path):
    with zipfile.ZipFile(zip_path) as z:
        for info in z.infolist():
            if info.is_dir():
                continue
            with z.open(info) as f:
                for raw in f:
                    yield raw


def campos(raw):
    return next(csv.reader([raw.decode("latin-1")], delimiter=";", quotechar='"'))


def municipios(zip_path):
    m = {}
    for raw in linhas_bytes(zip_path):
        c = campos(raw)
        if len(c) >= 2:
            m[c[0].strip()] = c[1].strip()
    return m


# ── Supabase ────────────────────────────────────────────────────────────────
def cab(extra=None):
    h = {"apikey": SB_KEY, "Content-Type": "application/json"}
    if not SB_KEY.startswith("sb_"):
        h["Authorization"] = f"Bearer {SB_KEY}"
    h.update(extra or {})
    return h


def sb(metodo, caminho, corpo=None, extra=None, tentativas=4):
    ultimo = None
    for i in range(tentativas):
        try:
            r = requests.request(metodo, f"{SB_URL}/rest/v1/{caminho}", headers=cab(extra), data=None if corpo is None else json.dumps(corpo), timeout=120)
            if r.status_code < 300:
                return r.json() if r.text else None
            ultimo = f"{r.status_code} {r.text[:200]}"
            if r.status_code < 500 and r.status_code != 429:
                break
        except Exception as e:
            ultimo = str(e)
        time.sleep(3 * (i + 1))
    raise RuntimeError(f"Supabase {metodo} {caminho.split('?')[0]}: {ultimo}")


def enviar(tabela, linhas, conflito, saida_nd=None):
    if DRY:
        with open(saida_nd, "w", encoding="utf-8") as f:
            for l in linhas:
                f.write(json.dumps(l, ensure_ascii=False) + "\n")
        return
    for i in range(0, len(linhas), 500):
        sb("POST", f"{tabela}?on_conflict={conflito}", linhas[i:i + 500], {"Prefer": "resolution=merge-duplicates,return=minimal"})
        if (i // 500) % 40 == 0:
            log(f"  {tabela}: {min(i + 500, len(linhas))}/{len(linhas)}")


# ── principal ───────────────────────────────────────────────────────────────
def main():
    if not DRY and (not SB_URL or not SB_KEY):
        sys.exit("Faltam SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (veja scripts/receita/LEIAME.md).")
    rec = Receita()
    mes, zips = rec.descobrir(MES_PEDIDO)
    log(f"mês escolhido: {mes} · {len(zips)} arquivos · estados detalhados: {','.join(UFS) if len(UFS) < 27 else 'TODOS'}")

    if not DRY and not FORCAR:
        try:
            atual = sb("GET", "radar_config?chave=eq.receita_carga&select=valor")
            v = (atual or [{}])[0].get("valor") or {}
            if v.get("mes") == mes and set(UFS) <= set(v.get("ufs", [])):
                log(f"o mês {mes} já está carregado para {','.join(UFS)}. Nada a fazer (use FORCAR=1 para refazer).")
                return
        except Exception as e:
            log("não consegui ler o registro da última carga, seguindo:", e)

    tmp = tempfile.mkdtemp(prefix="receita_")
    zp = os.path.join(tmp, "arq.zip")

    # municípios (código da Receita -> nome)
    nome_mun = {}
    for z in [z for z in zips if "municip" in z.lower()]:
        rec.baixar(mes, z, zp); nome_mun.update(municipios(zp)); os.remove(zp)
    log(f"{len(nome_mun)} municípios")

    # passo 1: estabelecimentos ativos de condomínio predial
    est = {}  # cnpj14 -> (basico, uf, mun, ano, tel, email, detalhe|None)
    for z in sorted(x for x in zips if "estabelec" in x.lower()):
        t0 = time.time(); rec.baixar(mes, z, zp); n = 0
        for raw in linhas_bytes(zp):
            if b"8112500" not in raw:
                continue
            f = campos(raw)
            if len(f) < 28 or f[11] != CNAE or f[5] != "02":
                continue
            cnpj = f[0] + f[1] + f[2]
            uf = f[19].strip().upper(); data = data_iso(f[10])
            t1, t2 = fone(f[21], f[22]), fone(f[23], f[24]); email = f[27].strip().lower()
            if "@" not in email:
                email = ""
            det = None
            if uf in UFS:
                det = (f[4].strip(), f[13].strip(), f[14].strip(), f[15].strip(), f[16].strip(), f[17].strip(), re.sub(r"\D", "", f[18]), t1, t2, email, data)
            est[cnpj] = (f[0], uf, f[20].strip(), int(data[:4]) if data else None, bool(t1 or t2), bool(email), det)
            n += 1
        os.remove(zp)
        log(f"{z}: {n} condomínios candidatos ({time.time() - t0:.0f}s) · total {len(est)}")
    if not est:
        sys.exit("Nenhum estabelecimento com CNAE 8112-5/00 encontrado: o layout da Receita pode ter mudado.")

    # passo 2: empresas (natureza jurídica, razão social, capital, porte)
    basicos = {v[0] for v in est.values()}
    emp = {}
    for z in sorted(x for x in zips if "empresa" in x.lower()):
        t0 = time.time(); rec.baixar(mes, z, zp); n = 0
        for raw in linhas_bytes(zp):
            b = raw.split(b";", 1)[0].strip(b'"').decode("latin-1")
            if b in basicos:
                f = campos(raw)
                if len(f) >= 6:
                    emp[b] = (f[1].strip(), f[2].strip(), f[4].strip(), f[5].strip()); n += 1
        os.remove(zp)
        log(f"{z}: {n} empresas conferidas ({time.time() - t0:.0f}s)")

    # passo 3: filtra (condomínio edilício) e monta as saídas
    resumo, detalhe, descartados = {}, [], 0
    for cnpj, (b, uf, mun, ano, tel, email, det) in est.items():
        e = emp.get(b)
        if not e:
            descartados += 1; continue
        razao, nj = e[0], e[1]
        if not (nj == "3085" or (nj != "2062" and _NOME_COND.match(norm(razao).upper()))):
            descartados += 1; continue
        nm = nome_mun.get(mun, mun)
        r = resumo.setdefault((uf, norm(nm)), {"uf": uf, "municipio": titulo(nm), "municipio_norm": norm(nm), "total": 0, "com_tel": 0, "com_email": 0, "antigos": 0, "carga": mes})
        r["total"] += 1; r["com_tel"] += int(tel); r["com_email"] += int(email); r["antigos"] += int(ano is not None and ano <= ANO - 25)
        if det:
            fantasia, tipolog, logr, num, comp, bairro, cep, t1, t2, mail, data = det
            try:
                cap = float(e[2].replace(".", "").replace(",", ".")) if e[2] else None
            except ValueError:
                cap = None
            rua = titulo(f"{tipolog} {logr}".strip())
            detalhe.append({
                "cnpj": cnpj, "nome": titulo(fantasia or razao), "razao": razao, "tipo": tipo_de(f"{razao} {fantasia}"),
                "logradouro": rua or None, "numero": num or None, "complemento": titulo(comp) or None,
                "bairro": titulo(bairro) or None, "bairro_norm": norm(bairro), "cep": cep or None, "uf": uf,
                "municipio": titulo(nm), "municipio_norm": norm(nm), "abertura": data, "ano": ano,
                "tel1": t1, "tel2": t2, "email": mail or None, "capital": cap, "porte": PORTE.get(e[3], None), "nj": nj, "carga": mes,
            })
    log(f"{sum(r['total'] for r in resumo.values())} condomínios no Brasil ({len(resumo)} municípios) · {len(detalhe)} com detalhe · {descartados} descartados (não são condomínio edilício)")

    # passo 4: grava
    os.makedirs("saida", exist_ok=True)
    enviar("receita_resumo", list(resumo.values()), "uf,municipio_norm", "saida/receita_resumo.ndjson")
    enviar("receita_condominios", detalhe, "cnpj", "saida/receita_condominios.ndjson")
    if not DRY:
        # remove o que saiu da base (inativos/baixados) nos estados que foram recarregados
        sb("DELETE", f"receita_resumo?carga=neq.{mes}")
        if detalhe:
            sb("DELETE", f"receita_condominios?carga=neq.{mes}&uf=in.({','.join(UFS)})")
        sb("POST", "radar_config?on_conflict=chave", [{"chave": "receita_carga", "valor": {
            "mes": mes, "ufs": UFS if len(UFS) < 27 else UFS_TODAS, "linhas": len(detalhe), "municipios": len(resumo),
            "brasil": sum(r["total"] for r in resumo.values()), "em": datetime.utcnow().isoformat() + "Z"}, "atualizado_em": datetime.utcnow().isoformat() + "Z"}],
           {"Prefer": "resolution=merge-duplicates,return=minimal"})
    log("concluído")


if __name__ == "__main__":
    main()
