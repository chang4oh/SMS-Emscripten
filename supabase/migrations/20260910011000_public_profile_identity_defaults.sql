-- Relay profiles have one clear public identity contract: a member's short
-- Unique ID, creation date, and prior display names are visible from their
-- profile. Keeping these defaults in the database protects users who open an
-- older cached client while the new automatic profile editor rolls out.

update public.profiles
   set profile_visibility = 'lookup',
       show_created_at = true,
       show_aliases = true
 where profile_visibility is distinct from 'lookup'
    or show_created_at is distinct from true
    or show_aliases is distinct from true;

alter table public.profiles
    alter column profile_visibility set default 'lookup',
    alter column show_created_at set default true,
    alter column show_aliases set default true;
