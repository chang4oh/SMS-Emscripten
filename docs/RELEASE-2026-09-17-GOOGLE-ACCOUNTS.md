# Google registration and fresh accounts after deletion

## Changes

- New registration uses Google only. Existing email/password login and recovery remain available.
- Google OAuth requests `prompt=select_account` so people can choose an account.
- An Auth INSERT guard rejects non-Google registration using Auth-owned app metadata, never user-editable metadata.
- Account deletion first applies the existing ownership checks and private 30-day retention policy, then soft-deletes the Auth identity through the supported Admin API.
- Returning with Google creates a different user ID; old messages, memberships, friends, and roles are not restored.
- Scheduled maintenance retries identity retirement for pending deletions, including the previous deletion flow. Permanent deletion remains gated by the original 30-day deadline.
- Privacy and deletion confirmation text explain the fresh-account behavior.

## Verification

- 85 automated tests passed, including six new registration/deletion regression tests.
- JavaScript and Edge Function syntax checks passed; both chat-api source variants match.
- Rolled-back database checks confirmed Google profile creation, rejected email registration even with forged user metadata, and service-only retirement RPC permissions. No test account was retained.
- No real account was deleted for testing; a complete Google deletion-and-return browser test remains unperformed.
- Backend deployment: chat-api v38 and relay-account-maintenance v5.

## Branding blocker

Google's verification check reports that the website domain is not verified as owned by the project operator. It also rejected using autonomycodelabs.com as the app name because the website calls the app Relay. The name was restored to Relay. Verify the website's ownership with Google, then resubmit branding verification. This does not replace Supabase's callback hostname; a Supabase custom authentication domain is a paid option and was not enabled.

## Existing security advisories

The advisor still reports the existing pg_net public-schema warning, cron policy warnings, and disabled leaked-password protection. Internal tables intentionally deny direct client access. This release does not change those configurations.
