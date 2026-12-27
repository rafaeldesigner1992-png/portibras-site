-- Relatórios (DTE/DTS) arquivados: o PDF final é guardado como foi gerado, com impressão digital (SHA-256), e só pode ser
-- acrescentado — nunca alterado nem apagado pelo app. Cada nova finalização gera uma nova versão. Pode rodar de novo sem problema.

-- 1) Pasta do cliente no Google Drive (vínculo para o backup)
alter table public.clientes add column if not exists drive_pasta_id text;

-- 2) Arquivo (bucket privado, só entra arquivo novo: sem update/delete para usuários)
insert into storage.buckets (id, name, public) values ('relatorios-campo', 'relatorios-campo', false) on conflict (id) do nothing;
drop policy if exists "relcampo_select" on storage.objects;
create policy "relcampo_select" on storage.objects for select to authenticated using (bucket_id = 'relatorios-campo');
drop policy if exists "relcampo_insert" on storage.objects;
create policy "relcampo_insert" on storage.objects for insert to authenticated with check (bucket_id = 'relatorios-campo');

-- 3) Registro de cada versão
create table if not exists public.relatorios_campo (
  id uuid primary key default gen_random_uuid(),
  servico_id uuid not null references public.servicos_campo(id) on delete cascade,
  versao int not null default 1,
  tipo text not null check (tipo in ('servico', 'vistoria')),
  registro text not null,
  arquivo_path text not null,
  nome_arquivo text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes int not null,
  gerado_em timestamptz not null default now(),
  gerado_por uuid default auth.uid(),
  drive_file_id text,
  drive_url text,
  drive_em timestamptz,
  drive_erro text,
  unique (servico_id, versao)
);
create index if not exists relcampo_servico_idx on public.relatorios_campo (servico_id, versao desc);
alter table public.relatorios_campo enable row level security;
drop policy if exists relcampo_sel on public.relatorios_campo;
create policy relcampo_sel on public.relatorios_campo for select to authenticated using (true);
drop policy if exists relcampo_ins on public.relatorios_campo;
create policy relcampo_ins on public.relatorios_campo for insert to authenticated with check (gerado_por = auth.uid());
-- sem política de update/delete: o app não altera nem apaga. Só a função de backup (chave de serviço) grava os campos drive_*.

-- 4) Garantia extra: mesmo com chave de serviço, o arquivo, o hash e a data de um relatório não mudam depois de criados
create or replace function public.relcampo_imutavel() returns trigger language plpgsql as $$
begin
  if new.servico_id is distinct from old.servico_id or new.versao is distinct from old.versao or new.arquivo_path is distinct from old.arquivo_path
     or new.sha256 is distinct from old.sha256 or new.bytes is distinct from old.bytes or new.gerado_em is distinct from old.gerado_em or new.registro is distinct from old.registro then
    raise exception 'Relatório arquivado não pode ser alterado';
  end if;
  return new;
end $$;
drop trigger if exists relcampo_imutavel_trg on public.relatorios_campo;
create trigger relcampo_imutavel_trg before update on public.relatorios_campo for each row execute function public.relcampo_imutavel();
