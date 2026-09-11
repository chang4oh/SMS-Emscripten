# Image upload and channel deletion rollout

Live access recovered on September 11. The channel-deletion migration was applied and tested with disposable rows in a fully rolled-back transaction. The frontend must follow the updated chat API and account-maintenance deployments.

## Implementation

- Private `relay-images` bucket is created on first authorized upload, restricted to WebP and 100 KB per object.
- Browser accepts PNG/JPEG/WebP up to 5 MB, center-crops to a 256px square, and converts to WebP.
- Profile writes always target the authenticated account. Profile reads follow existing registered-profile lookup behavior and exclude accounts pending deletion.
- Channel writes require host/mod permissions; reads require membership and no room ban.
- Signed image URLs last 60 seconds; client request cache lasts 50 seconds. Previously loaded images may remain in the browser until rerender; this is not remote erasure of downloaded data.
- Profile avatar storage is removed during the existing 30-day account purge. Cleanup failure postpones Auth deletion.
- Member actions are in ellipsis menus. Relay icon URL is versioned to avoid the previously cached missing asset.

## Verification and remaining checks

1. Completed: no preexisting buckets or Storage object policies grant public access. New bucket creation is private.
2. Deploy `chat-api` and `relay-account-maintenance` together before pushing the frontend.
3. Test upload, replacement and removal with an authorized test account, plus forbidden profile/channel writes and nonmember reads.
4. Test avatar cleanup and signed URL expiry; verify WebP rendering on desktop and phone.
5. Confirm the Relay SVG is served and displayed on the custom domain.
6. Review repeated-upload abuse limits and room/channel image cleanup on room closure before treating storage lifecycle as complete.

Channel deletion is installed by `20260911181258_channel_deletion.sql`. The CLI was unavailable, so the connected migration tool was used and the local filename matches its recorded version. The rollback test ran as service_role and verified default-channel protection, exact-name confirmation, channel/message cleanup, audit creation, and deferred foreign-key constraints. Unit tests cover permission denial and transaction failures. Retention-hold concurrency, AI/app cleanup with populated fixtures, and real browser image upload remain outstanding. A channel image cleanup failure is reported separately; no automatic orphan-image retry job exists yet.

Existing security-advisor warnings remain for pg_net placement, cron policy roles, and disabled leaked-password protection. These were not introduced by this migration. Service-only tables intentionally have RLS without end-user policies.
