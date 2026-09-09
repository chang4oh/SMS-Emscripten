# Relay Connect: external app typing bridge

Relay Connect lets a signed-in Relay member pair another app with one visible
community channel. Version 1 is deliberately narrow:

- The paired app can publish the owner’s short-lived typing indicator only.
- It cannot read Relay messages, receive other users’ typing, create rooms, or
  send chat messages.
- The connected app is always shown in the Relay profile and can be paused or
  revoked immediately.
- This repository’s RLSMS/drone sources are intentionally not changed by this
  feature.

## Pairing flow

1. In Relay, open **Profile and settings → Connected apps**.
2. Select a community and a visible channel, name the app, and select whether
   its live typing is enabled.
3. Relay displays a one-time code for ten minutes. Relay stores only its
   SHA-256 digest.
4. The external app exchanges that code once. Relay returns a durable opaque
   app token only in that response; Relay’s browser never stores it.

~~~http
POST https://khmrufbesaoffxoruesz.supabase.co/functions/v1/relay-bridge
Content-Type: application/json

{
  "action": "pair",
  "pairingCode": "relay-pair_<one-time-code>"
}
~~~

Successful response:

~~~json
{
  "token": "relay-app_<store-this-once>",
  "connection": {
    "id": "<connection-id>",
    "room_id": "<selected-room-id>",
    "channel_id": "<selected-channel-id>",
    "app_name": "RLSMS",
    "typing_enabled": true
  }
}
~~~

The external app must keep the token in its operating-system credential store.
Never put it in source code, a project file, a shared config file, a browser
query string, or an app log.

## Publishing live typing

~~~http
POST https://khmrufbesaoffxoruesz.supabase.co/functions/v1/relay-bridge
Authorization: Bearer relay-app_<stored-token>
Content-Type: application/json

{
  "action": "typing",
  "typing": true,
  "preview": "The current unsent draft"
}
~~~

Send typing true immediately when typing starts, then coalesce updates to at
most one request every 250 ms. Send one typing false when typing stops, the
app loses focus, the channel changes, or the app closes.

- Preview is optional, normalized, and limited to 240 characters.
- Relay does not save previews or per-key history.
- A throttled update returns 202 with an emitted false and retry-after 250 ms
  result; it is not an error.
- A missing, revoked, paused, expired, or out-of-scope token returns 401.
- Relay rechecks the owner’s membership, bans, room closure, and channel
  availability on every accepted publish.

Relay sends the accepted update through the existing private Realtime typing
topic. Members see the normal Relay indicator, labeled with the paired app’s
name, and it expires automatically after about 1.8 seconds if the app
disconnects.

## Revocation and privacy

The Relay account holder can disable live typing or revoke the app in Profile.
Leaving the selected room, being banned, archiving the channel, or closing the
room revokes the connection automatically. Revocation invalidates associated
tokens without waiting for their next scheduled refresh.

No Supabase service-role key, database password, or elevated project credential
belongs in the external app. The only external credential is its single scoped
relay-app token.
