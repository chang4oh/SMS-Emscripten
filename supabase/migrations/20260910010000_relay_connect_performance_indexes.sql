-- Cover the foreign-key lookups introduced by Relay Connect v2 and AI reply
-- provenance. These indexes keep cascade/validation work and relational joins
-- bounded as Connector installations, typing state, and reply links grow.

create index if not exists relay_connect_events_installation_room_idx
    on private.relay_connect_events (installation_id, room_id);

create index if not exists relay_connect_events_room_channel_idx
    on private.relay_connect_events (room_id, channel_id);

create index if not exists relay_connect_installation_channels_installation_room_idx
    on private.relay_connect_installation_channels (installation_id, room_id);

create index if not exists messages_reply_target_same_channel_idx
    on public.messages (room_id, reply_to_message_id, channel_id);
