import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Mail, ShieldCheck } from "lucide-react";
import { useAuthPortal } from "@/portal/auth";
import { botaoPrimario, botaoSecundario } from "@/components/portal/ui";

export const Route = createFileRoute("/portal/entrar")({
  component: Entrar,
});

function Entrar() {
  const { session, carregando, entrarGoogle, entrarEmail } = useAuthPortal();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => { if (!carregando && session) nav({ to: "/portal" }); }, [carregando, session, nav]);

  async function porEmail(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true); setMsg(null);
    const erro = await entrarEmail(email);
    setEnviando(false);
    setMsg(erro ? { tipo: "erro", texto: erro } : { tipo: "ok", texto: "Pronto! Enviamos um link de acesso para o seu e-mail. Abra a mensagem e toque no link." });
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-sm flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <img src="/icons/portal-icon-192.png" alt="Portibras" className="mx-auto h-16 w-16 rounded-2xl" />
        <h1 className="mt-4 text-xl font-bold text-gray-900">Portal do Cliente</h1>
        <p className="mt-1 text-sm text-gray-500">Entre para acompanhar serviços, laudos e documentos.</p>
      </div>

      <button onClick={async () => { const e = await entrarGoogle(); if (e) setMsg({ tipo: "erro", texto: e }); }} className={botaoSecundario + " w-full py-3"}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden><path fill="#4285F4" d="M23 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.4z"/><path fill="#34A853" d="M12 24c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.3 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.6 14.7a7.2 7.2 0 0 1 0-4.6v-3H1.8a12 12 0 0 0 0 10.6l3.8-3z"/><path fill="#EA4335" d="M12 4.8c1.7 0 3.2.6 4.4 1.7l3.3-3.3A12 12 0 0 0 1.8 7.1l3.8 3C6.5 6.8 9 4.8 12 4.8z"/></svg>
        Entrar com Google
      </button>

      <div className="flex items-center gap-3 text-xs text-gray-400"><span className="h-px flex-1 bg-gray-200" />ou<span className="h-px flex-1 bg-gray-200" /></div>

      <form onSubmit={porEmail} className="space-y-3">
        <label className="label-field" htmlFor="email">Receber link por e-mail</label>
        <input id="email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className="input-field" placeholder="seu@email.com" />
        <button disabled={enviando} className={botaoPrimario + " w-full"}><Mail className="h-4 w-4" /> {enviando ? "Enviando..." : "Enviar link de acesso"}</button>
      </form>

      {msg && <p className={msg.tipo === "ok" ? "text-sm text-[#1a6b2f] dark:text-[#5eea8a]" : "text-sm text-red-500"} role="status">{msg.texto}</p>}

      <p className="flex items-start gap-2 text-xs text-gray-500"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" /> Não usamos senha. Você só vê os dados dos CNPJs vinculados e aprovados pela Portibras.</p>
    </div>
  );
}
