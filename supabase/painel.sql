-- Painel de licenças: só usuários listados em public.admins conseguem usar.
alter table public.licencas add column if not exists telefone text;

create table if not exists public.admins (user_id uuid primary key);
alter table public.admins enable row level security; -- sem políticas: ninguém lê pela API

create or replace function public.exigir_admin() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from admins where user_id = auth.uid()) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
end $$;

create or replace function public.admin_dados() returns json
language plpgsql security definer set search_path = public as $$
begin
  perform exigir_admin();
  return json_build_object(
    'planos', (select coalesce(json_agg(p order by p.dias), '[]') from planos p),
    'licencas', (select coalesce(json_agg(x order by x.expira_em), '[]') from (
      select l.codigo_hash as id, l.cliente, l.telefone, l.expira_em, l.max_aparelhos,
             (select count(*) from aparelhos a where a.codigo_hash = l.codigo_hash) as aparelhos
      from licencas l) x));
end $$;

create or replace function public.admin_criar(p_cliente text, p_plano text, p_telefone text default null) returns text
language plpgsql security definer set search_path = public as $$
declare cod text;
begin
  perform exigir_admin();
  if coalesce(trim(p_cliente), '') = '' then raise exception 'informe o cliente'; end if;
  cod := gerar(trim(p_cliente), p_plano);
  update licencas set telefone = nullif(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), '') where codigo_hash = md5(cod);
  return cod;
end $$;

-- soma os dias do plano ao vencimento atual (ou a partir de agora, se já venceu)
create or replace function public.admin_renovar(p_id text, p_plano text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare novo timestamptz;
begin
  perform exigir_admin();
  update licencas l set expira_em = greatest(l.expira_em, now()) + make_interval(days => p.dias)
    from planos p where p.nome = p_plano and l.codigo_hash = p_id returning l.expira_em into novo;
  if novo is null then raise exception 'licença ou plano inexistente'; end if;
  return novo;
end $$;

create or replace function public.admin_cancelar(p_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform exigir_admin();
  update licencas set expira_em = now() where codigo_hash = p_id and expira_em > now();
end $$;

create or replace function public.admin_liberar_aparelhos(p_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform exigir_admin();
  delete from aparelhos where codigo_hash = p_id;
end $$;

revoke all on function public.exigir_admin(), public.admin_dados(), public.admin_criar(text,text,text),
  public.admin_renovar(text,text), public.admin_cancelar(text), public.admin_liberar_aparelhos(text) from public, anon, authenticated;
grant execute on function public.admin_dados(), public.admin_criar(text,text,text),
  public.admin_renovar(text,text), public.admin_cancelar(text), public.admin_liberar_aparelhos(text) to authenticated;

-- planos e preços editáveis pelo painel
create or replace function public.admin_salvar_plano(p_nome text, p_dias integer, p_centavos integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform exigir_admin();
  if coalesce(trim(p_nome), '') = '' or p_dias is null or p_dias < 1 or p_centavos is null or p_centavos < 0 then raise exception 'plano inválido'; end if;
  insert into planos (nome, dias, centavos) values (trim(p_nome), p_dias, p_centavos)
    on conflict (nome) do update set dias = excluded.dias, centavos = excluded.centavos;
end $$;

create or replace function public.admin_apagar_plano(p_nome text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform exigir_admin();
  if (select count(*) from planos) <= 1 then raise exception 'mantenha ao menos um plano'; end if;
  delete from planos where nome = p_nome;
end $$;

revoke all on function public.admin_salvar_plano(text,integer,integer), public.admin_apagar_plano(text) from public, anon, authenticated;
grant execute on function public.admin_salvar_plano(text,integer,integer), public.admin_apagar_plano(text) to authenticated;
