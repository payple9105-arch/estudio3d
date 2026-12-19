create extension if not exists pgcrypto with schema extensions;

-- Cada "nube" se identifica por el hash SHA-256 de un código secreto largo que guarda el usuario.
create table public.e3d_spaces (
  id text primary key,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create table public.e3d_projects (
  id uuid primary key default gen_random_uuid(),
  space text not null references public.e3d_spaces(id) on delete cascade,
  name text not null default 'Sin título',
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index e3d_projects_space_idx on public.e3d_projects(space);

create table public.e3d_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.e3d_projects(id) on delete cascade,
  space text not null references public.e3d_spaces(id) on delete cascade,
  label text not null,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index e3d_versions_project_idx on public.e3d_versions(project_id);
create index e3d_versions_space_idx on public.e3d_versions(space);

create table public.e3d_assets (
  space text not null references public.e3d_spaces(id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('modelo', 'audio')),
  name text not null,
  size bigint not null default 0,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (space, id)
);

-- Sin políticas: nadie lee ni escribe las tablas directamente; solo a través de las funciones de abajo.
alter table public.e3d_spaces enable row level security;
alter table public.e3d_projects enable row level security;
alter table public.e3d_versions enable row level security;
alter table public.e3d_assets enable row level security;

create or replace function public.e3d_hash(p_code text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_code is null or length(p_code) < 24 or length(p_code) > 128 then
    raise exception 'codigo_invalido';
  end if;
  return encode(extensions.digest(p_code, 'sha256'), 'hex');
end $$;

-- Devuelve el espacio si existe; si no, error.
create or replace function public.e3d_space(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare s text := public.e3d_hash(p_code);
begin
  update public.e3d_spaces set last_seen = now() where id = s;
  if not found then raise exception 'nube_no_encontrada'; end if;
  return s;
end $$;

create or replace function public.e3d_create(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.e3d_spaces(id) values (public.e3d_hash(p_code)) on conflict (id) do nothing;
  return true;
end $$;

create or replace function public.e3d_check(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  return exists (select 1 from public.e3d_spaces where id = public.e3d_hash(p_code));
end $$;

create or replace function public.e3d_list_projects(p_code text)
returns table(id uuid, name text, updated_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare s text := public.e3d_space(p_code);
begin
  return query select p.id, p.name, p.updated_at, p.created_at
    from public.e3d_projects p where p.space = s order by p.updated_at desc;
end $$;

create or replace function public.e3d_get_project(p_code text, p_id uuid)
returns table(name text, data jsonb, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare s text := public.e3d_space(p_code);
begin
  return query select p.name, p.data, p.updated_at from public.e3d_projects p where p.id = p_id and p.space = s;
  if not found then raise exception 'proyecto_no_encontrado'; end if;
end $$;

create or replace function public.e3d_save_project(p_code text, p_id uuid, p_name text, p_data jsonb, p_base timestamptz, p_force boolean default false)
returns table(id uuid, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  s text := public.e3d_space(p_code);
  cur timestamptz;
begin
  if pg_column_size(p_data) > 8 * 1024 * 1024 then raise exception 'proyecto_demasiado_grande'; end if;
  if p_id is null then
    return query insert into public.e3d_projects(space, name, data)
      values (s, coalesce(nullif(trim(p_name), ''), 'Sin título'), p_data)
      returning e3d_projects.id, e3d_projects.updated_at;
    return;
  end if;
  select p.updated_at into cur from public.e3d_projects p where p.id = p_id and p.space = s for update;
  if not found then raise exception 'proyecto_no_encontrado'; end if;
  if not p_force and p_base is not null and cur > p_base + interval '1 millisecond' then
    raise exception 'conflicto';
  end if;
  return query update public.e3d_projects p
    set name = coalesce(nullif(trim(p_name), ''), p.name), data = p_data, updated_at = now()
    where p.id = p_id and p.space = s
    returning p.id, p.updated_at;
end $$;

create or replace function public.e3d_delete_project(p_code text, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s text := public.e3d_space(p_code);
begin
  delete from public.e3d_projects p where p.id = p_id and p.space = s;
  return found;
end $$;

create or replace function public.e3d_save_version(p_code text, p_project uuid, p_label text, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s text := public.e3d_space(p_code); vid uuid;
begin
  if not exists (select 1 from public.e3d_projects p where p.id = p_project and p.space = s) then
    raise exception 'proyecto_no_encontrado';
  end if;
  insert into public.e3d_versions(project_id, space, label, data)
    values (p_project, s, coalesce(nullif(trim(p_label), ''), 'Versión'), p_data) returning id into vid;
  -- Se guardan las 30 más recientes por proyecto.
  delete from public.e3d_versions v where v.project_id = p_project and v.id not in (
    select v2.id from public.e3d_versions v2 where v2.project_id = p_project order by v2.created_at desc limit 30);
  return vid;
end $$;

create or replace function public.e3d_list_versions(p_code text, p_project uuid)
returns table(id uuid, label text, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare s text := public.e3d_space(p_code);
begin
  return query select v.id, v.label, v.created_at from public.e3d_versions v
    where v.project_id = p_project and v.space = s order by v.created_at desc;
end $$;

create or replace function public.e3d_get_version(p_code text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s text := public.e3d_space(p_code); d jsonb;
begin
  select v.data into d from public.e3d_versions v where v.id = p_id and v.space = s;
  if not found then raise exception 'version_no_encontrada'; end if;
  return d;
end $$;

create or replace function public.e3d_register_asset(p_code text, p_id text, p_kind text, p_name text, p_size bigint, p_meta jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s text := public.e3d_space(p_code);
begin
  insert into public.e3d_assets(space, id, kind, name, size, meta)
    values (s, p_id, p_kind, p_name, coalesce(p_size, 0), coalesce(p_meta, '{}'::jsonb))
    on conflict (space, id) do update set name = excluded.name, size = excluded.size, meta = excluded.meta, kind = excluded.kind;
  return true;
end $$;

create or replace function public.e3d_list_assets(p_code text)
returns table(id text, kind text, name text, size bigint, meta jsonb, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare s text := public.e3d_space(p_code);
begin
  return query select a.id, a.kind, a.name, a.size, a.meta, a.created_at from public.e3d_assets a
    where a.space = s order by a.created_at desc;
end $$;

-- Permisos: solo las funciones públicas son ejecutables por la app.
revoke all on function public.e3d_hash(text) from public, anon, authenticated;
revoke all on function public.e3d_space(text) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'e3d_create(text)', 'e3d_check(text)', 'e3d_list_projects(text)', 'e3d_get_project(text, uuid)',
    'e3d_save_project(text, uuid, text, jsonb, timestamptz, boolean)', 'e3d_delete_project(text, uuid)',
    'e3d_save_version(text, uuid, text, jsonb)', 'e3d_list_versions(text, uuid)', 'e3d_get_version(text, uuid)',
    'e3d_register_asset(text, text, text, text, bigint, jsonb)', 'e3d_list_assets(text)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

-- Archivos (modelos y audios): carpeta privada; se accede con enlaces firmados de la función e3d-assets.
insert into storage.buckets (id, name, public, file_size_limit)
values ('e3d-assets', 'e3d-assets', false, 52428800)
on conflict (id) do nothing;
