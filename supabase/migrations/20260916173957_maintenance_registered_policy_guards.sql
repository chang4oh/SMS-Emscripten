do $$
declare tab text;
begin
  foreach tab in array array['profiles','profile_aliases','room_members','rooms','messages','message_events','message_reaction_events','channel_message_events','channel_message_reaction_events'] loop
    execute format('alter policy relay_maintenance_gate on public.%I using ((select coalesce(auth.jwt()->>''is_anonymous'',''true'')) = ''false'' and (select private.relay_maintenance_access())) with check ((select coalesce(auth.jwt()->>''is_anonymous'',''true'')) = ''false'' and (select private.relay_maintenance_access()))', tab);
  end loop;
end $$;
alter policy relay_maintenance_gate on realtime.messages using ((select coalesce(auth.jwt()->>'is_anonymous','true')) = 'false' and (select private.relay_maintenance_access()));
