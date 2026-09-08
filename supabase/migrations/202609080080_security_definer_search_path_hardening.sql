-- Security-definer runtime lookup hardening
--
-- These service-role-only procedures already schema-qualify application
-- objects. Put pg_catalog ahead of pg_temp as well, so built-in type names
-- and casts cannot be shadowed by a temporary schema in an administrative
-- SQL session.

alter function public.archive_room_channel(uuid, uuid, uuid)
    set search_path to pg_catalog, pg_temp;

alter function public.complete_ai_reply_job(uuid, uuid, text)
    set search_path to pg_catalog, pg_temp;
