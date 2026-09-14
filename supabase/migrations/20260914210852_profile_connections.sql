alter table public.profiles
  add column social_links jsonb not null default '[]'::jsonb,
  add column show_linked_accounts boolean not null default false;
alter table public.profiles add constraint profile_social_links_array
  check (jsonb_typeof(social_links)='array' and jsonb_array_length(social_links)<=3);
