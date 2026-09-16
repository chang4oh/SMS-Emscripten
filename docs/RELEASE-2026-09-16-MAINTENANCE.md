# Relay maintenance controls

## What changed

- Owner and platform administrators can close Relay now or schedule a closure, choose a duration or indefinite closure, and write a public notice.
- Timed closures expire based on database time without a paid scheduler. Reopen now also cancels scheduled closure.
- QA exceptions are granted/revoked by Unique ID. They permit ordinary use during maintenance, not administrative powers or access to other people's private rooms.
- Only platform owner/admin roles bypass the closure automatically. Server ownership does not.
- Changes are audited in private storage. The panel lists the latest 20 changes; actor identity and options are retained server-side.
- Server-side checks protect chat API actions. Restrictive policies also guard direct event/membership reads and new private realtime subscriptions.
- Existing clients check access at heartbeat (once per minute) and on rejected API requests. Blocked clients unsubscribe, disable the chat interface, and check for reopening every 30 seconds. Unchanged checks do not rebuild the screen.
- Plugins and typing broadcasts pause for everyone, including QA, during maintenance because existing broadcast permissions can remain cached. New background AI job attempts also pause. Requests already in progress may finish; maintenance is not cancellation of an already-sent provider request.

## How to use

Open your profile/settings and find **Maintenance**, below platform administration. Add QA exceptions before closing. Choose notice, duration, and optional start time; then select **Close / schedule** and confirm. Use **Reopen now** to end early.

Maintenance is **disabled by default**. Installing this release does not close Relay. QA exceptions persist until removed and apply to later maintenance windows too.

Authentication still runs to identify owner/admin/QA accounts; ordinary users can authenticate but cannot use Relay while closed. Already-downloaded content cannot be recalled. This is an application maintenance gate, not a Supabase Auth shutdown.

## Verification

- Syntax checks for frontend and modified Edge Functions.
- Existing regression suite plus maintenance tests: fail-closed behavior, authenticated actor attribution, member denial, API dispatch gating, paused AI broadcasts, and screen lifecycle.
- Transactional SQL checks in `supabase/tests/platform_maintenance.sql`: owner/admin, ordinary member, QA grant/revoke, actual membership RLS, indefinite mode, scheduling, expiry, RPC privilege restrictions, and audit writes. All test changes roll back.
- Security advisors: new tables intentionally have RLS and no client policies (service-only). Existing unrelated warnings include pg_net placement, cron policies, and leaked-password protection. No broadened anonymous access from the maintenance policies.
- [Supabase advisor guidance](https://supabase.com/docs/guides/database/database-linter) explains the existing warnings.

## Deployment / rollback

Deploy the two timestamped migrations first, then chat-api, relay-bridge, and relay-connect, then the static frontend. Preserve existing function JWT settings: chat-api true, custom-auth bridges false.

For rollback, first reopen Relay using the administrative control while it is available. Restore the prior frontend and functions. Keep the additive database schema; do not drop retained audit records. Never roll back the frontend while leaving maintenance enabled without a working administrative reopening path.

No drone/RLSM source, paid plan, API keys, or platform ownership settings were changed.
