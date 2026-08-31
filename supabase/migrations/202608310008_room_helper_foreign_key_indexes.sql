-- Cover the new foreign keys so cascade checks and moderator/history lookups
-- stay indexed as room-helper traffic grows.

create index if not exists ai_reply_jobs_ai_user_id_idx
    on public.ai_reply_jobs (ai_user_id);

create index if not exists ai_reply_jobs_requested_by_idx
    on public.ai_reply_jobs (requested_by)
    where requested_by is not null;

create index if not exists ai_reply_jobs_reply_message_id_idx
    on public.ai_reply_jobs (reply_message_id)
    where reply_message_id is not null;

create index if not exists room_bans_revoked_by_idx
    on public.room_bans (revoked_by)
    where revoked_by is not null;
