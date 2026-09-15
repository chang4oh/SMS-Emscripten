# Conversation loading and render stability

## Summary

Saved history now loads independently of Realtime and optional member/channel metadata. Previously, message and typing subscription handshakes ran before the history request; each could wait up to 12 seconds. A failed message subscription also incorrectly marked saved history as unavailable.

## Changes

- Fetch and display the first history page while subscriptions and metadata load separately.
- Catch up after subscription readiness, paging back to the initial snapshot when necessary. Replay buffered live message and reaction events after snapshots so newer edits/deletes are not overwritten.
- Guard delayed responses and callbacks against navigation to another conversation. Keep typing subscription readiness separate from message readiness, and prevent superseded connection setup from replacing a newer subscription.
- Preserve loaded image elements through sidebar and conversation redraws. Refresh signed URLs without first replacing avatars with initials.
- Reuse unchanged message groups, including their existing menus. Rebuild groups when content, reply context, permissions or archive state change.
- Skip unchanged sidebar-list rebuilds and retain confirmed presence states when a presence lookup temporarily fails. Browser offline detection still takes precedence.

## Verification

- JavaScript syntax checks pass for relay-app.js and cloud.js.
- All 64 Node tests pass, including nine new regression tests for loading order, subscription failure isolation, catch-up event ordering, stale navigation, actual history failure, message-node reuse, changed-group invalidation, image reuse and presence failures.
- No database migrations, authorization changes, AI model/budget changes, or layout changes.
- Test results above are automated checks; production browser verification is performed after the Git-triggered deployment.

## Scope

This removes avoidable browser-side waits and redraws. It does not guarantee a particular network latency, add guaranteed delivery during a prolonged Realtime outage, or change Supabase service limits. Actual history request failures still offer Retry.
