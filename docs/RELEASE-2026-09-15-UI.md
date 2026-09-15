# Compact navigation and mentions

- Restore Friends, Inbox and Join immediately below Search; remove duplicate Home shortcuts and Start chat. Existing friends retain Message actions.
- Use compact, less decorative controls while preserving larger touch targets and the established layout.
- Give search friend-style result rows and identify room settings by room name.
- Replace initial conversation/profile/member loading sentences with an accessible quiet indicator. Background history refresh does not obscure existing messages; failures retain Retry.
- Match profile card colors to Relay and keep profile status indicators inside the avatar bounds.
- Show AI Members, handles and active/paused state in Room Details. The existing membership-protected read endpoint is used; management permissions are unchanged.
- Add composer mention suggestions: enabled AI first, then registered room members. Filter by name/AI handle, select with arrows and Enter or Tab, dismiss with Escape, or select by pointer. Selection inserts text and does not send a message.

Verification: JavaScript syntax and diff checks pass; all 70 Node tests pass. Live browser verification follows the Git-triggered production deployment. No database or AI budget changes.
