-- Tarkov Companion: squad sync schema.
-- Run once in the Supabase SQL editor (Dashboard > SQL Editor > New query > paste > Run).
-- Safe to re-run: it only creates what is missing and replaces the functions.
--
-- No accounts: a squad has a join code; each player gets a random token that the
-- app keeps locally. Tables are locked by RLS with no policies, so the public
-- (publishable) key can only reach them through the functions below, which
-- check the token every time.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.squads (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null default 'Squad',
  admin_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.squad_members (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id) on delete cascade,
  slot int not null check (slot between 0 and 4),
  name text not null,
  token_hash text not null,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique (squad_id, slot)
);

create table if not exists public.squad_states (
  member_id uuid not null references public.squad_members(id) on delete cascade,
  mode text not null check (mode in ('pve', 'regular')),
  data jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (member_id, mode)
);

create table if not exists public.squad_events (
  id bigint generated always as identity primary key,
  squad_id uuid not null references public.squads(id) on delete cascade,
  member_id uuid references public.squad_members(id) on delete set null,
  mode text not null,
  kind text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists squad_events_squad on public.squad_events (squad_id, id);

alter table public.squads enable row level security;
alter table public.squad_members enable row level security;
alter table public.squad_states enable row level security;
alter table public.squad_events enable row level security;
revoke all on public.squads, public.squad_members, public.squad_states, public.squad_events from anon, authenticated;

-- ---- helpers (not callable from the app) ----

create or replace function public._sq_hash(t text) returns text
language sql immutable as $$ select encode(extensions.digest(t, 'sha256'), 'hex') $$;

create or replace function public._sq_code() returns text
language plpgsql as $$
declare c text;
begin
  loop
    -- 6 characters, no look-alikes (0/O, 1/I/L).
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
      into c from generate_series(1, 6);
    exit when not exists (select 1 from public.squads where code = c);
  end loop;
  return c;
end $$;

create or replace function public._sq_member(p_member uuid, p_token text) returns public.squad_members
language plpgsql security definer set search_path = public, extensions as $$
declare m public.squad_members;
begin
  select * into m from squad_members where id = p_member and token_hash = _sq_hash(p_token);
  if not found then raise exception 'not_member' using errcode = 'P0001'; end if;
  update squad_members set last_seen = now() where id = m.id;
  return m;
end $$;

-- ---- app API ----

create or replace function public.squad_create(p_name text, p_player text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare s squads; m squad_members; tok text := encode(gen_random_bytes(24), 'hex'); adm text := encode(gen_random_bytes(24), 'hex');
begin
  insert into squads (code, name, admin_hash)
    values (_sq_code(), left(coalesce(nullif(trim(p_name), ''), 'Squad'), 32), _sq_hash(adm)) returning * into s;
  insert into squad_members (squad_id, slot, name, token_hash)
    values (s.id, 0, left(coalesce(nullif(trim(p_player), ''), 'Player'), 32), _sq_hash(tok)) returning * into m;
  return json_build_object('squad_id', s.id, 'code', s.code, 'name', s.name, 'member_id', m.id, 'slot', 0, 'token', tok, 'admin_token', adm);
end $$;

create or replace function public.squad_join(p_code text, p_player text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare s squads; m squad_members; tok text := encode(gen_random_bytes(24), 'hex'); free int;
begin
  select * into s from squads where code = upper(trim(p_code));
  if not found then raise exception 'bad_code' using errcode = 'P0001'; end if;
  select min(g) into free from generate_series(0, 4) g
    where not exists (select 1 from squad_members where squad_id = s.id and slot = g);
  if free is null then raise exception 'squad_full' using errcode = 'P0001'; end if;
  insert into squad_members (squad_id, slot, name, token_hash)
    values (s.id, free, left(coalesce(nullif(trim(p_player), ''), 'Player'), 32), _sq_hash(tok)) returning * into m;
  return json_build_object('squad_id', s.id, 'code', s.code, 'name', s.name, 'member_id', m.id, 'slot', free, 'token', tok);
end $$;

-- Save this player's state for one game mode (progress, story, cart, route).
create or replace function public.squad_push(p_member uuid, p_token text, p_mode text, p_data jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare m squad_members;
begin
  m := _sq_member(p_member, p_token);
  if octet_length(p_data::text) > 200000 then raise exception 'too_big' using errcode = 'P0001'; end if;
  insert into squad_states (member_id, mode, data, updated_at) values (m.id, p_mode, p_data, now())
    on conflict (member_id, mode) do update set data = excluded.data, updated_at = now();
end $$;

-- Everyone in the squad, with state changed since p_since (all when null), and new events.
create or replace function public.squad_pull(p_member uuid, p_token text, p_mode text, p_since timestamptz, p_event bigint) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare m squad_members; s squads;
begin
  m := _sq_member(p_member, p_token);
  select * into s from squads where id = m.squad_id;
  return json_build_object(
    'now', now(),
    'squad', json_build_object('id', s.id, 'code', s.code, 'name', s.name),
    'members', (select coalesce(json_agg(json_build_object(
        'id', sm.id, 'slot', sm.slot, 'name', sm.name, 'last_seen', sm.last_seen,
        'updated_at', st.updated_at,
        'data', case when p_since is null or st.updated_at > p_since then st.data end
      ) order by sm.slot), '[]'::json)
      from squad_members sm left join squad_states st on st.member_id = sm.id and st.mode = p_mode
      where sm.squad_id = s.id),
    'events', (select coalesce(json_agg(json_build_object(
        'id', e.id, 'member_id', e.member_id, 'kind', e.kind, 'body', e.body, 'at', e.created_at) order by e.id), '[]'::json)
      from (select * from squad_events where squad_id = s.id and mode = p_mode and id > coalesce(p_event, 0)
            and created_at > now() - interval '7 days' order by id desc limit 50) e)
  );
end $$;

create or replace function public.squad_event(p_member uuid, p_token text, p_mode text, p_kind text, p_body text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare m squad_members;
begin
  m := _sq_member(p_member, p_token);
  insert into squad_events (squad_id, member_id, mode, kind, body) values (m.squad_id, m.id, p_mode, left(p_kind, 20), left(p_body, 300));
  delete from squad_events where squad_id = m.squad_id and created_at < now() - interval '7 days';
end $$;

create or replace function public.squad_rename(p_member uuid, p_token text, p_name text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare m squad_members;
begin
  m := _sq_member(p_member, p_token);
  update squad_members set name = left(coalesce(nullif(trim(p_name), ''), name), 32) where id = m.id;
end $$;

-- Swap to a free colour slot.
create or replace function public.squad_set_slot(p_member uuid, p_token text, p_slot int) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare m squad_members;
begin
  m := _sq_member(p_member, p_token);
  if exists (select 1 from squad_members where squad_id = m.squad_id and slot = p_slot) then
    raise exception 'slot_taken' using errcode = 'P0001';
  end if;
  update squad_members set slot = p_slot where id = m.id;
end $$;

create or replace function public.squad_leave(p_member uuid, p_token text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare m squad_members;
begin
  m := _sq_member(p_member, p_token);
  delete from squad_members where id = m.id;
end $$;

-- ---- admin (the squad creator's admin token) ----

create or replace function public.squad_kick(p_squad uuid, p_admin text, p_target uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from squads where id = p_squad and admin_hash = _sq_hash(p_admin)) then
    raise exception 'not_admin' using errcode = 'P0001';
  end if;
  delete from squad_members where id = p_target and squad_id = p_squad;
end $$;

create or replace function public.squad_new_code(p_squad uuid, p_admin text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c text;
begin
  if not exists (select 1 from squads where id = p_squad and admin_hash = _sq_hash(p_admin)) then
    raise exception 'not_admin' using errcode = 'P0001';
  end if;
  c := _sq_code();
  update squads set code = c where id = p_squad;
  return c;
end $$;

create or replace function public.squad_set_name(p_squad uuid, p_admin text, p_name text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from squads where id = p_squad and admin_hash = _sq_hash(p_admin)) then
    raise exception 'not_admin' using errcode = 'P0001';
  end if;
  update squads set name = left(coalesce(nullif(trim(p_name), ''), name), 32) where id = p_squad;
end $$;

-- Only the API functions are callable with the public key.
revoke all on function public._sq_hash(text), public._sq_code(), public._sq_member(uuid, text) from public, anon, authenticated;
revoke all on function
  public.squad_create(text, text), public.squad_join(text, text),
  public.squad_push(uuid, text, text, jsonb), public.squad_pull(uuid, text, text, timestamptz, bigint),
  public.squad_event(uuid, text, text, text, text), public.squad_rename(uuid, text, text),
  public.squad_set_slot(uuid, text, int), public.squad_leave(uuid, text),
  public.squad_kick(uuid, text, uuid), public.squad_new_code(uuid, text), public.squad_set_name(uuid, text, text)
  from public;
grant execute on function
  public.squad_create(text, text), public.squad_join(text, text),
  public.squad_push(uuid, text, text, jsonb), public.squad_pull(uuid, text, text, timestamptz, bigint),
  public.squad_event(uuid, text, text, text, text), public.squad_rename(uuid, text, text),
  public.squad_set_slot(uuid, text, int), public.squad_leave(uuid, text),
  public.squad_kick(uuid, text, uuid), public.squad_new_code(uuid, text), public.squad_set_name(uuid, text, text)
  to anon, authenticated;
