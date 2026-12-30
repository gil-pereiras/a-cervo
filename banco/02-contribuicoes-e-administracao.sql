-- a-Cervo: contribuições (erros reportados e termos sugeridos) e a tela de administração.
-- Rode depois do 01. Cole tudo no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez: nada é apagado.
-- Regra geral: cada pessoa só vê os próprios envios e só muda os que ainda não começaram a ser analisados.
-- Quem administra lê e responde só pelas funções do fim deste arquivo, que conferem a permissão antes de tudo.
begin;

-- Quem administra. Ninguém lê nem muda esta tabela pela plataforma: a pessoa é incluída aqui, no SQL Editor.
create table if not exists public.administradores (
  id uuid primary key references auth.users (id) on delete cascade
);
alter table public.administradores enable row level security;
revoke all on public.administradores from anon, authenticated;

create table if not exists public.contribuicoes (
  id            bigint generated always as identity primary key,
  autor         uuid default auth.uid() references public.perfis (id) on delete set null, -- vazio quando a conta foi excluída
  classe        text not null check (classe in ('erro', 'termo')),
  tipo          text check (char_length(btrim(tipo)) between 1 and 80), -- o que está errado, na lista de "Reportar erro"
  norma         text check (norma ~ '^[a-z0-9-]{1,200}$'),
  titulo        text not null check (char_length(btrim(titulo)) between 1 and 300),
  texto         text not null check (char_length(btrim(texto)) between 10 and 2000),
  link          text check (link ~* '^https?://[^[:space:]]+$' and char_length(link) <= 400),
  situacao      text not null default 'recebido' check (situacao in ('recebido', 'analise', 'aceito', 'recusado')),
  resposta      text not null default '' check (char_length(resposta) <= 600),
  criado_em     timestamptz not null default now(),
  respondido_em timestamptz,
  check (situacao <> 'recusado' or btrim(resposta) <> '') -- recusar exige explicar o motivo
);
create index if not exists contribuicoes_autor on public.contribuicoes (autor);
alter table public.contribuicoes enable row level security;

-- Limite de envios à espera de resposta, contra engano ou abuso.
create or replace function public.limitar_contribuicoes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.contribuicoes where autor = new.autor and situacao in ('recebido', 'analise')) >= 20 then
    raise exception 'limite de 20 envios sem resposta' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists limitar on public.contribuicoes;
create trigger limitar before insert on public.contribuicoes for each row execute function public.limitar_contribuicoes();

drop policy if exists "a pessoa lê os próprios envios" on public.contribuicoes;
drop policy if exists "a pessoa envia em seu nome" on public.contribuicoes;
drop policy if exists "a pessoa corrige o que ainda não foi analisado" on public.contribuicoes;
drop policy if exists "a pessoa retira o que ainda não foi analisado" on public.contribuicoes;
create policy "a pessoa lê os próprios envios" on public.contribuicoes for select to authenticated using (autor = (select auth.uid()));
create policy "a pessoa envia em seu nome" on public.contribuicoes for insert to authenticated with check (autor = (select auth.uid()) and situacao = 'recebido');
create policy "a pessoa corrige o que ainda não foi analisado" on public.contribuicoes for update to authenticated
  using (autor = (select auth.uid()) and situacao = 'recebido') with check (autor = (select auth.uid()) and situacao = 'recebido');
create policy "a pessoa retira o que ainda não foi analisado" on public.contribuicoes for delete to authenticated using (autor = (select auth.uid()) and situacao = 'recebido');

-- Situação, resposta, autor e datas não podem ser escritos por quem envia.
revoke all on public.contribuicoes from anon, authenticated;
grant select, delete on public.contribuicoes to authenticated;
grant insert (classe, tipo, norma, titulo, texto, link), update (titulo, texto, link) on public.contribuicoes to authenticated;

-- Ao excluir a conta, os envios vão junto. Só o termo já aceito fica, sem autor e sem a resposta, que pode citar o nome.
create or replace function public.soltar_contribuicoes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.contribuicoes where autor = old.id and not (classe = 'termo' and situacao = 'aceito');
  update public.contribuicoes set resposta = '' where autor = old.id;
  return old;
end $$;
drop trigger if exists soltar on public.perfis;
create trigger soltar before delete on public.perfis for each row execute function public.soltar_contribuicoes();

-- ------------------------------------------------------------ administração
create or replace function public.exigir_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.administradores where id = auth.uid()) then
    raise exception 'só para quem administra' using errcode = '42501';
  end if;
end $$;

-- Quantos envios esperam resposta. Vazio para quem não administra: é assim que a plataforma sabe se mostra a tela.
create or replace function public.pendencias_admin() returns integer
language sql stable security definer set search_path = '' as $$
  select (select count(*)::int from public.contribuicoes where situacao in ('recebido', 'analise'))
  where exists (select 1 from public.administradores where id = auth.uid());
$$;

-- Só totais: nenhum nome, e o perfil nunca aparece ligado a uma pessoa.
create or replace function public.resumo_admin() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  return jsonb_build_object(
    'contas', (select count(*) from public.perfis),
    'ativas', (select count(*) from public.perfis where visto_em > current_date - 30),
    'itens', (select count(*) from public.biblioteca),
    'envios', (select count(*) from public.contribuicoes),
    'pendentes', (select count(*) from public.contribuicoes where situacao in ('recebido', 'analise')),
    'usos', (select coalesce(jsonb_object_agg(k, n), '{}') from (select coalesce(uso, '') k, count(*) n from public.perfis group by 1) t),
    'estados', (select coalesce(jsonb_object_agg(k, n), '{}') from (select coalesce(uf, '') k, count(*) n from public.perfis group by 1) t));
end $$;

-- Os envios, com o nome e o lugar de quem enviou. "abertas" traz as que esperam resposta, da mais antiga para a mais nova.
create or replace function public.listar_contribuicoes(qual text) returns table (
  id bigint, classe text, tipo text, norma text, titulo text, texto text, link text, situacao text, resposta text, criado_em timestamptz, nome text, cidade text, uf text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  return query select c.id, c.classe, c.tipo, c.norma, c.titulo, c.texto, c.link, c.situacao, c.resposta, c.criado_em, p.nome, p.cidade, p.uf
    from public.contribuicoes c left join public.perfis p on p.id = c.autor
    where qual = '' or c.situacao = qual or (qual = 'abertas' and c.situacao in ('recebido', 'analise'))
    order by case when qual = 'abertas' then c.id end, c.id desc limit 200;
end $$;

create or replace function public.responder_contribuicao(qual bigint, nova text, mensagem text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  update public.contribuicoes set situacao = nova, resposta = btrim(coalesce(mensagem, '')),
    respondido_em = case when nova in ('aceito', 'recusado') then now() end where id = qual;
  if not found then raise exception 'envio não encontrado' using errcode = 'P0002'; end if;
end $$;

-- Os termos aceitos, sem nome de ninguém. É a única coisa que se lê sem entrar: a atualização semanal os leva ao glossário.
create or replace function public.termos_aceitos() returns table (id bigint, titulo text, texto text, norma text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.titulo, c.texto, c.norma from public.contribuicoes c where c.classe = 'termo' and c.situacao = 'aceito' order by c.id;
$$;

revoke all on function public.exigir_admin(), public.pendencias_admin(), public.resumo_admin(), public.listar_contribuicoes(text),
  public.responder_contribuicao(bigint, text, text), public.termos_aceitos(), public.limitar_contribuicoes(), public.soltar_contribuicoes() from public, anon, authenticated;
grant execute on function public.pendencias_admin(), public.resumo_admin(), public.listar_contribuicoes(text), public.responder_contribuicao(bigint, text, text) to authenticated;
grant execute on function public.termos_aceitos() to anon, authenticated;

commit;
