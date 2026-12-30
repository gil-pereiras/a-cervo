-- a-Cervo: perfil e biblioteca de quem entra na plataforma.
-- Cole tudo no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez: nada é apagado.
-- Regra geral: cada pessoa só lê e muda as próprias linhas; quem não entrou não acessa nada.
begin;

create table if not exists public.perfis (
  id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  nome       text not null check (char_length(btrim(nome)) between 1 and 80),
  uso        text check (uso in ('estudante', 'docente', 'profissional', 'servidor', 'outro')),
  uf         text check (uf in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  cidade     text check (char_length(btrim(cidade)) between 1 and 60),
  aviso      text not null check (char_length(aviso) between 1 and 20), -- versão do aviso de privacidade aceita
  criado_em  timestamptz not null default now(),
  visto_em   date not null default current_date
);

create table if not exists public.biblioteca (
  id         bigint generated always as identity primary key,
  dono       uuid not null default auth.uid() references public.perfis (id) on delete cascade,
  norma      text check (norma ~ '^[a-z0-9-]{1,200}$'), -- preenchida só quando o item é uma norma do acervo
  tipo       text check (tipo in ('artigo', 'livro', 'norma', 'academico', 'pagina', 'outro')),
  titulo     text check (char_length(btrim(titulo)) between 1 and 160),
  link       text check (link ~* '^https?://[^[:space:]]+$' and char_length(link) <= 400),
  nota       text not null default '' check (char_length(nota) <= 1000),
  criado_em  timestamptz not null default now(),
  unique (dono, norma),
  -- Ou é uma norma do acervo, ou é um documento da pessoa, com título e tipo.
  check ((norma is not null and titulo is null and tipo is null and link is null)
      or (norma is null and titulo is not null and tipo is not null))
);

-- Limite de itens por pessoa, para o espaço gratuito não acabar por engano ou abuso.
create or replace function public.limitar_biblioteca() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.biblioteca where dono = new.dono) >= 500 then
    raise exception 'limite de 500 itens' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists limitar on public.biblioteca;
create trigger limitar before insert on public.biblioteca for each row execute function public.limitar_biblioteca();

alter table public.perfis enable row level security;
alter table public.biblioteca enable row level security;

drop policy if exists "a pessoa lê o próprio perfil" on public.perfis;
drop policy if exists "a pessoa cria o próprio perfil" on public.perfis;
drop policy if exists "a pessoa muda o próprio perfil" on public.perfis;
create policy "a pessoa lê o próprio perfil"   on public.perfis for select to authenticated using (id = (select auth.uid()));
create policy "a pessoa cria o próprio perfil" on public.perfis for insert to authenticated with check (id = (select auth.uid()));
create policy "a pessoa muda o próprio perfil" on public.perfis for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "a pessoa cuida da própria biblioteca" on public.biblioteca;
create policy "a pessoa cuida da própria biblioteca" on public.biblioteca for all to authenticated
  using (dono = (select auth.uid())) with check (dono = (select auth.uid()));

-- Só as colunas que a pessoa pode preencher. Datas de criação e donos ficam por conta do banco.
revoke all on public.perfis, public.biblioteca from anon, authenticated;
grant select on public.perfis, public.biblioteca to authenticated;
grant insert (nome, uso, uf, cidade, aviso), update (nome, uso, uf, cidade, aviso, visto_em) on public.perfis to authenticated;
grant insert (norma, tipo, titulo, link, nota), update (tipo, titulo, link, nota), delete on public.biblioteca to authenticated;

-- Exclusão da conta: apaga o cadastro de entrada; perfil e biblioteca vão junto.
create or replace function public.excluir_minha_conta() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'entre na conta primeiro' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.excluir_minha_conta() from public, anon;
grant execute on function public.excluir_minha_conta() to authenticated;
revoke all on function public.limitar_biblioteca() from public, anon, authenticated;

commit;
