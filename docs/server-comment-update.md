# Server and grouped-comment update

## Changes

- The message ellipsis copies the entire visible group in order. Edit opens every constituent message in one editor, preserving individual IDs, reply references, and reactions.
- Saves validate all parts first. Requests are sequential, not atomic; interrupted saves retain confirmed parts and retry only unfinished parts.
- Consecutive messages group only when their timestamps are no more than 60 seconds apart. Different authors always start another group.
- User-facing Communities labels are now Servers; existing database/API identifiers remain unchanged.
- Hosts/moderators upload server icons in room settings. Profile avatars remain supported; channel image uploads are removed. Existing private channel image objects are not publicly exposed or deleted by this update.
- Archived channel ellipsis opens Restore and Delete controls. Restore preserves history and records moderation activity. Duplicate active names block restoration. Delete retains the existing exact-name confirmation, default-channel protection, and account-retention safeguards.

## Verification and rollout

- 31 focused Node tests passed, plus JavaScript/TypeScript syntax and whitespace checks.
- Live database rollback test passed as service_role: regular member denied restoration, host restoration preserved messages, audit recorded, archived deletion removed only disposable fixture records. All fixture changes rolled back.
- Migration 20260911235439 applied; chat-api version 31 deployed with JWT verification enabled.
- Browser verification was blocked by the session usage limit. Signed-in desktop/mobile UI and actual server image uploads still require end-to-end verification.
- Supabase CLI is unavailable here; migration was tested transactionally using the connected database service and recorded under its returned migration version.
- Existing advisor findings remain: service-only tables intentionally have no end-user RLS policies; pg_net extension placement, cron policies, and disabled leaked-password protection require separate review. No paid feature was enabled.

References for existing advisor findings: [RLS policies](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), [extension placement](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public), [anonymous access policies](https://supabase.com/docs/guides/database/database-advisors?queryGroups=lint&lint=0012_auth_allow_anonymous_sign_ins), [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
