-- ==============================================================================
-- MIGRACIÓN: Permitir tokens cortos de cotizaciones públicas en todas las RPCs
-- Acepta tanto tokens legacy de 64 hex como el nuevo formato corto de Android:
--   ^([a-f0-9]{64}|[A-Z0-9][A-Z0-9-]{0,23}-[a-z0-9]{8,12})$
-- ==============================================================================
begin;

create or replace function public.get_public_quote(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p quote_private.publications%rowtype;
begin
  if p_token is null or p_token !~ '^([a-f0-9]{64}|[A-Z0-9][A-Z0-9-]{0,23}-[a-z0-9]{8,12})$' then
    return jsonb_build_object('status','invalid');
  end if;
  select * into p from quote_private.publications where token_hash=sha256(convert_to(p_token,'UTF8'));
  return quote_private.public_result(p);
end $$;

create or replace function public.respond_public_quote(p_token text, p_version integer, p_decision text, p_comment text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p quote_private.publications%rowtype;
begin
  if p_token is null or p_token !~ '^([a-f0-9]{64}|[A-Z0-9][A-Z0-9-]{0,23}-[a-z0-9]{8,12})$' then
    return jsonb_build_object('status','invalid');
  end if;
  if p_decision is null or p_decision not in ('approved','rejected') or p_version is null or p_version < 1
     or char_length(p_comment) > 2000 then raise exception 'INVALID_RESPONSE'; end if;
  select * into p from quote_private.publications where token_hash=sha256(convert_to(p_token,'UTF8')) for update;
  if not found then return jsonb_build_object('status','invalid'); end if;
  if p.version <> p_version then raise exception 'VERSION_MISMATCH'; end if;
  -- clock_timestamp() is evaluated AFTER acquiring the row lock.
  if p.revoked_at is not null or p.decision is not null or p.expires_at <= clock_timestamp() then
    return quote_private.public_result(p);
  end if;
  update quote_private.publications set decision=case p_decision when 'approved' then 'aceptada' else 'rechazada' end,
    responded_at=clock_timestamp(), comment=nullif(btrim(p_comment),'') where id=p.id returning * into p;
  return quote_private.public_result(p);
end $$;

create or replace function public.record_public_quote_view(p_token text, p_visit_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare pub uuid;
begin
  if p_token is null or p_token !~ '^([a-f0-9]{64}|[A-Z0-9][A-Z0-9-]{0,23}-[a-z0-9]{8,12})$' or p_visit_id is null then
    return;
  end if;
  select id into pub from quote_private.publications
    where token_hash=sha256(convert_to(p_token,'UTF8')) and revoked_at is null for share;
  if pub is null then return; end if;
  insert into quote_private.quote_views(publication_id,visit_id) values(pub,p_visit_id)
    on conflict do nothing;
end $$;

create or replace function public.registrar_evento_cotizacion_publica(
  p_token text,
  p_session_id uuid,
  p_evento text,
  p_duracion_segundos integer default null,
  p_dispositivo text default 'unknown',
  p_metadata jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_quote_id integer;
begin
  if p_token is null or p_token !~ '^([a-f0-9]{64}|[A-Z0-9][A-Z0-9-]{0,23}-[a-z0-9]{8,12})$' then return; end if;
  if p_session_id is null then return; end if;
  if p_evento not in ('quote_viewed', 'quote_closed', 'pdf_downloaded', 'whatsapp_clicked', 'approve_clicked', 'approved', 'reject_clicked', 'rejected', 'comment_submitted') then return; end if;
  if p_dispositivo not in ('mobile', 'tablet', 'desktop', 'unknown') then p_dispositivo := 'unknown'; end if;
  if p_duracion_segundos is not null and p_duracion_segundos < 0 then p_duracion_segundos := 0; end if;
  if p_metadata is not null and octet_length(p_metadata::text) > 1024 then p_metadata := '{}'::jsonb; end if;

  select quote_id into v_quote_id from quote_private.publications
    where token_hash=sha256(convert_to(p_token,'UTF8')) and revoked_at is null;

  if v_quote_id is null then return; end if;

  insert into public.cotizacion_eventos(cotizacion_id, session_id, evento, duracion_segundos, dispositivo, metadata)
    values(v_quote_id, p_session_id, p_evento, p_duracion_segundos, p_dispositivo, p_metadata);
exception when others then
  return;
end $$;

create or replace function public.check_quote_admin(p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
begin
  if p_token is null or p_token !~ '^([a-f0-9]{64}|[A-Z0-9][A-Z0-9-]{0,23}-[a-z0-9]{8,12})$' then return false; end if;
  if auth.uid() is null then return false; end if;

  select owner_id into v_owner from quote_private.publications
    where token_hash=sha256(convert_to(p_token,'UTF8')) and revoked_at is null;

  return v_owner = auth.uid();
end $$;

revoke all on function public.get_public_quote(text) from public,anon,authenticated;
revoke all on function public.respond_public_quote(text,integer,text,text) from public,anon,authenticated;
revoke all on function public.record_public_quote_view(text,uuid) from public,anon,authenticated;
revoke all on function public.registrar_evento_cotizacion_publica(text,uuid,text,integer,text,jsonb) from public,anon,authenticated;
revoke all on function public.check_quote_admin(text) from public,anon,authenticated;

grant execute on function public.get_public_quote(text) to anon,authenticated;
grant execute on function public.respond_public_quote(text,integer,text,text) to anon,authenticated;
grant execute on function public.record_public_quote_view(text,uuid) to anon,authenticated;
grant execute on function public.registrar_evento_cotizacion_publica(text,uuid,text,integer,text,jsonb) to anon,authenticated;
grant execute on function public.check_quote_admin(text) to authenticated;

notify pgrst,'reload schema';
commit;
