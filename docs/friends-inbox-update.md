# Friends and Inbox navigation

## Delivered in this update

- Friends separates accepted friends and pending requests with counts and search by display name or Unique ID.
- Start chat on Friends opens the existing accepted-friend conversation picker. This does not bypass current friendship permissions.
- Incoming requests say Decline; outgoing requests say Cancel request.
- Inbox has All activity and Unread filters, server/channel/direct search, and incremental pages of 20 loaded conversations instead of truncating at 12.
- Requests remain available above the Inbox activity filters. Search changes only the results, retaining input focus. View preferences reset on sign-out.
- No new network requests, database schema, external services, or paid dependencies.

## Verification

Eight new tests exercise filtering, literal searches, deterministic order, more than 12 results, rendered Show more behavior, pagination resets and preservation of the search input. Existing tests must pass before pushing. Browser visual checks remain unverified following the earlier browser tool usage-limit rejection.

## Confirmed unfinished items from the broader plan

- Non-friend direct messages with recipient permission: current database creation still requires accepted friendship. Needs an account preference, authoritative permission checks, and abuse safeguards—not just a visible button.
- Platform-wide indefinite suspension, admin unsuspension, email bans, and spam detection: no suspension implementation was found in the chat API or UI. Server-local bans are separate and already implemented.
- Live drafts inside Relay chat: ordinary indicators exist; raw drafts currently flow only to authorized Connected Apps. Chat draft sharing needs explicit controls and matching server enforcement.
- End-to-end authenticated desktop/mobile checks, real image uploads, and cleanup of server image objects after server closure remain outstanding.

This is a scoped progress record, not a declaration that the full project plan is complete. Drone integration remains excluded.
