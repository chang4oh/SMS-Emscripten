-- A short public profile description is intentionally kept on the existing
-- profile record: the chat API is the only application writer and exposes it
-- through the member profile view.
alter table public.profiles
  add column if not exists profile_description text not null default '';

alter table public.profiles
  drop constraint if exists profiles_profile_description_length;

alter table public.profiles
  add constraint profiles_profile_description_length
  check (char_length(profile_description) <= 320);
