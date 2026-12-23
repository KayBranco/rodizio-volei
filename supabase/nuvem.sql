-- Cofrinho na nuvem e exclusão de cliente. Aplicar depois de painel.sql.
create table if not exists public.cofrinhos (
  id bigint generated always as identity primary key,
  codigo_hash text not null references public.licencas(codigo_hash) on delete cascade,
  dados jsonb not null,
  atualizado timestamptz not null default now()
);
create index if not exists cofrinhos_licenca on public.cofrinhos (codigo_hash, id desc);
alter table public.cofrinhos enable row level security; -- sem políticas: acesso só pelas funções

create or replace function public.licenca_do_aparelho(p_codigo text, p_aparelho uuid) returns public.licencas
language plpgsql security definer set search_path = public as $$
declare l licencas;
begin
  select x.* into l from licencas x join aparelhos a on a.codigo_hash = x.codigo_hash and a.aparelho_id = p_aparelho
    where x.codigo_hash = md5(upper(p_codigo)) for update of x;
  if not found then raise exception 'sem_acesso'; end if;
  return l;
end $$;

-- leitura e exclusão valem mesmo com a licença vencida: os dados são do cliente
create or replace function public.cofrinho_ler(p_codigo text, p_aparelho uuid) returns json
language plpgsql security definer set search_path = public as $$
declare l licencas;
begin
  l := licenca_do_aparelho(p_codigo, p_aparelho);
  return (select json_build_object('versao', id, 'dados', dados) from cofrinhos where codigo_hash = l.codigo_hash order by id desc limit 1);
end $$;

create or replace function public.cofrinho_salvar(p_codigo text, p_aparelho uuid, p_dados jsonb, p_base bigint) returns bigint
language plpgsql security definer set search_path = public as $$
declare l licencas; atual bigint; novo bigint;
begin
  l := licenca_do_aparelho(p_codigo, p_aparelho);
  if l.expira_em <= now() then raise exception 'sem_acesso'; end if;
  if octet_length(p_dados::text) > 500000 then raise exception 'grande_demais'; end if;
  select max(id) into atual from cofrinhos where codigo_hash = l.codigo_hash;
  if atual is not null and atual is distinct from p_base then raise exception 'conflito'; end if;
  -- a cópia anterior só é substituída se for de hoje e não for a primeira do dia
  delete from cofrinhos c where c.id = atual and (c.atualizado at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date
    and exists (select 1 from cofrinhos o where o.codigo_hash = c.codigo_hash and o.id < c.id and (o.atualizado at time zone 'America/Sao_Paulo')::date = (c.atualizado at time zone 'America/Sao_Paulo')::date);
  insert into cofrinhos (codigo_hash, dados) values (l.codigo_hash, p_dados) returning id into novo;
  delete from cofrinhos where codigo_hash = l.codigo_hash and id not in (select id from cofrinhos where codigo_hash = l.codigo_hash order by id desc limit 60);
  return novo;
end $$;

create or replace function public.cofrinho_apagar(p_codigo text, p_aparelho uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l licencas;
begin
  l := licenca_do_aparelho(p_codigo, p_aparelho);
  delete from cofrinhos where codigo_hash = l.codigo_hash;
end $$;

create or replace function public.admin_excluir(p_id text) returns void
language plpgsql security definer set search_path = public as $$
begin perform exigir_admin(); delete from licencas where codigo_hash = p_id; end $$;

revoke all on function public.licenca_do_aparelho(text,uuid), public.cofrinho_ler(text,uuid), public.cofrinho_salvar(text,uuid,jsonb,bigint),
  public.cofrinho_apagar(text,uuid), public.admin_excluir(text) from public, anon, authenticated;
grant execute on function public.cofrinho_ler(text,uuid), public.cofrinho_salvar(text,uuid,jsonb,bigint), public.cofrinho_apagar(text,uuid) to anon;
grant execute on function public.admin_excluir(text) to authenticated;
