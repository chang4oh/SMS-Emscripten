# Relay release freeze and RLSM handoff

Relay is now in stabilization/integration mode. Do not add another redesign or
unrelated feature before testing the Relay-to-RLSM connection. No drone code or
RLSM repository was changed by this release.

## Release scope

- Account-only chat with server/channel history, friend requests, moderation,
  server/profile images, archived-channel restoration/deletion, and grouped
  message copy/edit.
- Non-friend direct messages: recipient opts in under Profile and settings;
  Friends → Message person accepts an exact display name or Unique ID. The
  database checks each new message/edit against the recipient's current choice.
- Platform safety: admin/owner Profile and settings panel supports indefinite
  suspension, unsuspension, and permanent bans of an account's current email.
  Owners and self-moderation are protected. Email bans remain after deletion.
- Automatic checks: eight message attempts in two seconds; mass mentions;
  the same link in four channels within a minute; twenty new conversations in
  ten minutes; or a profile change followed by six link posts within a minute.
  Signals expire after a day. Stored links are SHA-256 fingerprints, not URLs.
  Grouped edits do not count as rapid sending. These heuristics are not proof of
  account hijacking and can produce false positives; admins must review reasons.
- Chat draft sharing is an explicit per-chat, in-memory sender opt-in. It shares
  up to 240 characters at a nominal maximum of four updates/second, not a durable
  per-key history. Network latency is not guaranteed. Stop/expiry clears previews.
- Retired channel images and deleted-server icons are eligible for cleanup after
  30 days. Maintenance removes at most 100 eligible images per run and retries
  failures. Account purge proceeds before unrelated image cleanup.

## RLSM connection steps

1. In Relay, open the intended server and channel, then Room settings → Connected
   Apps. Create a pairing named RLSM, scoped to that channel initially.
2. Grant status/context/history/messages/members/typing. Add Live drafts only if
   RLSM needs unsent text. Members see a connected-app marker.
3. RLSM exchanges the one-time code with the Relay Connect `pair` action and stores
   its returned token in an OS credential store, never source code or logs.
4. Fetch `status`, then `context`. Use the returned opaque channel ID for history
   and message requests. User identity is stable within this installation, not a
   raw email, database UUID, or cross-installation identifier.
5. Render member names, message text, sender identity, server/channel context,
   connection duration, AI-authored messages and reply linkage. Treat `events`
   typing/draft data as expiring state, not committed messages.
6. Poll the selected channel only. Begin around one second; use 250–1000 ms for
   active typing only, backing off while idle/hidden or on errors. Preserve returned
   cursors exactly, deduplicate by opaque message ID, and apply edits/deletions.
7. On 401, stop and request a fresh pairing. Test revoke, expiry, installer role
   loss, server closure, channel archive, and reconnect before production use.

Protocol request/response details are in [relay-connect.md](relay-connect.md).
Relay Connect is a pull API, not a push subscription or a message-writing API.
It does not require RLSM to receive any Supabase keys or Relay sign-in credentials.

## Verification and limits

Published backend: migration `20260913005927_relay_release_safety_and_dm_permissions`,
chat-api version 32, relay-bridge version 4, and relay-account-maintenance version 3.
All 43 Node tests passed, syntax checks passed, and the database rollback fixture
passed against the installed migration. Migration deployment used the connected
Supabase tool because the local Supabase CLI is unavailable.

Automated Node checks and disposable rollback database tests cover the changes.
The rollback fixture creates only synthetic identities and removes all fixture
changes through ROLLBACK. Browser verification is blocked by the session usage
limit: signed-in desktop/mobile flows, actual uploads, and a real RLSM roundtrip
are **not certified**. These are the release acceptance gate, not a new feature
backlog. No production account was suspended as a test.

New HTTP requests and typing/app claims enforce suspension. Already-authorized
Realtime connections may retain cached authorization until refresh/expiry;
this release does not promise instantaneous removal of data already delivered.
Supabase/Vercel free tiers have usage ceilings; continuous fast polling can use
them up. No paid service or external LLM was enabled. AI users remain the existing
rule-based helper, not an external generative model.

Existing security advisor findings (pg_net placement, cron policy roles and
disabled leaked-password protection) need separate operational review. Service-only
tables intentionally have RLS without end-user policies. This release does not
claim a complete independent security audit.

Advisor references: [extension placement](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public),
[anonymous-role policies](https://supabase.com/docs/guides/database/database-advisors?queryGroups=lint&lint=0012_auth_allow_anonymous_sign_ins),
and [leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
