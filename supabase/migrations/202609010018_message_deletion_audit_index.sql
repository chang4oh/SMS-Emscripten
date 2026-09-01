-- Covers the deletion-audit foreign key so account cleanup does not need to
-- scan the full room timeline as Relay grows.

create index if not exists messages_deleted_by_idx
    on public.messages (deleted_by)
    where deleted_by is not null;
