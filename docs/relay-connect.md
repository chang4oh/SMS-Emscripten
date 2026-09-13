# Relay Connect v2

Relay Connect is Relay's scoped, revocable bridge for an external application.
It is intended for integrations such as RLSMS—not for handing an app direct
Supabase, Relay-account, or database access.

An installation can cover an entire community's visible text channels or a
selected list of one to 25 channels. It can be granted only the permissions its
community host or moderator selects.

## What an integration can and cannot do

With the corresponding permission, an active integration can read:

- its connection status and duration;
- the approved community and channel context;
- paged chat history and a mutation feed for new, edited, or deleted messages;
- current community members;
- short-lived typing state for community members, Relay AI users, and other
  connected apps; and
- unsent draft text only when the host or moderator explicitly grants **Live
  drafts**.

It cannot create, edit, delete, moderate, or send Relay chat messages. It also
cannot read private/hidden channels outside its installation scope.

Relay Connect does not provide an external LLM. If a community already has a
Relay AI user, the API can expose that AI user's existing messages and temporary
typing state as `ai_user`; it does not provision, train, or call a third-party
model.

## Install from Relay

1. Open the community, then open **Room Settings → Connected Apps**.
2. A current community **host** or **moderator** enters an app name and chooses
   either **this channel** or **the whole community**.
3. Select the least permissions the app needs, then choose **Create pairing**.
4. Relay displays a one-time pairing code. Give it to the external app through
   a secure channel. It expires in 10 minutes.
5. Once the app exchanges the code, the installation becomes active. Every
   community member can see active Connected Apps. Only hosts and moderators
   can create or remove them; the external app redeems the code once.

For a whole-community installation, newly available visible text channels are
in scope automatically. A selected-channel installation remains limited to its
approved channel list. The app name is a community-local label chosen by that
host or moderator; it is not a platform verification badge or publisher claim.

## Permissions

| Permission | What it permits |
| --- | --- |
| `status` | Connection state, connection duration, granted scopes, and token expiry. |
| `context` | The approved community and its in-scope visible channels. |
| `history` | Older-to-newer paged history for an approved channel. |
| `messages` | New, edited, and deleted message state after a supplied cursor for an approved channel. |
| `members` | Current community members. |
| `typing` | Short-lived typing events and the app's own typing indicator. |
| `live_drafts` | The current unsent draft in typing events. Requires `typing`. |

The **Member identity** switch controls whether an app receives member display
names and the identity of the installer. Without `members`, message and typing
records still use installation-local pseudonyms so the app can match a typing
start to its stop, but labels are generic (`Member` or `AI user`).

Basic typing indicators remain visible in Relay. A person can separately opt in
to sharing a short unsent draft with their current chat. Connected App delivery
still requires both `typing` and `live_drafts`; chat opt-in does not grant an app
any additional permission. The interface now calls communities **Servers**;
existing API field names and `community` access-mode values remain unchanged.

## Pairing and token storage

The public Relay Connect endpoint is:

~~~text
https://khmrufbesaoffxoruesz.supabase.co/functions/v1/relay-connect
~~~

The external app exchanges the one-time code once:

~~~http
POST /functions/v1/relay-connect
Content-Type: application/json

{
  "action": "pair",
  "pairingCode": "relay-connect-pair_<one-time-code>"
}
~~~

On success (`201 Created`), Relay returns a token once:

~~~json
{
  "token": "relay-connect_<store-this-once>",
  "connection": {
    "connection_id": "rci_<pseudonymous-id>",
    "app_name": "RLSMS",
    "access_mode": "community",
    "scopes": ["status", "context", "history", "messages", "members", "typing"],
    "activated_at": "2026-09-10T00:00:00.000Z",
    "token_expires_at": "2026-12-09T00:00:00.000Z"
  }
}
~~~

Store that opaque `relay-connect_…` token in the external app's operating
system credential store or server-side secret store. Do not put it in source
code, a project file, browser storage, a query string, or logs. Tokens are
valid for up to 90 days unless revoked sooner.

Relay stores SHA-256 digests of pairing codes and tokens, not the raw values.
Relay never gives the app a Relay password, user session, Supabase service-role
key, database password, publishable key, or direct database credential.

## External-app requests

After pairing, make server-to-server `POST` requests with the opaque token:

~~~http
POST /functions/v1/relay-connect
Authorization: Bearer relay-connect_<stored-token>
Content-Type: application/json
~~~

The external integration uses the following actions. `channelId` is the
opaque `rch_…` channel ID returned by `context`, not Relay's internal channel
UUID.

| Action | Required permission | Request fields | Result |
| --- | --- | --- | --- |
| `status` | `status` | `action` | Connection, app, community, installer, duration, activity, scopes, and token expiry. |
| `context` | `context` | `action` | Approved community plus in-scope channel IDs, names, and positions. |
| `history` | `history` | `action`, `channelId`, optional `before` cursor, optional `limit` | Up to 100 older messages, returned in ascending order with `next_before`. |
| `messages` | `messages` | `action`, `channelId`, optional `after` cursor, optional `limit` | Up to 100 new, edited, or deleted message records with `next_after`. |
| `members` | `members` | `action` | Current community members. |
| `events` | `typing` | `action`, optional `afterCursor`, optional `limit` | Incremental temporary typing states with `next_after`. |
| `typing` | `typing` | `action`, `channelId`, boolean `typing`, optional `draft` | Shows the named connected app as typing in Relay and updates app event state. |

For example, fetch the permitted community and channels before reading a
channel:

~~~json
{ "action": "context" }
~~~

Then request message changes after the last stored cursor. Use the returned
`next_after` object unchanged on the next call so messages sharing the same
timestamp are never skipped:

~~~json
{
  "action": "messages",
  "channelId": "rch_<id-from-context>",
  "after": {
    "timestamp": "2026-09-10T00:00:00.000Z",
    "message_id": "rcm_<id-from-previous-next_after>"
  },
  "limit": 50
}
~~~

Messages include an app-scoped author object, message text, timestamps, message
kind, optional reply linkage, optional AI provenance, and `deleted_at` /
`mutation_at` when an existing message changed. The API never returns
Relay's internal message IDs, user UUIDs, email addresses, Unique IDs, or
passwords.

## Typing and live drafts

Use `events` for incoming state. Start from `afterCursor: 0`, save the returned
`next_after`, then poll with that cursor. A 250–1000 ms polling interval is a
reasonable starting point for a responsive integration without treating each
key press as persistent chat data.

An event identifies a `member`, `ai_user`, or `connected_app`, the approved
community/channel, display name, `typing` state, timestamps, and an optional
`draft`. All identities are pseudonymous within that installation:

- `rcc_…` — community
- `rch_…` — channel
- `rcu_…` — member
- `rcai_…` — Relay AI user
- `rci_…` — installation/connected app
- `rcm_…` — message

Typing starts are coalesced to at most four updates per second per actor and
channel. Active typing state expires in roughly two seconds if
there is no refresh, so integrations should send `typing: false` when typing
stops, focus changes, the channel changes, or the app closes. A coalesced
request returns `200` with `emitted: false` and `retry_after_ms: 250` rather
than an error.

To publish an app's own visible indicator:

~~~json
{
  "action": "typing",
  "channelId": "rch_<id-from-context>",
  "typing": true,
  "draft": "Optional current unsent draft"
}
~~~

`draft` is normalized and capped at 240 characters. It is stored only as a
replaceable, short-lived event state—not a per-key history—and is omitted from
events unless the installation was explicitly granted `live_drafts`.

## Privacy, revocation, and errors

Each installation uses its own pseudonym namespace. The same person cannot be
linked across unrelated installations from Relay's identifiers alone. The app
may see display names only within the permissions and community scope its host
or moderator approved.

A host or moderator can remove an installation from **Room Settings → Connected
Apps** at any time. Removing it immediately revokes its token. Relay also
revokes it automatically if the installer leaves, loses the host/moderator
role, is banned, the community is archived/deleted/closed, all selected
channels become unavailable, a pairing expires unredeemed, or its 90-day token
expires.

Expect `401` for an invalid, expired, revoked, out-of-scope, or unauthorized
token; `400` for malformed input; `502` if Relay cannot broadcast an app's
typing state; and `503` when Relay Connect is temporarily unavailable. Treat
revocation as final and require a fresh Relay installation and pairing to
reconnect.

## Relay website management actions

The Relay website uses the same endpoint internally with the signed-in Relay
user's session for `create_installation`, `list_installations`, and
`revoke_installation`. External applications should not call these management
actions or retain a Relay user session. Their supported flow is only `pair` and
the opaque-token actions documented above.

Relay Connect v1's `relay-bridge` typing-only endpoint is legacy. New
integrations should use this v2 endpoint.
