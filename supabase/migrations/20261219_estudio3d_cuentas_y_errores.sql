-- Cuentas: si no se envía código, la nube es la de la cuenta con sesión iniciada ('u_' + id del usuario).
create or replace function public.e3d_space(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text; uid uuid := auth.uid();
begin
  if p_code is null or p_code = '' then
    if uid is null then raise exception 'sin_sesion'; end if;
    s := 'u_' || uid::text;
    insert into public.e3d_spaces(id) values (s) on conflict (id) do update set last_seen = now();
    return s;
  end if;
  s := public.e3d_hash(p_code);
  update public.e3d_spaces set last_seen = now() where id = s;
  if not found then raise exception 'nube_no_encontrada'; end if;
  return s;
end $$;
revoke all on function public.e3d_space(text) from public, anon, authenticated;

-- Espacio usado (para mostrar la cuota en la app).
create or replace function public.e3d_usage(p_code text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare s text := public.e3d_space(p_code);
begin
  return coalesce((select sum(a.size) from public.e3d_assets a where a.space = s), 0);
end $$;
revoke all on function public.e3d_usage(text) from public;
grant execute on function public.e3d_usage(text) to anon, authenticated;

-- Reportes de errores anónimos (sin datos personales): mensaje, pila, navegador y versión.
create table public.e3d_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  message text not null,
  stack text,
  agent text,
  version text,
  place text
);
alter table public.e3d_errors enable row level security;
create index e3d_errors_created_idx on public.e3d_errors(created_at);

-- Se borran solos a los 90 días; tope de 2000 reportes por día.
create or replace function public.e3d_report_error(p_message text, p_stack text, p_agent text, p_version text, p_place text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.e3d_errors where created_at < now() - interval '90 days';
  if (select count(*) from public.e3d_errors where created_at > now() - interval '1 day') >= 2000 then return false; end if;
  insert into public.e3d_errors(message, stack, agent, version, place)
  values (left(coalesce(p_message, ''), 500), left(p_stack, 4000), left(p_agent, 300), left(p_version, 40), left(p_place, 120));
  return true;
end $$;
revoke all on function public.e3d_report_error(text, text, text, text, text) from public;
grant execute on function public.e3d_report_error(text, text, text, text, text) to anon, authenticated;
