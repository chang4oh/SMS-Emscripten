-- Cover the channel-aware composite foreign keys introduced in Community
-- Channels v1.  These indexes are deliberately separate from the timeline
-- indexes: foreign-key checks need the referenced key columns in their exact
-- order when a message, channel, or room is retained/cleaned up.

create index if not exists ai_reply_jobs_room_trigger_channel_idx
    on public.ai_reply_jobs (room_id, trigger_message_id, channel_id);

create index if not exists message_events_room_id_id_channel_id_idx
    on public.message_events (room_id, id, channel_id);

create index if not exists message_reaction_events_room_message_channel_idx
    on public.message_reaction_events (room_id, message_id, channel_id);
