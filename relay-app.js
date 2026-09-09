(() => {
    const PASSWORD_MAX_UTF8_BYTES = 72;
    const COLOR_VALUES = {
        sky: '#62b8ff', violet: '#ae88ff', rose: '#fb87a5', amber: '#f3c665',
        mint: '#51d9b5', coral: '#ff987b', slate: '#aeb7ca', indigo: '#8588ff'
    };
    const REACTION_OPTIONS = ['👍', '❤️', '😂', '🎉', '👀'];
    // The API returns a bounded 200-message page. Advance one page at a time so
    // joining a room never turns into one unbounded request loop or a burst of
    // concurrent history requests.
    const HISTORY_AUTOLOAD_DELAY_MS = 160;

    const byId = (id) => document.getElementById(id);
    const dom = {
        auth: byId('relay-auth'), app: byId('relay-app'), rail: document.querySelector('.relay-rail'), sidebar: document.querySelector('.relay-sidebar'), main: document.querySelector('.relay-main'), bottomNav: document.querySelector('.relay-bottom-nav'), authTitle: byId('auth-title'), authCopy: byId('auth-copy'), authAlert: byId('auth-alert'),
        authSignInForm: byId('auth-sign-in-form'), authSignUpForm: byId('auth-sign-up-form'), authRecoveryForm: byId('auth-recovery-form'), authNewPasswordForm: byId('auth-new-password-form'),
        signInEmail: byId('auth-sign-in-email'), signInPassword: byId('auth-sign-in-password'), signUpEmail: byId('auth-sign-up-email'), signUpDisplayName: byId('auth-sign-up-display-name'), signUpPassword: byId('auth-sign-up-password'), signUpPasswordConfirm: byId('auth-sign-up-password-confirm'), recoveryEmail: byId('auth-recovery-email'), newPassword: byId('auth-new-password'), newPasswordConfirm: byId('auth-new-password-confirm'),
        forgotPassword: byId('auth-forgot-password'), showSignUp: byId('auth-show-sign-up'), showSignIn: byId('auth-show-sign-in'), backToSignIn: byId('auth-back-to-sign-in'), googleSignIn: byId('auth-google-sign-in'), googleSignUp: byId('auth-google-sign-up'),
        roomList: byId('room-list'), directList: byId('direct-list'), emptyRoomList: byId('empty-room-list'), emptyDirectList: byId('empty-direct-list'),
        profileName: byId('profile-name'), profileUniqueId: byId('profile-unique-id'), profileAvatar: byId('profile-avatar'), railProfileInitials: byId('rail-profile-initials'),
        railButtons: [byId('nav-home'), byId('nav-inbox'), byId('nav-discover')], sidebarPageButtons: [byId('sidebar-home'), byId('sidebar-friends'), byId('sidebar-inbox'), byId('sidebar-discover')],
        inboxBadge: byId('inbox-badge'), friendRequestBadge: byId('friend-request-badge'), adminMetricsButton: byId('admin-metrics-button'),
        relayHeader: byId('relay-header'), headerMark: byId('header-mark'), headerKicker: byId('header-kicker'), headerTitle: byId('header-title'), headerPeopleButton: byId('header-people-button'), headerSettingsButton: byId('header-settings-button'), headerSearchButton: byId('header-search-button'), headerGuideButton: byId('header-guide-button'),
        status: byId('relay-status'), announcer: byId('relay-announcer'), view: byId('relay-view'), people: byId('relay-people'), peopleRoomName: byId('people-room-name'), peopleContent: byId('people-content'), peopleDrawerScrim: byId('people-drawer-scrim'), mobileDrawerScrim: byId('mobile-drawer-scrim'), mobileRooms: byId('mobile-rooms'), mobileNavButtons: [byId('mobile-home'), byId('mobile-rooms'), byId('mobile-friends'), byId('mobile-create'), byId('mobile-inbox'), byId('mobile-profile')],
        roomDialog: byId('room-dialog'), roomForm: byId('room-form'), roomDialogTitle: byId('room-dialog-title'), roomDialogKicker: byId('room-dialog-kicker'), roomDialogMode: byId('room-dialog-mode'), roomCreateFields: byId('room-create-fields'), roomJoinFields: byId('room-join-fields'), roomNameInput: byId('room-name-input'), roomAccessInput: byId('room-access-input'), roomPasswordWrap: byId('room-password-wrap'), roomPasswordInput: byId('room-password-input'), roomColorsInput: byId('room-colors-input'), roomAssistantInput: byId('room-assistant-input'), roomAiUserInput: byId('room-ai-user-input'), joinRoomNameInput: byId('join-room-name-input'), joinRoomPasswordInput: byId('join-room-password-input'), roomDialogError: byId('room-dialog-error'), submitRoomDialog: byId('submit-room-dialog'),
        profileDialog: byId('profile-dialog'), profileForm: byId('profile-form'), profileDialogAvatar: byId('profile-dialog-avatar'), profileDialogCurrentName: byId('profile-dialog-current-name'), profileDialogCurrentId: byId('profile-dialog-current-id'), profileDisplayName: byId('profile-display-name-input'), profileColor: byId('profile-color-input'), profileShowCreated: byId('profile-show-created-input'), profileShowAliases: byId('profile-show-aliases-input'), profileVisibility: byId('profile-visibility-input'), profileError: byId('profile-dialog-error'), appConnectionPanel: byId('app-connection-panel'), appConnectionName: byId('app-connection-name'), appConnectionRoom: byId('app-connection-room'), appConnectionChannel: byId('app-connection-channel'), appConnectionTyping: byId('app-connection-typing'), appConnectionCreate: byId('app-connection-create'), appConnectionList: byId('app-connection-list'), appPairingDialog: byId('app-pairing-dialog'), appPairingCode: byId('app-pairing-code'), appPairingError: byId('app-pairing-error'), platformAdminPanel: byId('platform-admin-panel'), platformAdminList: byId('platform-admin-list'), platformAdminAssign: byId('platform-admin-assign'), platformAdminUniqueId: byId('platform-admin-unique-id'),
        profileViewDialog: byId('profile-view-dialog'), profileViewContent: byId('profile-view-content'), profileViewError: byId('profile-view-error'),
        directDialog: byId('direct-dialog'), directSearch: byId('direct-search-input'), directPickerList: byId('direct-picker-list'),
        channelDialog: byId('channel-dialog'), channelForm: byId('channel-form'), channelDialogKicker: byId('channel-dialog-kicker'), channelDialogTitle: byId('channel-dialog-title'), channelDialogMode: byId('channel-dialog-mode'), channelNameFields: byId('channel-name-fields'), channelNameInput: byId('channel-name-input'), channelArchiveFields: byId('channel-archive-fields'), channelDialogError: byId('channel-dialog-error'), channelArchiveAction: byId('channel-archive-action'), submitChannelDialog: byId('submit-channel-dialog'),
        editMessageDialog: byId('edit-message-dialog'), editMessageForm: byId('edit-message-form'), editMessageBody: byId('edit-message-body'), editMessageError: byId('edit-message-error'), saveEditMessage: byId('save-edit-message-dialog'),
        reactionDialog: byId('reaction-dialog'), reactionOptions: byId('reaction-options'), reactionError: byId('reaction-error'),
        commandDialog: byId('command-dialog'), commandInput: byId('command-input'), commandResults: byId('command-results'),
        settingsDialog: byId('settings-dialog'), settingsForm: byId('settings-form'), settingsPermissionNote: byId('settings-permission-note'), settingsRoomName: byId('settings-room-name'), settingsRoomAccess: byId('settings-room-access'), settingsPasswordWrap: byId('settings-password-wrap'), settingsRoomPassword: byId('settings-room-password'), settingsRoomColors: byId('settings-room-colors'), settingsRoomAssistant: byId('settings-room-assistant'), settingsRoomAiUser: byId('settings-room-ai-user'), settingsTypingPreview: byId('settings-typing-preview'), settingsError: byId('settings-dialog-error'), saveSettings: byId('save-settings-dialog'), aiUserManagement: byId('ai-user-management'), aiUserList: byId('ai-user-list'), aiUserDisplayName: byId('ai-user-display-name'), aiUserHandle: byId('ai-user-handle'), addAiUser: byId('add-ai-user'), roomSafetyManagement: byId('room-safety-management'), roomBanList: byId('room-ban-list'), roomActivityManagement: byId('room-activity-management'), roomActivityList: byId('room-activity-list'), leaveRoomPanel: byId('leave-room-panel'), hostDeleteRoomPanel: byId('host-delete-room-panel'), platformCloseRoomPanel: byId('platform-close-room-panel'), platformCloseReason: byId('platform-close-reason'),
        metricsDialog: byId('metrics-dialog'), metricsGrid: byId('metrics-grid'), guideDialog: byId('guide-dialog'), guideContent: byId('guide-content')
    };

    const state = {
        module: null,
        engine: null,
        store: null,
        cloud: null,
        auth: { userId: null, email: null, isPasswordRecovery: false },
        profile: null,
        rooms: [],
        messagesByRoom: new Map(),
        cursorsByRoom: new Map(),
        activeRoomId: null,
        activeChannelId: null,
        route: 'home',
        friends: [],
        inboxByChannel: new Map(),
        inboxLoadToken: 0,
        publicRooms: [],
        serviceStatus: null,
        siteRole: null,
        isSiteAdmin: false,
        appConnections: [],
        appConnectionLoadToken: 0,
        members: [],
        peopleRoomId: null,
        authMode: 'sign-in',
        reconcilePromise: Promise.resolve(),
        roomLoadToken: 0,
        commandItems: [],
        commandIndex: 0,
        heartbeatTimer: null,
        aiUsersByRoom: new Map(),
        bansByRoom: new Map(),
        memberDirectoryByRoom: new Map(),
        typingByRoom: new Map(),
        typingSendTimers: new Map(),
        typingStopTimers: new Map(),
        typingLastSentAt: new Map(),
        channelReadTimers: new Map(),
        draftsByRoom: new Map(),
        moderationByRoom: new Map(),
        editingMessage: null,
        reactingMessage: null,
        peopleReturnFocus: null,
        mobileDrawerReturnFocus: null,
        mobileDrawerOpen: false,
        channelDialog: null
    };

    function element(tag, options = {}, children = []) {
        const node = document.createElement(tag);
        for (const [name, value] of Object.entries(options)) {
            if (value === undefined || value === null) continue;
            if (name === 'className') node.className = value;
            else if (name === 'text') node.textContent = value;
            else if (name === 'type') node.type = value;
            else if (name === 'title') node.title = value;
            else if (name === 'disabled') node.disabled = Boolean(value);
            else if (name === 'hidden') node.hidden = Boolean(value);
            else if (name === 'value') node.value = value;
            else if (name === 'placeholder') node.placeholder = value;
            else if (name === 'ariaLabel') node.setAttribute('aria-label', value);
            else if (name === 'dataset') Object.assign(node.dataset, value);
            else if (name === 'onClick') node.addEventListener('click', value);
            else if (name === 'onInput') node.addEventListener('input', value);
            else node.setAttribute(name, value);
        }
        for (const child of Array.isArray(children) ? children : [children]) {
            if (child === undefined || child === null) continue;
            node.append(child.nodeType ? child : document.createTextNode(String(child)));
        }
        return node;
    }

    function button(label, className, onClick, options = {}) {
        return element('button', { type: 'button', className, text: label, onClick, ...options });
    }

    function initials(value) {
        const words = String(value ?? '').trim().split(/\s+/).filter(Boolean);
        return (words.slice(0, 2).map((word) => word[0]).join('') || '?').toLocaleUpperCase();
    }

    function normalizeText(value) {
        return String(value ?? '').trim().replace(/\s+/g, ' ');
    }

    function formatDate(value, options = { dateStyle: 'medium', timeStyle: 'short' }) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return 'Unknown time';
        return new Intl.DateTimeFormat(undefined, options).format(date);
    }

    function passwordError(password) {
        const bytes = new TextEncoder().encode(password).length;
        if (password.length < 8 || bytes > PASSWORD_MAX_UTF8_BYTES) {
            return 'Use 8 or more characters and no more than 72 UTF-8 bytes for a password.';
        }
        return '';
    }

    function errorMessage(error) {
        const message = error instanceof Error ? error.message : String(error ?? 'Something went wrong.');
        return /database error saving new user/i.test(message)
            ? 'That display name may already be in use. Try another name or leave it blank.'
            : message;
    }

    function cloudConfigured() {
        return Boolean(window.ChatCloudConfig?.enabled && window.CloudChatAdapter && window.SessionChatStore);
    }

    function setStatus(message = '', isError = false) {
        dom.status.textContent = message;
        dom.status.classList.toggle('is-error', Boolean(isError));
    }

    function announce(message = '') {
        if (!message) return;
        dom.announcer.textContent = '';
        window.setTimeout(() => { dom.announcer.textContent = message; }, 0);
    }

    function setAuthAlert(message = '') {
        dom.authAlert.textContent = message;
    }

    function clearAppState() {
        state.profile = null;
        state.rooms = [];
        state.messagesByRoom.clear();
        for (const history of state.cursorsByRoom.values()) {
            if (history?.autoTimer) window.clearTimeout(history.autoTimer);
        }
        state.cursorsByRoom.clear();
        state.activeRoomId = null;
        state.activeChannelId = null;
        state.friends = [];
        state.inboxByChannel.clear();
        state.inboxLoadToken += 1;
        state.publicRooms = [];
        state.serviceStatus = null;
        state.siteRole = null;
        state.isSiteAdmin = false;
        state.appConnections = [];
        state.appConnectionLoadToken += 1;
        state.members = [];
        state.peopleRoomId = null;
        state.aiUsersByRoom.clear();
        state.bansByRoom.clear();
        state.memberDirectoryByRoom.clear();
        state.typingByRoom.clear();
        for (const timer of state.typingSendTimers.values()) window.clearTimeout(timer);
        for (const timer of state.typingStopTimers.values()) window.clearTimeout(timer);
        state.typingSendTimers.clear();
        state.typingStopTimers.clear();
        state.typingLastSentAt.clear();
        for (const timer of state.channelReadTimers.values()) window.clearTimeout(timer);
        state.channelReadTimers.clear();
        state.draftsByRoom.clear();
        state.moderationByRoom.clear();
        state.editingMessage = null;
        state.reactingMessage = null;
        state.peopleReturnFocus = null;
        state.mobileDrawerReturnFocus = null;
        state.mobileDrawerOpen = false;
        state.channelDialog = null;
        dom.app.classList.remove('people-open', 'mobile-drawer-open');
        dom.people.hidden = true;
        dom.peopleDrawerScrim.hidden = true;
        dom.mobileDrawerScrim.hidden = true;
        setDrawerAccessibility();
        for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    }

    function showAuth(mode = 'sign-in', message = '') {
        state.authMode = mode;
        dom.auth.hidden = false;
        dom.app.hidden = true;
        dom.authSignInForm.hidden = mode !== 'sign-in';
        dom.authSignUpForm.hidden = mode !== 'sign-up';
        dom.authRecoveryForm.hidden = mode !== 'recovery';
        dom.authNewPasswordForm.hidden = mode !== 'new-password';
        const copy = {
            'sign-in': ['Welcome to Relay', 'Sign in to continue to your rooms and messages.'],
            'sign-up': ['Create your Relay account', 'An account keeps your rooms, messages, and friends connected across devices.'],
            recovery: ['Reset your password', 'We will send a secure recovery link if an account exists for the address.'],
            'new-password': ['Choose a new password', 'Finish account recovery before returning to Relay.']
        }[mode] ?? ['Welcome to Relay', 'Sign in to continue.'];
        dom.authTitle.textContent = copy[0];
        dom.authCopy.textContent = copy[1];
        setAuthAlert(message);
        const target = mode === 'sign-up' ? dom.signUpEmail
            : mode === 'recovery' ? dom.recoveryEmail
                : mode === 'new-password' ? dom.newPassword
                    : dom.signInEmail;
        window.setTimeout(() => target?.focus(), 0);
    }

    function showApp() {
        dom.auth.hidden = true;
        dom.app.hidden = false;
    }

    function activeRoom() {
        return state.rooms.find((room) => room.id === state.activeRoomId) ?? null;
    }

    function roomChannels(room) {
        return Array.isArray(room?.channels) ? room.channels.slice().sort((left, right) => (
            Number(left?.position ?? 0) - Number(right?.position ?? 0)
            || String(left?.name ?? '').localeCompare(String(right?.name ?? ''))
            || String(left?.id ?? '').localeCompare(String(right?.id ?? ''))
        )) : [];
    }

    function defaultChannelFor(room) {
        const channels = roomChannels(room);
        return channels.find((channel) => channel.isDefault) ?? channels[0] ?? null;
    }

    function channelForRoom(room, channelId = state.activeChannelId) {
        const channels = roomChannels(room);
        if (channelId) {
            const requested = channels.find((channel) => channel.id === channelId);
            if (requested) return requested;
        }
        return defaultChannelFor(room);
    }

    // A room is the permission boundary; a channel is the conversation
    // boundary. A stable composite key prevents drafts, cursors, and cached
    // messages from leaking across sibling channels.
    function conversationKey(roomId, channelId = null) {
        return String(roomId ?? '') + '\u0000' + String(channelId ?? '__default__');
    }

    function activeChannel(room = activeRoom()) {
        return channelForRoom(room, state.activeChannelId);
    }

    function roomCapabilities(room) {
        return room?.capabilities ?? {};
    }

    function isPhoneLayout() {
        return window.matchMedia('(max-width: 760px)').matches;
    }

    function setDrawerAccessibility() {
        const mobileOpen = state.mobileDrawerOpen;
        const peopleOpen = !dom.people.hidden;
        const setInert = (node, inert) => {
            if (!(node instanceof HTMLElement)) return;
            node.inert = inert;
            node.toggleAttribute('aria-hidden', inert);
        };
        setInert(dom.rail, mobileOpen || peopleOpen);
        setInert(dom.main, mobileOpen || peopleOpen);
        setInert(dom.bottomNav, mobileOpen || peopleOpen);
        setInert(dom.sidebar, peopleOpen);
        if (mobileOpen) {
            dom.sidebar.setAttribute('role', 'dialog');
            dom.sidebar.setAttribute('aria-modal', 'true');
        } else {
            dom.sidebar.removeAttribute('role');
            dom.sidebar.removeAttribute('aria-modal');
        }
    }

    function trapFocus(event, container) {
        if (event.key !== 'Tab' || !(container instanceof HTMLElement)) return;
        const focusable = Array.from(container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
            .filter((node) => node instanceof HTMLElement && node.getClientRects().length > 0);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable.at(-1);
        if (!container.contains(document.activeElement)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    function setMobileDrawer(open, opener = null) {
        const next = Boolean(open) && isPhoneLayout();
        if (next && !state.mobileDrawerOpen) {
            state.mobileDrawerReturnFocus = opener instanceof HTMLElement ? opener : document.activeElement;
        }
        state.mobileDrawerOpen = next;
        dom.app.classList.toggle('mobile-drawer-open', next);
        dom.mobileDrawerScrim.hidden = !next;
        dom.mobileRooms.setAttribute('aria-expanded', String(next));
        setDrawerAccessibility();
        if (next) {
            window.setTimeout(() => byId('command-button')?.focus(), 0);
            return;
        }
        const returnFocus = state.mobileDrawerReturnFocus;
        state.mobileDrawerReturnFocus = null;
        if (returnFocus instanceof HTMLElement && returnFocus.isConnected) {
            const fallback = isPhoneLayout() ? returnFocus : byId('command-button');
            if (fallback instanceof HTMLElement && fallback.getClientRects().length) {
                window.setTimeout(() => fallback.focus(), 0);
            }
        }
    }

    function mapProfile(remote) {
        return {
            id: state.auth.userId,
            uniqueId: remote?.unique_id ?? 'Preparing…',
            displayName: remote?.display_name ?? 'Relay member',
            messageColor: remote?.message_color_key ?? 'sky',
            profileVisibility: remote?.profile_visibility ?? 'lookup',
            showCreatedAt: Boolean(remote?.show_created_at),
            showAliases: Boolean(remote?.show_aliases),
            createdAt: remote?.created_at ?? null,
            registeredAt: remote?.registered_at ?? null
        };
    }

    function mapChannel(remote, roomId, roomKind) {
        if (!remote?.id || typeof remote.id !== 'string') return null;
        const defaultName = roomKind === 'direct' ? 'direct' : 'general';
        return {
            id: remote.id,
            roomId,
            name: normalizeText(remote.name) || defaultName,
            position: Math.max(0, Number(remote.position) || 0),
            isDefault: Boolean(remote.is_default),
            isHidden: Boolean(remote.is_hidden),
            archived: Boolean(remote.archived || remote.archived_at),
            createdAt: remote.created_at ?? null,
            updatedAt: remote.updated_at ?? null
        };
    }

    function mapRoom(remote) {
        const kind = remote.room_kind === 'direct' ? 'direct' : 'community';
        const directPeer = remote.direct_peer ?? null;
        const channels = (Array.isArray(remote?.channels) ? remote.channels : [])
            .map((channel) => mapChannel(channel, remote.id, kind))
            .filter(Boolean);
        return {
            id: remote.id,
            remoteId: remote.id,
            name: kind === 'direct' ? (directPeer?.display_name ?? 'Direct message') : remote.name,
            internalName: remote.name,
            kind,
            directPeer: directPeer ? {
                displayName: directPeer.display_name ?? 'Relay member',
                uniqueId: directPeer.unique_id ?? null
            } : null,
            accessMode: remote.access_mode === 'public' ? 'public' : 'private',
            assistantEnabled: Boolean(remote.assistant_enabled),
            aiUserEnabled: Boolean(remote.ai_user_enabled),
            allowAuthorColors: Boolean(remote.allow_author_colors),
            typingPreviewEnabled: Boolean(remote.typing_preview_enabled),
            memberRole: remote.member_role ?? 'member',
            capabilities: remote.capabilities ?? {},
            channels,
            updatedAt: remote.updated_at ?? remote.created_at ?? new Date().toISOString(),
            lastMessageAt: null,
            createdAt: remote.created_at ?? new Date().toISOString()
        };
    }

    function reactionUpdatedAt(value) {
        const timestamp = new Date(value ?? 0).getTime();
        return Number.isFinite(timestamp) ? timestamp : 0;
    }

    function mapReactionState(remote) {
        if (!Array.isArray(remote)) return null;
        const byEmoji = new Map();
        for (const reaction of remote) {
            if (!REACTION_OPTIONS.includes(reaction?.emoji)) continue;
            byEmoji.set(reaction.emoji, {
                emoji: reaction.emoji,
                count: Math.max(0, Number(reaction.count) || 0),
                reactedByMe: Boolean(reaction.reacted_by_me),
                updatedAt: reaction.updated_at ?? null
            });
        }
        return REACTION_OPTIONS.map((emoji) => byEmoji.get(emoji)).filter(Boolean);
    }

    function mergeReactionStates(current = [], incoming = []) {
        const byEmoji = new Map((current ?? []).map((reaction) => [reaction.emoji, reaction]));
        for (const reaction of incoming ?? []) {
            const previous = byEmoji.get(reaction.emoji);
            if (!previous || reactionUpdatedAt(reaction.updatedAt) >= reactionUpdatedAt(previous.updatedAt)) {
                byEmoji.set(reaction.emoji, reaction);
            }
        }
        return REACTION_OPTIONS.map((emoji) => byEmoji.get(emoji)).filter(Boolean);
    }

    function mapMessage(remote, fallbackChannelId = null) {
        const accountKind = remote?.author_account_kind === 'registered'
            ? 'registered'
            : remote?.message_kind === 'user' ? 'legacy' : 'assistant';
        return {
            id: remote.id,
            roomId: remote.room_id,
            channelId: remote.channel_id ?? fallbackChannelId ?? null,
            clientMessageId: remote.client_message_id,
            authorDisplayName: remote.author_display_name ?? 'Unknown member',
            authorUniqueId: remote.sender_unique_id ?? null,
            authorAccountKind: accountKind,
            authorColor: remote.author_color_key ?? 'sky',
            messageKind: remote.message_kind ?? 'user',
            body: remote.body ?? '',
            createdAt: remote.created_at ?? new Date().toISOString(),
            editedAt: remote.edited_at ?? null,
            deletedAt: remote.deleted_at ?? null,
            reactionState: mapReactionState(remote?.reaction_summary)
        };
    }

    function roomActivityTime(room) {
        const timestamp = new Date(room?.lastMessageAt ?? room?.updatedAt ?? 0).getTime();
        return Number.isFinite(timestamp) ? timestamp : 0;
    }

    function sortRoomsByActivity() {
        state.rooms.sort((left, right) => roomActivityTime(right) - roomActivityTime(left));
    }

    function setRoomList(remotes) {
        state.rooms = (remotes ?? []).map(mapRoom);
        sortRoomsByActivity();
    }

    function mergeMessages(roomId, remotes, prepend = false, channelId = null) {
        const expectedChannelId = channelId ?? remotes?.find((remote) => remote?.channel_id)?.channel_id ?? activeChannel()?.id ?? null;
        const key = conversationKey(roomId, expectedChannelId);
        const map = state.messagesByRoom.get(key) ?? new Map();
        const removedIds = [];
        for (const remote of remotes ?? []) {
            const message = mapMessage(remote, expectedChannelId);
            if (message.roomId !== roomId || message.channelId !== expectedChannelId) continue;
            if (message.deletedAt) {
                map.delete(message.id);
                removedIds.push(message.id);
            } else {
                const existing = map.get(message.id);
                if (existing) {
                    message.reactionState = message.reactionState === null
                        ? (existing.reactionState ?? [])
                        : mergeReactionStates(existing.reactionState, message.reactionState);
                } else if (message.reactionState === null) {
                    message.reactionState = [];
                }
                map.set(message.id, message);
            }
        }
        const sorted = Array.from(map.values()).sort((left, right) => (
            String(left.createdAt).localeCompare(String(right.createdAt)) || String(left.id).localeCompare(String(right.id))
        ));
        state.messagesByRoom.set(key, new Map(sorted.map((message) => [message.id, message])));
        const latest = sorted.at(-1)?.createdAt ?? null;
        const room = state.rooms.find((candidate) => candidate.id === roomId);
        if (room && latest && (!room.lastMessageAt || roomActivityTime({ lastMessageAt: latest }) >= roomActivityTime(room))) {
            room.lastMessageAt = latest;
            sortRoomsByActivity();
        }
        void state.store?.saveMessages(sorted, expectedChannelId);
        for (const messageId of removedIds) void state.store?.removeMessage(messageId, expectedChannelId);
        return sorted;
    }

    function messagesFor(roomId, channelId = activeChannel()?.id ?? null) {
        return Array.from(state.messagesByRoom.get(conversationKey(roomId, channelId))?.values() ?? []);
    }

    function hasPendingFriends() {
        return state.friends.filter((friend) => friend.status === 'pending' && friend.direction === 'incoming').length;
    }

    // Inbox state follows the actual conversation boundary: every community
    // channel gets its own read marker, while a direct message has its one
    // hidden default channel. This prevents opening #general from clearing
    // unread work in #project-notes.
    function inboxEntryFor(room, channel = activeChannel(room)) {
        const channelId = channel?.id ?? defaultChannelFor(room)?.id ?? null;
        return state.inboxByChannel.get(conversationKey(room?.remoteId, channelId))
            ?? { unreadCount: 0, lastMessageAt: null };
    }

    function roomUnreadCount(room) {
        return roomChannels(room).reduce((total, channel) => (
            total + Math.max(0, Number(inboxEntryFor(room, channel).unreadCount) || 0)
        ), 0);
    }

    function roomLastMessageAt(room) {
        return roomChannels(room).reduce((latest, channel) => {
            const activity = inboxEntryFor(room, channel).lastMessageAt;
            return !latest || (activity && roomActivityTime({ lastMessageAt: activity }) > roomActivityTime({ lastMessageAt: latest }))
                ? activity
                : latest;
        }, null);
    }

    function unreadMessageCount() {
        return Array.from(state.inboxByChannel.values())
            .reduce((total, entry) => total + Math.max(0, Number(entry?.unreadCount) || 0), 0);
    }

    function renderSidebar() {
        const profile = state.profile;
        dom.profileName.textContent = profile?.displayName ?? 'Relay member';
        dom.profileUniqueId.textContent = profile?.uniqueId ?? '—';
        dom.profileAvatar.textContent = initials(profile?.displayName);
        dom.railProfileInitials.textContent = initials(profile?.displayName);
        const pending = hasPendingFriends();
        const unread = unreadMessageCount();
        const inboxCount = pending + unread;
        dom.inboxBadge.hidden = inboxCount === 0;
        dom.inboxBadge.textContent = String(inboxCount);
        dom.friendRequestBadge.hidden = pending === 0;
        dom.friendRequestBadge.textContent = String(pending);
        dom.adminMetricsButton.hidden = !state.isSiteAdmin;

        dom.roomList.replaceChildren();
        dom.directList.replaceChildren();
        const directRooms = state.rooms.filter((room) => room.kind === 'direct');
        const communityRooms = state.rooms.filter((room) => room.kind !== 'direct');
        for (const room of directRooms) dom.directList.append(roomButton(room, '•'));
        for (const room of communityRooms) {
            dom.roomList.append(roomButton(room, '#'));
            if (state.route === 'room' && room.id === state.activeRoomId) {
                dom.roomList.append(renderCommunityChannels(room));
            }
        }
        dom.emptyDirectList.hidden = directRooms.length > 0;
        dom.emptyRoomList.hidden = communityRooms.length > 0;

        const currentPage = state.route === 'friends' ? 'friends' : state.route === 'inbox' ? 'inbox' : state.route === 'home' ? 'home' : '';
        for (const control of dom.sidebarPageButtons) {
            control.classList.toggle('is-active', control.id === 'sidebar-' + currentPage);
        }
        for (const control of dom.railButtons) {
            const active = (control.id === 'nav-home' && (state.route === 'home' || state.route === 'friends'))
                || (control.id === 'nav-inbox' && state.route === 'inbox')
                || (control.id === 'nav-discover' && state.route === 'discover');
            control.classList.toggle('is-active', active);
        }
        for (const control of dom.mobileNavButtons) {
            const active = (control.id === 'mobile-home' && state.route === 'home')
                || (control.id === 'mobile-rooms' && (state.route === 'room' || state.route === 'discover'))
                || (control.id === 'mobile-friends' && state.route === 'friends')
                || (control.id === 'mobile-inbox' && state.route === 'inbox');
            control.classList.toggle('is-active', active);
        }
    }

    // Preserve the composed room label while avoiding string HTML for room
    // names supplied by members.
    function roomButton(room, glyph) {
        const unread = roomUnreadCount(room);
        const unreadLabel = unread ? ', ' + unread + ' unread message' + (unread === 1 ? '' : 's') : '';
        const accessLabel = room.kind !== 'direct' && room.accessMode === 'private' ? 'private room, ' : '';
        const active = state.route === 'room' && room.id === state.activeRoomId;
        const control = element('button', {
            type: 'button',
            className: 'relay-room-item' + (active ? ' is-active' : ''),
            title: room.name,
            ariaLabel: 'Open ' + accessLabel + room.name + unreadLabel,
            'aria-current': active && room.kind === 'direct' ? 'page' : null,
            'aria-expanded': room.kind === 'community' ? (active ? 'true' : 'false') : null,
            onClick: () => void selectRoom(room.id)
        });
        control.append(element('span', { className: 'room-glyph', text: glyph }), element('span', { className: 'room-name', text: room.name }));
        if (room.accessMode === 'private' && room.kind !== 'direct') control.append(element('span', { className: 'room-lock', text: '◈', title: 'Private room', 'aria-hidden': 'true' }));
        if (unread) control.append(element('b', { className: 'room-unread', text: unread > 99 ? '99+' : String(unread), 'aria-hidden': 'true' }));
        return control;
    }

    function renderCommunityChannelRow(room, channel, archived = false) {
        const isActive = channel.id === activeChannel(room)?.id;
        const row = element('div', { className: 'room-channel-row' + (archived ? ' is-archived' : '') });
        const label = '# ' + channel.name + (archived ? ' · archived' : '');
        const unread = Math.max(0, Number(inboxEntryFor(room, channel).unreadCount) || 0);
        const control = element('button', {
            type: 'button',
            className: 'relay-channel-item' + (isActive ? ' is-active' : '') + (archived ? ' is-archived' : ''),
            text: label,
            'aria-current': isActive ? 'page' : null,
            ariaLabel: 'Open ' + (archived ? 'archived ' : '') + 'channel ' + channel.name
                + (unread ? ', ' + unread + ' unread message' + (unread === 1 ? '' : 's') : ''),
            onClick: () => void selectChannel(room.id, channel.id)
        });
        row.append(control);
        if (unread) row.append(element('b', { className: 'room-unread channel-unread', text: unread > 99 ? '99+' : String(unread), 'aria-hidden': 'true' }));
        if (!archived && roomCapabilities(room).can_manage_channels) {
            row.append(button('⋯', 'bare-icon channel-manage-button', () => openChannelDialog(room, 'rename', channel), {
                ariaLabel: 'Manage channel ' + channel.name,
                title: 'Manage channel'
            }));
        }
        return row;
    }

    function renderCommunityChannels(room) {
        const wrap = element('section', { className: 'room-channel-list', ariaLabel: room.name + ' text channels' });
        const heading = element('div', { className: 'room-channel-heading' });
        heading.append(element('span', { text: 'TEXT CHANNELS' }));
        if (roomCapabilities(room).can_manage_channels) {
            heading.append(button('+', 'bare-icon channel-add-button', () => openChannelDialog(room, 'create'), {
                ariaLabel: 'Create a text channel in ' + room.name,
                title: 'Create text channel'
            }));
        }
        wrap.append(heading);
        const activeChannels = roomChannels(room).filter((channel) => !channel.archived && !channel.isHidden);
        for (const channel of activeChannels) wrap.append(renderCommunityChannelRow(room, channel));
        if (!activeChannels.length) {
            wrap.append(element('p', { className: 'sidebar-empty', text: 'No active text channels.' }));
        }

        const archivedChannels = roomChannels(room).filter((channel) => channel.archived && !channel.isHidden);
        if (archivedChannels.length) {
            const archived = element('details', { className: 'archived-channel-list' });
            archived.open = archivedChannels.some((channel) => channel.id === activeChannel(room)?.id);
            archived.append(element('summary', { text: 'ARCHIVED · ' + archivedChannels.length }));
            for (const channel of archivedChannels) archived.append(renderCommunityChannelRow(room, channel, true));
            wrap.append(archived);
        }
        return wrap;
    }

    function replaceRoomChannel(roomId, remoteChannel) {
        const room = state.rooms.find((candidate) => candidate.id === roomId);
        if (!room) return null;
        const channel = mapChannel(remoteChannel, room.id, room.kind);
        if (!channel) return null;
        const index = room.channels.findIndex((candidate) => candidate.id === channel.id);
        if (index >= 0) room.channels[index] = channel;
        else room.channels.push(channel);
        room.channels = roomChannels(room);
        void state.store?.saveRoom(room);
        void state.store?.saveChannel(channel);
        return channel;
    }

    function replaceRoomChannels(roomId, remoteChannels) {
        const room = state.rooms.find((candidate) => candidate.id === roomId);
        if (!room || !Array.isArray(remoteChannels)) return null;
        room.channels = remoteChannels
            .map((channel) => mapChannel(channel, room.id, room.kind))
            .filter(Boolean);
        room.channels = roomChannels(room);
        void state.store?.saveRoom(room);
        void state.store?.saveChannels(room.channels);
        return room;
    }

    async function refreshRoomChannels(room, options = {}) {
        if (!room || !state.cloud || room.kind === 'direct') return room;
        const selectedBefore = room.channels?.find((channel) => channel.id === state.activeChannelId) ?? null;
        try {
            const result = await state.cloud.listChannels(room.remoteId, { includeArchived: true });
            const currentRoom = replaceRoomChannels(room.id, result?.channels);
            if (!currentRoom) return room;
            const selectedAfter = currentRoom.channels.find((channel) => channel.id === state.activeChannelId) ?? null;
            if (state.route === 'room' && state.activeRoomId === currentRoom.id
                && selectedBefore && !selectedBefore.archived && selectedAfter?.archived) {
                await selectChannel(currentRoom.id, defaultChannelFor(currentRoom)?.id ?? null);
                return currentRoom;
            }
            const selectedChannelChanged = Boolean(
                selectedBefore
                && selectedAfter
                && (selectedBefore.name !== selectedAfter.name
                    || selectedBefore.archived !== selectedAfter.archived)
            );
            if (!options.quiet || (state.route === 'room' && state.activeRoomId === currentRoom.id && selectedChannelChanged)) {
                renderAll();
            } else {
                renderSidebar();
            }
            return currentRoom;
        } catch (error) {
            if (!options.quiet) setStatus('Channels could not be refreshed. ' + errorMessage(error), true);
            return room;
        }
    }

    function publishChannelLifecycle(room, event, channelId) {
        if (!room || typeof state.cloud?.publishChannelLifecycle !== 'function') return;
        void state.cloud.publishChannelLifecycle(room.remoteId, {
            event,
            channel_id: channelId ?? null
        }).catch(() => {});
    }

    function closeChannelDialog() {
        state.channelDialog = null;
        dom.channelDialogError.textContent = '';
        if (dom.channelDialog.open) dom.channelDialog.close();
    }

    function openChannelDialog(room, mode = 'create', channel = null) {
        if (!room || room.kind === 'direct' || !roomCapabilities(room).can_manage_channels) return;
        if ((mode === 'rename' || mode === 'archive') && !channel) return;
        state.channelDialog = { roomId: room.id, channelId: channel?.id ?? null, mode };
        dom.channelDialogMode.value = mode;
        dom.channelDialogError.textContent = '';
        dom.channelNameFields.hidden = mode === 'archive';
        dom.channelArchiveFields.hidden = mode !== 'archive';
        dom.channelArchiveAction.hidden = mode !== 'rename' || Boolean(channel?.isDefault);
        dom.channelNameInput.value = mode === 'create' ? '' : (channel?.name ?? '');
        const copy = mode === 'archive'
            ? ['ARCHIVE CHANNEL', 'Archive #' + channel.name, 'Archive channel']
            : mode === 'rename'
                ? ['CHANNEL SETTINGS', 'Manage #' + channel.name, 'Save channel']
                : ['TEXT CHANNEL', 'Create channel', 'Create channel'];
        dom.channelDialogKicker.textContent = copy[0];
        dom.channelDialogTitle.textContent = copy[1];
        dom.submitChannelDialog.textContent = copy[2];
        dom.submitChannelDialog.classList.toggle('danger', mode === 'archive');
        dom.submitChannelDialog.classList.toggle('primary', mode !== 'archive');
        if (!dom.channelDialog.open) dom.channelDialog.showModal();
        window.setTimeout(() => (mode === 'archive' ? dom.submitChannelDialog : dom.channelNameInput)?.focus(), 0);
    }

    async function saveChannelDialog() {
        const target = state.channelDialog;
        const room = state.rooms.find((candidate) => candidate.id === target?.roomId);
        const channel = room?.channels?.find((candidate) => candidate.id === target?.channelId) ?? null;
        if (!target || !room || room.kind === 'direct' || !roomCapabilities(room).can_manage_channels) {
            closeChannelDialog();
            return;
        }
        const name = normalizeText(dom.channelNameInput.value);
        dom.channelDialogError.textContent = '';
        dom.submitChannelDialog.disabled = true;
        try {
            if (target.mode === 'create') {
                if (!name) throw new Error('Enter a channel name.');
                const result = await state.cloud.createChannel({ roomId: room.remoteId, name });
                const created = replaceRoomChannel(room.id, result?.channel);
                if (!created) throw new Error('The new channel could not be loaded.');
                publishChannelLifecycle(room, 'created', created.id);
                closeChannelDialog();
                setStatus('#' + created.name + ' created.');
                await selectChannel(room.id, created.id);
                return;
            }
            if (!channel) throw new Error('That channel is no longer available.');
            if (target.mode === 'rename') {
                if (!name) throw new Error('Enter a channel name.');
                if (name === channel.name) { closeChannelDialog(); return; }
                const result = await state.cloud.updateChannel({ roomId: room.remoteId, channelId: channel.id, name });
                const updated = replaceRoomChannel(room.id, result?.channel);
                if (!updated) throw new Error('The updated channel could not be loaded.');
                publishChannelLifecycle(room, 'updated', updated.id);
                closeChannelDialog();
                renderAll();
                setStatus('Channel renamed to #' + updated.name + '.');
                return;
            }
            if (channel.isDefault) throw new Error('The default channel cannot be archived.');
            const result = await state.cloud.archiveChannel({ roomId: room.remoteId, channelId: channel.id });
            const archived = replaceRoomChannel(room.id, result?.channel ?? { ...channel, archived: true });
            if (!archived) throw new Error('The archived channel could not be loaded.');
            publishChannelLifecycle(room, 'archived', archived.id);
            closeChannelDialog();
            setStatus('#' + archived.name + ' is archived. Its history is retained as read-only.');
            if (state.activeRoomId === room.id && state.activeChannelId === archived.id) {
                await selectChannel(room.id, defaultChannelFor(room)?.id ?? null);
            } else {
                renderAll();
            }
        } catch (error) {
            dom.channelDialogError.textContent = errorMessage(error);
        } finally {
            dom.submitChannelDialog.disabled = false;
        }
    }

    function renderHeader() {
        let title = 'Home';
        let kicker = 'RELAY';
        let mark = '✦';
        let room = null;
        if (state.route === 'friends') { title = 'Friends'; kicker = 'YOUR PEOPLE'; mark = '♧'; }
        else if (state.route === 'inbox') { title = 'Inbox'; kicker = 'WHAT NEEDS YOU'; mark = '⌁'; }
        else if (state.route === 'discover') { title = 'Discover rooms'; kicker = 'PUBLIC SPACES'; mark = '◌'; }
        else if (state.route === 'room') {
            room = activeRoom();
            const channel = activeChannel(room);
            title = room?.kind === 'direct' ? (room?.name ?? 'Direct message') : (channel ? '# ' + channel.name : (room?.name ?? 'Room'));
            kicker = room?.kind === 'direct' ? 'DIRECT MESSAGE' : (room?.accessMode === 'private' ? 'PRIVATE COMMUNITY' : 'PUBLIC COMMUNITY');
            mark = room?.kind === 'direct' ? '@' : '#';
        }
        dom.headerTitle.textContent = title;
        dom.headerKicker.textContent = kicker;
        dom.headerMark.textContent = mark;
        dom.headerPeopleButton.hidden = !room;
        dom.headerSettingsButton.hidden = !room;
    }

    function renderView(options = {}) {
        dom.view.replaceChildren();
        if (state.route === 'home') renderHomeView();
        else if (state.route === 'friends') renderFriendsView();
        else if (state.route === 'inbox') renderInboxView();
        else if (state.route === 'discover') renderDiscoverView();
        else if (state.route === 'room') renderRoomView(options.room);
    }

    function renderAll(options = {}) {
        const room = activeRoom();
        const roomOptions = options.room ?? (state.route === 'room' && room
            ? { viewport: captureRoomViewport(room.id), scrollBehavior: 'preserve' }
            : undefined);
        renderSidebar();
        renderHeader();
        renderView({ room: roomOptions });
    }

    function renderHomeView() {
        const page = element('section', { className: 'relay-page' });
        page.append(
            element('h2', { text: 'A calmer place to keep the conversation moving.' }),
            element('p', { className: 'relay-page-lede', text: 'Relay keeps public rooms discoverable, private rooms protected, and your account identity consistent across every device.' })
        );
        const hero = element('div', { className: 'home-hero' });
        const primary = element('article', { className: 'home-hero-card highlight' });
        primary.append(element('span', { className: 'section-kicker', text: 'START HERE' }), element('h3', { text: 'Create the space your group needs.' }), element('p', { text: 'Begin with a public room for discovery, or a private room with a password. You keep room settings and member controls in one place.' }));
        const actions = element('div', { className: 'home-actions' });
        actions.append(button('Create a room', 'button primary', () => openRoomDialog('create')), button('Discover rooms', 'button secondary', () => void selectRoute('discover')));
        primary.append(actions);
        const summary = element('article', { className: 'home-hero-card home-stats' });
        summary.append(
            element('span', { className: 'section-kicker', text: 'YOUR RELAY' }),
            statLine('Joined rooms', state.rooms.filter((room) => room.kind !== 'direct').length),
            statLine('Friends', state.friends.filter((friend) => friend.status === 'accepted').length),
            statLine('Pending requests', hasPendingFriends()),
            element('span', { className: 'section-kicker status-kicker', text: 'SERVICE STATUS' }),
            statLine('Online now', state.serviceStatus?.online_members ?? '—'),
            statLine('Public rooms', state.serviceStatus?.public_rooms ?? '—')
        );
        hero.append(primary, summary);
        page.append(hero);
        const next = element('article', { className: 'relay-card', style: 'margin-top:16px' });
        next.append(element('span', { className: 'section-kicker', text: 'ACCOUNT-ONLY' }), element('h3', { text: 'Your chat is online and attached to your account.' }), element('p', { text: 'Relay is cloud-connected by default. Your active account is the source of truth for rooms and history.' }));
        page.append(next);
        dom.view.append(page);
    }

    function statLine(label, value) {
        return element('div', { className: 'stat-line' }, [element('span', { text: label }), element('strong', { text: String(value) })]);
    }

    function renderFriendsView() {
        const page = element('section', { className: 'relay-page' });
        page.append(element('h2', { text: 'Friends' }), element('p', { className: 'relay-page-lede', text: 'Add people by their short Unique ID. Each person chooses whether to accept a request.' }));
        const toolbar = element('div', { className: 'relay-page-toolbar' });
        const input = element('input', { placeholder: 'U-ABCDEF123456', ariaLabel: 'Friend Unique ID', value: '' });
        const add = button('Add friend', 'button primary', () => void requestFriend(input.value));
        toolbar.append(input, add);
        page.append(toolbar);
        const list = element('div', { className: 'content-list' });
        if (!state.friends.length) list.append(emptyState('♧', 'No friends or requests yet', 'Use a person’s Unique ID to send a friend request.'));
        for (const friend of state.friends) list.append(friendRow(friend));
        page.append(list);
        dom.view.append(page);
    }

    function friendRow(friend) {
        const row = element('article', { className: 'content-row' });
        row.append(element('span', { className: 'content-row-avatar', text: initials(friend.display_name) }));
        const copy = element('div', { className: 'content-row-copy' });
        const stateLabel = friend.status === 'accepted' ? 'Friends' : friend.direction === 'incoming' ? 'Wants to connect' : 'Request sent';
        copy.append(element('strong', { text: friend.display_name ?? 'Relay member' }), element('small', { text: (friend.unique_id ?? '—') + ' · ' + stateLabel }));
        const actions = element('div', { className: 'content-row-actions' });
        if (friend.status === 'pending' && friend.direction === 'incoming') actions.append(button('Accept', 'small-button primary', () => void acceptFriend(friend.unique_id)));
        if (friend.status === 'accepted') actions.append(button('Start chat', 'small-button', () => void startDirect(friend)));
        if (friend.unique_id) actions.append(button('Profile', 'small-button', () => void openPublicProfile(friend.unique_id)));
        actions.append(button(friend.status === 'pending' ? 'Cancel' : 'Remove', 'small-button danger', () => void removeFriend(friend.unique_id)));
        row.append(copy, actions);
        return row;
    }

    function renderInboxView() {
        const page = element('section', { className: 'relay-page' });
        page.append(element('h2', { text: 'Inbox' }), element('p', { className: 'relay-page-lede', text: 'Keep up with friend requests, unread messages, and recent channel activity in one place.' }));
        const list = element('div', { className: 'content-list' });
        const requests = state.friends.filter((friend) => friend.status === 'pending' && friend.direction === 'incoming');
        if (requests.length) list.append(element('p', { className: 'section-kicker', text: 'FRIEND REQUESTS' }));
        for (const friend of requests) list.append(friendRow(friend));
        const recentConversations = state.rooms
            .flatMap((room) => roomChannels(room).map((channel) => ({ room, channel, ...inboxEntryFor(room, channel) })))
            .filter((entry) => entry.lastMessageAt || Math.max(0, Number(entry.unreadCount) || 0) > 0)
            .sort((left, right) => roomActivityTime({ lastMessageAt: right.lastMessageAt }) - roomActivityTime({ lastMessageAt: left.lastMessageAt }))
            .slice(0, 12);
        if (recentConversations.length) {
            list.append(element('p', { className: 'section-kicker inbox-section-kicker', text: 'CHANNEL ACTIVITY' }));
            for (const entry of recentConversations) {
                const { room, channel } = entry;
                const unread = Math.max(0, Number(entry.unreadCount) || 0);
                const activityAt = entry.lastMessageAt;
                const row = element('article', { className: 'content-row' });
                row.append(element('span', { className: 'content-row-avatar', text: room.kind === 'direct' ? '@' : '#' }));
                const copy = element('div', { className: 'content-row-copy' });
                const conversationName = room.kind === 'direct'
                    ? room.name
                    : room.name + ' · #' + (channel.name ?? 'general');
                const conversationType = room.kind === 'direct'
                    ? 'Direct conversation'
                    : ((channel.archived ? 'Archived ' : '') + 'text channel');
                copy.append(
                    element('strong', { text: conversationName }),
                    element('small', { text: (unread ? unread + ' unread · ' : '') + conversationType + ' · active ' + formatDate(activityAt, { dateStyle: 'medium', timeStyle: 'short' }) })
                );
                row.append(copy, button('Open', 'small-button' + (unread ? ' primary' : ''), () => void selectChannel(room.id, channel.id)));
                list.append(row);
            }
        }
        if (!requests.length && !recentConversations.length) list.append(emptyState('⌁', 'Your inbox is clear', 'Friend requests and active conversations will appear here.'));
        page.append(list);
        dom.view.append(page);
    }

    function renderDiscoverView() {
        const page = element('section', { className: 'relay-page' });
        page.append(element('h2', { text: 'Discover public rooms' }), element('p', { className: 'relay-page-lede', text: 'Only public rooms appear here. Private rooms remain hidden and require their exact name and password to join.' }));
        const toolbar = element('div', { className: 'relay-page-toolbar' });
        const query = element('input', { placeholder: 'Search public rooms', ariaLabel: 'Search public rooms' });
        const run = () => void loadPublicRooms(query.value);
        query.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); run(); } });
        toolbar.append(query, button('Search', 'button secondary', run));
        page.append(toolbar);
        const list = element('div', { className: 'content-list' });
        if (!state.publicRooms.length) list.append(emptyState('◌', 'Find a public room', 'Search by name or refresh the directory to see spaces that are open to everyone.'));
        for (const room of state.publicRooms) {
            const row = element('article', { className: 'content-row' });
            row.append(element('span', { className: 'content-row-avatar', text: '#' }));
            const copy = element('div', { className: 'content-row-copy' });
            copy.append(element('strong', { text: room.name }), element('small', { text: [room.assistant_enabled ? 'Relay Guide' : null, room.ai_user_enabled ? 'AI users' : null, room.allow_author_colors ? 'Colors on' : 'Colors off'].filter(Boolean).join(' · ') || 'Public room' }));
            row.append(copy, button('Join', 'small-button primary', () => void joinPublicRoom(room)));
            list.append(row);
        }
        page.append(list);
        dom.view.append(page);
    }

    function openDirectDialog() {
        dom.directSearch.value = '';
        renderDirectPicker();
        if (!dom.directDialog.open) dom.directDialog.showModal();
        window.setTimeout(() => dom.directSearch.focus(), 0);
    }

    function renderDirectPicker() {
        const query = normalizeText(dom.directSearch.value).toLocaleLowerCase();
        const friends = state.friends
            .filter((friend) => friend.status === 'accepted')
            .filter((friend) => !query || (String(friend.display_name) + ' ' + String(friend.unique_id)).toLocaleLowerCase().includes(query));
        dom.directPickerList.replaceChildren();
        if (!friends.length) {
            dom.directPickerList.append(element('p', { className: 'field-help', text: query ? 'No matching friends.' : 'Accept a friend request before starting a direct conversation.' }));
            return;
        }
        for (const friend of friends) {
            const row = element('div', { className: 'direct-picker-row' });
            row.append(element('span', { className: 'content-row-avatar', text: initials(friend.display_name) }));
            const copy = element('div', { className: 'content-row-copy' });
            copy.append(element('strong', { text: friend.display_name ?? 'Relay member' }), element('small', { text: friend.unique_id ?? '—' }));
            row.append(copy, button('Message', 'small-button primary', () => void startDirect(friend)));
            dom.directPickerList.append(row);
        }
    }

    function emptyState(mark, title, text) {
        return element('div', { className: 'relay-empty' }, [element('span', { className: 'relay-empty-mark', text: mark }), element('h3', { text: title }), element('p', { text })]);
    }

    function captureRoomViewport(roomId, channelId = activeChannel()?.id ?? null) {
        const scroll = dom.view.querySelector('.message-scroll');
        if (!scroll || scroll.dataset.roomId !== roomId || (scroll.dataset.channelId ?? '') !== String(channelId ?? '')) return null;
        const input = dom.view.querySelector('.relay-composer textarea');
        const distanceFromBottom = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop;
        return {
            scrollTop: scroll.scrollTop,
            scrollHeight: scroll.scrollHeight,
            nearBottom: distanceFromBottom < 84,
            inputFocused: input === document.activeElement,
            selectionStart: input?.selectionStart ?? 0,
            selectionEnd: input?.selectionEnd ?? 0
        };
    }

    function restoreRoomViewport(roomId, channelId, viewport, behavior = 'bottom', focusComposer = false) {
        window.setTimeout(() => {
            const scroll = dom.view.querySelector('.message-scroll');
            if (!scroll || scroll.dataset.roomId !== roomId || (scroll.dataset.channelId ?? '') !== String(channelId ?? '')) return;
            if (behavior === 'prepend' && viewport) {
                scroll.scrollTop = Math.max(0, scroll.scrollHeight - viewport.scrollHeight + viewport.scrollTop);
            } else if (behavior === 'bottom' || !viewport || viewport.nearBottom) {
                scroll.scrollTop = scroll.scrollHeight;
            } else {
                scroll.scrollTop = viewport.scrollTop;
            }
            if (focusComposer || viewport?.inputFocused) {
                const input = dom.view.querySelector('.relay-composer textarea');
                if (input instanceof HTMLTextAreaElement) {
                    input.focus();
                    const start = Math.min(viewport?.selectionStart ?? input.value.length, input.value.length);
                    const end = Math.min(viewport?.selectionEnd ?? input.value.length, input.value.length);
                    input.setSelectionRange(start, end);
                }
            }
        }, 0);
    }

    function renderRoomView(options = {}) {
        const room = activeRoom();
        if (!room) {
            state.route = 'home';
            renderView();
            return;
        }
        const channel = activeChannel(room);
        const channelId = channel?.id ?? null;
        const key = conversationKey(room.id, channelId);
        const chat = element('section', { className: 'chat-view' });
        const scroll = element('div', { className: 'message-scroll', dataset: { roomId: room.id, channelId: channelId ?? '' } });
        const cursor = state.cursorsByRoom.get(key);
        if (cursor?.next) {
            const loading = Boolean(cursor.loading || cursor.autoTimer);
            scroll.append(button(
                cursor.halted ? 'History paused — reopen room to retry'
                    : loading ? 'Loading earlier messages…' : 'Show earlier messages',
                'message-load',
                () => void loadEarlierMessages(room, channel),
                { disabled: loading || Boolean(cursor.halted) }
            ));
        }
        const messages = messagesFor(room.id, channelId);
        if (!messages.length) {
            const welcome = element('div', { className: 'message-welcome' });
            const welcomeCopy = room.kind === 'direct'
                ? 'This direct conversation is private to the two people in it.'
                : channel
                    ? 'You’re at the beginning of #' + channel.name + '.'
                    : room.accessMode === 'private'
                        ? 'This private community is ready for the people you invited.'
                        : 'Start the conversation. Public communities are listed in Discover.';
            const welcomeTitle = room.kind === 'direct' ? 'Welcome to ' + room.name : (channel ? '#' + channel.name : 'Welcome to ' + room.name);
            welcome.append(element('h2', { text: welcomeTitle }), element('p', { text: welcomeCopy }));
            scroll.append(welcome);
        }
        let previous = null;
        for (const message of messages) {
            const previousDate = previous ? new Date(previous.createdAt).getTime() : 0;
            const currentDate = new Date(message.createdAt).getTime();
            const group = !previous || previous.authorDisplayName !== message.authorDisplayName || currentDate - previousDate > 5 * 60 * 1000;
            if (group) scroll.append(renderMessageGroup(message));
            else scroll.append(renderContinuation(message));
            previous = message;
        }
        if (channel?.archived) {
            chat.append(scroll, element('p', {
                className: 'archived-channel-notice',
                text: '#' + channel.name + ' is archived. Its retained history is read-only.'
            }));
        } else {
            chat.append(scroll, renderTypingIndicator(room, channel), renderComposer(room, channel));
        }
        dom.view.append(chat);
        restoreRoomViewport(room.id, channelId, options?.viewport ?? null, options?.scrollBehavior ?? (options?.viewport ? 'preserve' : 'bottom'), Boolean(options?.focusComposer));
    }

    function isOwnMessage(message) {
        return message.messageKind === 'user'
            && Boolean(state.profile?.uniqueId)
            && message.authorUniqueId === state.profile.uniqueId;
    }

    function canRemoveMessage(message) {
        const room = activeRoom();
        return isOwnMessage(message) || Boolean(room && roomCapabilities(room).can_moderate);
    }

    function reactionFor(message, emoji) {
        return (message?.reactionState ?? []).find((reaction) => reaction.emoji === emoji) ?? null;
    }

    function renderMessageReactions(message) {
        const reactions = (message.reactionState ?? []).filter((reaction) => reaction.count > 0);
        if (!reactions.length) return null;
        const archived = Boolean(activeChannel(activeRoom())?.archived);
        const bar = element('div', { className: 'message-reactions', ariaLabel: 'Message reactions' });
        for (const reaction of reactions) {
            const label = reaction.emoji + ' ' + reaction.count;
            const action = reaction.reactedByMe ? 'Remove your ' + reaction.emoji + ' reaction' : 'Add ' + reaction.emoji + ' reaction';
            if (archived) {
                bar.append(element('span', { className: 'reaction-chip is-disabled' + (reaction.reactedByMe ? ' is-mine' : ''), text: label, ariaLabel: label + ', archived channel' }));
            } else {
                bar.append(button(label, 'reaction-chip' + (reaction.reactedByMe ? ' is-mine' : ''), () => {
                    void setMessageReaction(message, reaction.emoji, !reaction.reactedByMe);
                }, { ariaLabel: action, title: action }));
            }
        }
        return bar;
    }

    function renderMessageActions(message) {
        if (activeChannel(activeRoom())?.archived) return null;
        const actions = [button('React', 'message-action-button', () => openReactionPicker(message), { ariaLabel: 'Add a reaction' })];
        if (isOwnMessage(message)) {
            actions.push(button('Edit', 'message-action-button', () => openEditMessage(message), { ariaLabel: 'Edit message' }));
        }
        if (canRemoveMessage(message)) {
            actions.push(button('Remove', 'message-action-button danger', () => void deleteMessage(message), { ariaLabel: 'Remove message' }));
        }
        return actions.length ? element('span', { className: 'message-actions' }, actions) : null;
    }

    function renderMessageAuthor(message) {
        if (!message.authorUniqueId) return element('strong', { text: message.authorDisplayName });
        return button(message.authorDisplayName, 'message-author-button', () => void openPublicProfile(message.authorUniqueId), {
            ariaLabel: 'View profile for ' + message.authorDisplayName
        });
    }

    function renderMessageGroup(message) {
        const authorColor = COLOR_VALUES[message.authorColor] ?? COLOR_VALUES.slate;
        const group = element('article', { className: 'message-group' });
        const avatar = element('span', { className: 'message-avatar', text: initials(message.authorDisplayName) });
        avatar.style.setProperty('--author-color', authorColor);
        const body = element('div', { className: 'message-body' });
        const meta = element('div', { className: 'message-meta' });
        const name = renderMessageAuthor(message);
        name.style.setProperty('--author-color', authorColor);
        meta.append(name, element('time', { text: formatDate(message.createdAt) }));
        if (message.editedAt) meta.append(element('span', { className: 'message-edited-label', text: 'edited' }));
        if (message.messageKind === 'ai_user') meta.append(element('span', { className: 'message-kind-label', text: 'AI USER' }));
        if (message.authorAccountKind === 'legacy') meta.append(element('span', { className: 'message-kind-label', text: 'ARCHIVED ACCOUNT' }));
        const actions = renderMessageActions(message);
        if (actions) meta.append(actions);
        body.append(meta, element('p', { className: 'message-text', text: message.body }));
        const reactions = renderMessageReactions(message);
        if (reactions) body.append(reactions);
        group.append(avatar, body);
        return group;
    }

    function renderContinuation(message) {
        const line = element('article', { className: 'message-group message-continuation' });
        const messageLine = element('div', { className: 'message-line' });
        messageLine.append(element('p', { className: 'message-text', text: message.body }));
        if (message.editedAt) messageLine.append(element('span', { className: 'message-edited-label', text: 'edited' }));
        const actions = renderMessageActions(message);
        if (actions) messageLine.append(actions);
        const body = element('div', { className: 'message-body' }, messageLine);
        const reactions = renderMessageReactions(message);
        if (reactions) body.append(reactions);
        line.append(element('span'), body);
        return line;
    }

    function typingEntries(roomId, channelId = activeChannel()?.id ?? null) {
        const key = conversationKey(roomId, channelId);
        const entries = state.typingByRoom.get(key);
        if (!entries) return [];
        const now = Date.now();
        for (const [uniqueId, entry] of entries) {
            if (entry.expiresAt <= now) entries.delete(uniqueId);
        }
        if (!entries.size) state.typingByRoom.delete(key);
        return Array.from(entries?.values() ?? []);
    }

    function typingCopy(room, channel = activeChannel(room)) {
        const entries = typingEntries(room.id, channel?.id ?? null);
        if (!entries.length) return '';
        const names = entries.map((entry) => entry.displayName).slice(0, 3);
        const nameText = names.length === 1 ? names[0]
            : names.length === 2 ? names[0] + ' and ' + names[1]
                : names.slice(0, -1).join(', ') + ', and ' + names.at(-1);
        const singleEntry = entries.length === 1 ? entries[0] : null;
        const preview = room.typingPreviewEnabled && singleEntry
            ? String(singleEntry.preview ?? '').trim()
            : '';
        const sourceSuffix = singleEntry?.sourceAppName
            ? ' via ' + singleEntry.sourceAppName
            : '';
        return preview
            ? nameText + ' is typing' + sourceSuffix + ': “' + preview + '”'
            : nameText + (entries.length === 1 ? ' is typing' + sourceSuffix + '…' : ' are typing…');
    }

    function renderTypingIndicator(room, channel) {
        const copy = typingCopy(room, channel);
        return element('p', { id: 'typing-indicator', className: 'typing-indicator', text: copy, hidden: !copy });
    }

    function refreshTypingIndicator(room, channel = activeChannel(room)) {
        if (!room || state.route !== 'room' || state.activeRoomId !== room.id || state.activeChannelId !== (channel?.id ?? null)) return;
        const indicator = byId('typing-indicator');
        if (!indicator) return;
        const copy = typingCopy(room, channel);
        indicator.textContent = copy;
        indicator.hidden = !copy;
    }

    function knownTypingMember(room, uniqueId) {
        if (room.kind === 'direct') {
            return room.directPeer?.uniqueId === uniqueId
                ? { unique_id: uniqueId, display_name: room.directPeer.displayName }
                : null;
        }
        return state.memberDirectoryByRoom.get(room.id)?.get(uniqueId) ?? null;
    }

    function receiveTyping(room, channel, payload) {
        if (!payload || typeof payload !== 'object') return;
        if (channel?.id && payload.channel_id && payload.channel_id !== channel.id) return;
        const uniqueId = typeof payload.sender_unique_id === 'string' ? payload.sender_unique_id.trim().toUpperCase() : '';
        const typing = payload.typing;
        if (!/^U-[0-9A-F]{12}$/.test(uniqueId) || typeof typing !== 'boolean' || uniqueId === state.profile?.uniqueId) return;
        const member = knownTypingMember(room, uniqueId);
        if (!member) return;
        const key = conversationKey(room.id, channel?.id ?? null);
        const entries = state.typingByRoom.get(key) ?? new Map();
        if (!typing) {
            entries.delete(uniqueId);
        } else {
            const preview = room.typingPreviewEnabled && typeof payload.preview === 'string'
                ? payload.preview.trim().slice(0, 240)
                : '';
            const sourceAppName = payload.source === 'external'
                && typeof payload.source_app_name === 'string'
                ? normalizeText(payload.source_app_name).slice(0, 48)
                : '';
            entries.set(uniqueId, {
                displayName: member.display_name ?? 'Relay member',
                preview,
                sourceAppName,
                expiresAt: Date.now() + 1_800
            });
            window.setTimeout(() => refreshTypingIndicator(room, channel), 1_850);
        }
        if (entries.size) state.typingByRoom.set(key, entries); else state.typingByRoom.delete(key);
        refreshTypingIndicator(room, channel);
    }

    function clearTypingTimer(map, roomId, channelId = activeChannel()?.id ?? null) {
        const key = conversationKey(roomId, channelId);
        const timer = map.get(key);
        if (timer) window.clearTimeout(timer);
        map.delete(key);
    }

    async function publishTyping(room, channel, value, forceStop = false) {
        const channelId = channel?.id ?? null;
        clearTypingTimer(state.typingSendTimers, room.id, channelId);
        const typing = !forceStop && Boolean(String(value ?? '').trim());
        const payload = {
            sender_unique_id: state.profile?.uniqueId,
            typing,
            ...(typing && room.typingPreviewEnabled
                ? { preview: String(value ?? '').trim().slice(0, 240) }
                : {})
        };
        try {
            if (typeof state.cloud?.publishChannelTyping === 'function') {
                await state.cloud.publishChannelTyping(room.remoteId, channelId, payload);
            } else {
                await state.cloud?.publishTyping(room.remoteId, payload, channelId);
            }
        } catch (error) {
            // Typing is intentionally best-effort. A failed ephemeral update
            // must never interrupt an otherwise usable room composer.
            console.warn('Relay typing update failed', error);
        }
    }

    function queueTyping(room, channel, value) {
        const channelId = channel?.id ?? null;
        const key = conversationKey(room.id, channelId);
        clearTypingTimer(state.typingStopTimers, room.id, channelId);
        if (!String(value ?? '').trim()) {
            void publishTyping(room, channel, '', true);
            return;
        }
        const elapsed = Date.now() - (state.typingLastSentAt.get(key) ?? 0);
        const send = () => {
            state.typingLastSentAt.set(key, Date.now());
            void publishTyping(room, channel, value);
        };
        if (elapsed >= 250) send();
        else {
            const timer = window.setTimeout(send, 250 - elapsed);
            state.typingSendTimers.set(key, timer);
        }
        const stopTimer = window.setTimeout(() => {
            state.typingLastSentAt.delete(key);
            void publishTyping(room, channel, '', true);
        }, 1_500);
        state.typingStopTimers.set(key, stopTimer);
    }

    function stopTyping(room, channel = activeChannel(room)) {
        const channelId = channel?.id ?? null;
        const key = conversationKey(room.id, channelId);
        clearTypingTimer(state.typingSendTimers, room.id, channelId);
        clearTypingTimer(state.typingStopTimers, room.id, channelId);
        state.typingLastSentAt.delete(key);
        void publishTyping(room, channel, '', true);
    }

    function renderComposer(room, channel = activeChannel(room)) {
        const channelId = channel?.id ?? null;
        const key = conversationKey(room.id, channelId);
        const form = element('form', { className: 'relay-composer' });
        const label = room.kind === 'direct' ? room.name : '#' + (channel?.name ?? room.name);
        const input = element('textarea', { placeholder: 'Message ' + label, ariaLabel: 'Message ' + label });
        input.rows = 1;
        input.maxLength = 2000;
        input.value = state.draftsByRoom.get(key) ?? '';
        input.addEventListener('input', () => {
            state.draftsByRoom.set(key, input.value);
            input.style.height = 'auto';
            input.style.height = Math.min(input.scrollHeight, 160) + 'px';
            queueTyping(room, channel, input.value);
        });
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); }
        });
        const send = button('Send', 'button primary', () => {});
        send.type = 'submit';
        form.addEventListener('submit', (event) => { event.preventDefault(); void sendMessage(room, channel, input, send); });
        const bottom = element('div', { className: 'composer-bottom' }, [element('small', { text: 'Enter to send · Shift Enter for a new line' }), send]);
        form.append(input, bottom);
        return form;
    }

    async function sendMessage(room, channel, input, sendButton) {
        if (!room || channel?.archived) {
            setStatus('This channel is archived and read-only.', true);
            return;
        }
        const body = normalizeText(input.value);
        if (!body) return;
        if (body.length > 2000) { setStatus('Messages can be at most 2,000 characters.', true); return; }
        const channelId = channel?.id ?? null;
        const key = conversationKey(room.id, channelId);
        const viewport = captureRoomViewport(room.id, channelId);
        let sent = false;
        try {
            stopTyping(room, channel);
            state.engine?.createMessage(window.createCloudUuid(), room.id, state.profile.uniqueId, state.profile.displayName, body, new Date().toISOString(), 'cloud');
            sendButton.disabled = true;
            const result = await state.cloud.sendMessage({ roomId: room.remoteId, channelId, body, clientMessageId: window.createCloudUuid() });
            if (result?.message) mergeMessages(room.id, [result.message], false, channelId);
            if (Array.isArray(result?.ai_replies)) mergeMessages(room.id, result.ai_replies, false, channelId);
            input.value = '';
            state.draftsByRoom.delete(key);
            input.style.height = 'auto';
            setStatus('');
            sent = true;
            renderView({ room: { viewport, scrollBehavior: 'bottom', focusComposer: true } });
        } catch (error) {
            setStatus('Message was not sent. ' + errorMessage(error), true);
        } finally {
            sendButton.disabled = false;
            if (!sent && input.isConnected) input.focus();
        }
    }

    function openEditMessage(message) {
        const room = activeRoom();
        const channel = activeChannel(room);
        if (!room || channel?.archived || !isOwnMessage(message)
            || message.roomId !== room.id || message.channelId !== (channel?.id ?? null)) return;
        state.editingMessage = { roomId: message.roomId, channelId: message.channelId ?? null, messageId: message.id };
        dom.editMessageBody.value = message.body;
        dom.editMessageError.textContent = '';
        if (!dom.editMessageDialog.open) dom.editMessageDialog.showModal();
        window.setTimeout(() => {
            dom.editMessageBody.focus();
            dom.editMessageBody.setSelectionRange(dom.editMessageBody.value.length, dom.editMessageBody.value.length);
        }, 0);
    }

    function closeEditMessage() {
        state.editingMessage = null;
        dom.editMessageError.textContent = '';
        if (dom.editMessageDialog.open) dom.editMessageDialog.close();
    }

    async function saveMessageEdit() {
        const target = state.editingMessage;
        const room = activeRoom();
        const channel = activeChannel(room);
        const channelId = channel?.id ?? null;
        if (!target || !room || target.roomId !== room.id || target.channelId !== channelId) {
            closeEditMessage();
            return;
        }
        if (channel?.archived) {
            closeEditMessage();
            setStatus('This channel is archived and read-only.', true);
            return;
        }
        const current = storedMessage(room.id, channelId, target.messageId);
        if (!current || !isOwnMessage(current)) {
            dom.editMessageError.textContent = 'That message can no longer be edited.';
            return;
        }
        const body = normalizeText(dom.editMessageBody.value);
        if (!body) {
            dom.editMessageError.textContent = 'A message cannot be empty.';
            return;
        }
        if (body.length > 2000) {
            dom.editMessageError.textContent = 'Messages can be at most 2,000 characters.';
            return;
        }
        if (body === current.body) {
            closeEditMessage();
            return;
        }
        const viewport = captureRoomViewport(room.id, channelId);
        dom.saveEditMessage.disabled = true;
        try {
            const result = await state.cloud.editMessage({ roomId: room.remoteId, channelId, messageId: current.id, body });
            if (result?.message) mergeMessages(room.id, [result.message], false, channelId);
            closeEditMessage();
            renderView({ room: { viewport, scrollBehavior: 'preserve' } });
            setStatus('Message edited.');
        } catch (error) {
            dom.editMessageError.textContent = errorMessage(error);
        } finally {
            dom.saveEditMessage.disabled = false;
        }
    }

    async function deleteMessage(message) {
        const room = activeRoom();
        const channel = activeChannel(room);
        const channelId = channel?.id ?? null;
        if (!room || channel?.archived || message.roomId !== room.id || message.channelId !== channelId || !canRemoveMessage(message)) return;
        const own = isOwnMessage(message);
        const confirmation = own
            ? 'Remove this message for everyone in the room?'
            : 'Remove this member’s message for everyone in the room? This action is recorded in the moderation activity.';
        if (!window.confirm(confirmation)) return;
        const viewport = captureRoomViewport(room.id, channelId);
        try {
            const result = await state.cloud.deleteMessage({ roomId: room.remoteId, channelId, messageId: message.id });
            mergeMessages(room.id, [{ id: message.id, room_id: room.id, channel_id: channelId, deleted_at: result?.deleted_at ?? new Date().toISOString() }], false, channelId);
            renderView({ room: { viewport, scrollBehavior: 'preserve' } });
            setStatus(own ? 'Message removed.' : 'Message removed and recorded in moderation activity.');
        } catch (error) {
            setStatus('Message could not be removed. ' + errorMessage(error), true);
        }
    }

    function storedMessage(roomId, channelId, messageId) {
        return state.messagesByRoom.get(conversationKey(roomId, channelId))?.get(messageId) ?? null;
    }

    function reactionMessage() {
        const pending = state.reactingMessage;
        return pending ? storedMessage(pending.roomId, pending.channelId, pending.messageId) : null;
    }

    function applyReactionSummary(roomId, channelId, messageId, summary) {
        const message = storedMessage(roomId, channelId, messageId);
        const incoming = mapReactionState(summary);
        if (!message || incoming === null) return false;
        message.reactionState = mergeReactionStates(message.reactionState, incoming);
        void state.store?.saveMessages(messagesFor(roomId, channelId), channelId);
        return true;
    }

    function applyReactionEvent(roomId, channelId, event) {
        const messageId = event?.message_id;
        const emoji = event?.emoji;
        if (typeof messageId !== 'string' || !REACTION_OPTIONS.includes(emoji)) return false;
        if (event?.channel_id && event.channel_id !== channelId) return false;
        const message = storedMessage(roomId, channelId, messageId);
        if (!message) return false;
        const current = reactionFor(message, emoji);
        const incoming = {
            emoji,
            count: event?._relay_event_type === 'DELETE' ? 0 : Math.max(0, Number(event?.reaction_count) || 0),
            reactedByMe: current?.reactedByMe ?? false,
            updatedAt: event?.updated_at ?? new Date().toISOString()
        };
        if (current && reactionUpdatedAt(current.updatedAt) > reactionUpdatedAt(incoming.updatedAt)) return false;
        message.reactionState = mergeReactionStates(message.reactionState, [incoming]);
        void state.store?.saveMessages(messagesFor(roomId, channelId), channelId);
        return true;
    }

    function renderReactionPicker() {
        const message = reactionMessage();
        dom.reactionOptions.replaceChildren();
        if (!message) {
            dom.reactionOptions.append(element('p', { className: 'field-help', text: 'That message is no longer available.' }));
            return;
        }
        for (const emoji of REACTION_OPTIONS) {
            const reaction = reactionFor(message, emoji);
            const active = Boolean(reaction?.reactedByMe);
            const label = active ? 'Remove ' + emoji : 'Add ' + emoji;
            dom.reactionOptions.append(button(emoji, 'reaction-picker-button' + (active ? ' is-active' : ''), () => {
                void setMessageReaction(message, emoji, !active);
            }, { ariaLabel: label, title: label }));
        }
    }

    function openReactionPicker(message) {
        const room = activeRoom();
        const channel = activeChannel(room);
        if (!room || channel?.archived || message.roomId !== room.id || message.channelId !== (channel?.id ?? null)) return;
        state.reactingMessage = { roomId: room.id, channelId: channel?.id ?? null, messageId: message.id };
        dom.reactionError.textContent = '';
        renderReactionPicker();
        if (!dom.reactionDialog.open) dom.reactionDialog.showModal();
    }

    function closeReactionPicker() {
        state.reactingMessage = null;
        if (dom.reactionDialog.open) dom.reactionDialog.close();
    }

    async function setMessageReaction(message, emoji, active) {
        const room = activeRoom();
        const channel = activeChannel(room);
        const channelId = channel?.id ?? null;
        if (!room || channel?.archived || message.roomId !== room.id || message.channelId !== channelId || !REACTION_OPTIONS.includes(emoji)) return;
        const current = storedMessage(room.id, channelId, message.id);
        if (!current) return;
        const viewport = captureRoomViewport(room.id, channelId);
        const controls = Array.from(dom.reactionOptions.querySelectorAll('button'));
        controls.forEach((control) => { control.disabled = true; });
        try {
            const result = await state.cloud.setMessageReaction({
                roomId: room.remoteId,
                channelId,
                messageId: current.id,
                emoji,
                active: Boolean(active)
            });
            applyReactionSummary(room.id, channelId, current.id, result?.reactions ?? []);
            renderView({ room: { viewport, scrollBehavior: 'preserve' } });
            if (dom.reactionDialog.open) renderReactionPicker();
        } catch (error) {
            if (dom.reactionDialog.open) dom.reactionError.textContent = errorMessage(error);
            else setStatus('Reaction could not be saved. ' + errorMessage(error), true);
        } finally {
            controls.forEach((control) => { control.disabled = false; });
        }
    }

    async function queueReconcile(snapshot) {
        state.reconcilePromise = state.reconcilePromise.catch(() => {}).then(() => reconcileAuth(snapshot));
        return state.reconcilePromise;
    }

    async function reconcileAuth(snapshot) {
        const next = snapshot ?? { userId: null, isAnonymous: false, email: null, isPasswordRecovery: false };
        await state.cloud?.unsubscribe().catch(() => {});
        stopHeartbeat();
        state.auth = { userId: next.userId ?? null, email: next.email ?? null, isPasswordRecovery: Boolean(next.isPasswordRecovery) };
        if (state.auth.isPasswordRecovery) {
            showAuth('new-password');
            return;
        }
        if (!state.auth.userId || next.isAnonymous) {
            clearAppState();
            showAuth('sign-in', next.isAnonymous ? 'This browser session is no longer supported. Sign in or create an account.' : '');
            return;
        }
        try {
            const bootstrap = await state.cloud.bootstrap();
            state.profile = mapProfile(bootstrap.profile);
            state.siteRole = bootstrap.site_role === 'owner' || bootstrap.site_role === 'admin' ? bootstrap.site_role : null;
            state.isSiteAdmin = Boolean(bootstrap.site_admin && state.siteRole);
            setRoomList(bootstrap.rooms);
            await state.store.open(state.auth.userId);
            await state.store.saveProfile(state.profile);
            for (const room of state.rooms) await state.store.saveRoom(room);
            if (state.route === 'room' && !activeRoom()) state.route = 'home';
            showApp();
            await Promise.all([loadFriends(true), loadInbox(true), loadServiceStatus(true)]);
            renderAll();
            startHeartbeat();
            if (state.route === 'room' && activeRoom()) await loadRoom(activeRoom());
            setStatus('');
        } catch (error) {
            clearAppState();
            showAuth('sign-in', 'Relay could not load your account. ' + errorMessage(error));
        }
    }

    function startHeartbeat() {
        stopHeartbeat();
        const ping = async () => {
            await state.cloud?.heartbeat().catch(() => {});
            await loadInbox(true);
            if (!state.auth.userId) return;
            const room = activeRoom();
            if (room?.kind === 'community') await refreshRoomChannels(room, { quiet: true });
            if (state.route === 'inbox') renderAll(); else renderSidebar();
        };
        void ping();
        state.heartbeatTimer = window.setInterval(ping, 60_000);
    }

    function stopHeartbeat() {
        if (state.heartbeatTimer) window.clearInterval(state.heartbeatTimer);
        state.heartbeatTimer = null;
    }

    async function selectRoute(route) {
        if (route !== 'room') {
            const room = activeRoom();
            if (room) {
                const channel = activeChannel(room);
                stopTyping(room, channel);
                cancelRoomHistoryLoad(room.id, channel?.id ?? null);
                state.roomLoadToken += 1;
            }
            await state.cloud?.unsubscribe().catch(() => {});
        }
        state.route = route;
        if (route !== 'room') closePeople(false);
        setMobileDrawer(false);
        if (route === 'friends') await loadFriends(true);
        if (route === 'inbox') await loadInbox(true);
        if (route === 'discover') await loadPublicRooms('');
        renderAll();
    }

    async function selectRoom(roomId) {
        return selectChannel(roomId, null);
    }

    async function selectChannel(roomId, requestedChannelId = null) {
        const room = state.rooms.find((candidate) => candidate.id === roomId);
        if (!room) return;
        const previous = activeRoom();
        const previousChannel = activeChannel(previous);
        const preferredChannelId = requestedChannelId ?? (previous?.id === room.id ? state.activeChannelId : null);
        const channel = channelForRoom(room, preferredChannelId);
        const nextChannelId = channel?.id ?? null;
        if (previous && (previous.id !== room.id || previousChannel?.id !== nextChannelId)) {
            stopTyping(previous, previousChannel);
            cancelRoomHistoryLoad(previous.id, previousChannel?.id ?? null);
        }
        state.route = 'room';
        state.activeRoomId = room.id;
        state.activeChannelId = nextChannelId;
        void state.store?.saveActiveRoom(room.id, nextChannelId);
        closePeople(false);
        setMobileDrawer(false);
        renderAll();
        await loadRoom(room, channel);
    }

    function roomHistoryCursorKey(cursor) {
        if (!cursor || typeof cursor.created_at !== 'string' || typeof cursor.id !== 'string') return '';
        return cursor.created_at + '\u0000' + cursor.id;
    }

    function createRoomHistoryState(next, token) {
        return {
            next: next ?? null,
            token,
            loading: false,
            autoTimer: null,
            cancelled: false,
            halted: false,
            seenCursors: new Set(),
            loadedMessages: 0
        };
    }

    function isCurrentRoomHistoryLoad(room, channel, token, history) {
        const channelId = channel?.id ?? null;
        return state.route === 'room'
            && state.activeRoomId === room.id
            && state.activeChannelId === channelId
            && state.roomLoadToken === token
            && state.cursorsByRoom.get(conversationKey(room.id, channelId)) === history
            && !history.cancelled;
    }

    function cancelRoomHistoryLoad(roomId, channelId = activeChannel()?.id ?? null) {
        const history = state.cursorsByRoom.get(conversationKey(roomId, channelId));
        if (!history) return;
        history.cancelled = true;
        if (history.autoTimer) window.clearTimeout(history.autoTimer);
        history.autoTimer = null;
    }

    function clearRoomConversationState(roomId) {
        const prefix = String(roomId ?? '') + '\u0000';
        for (const [key, history] of state.cursorsByRoom) {
            if (!String(key).startsWith(prefix)) continue;
            history.cancelled = true;
            if (history.autoTimer) window.clearTimeout(history.autoTimer);
            state.cursorsByRoom.delete(key);
        }
        for (const map of [state.messagesByRoom, state.typingByRoom, state.draftsByRoom]) {
            for (const key of map.keys()) {
                if (String(key).startsWith(prefix)) map.delete(key);
            }
        }
        for (const timers of [state.typingSendTimers, state.typingStopTimers, state.channelReadTimers]) {
            for (const [key, timer] of timers) {
                if (!String(key).startsWith(prefix)) continue;
                window.clearTimeout(timer);
                timers.delete(key);
            }
        }
        for (const key of state.typingLastSentAt.keys()) {
            if (String(key).startsWith(prefix)) state.typingLastSentAt.delete(key);
        }
    }

    function queueRoomHistoryLoad(room, channel, token, delay = HISTORY_AUTOLOAD_DELAY_MS) {
        const channelId = channel?.id ?? null;
        const history = state.cursorsByRoom.get(conversationKey(room.id, channelId));
        if (!history?.next || history.loading || history.autoTimer || history.halted
            || document.hidden || !isCurrentRoomHistoryLoad(room, channel, token, history)) return;
        history.autoTimer = window.setTimeout(() => {
            history.autoTimer = null;
            void loadNextHistoryPage(room, channel, token, true);
        }, delay);
    }

    async function loadNextHistoryPage(room, channel, token, automatic = false) {
        const channelId = channel?.id ?? null;
        const history = state.cursorsByRoom.get(conversationKey(room.id, channelId));
        if (!history?.next || history.loading || history.halted
            || !isCurrentRoomHistoryLoad(room, channel, token, history)) return;
        if (automatic && document.hidden) return;

        if (history.autoTimer) window.clearTimeout(history.autoTimer);
        history.autoTimer = null;
        history.loading = true;
        const before = history.next;
        const cursorKey = roomHistoryCursorKey(before);
        const viewport = captureRoomViewport(room.id, channelId);
        let pageLoaded = false;
        try {
            if (!cursorKey || history.seenCursors.has(cursorKey)) {
                history.halted = true;
                throw new Error('Room history cursor repeated before all messages could load. Reopen the room to retry.');
            }
            history.seenCursors.add(cursorKey);
            const result = await state.cloud.listMessages(room.remoteId, before, channelId);
            if (!isCurrentRoomHistoryLoad(room, channel, token, history)) return;

            const next = result?.next_cursor ?? null;
            const nextKey = roomHistoryCursorKey(next);
            if (nextKey && history.seenCursors.has(nextKey)) {
                history.halted = true;
                throw new Error('Room history cursor repeated before all messages could load. Reopen the room to retry.');
            }

            const page = Array.isArray(result?.messages) ? result.messages : [];
            mergeMessages(room.id, page, true, channelId);
            history.loadedMessages += page.length;
            history.next = next;
            pageLoaded = true;

            renderView({ room: {
                viewport,
                scrollBehavior: 'prepend',
                focusComposer: Boolean(viewport?.inputFocused)
            } });
            if (!history.next) setStatus('');
            else if (automatic) setStatus('Loading earlier messages… ' + history.loadedMessages + ' loaded');
        } catch (error) {
            if (!history.halted) history.seenCursors.delete(cursorKey);
            if (isCurrentRoomHistoryLoad(room, channel, token, history)) {
                setStatus('Earlier messages could not be loaded. ' + errorMessage(error), true);
                if (!pageLoaded) renderView({ room: { viewport, scrollBehavior: 'preserve', focusComposer: Boolean(viewport?.inputFocused) } });
            }
        } finally {
            history.loading = false;
            if (history.next && !history.halted && isCurrentRoomHistoryLoad(room, channel, token, history)) {
                queueRoomHistoryLoad(room, channel, token);
            }
        }
    }

    async function loadRoom(room, requestedChannel = activeChannel(room)) {
        let channel = channelForRoom(room, requestedChannel?.id ?? state.activeChannelId);
        const channelId = channel?.id ?? null;
        const key = conversationKey(room.id, channelId);
        state.activeChannelId = channelId;
        const token = ++state.roomLoadToken;
        cancelRoomHistoryLoad(room.id, channelId);
        setStatus('Loading ' + (channel ? '#' + channel.name : 'room') + ' history…');
        try {
            const subscribe = channelId && typeof state.cloud.subscribeToChannel === 'function'
                ? state.cloud.subscribeToChannel.bind(state.cloud)
                : state.cloud.subscribeToRoom.bind(state.cloud);
            const subscriptionArgs = channelId && typeof state.cloud.subscribeToChannel === 'function'
                ? [room.remoteId, channelId]
                : [room.remoteId];
            await subscribe(...subscriptionArgs, (event) => {
                if (state.route !== 'room' || state.activeRoomId !== room.id || state.activeChannelId !== channelId) return;
                const viewport = captureRoomViewport(room.id, channelId);
                const incoming = mapMessage(event, channelId);
                const wasKnown = Boolean(state.messagesByRoom.get(key)?.has(incoming.id));
                mergeMessages(room.id, [event], false, channelId);
                renderView({ room: { viewport, scrollBehavior: viewport?.nearBottom ? 'bottom' : 'preserve' } });
                if (event._relay_event_type === 'INSERT' && !wasKnown && incoming.authorUniqueId && incoming.authorUniqueId !== state.profile?.uniqueId) {
                    announce(incoming.authorDisplayName + ' sent a new message in ' + (channel ? '#' + channel.name : room.name) + '.');
                }
                if (event._relay_event_type === 'INSERT' && viewport?.nearBottom) scheduleChannelRead(room, channel);
            }, (event) => {
                if (state.route !== 'room' || state.activeRoomId !== room.id || state.activeChannelId !== channelId) return;
                receiveTyping(room, channel, event);
            }, (event) => {
                if (state.route !== 'room' || state.activeRoomId !== room.id || state.activeChannelId !== channelId) return;
                const viewport = captureRoomViewport(room.id, channelId);
                if (!applyReactionEvent(room.id, channelId, event)) return;
                renderView({ room: { viewport, scrollBehavior: 'preserve' } });
            }, () => {
                const currentRoom = state.rooms.find((candidate) => candidate.id === room.id);
                if (currentRoom?.kind === 'community') void refreshRoomChannels(currentRoom, { quiet: true });
            });
            const [result, membersResult, channelsResult] = await Promise.all([
                state.cloud.listMessages(room.remoteId, null, channelId),
                state.cloud.listRoomMembers(room.remoteId).catch(() => null),
                room.kind === 'community'
                    ? state.cloud.listChannels(room.remoteId, { includeArchived: true }).catch(() => null)
                    : Promise.resolve(null)
            ]);
            if (token !== state.roomLoadToken || state.activeRoomId !== room.id || state.activeChannelId !== channelId) return;
            if (channelsResult?.channels) {
                const currentRoom = replaceRoomChannels(room.id, channelsResult.channels);
                const refreshedChannel = currentRoom ? channelForRoom(currentRoom, channelId) : null;
                if (!channel?.archived && refreshedChannel?.archived) {
                    await selectChannel(room.id, defaultChannelFor(currentRoom)?.id ?? null);
                    return;
                }
                channel = refreshedChannel ?? channel;
            }
            if (membersResult?.members) {
                state.memberDirectoryByRoom.set(room.id, new Map(
                    membersResult.members
                        .filter((member) => member?.unique_id && member?.account_kind === 'registered')
                        .map((member) => [member.unique_id, member])
                ));
            }
            const initialPage = Array.isArray(result?.messages) ? result.messages : [];
            mergeMessages(room.id, initialPage, false, channelId);
            const history = createRoomHistoryState(result?.next_cursor ?? null, token);
            history.loadedMessages = initialPage.length;
            state.cursorsByRoom.set(key, history);
            void state.store?.saveActiveRoom(room.id, channelId);
            renderAll({ room: { scrollBehavior: 'bottom' } });
            scheduleChannelRead(room, channel, 0);
            if (history.next) {
                setStatus('Loading earlier messages… ' + initialPage.length + ' loaded');
                queueRoomHistoryLoad(room, channel, token);
            } else {
                setStatus('');
            }
        } catch (error) {
            if (token !== state.roomLoadToken) return;
            setStatus('Room history could not be loaded. ' + errorMessage(error), true);
            renderAll();
        }
    }

    async function loadEarlierMessages(room, channel = activeChannel(room)) {
        const history = state.cursorsByRoom.get(conversationKey(room.id, channel?.id ?? null));
        if (!history?.next || history.loading || history.halted) return;
        if (history.autoTimer) window.clearTimeout(history.autoTimer);
        history.autoTimer = null;
        setStatus('Loading earlier messages…');
        await loadNextHistoryPage(room, channel, history.token, false);
    }

    async function loadFriends(quiet = false) {
        if (!state.auth.userId) return;
        try {
            const result = await state.cloud.listFriends();
            state.friends = result.friends ?? [];
        } catch (error) {
            if (!quiet) setStatus('Friends could not be loaded. ' + errorMessage(error), true);
        }
    }

    async function loadInbox(quiet = false) {
        if (!state.auth.userId || !state.cloud) return;
        const userId = state.auth.userId;
        const token = ++state.inboxLoadToken;
        try {
            const result = await state.cloud.listInbox();
            if (token !== state.inboxLoadToken || userId !== state.auth.userId) return;
            const sourceEntries = Array.isArray(result?.channels) ? result.channels : (result?.rooms ?? []);
            const entries = new Map();
            for (const entry of sourceEntries) {
                if (typeof entry?.room_id !== 'string') continue;
                const room = state.rooms.find((candidate) => candidate.remoteId === entry.room_id);
                const channelId = typeof entry?.channel_id === 'string'
                    ? entry.channel_id
                    : defaultChannelFor(room)?.id ?? null;
                if (!channelId) continue;
                entries.set(conversationKey(entry.room_id, channelId), {
                    unreadCount: Math.max(0, Number(entry.unread_count) || 0),
                    lastMessageAt: typeof entry.last_message_at === 'string' ? entry.last_message_at : null
                });
            }
            state.inboxByChannel = entries;
            for (const room of state.rooms) {
                const activity = roomLastMessageAt(room);
                if (activity && roomActivityTime({ lastMessageAt: activity }) >= roomActivityTime(room)) {
                    room.lastMessageAt = activity;
                }
            }
            sortRoomsByActivity();
        } catch (error) {
            if (!quiet) setStatus('Inbox activity could not be loaded. ' + errorMessage(error), true);
        }
    }

    function scheduleChannelRead(room, channel = activeChannel(room), delay = 800) {
        const channelId = channel?.id ?? null;
        if (!room || !channelId || !state.auth.userId || !state.cloud) return;
        const key = conversationKey(room.id, channelId);
        const prior = state.channelReadTimers.get(key);
        if (prior) window.clearTimeout(prior);
        const timer = window.setTimeout(async () => {
            state.channelReadTimers.delete(key);
            try {
                await state.cloud.markRoomRead(room.remoteId, channelId);
                await loadInbox(true);
                if (!state.auth.userId) return;
                if (state.route === 'inbox') renderAll(); else renderSidebar();
            } catch {
                // Read markers are a convenience. The next safe refresh retries
                // without interrupting a person who is actively reading.
            }
        }, delay);
        state.channelReadTimers.set(key, timer);
    }

    async function loadServiceStatus(quiet = false) {
        if (!state.auth.userId) return;
        try {
            const result = await state.cloud.serviceStatus();
            state.serviceStatus = result.status ?? {};
        } catch (error) {
            if (!quiet) setStatus('Relay service status could not be loaded. ' + errorMessage(error), true);
        }
    }

    async function requestFriend(uniqueId) {
        const value = normalizeText(uniqueId).toUpperCase();
        if (!value) { setStatus('Enter a person’s Unique ID first.', true); return; }
        try {
            await state.cloud.requestFriend(value);
            await loadFriends();
            renderAll();
            setStatus('Friend request sent.');
        } catch (error) { setStatus(errorMessage(error), true); }
    }

    async function acceptFriend(uniqueId) {
        try { await state.cloud.acceptFriend(uniqueId); await loadFriends(); renderAll(); setStatus('Friend request accepted.'); }
        catch (error) { setStatus(errorMessage(error), true); }
    }

    async function removeFriend(uniqueId) {
        try { await state.cloud.removeFriend(uniqueId); await loadFriends(); renderAll(); setStatus('Friend connection removed.'); }
        catch (error) { setStatus(errorMessage(error), true); }
    }

    async function loadPublicRooms(query = '') {
        try {
            const result = await state.cloud.listPublicRooms(query);
            state.publicRooms = result.rooms ?? [];
            if (state.route === 'discover') renderView();
        } catch (error) { setStatus('Public rooms could not be loaded. ' + errorMessage(error), true); }
    }

    async function joinPublicRoom(room) {
        try {
            const result = await state.cloud.joinRoom({ roomName: room.name, password: '' });
            const joined = mapRoom(result.room ?? result);
            const index = state.rooms.findIndex((candidate) => candidate.id === joined.id);
            if (index >= 0) state.rooms[index] = joined; else state.rooms.push(joined);
            await state.store.saveRoom(joined);
            await selectRoom(joined.id);
            setStatus('Joined ' + joined.name + '.');
        } catch (error) { setStatus(errorMessage(error), true); }
    }

    async function startDirect(friend) {
        try {
            const result = await state.cloud.createDirect(friend.unique_id);
            const direct = mapRoom(result.room ?? result);
            const index = state.rooms.findIndex((candidate) => candidate.id === direct.id);
            if (index >= 0) state.rooms[index] = direct; else state.rooms.push(direct);
            await state.store.saveRoom(direct);
            if (dom.directDialog.open) dom.directDialog.close();
            await selectRoom(direct.id);
            setStatus('Direct conversation ready.');
        } catch (error) { setStatus(errorMessage(error), true); }
    }

    function openRoomDialog(mode) {
        setMobileDrawer(false);
        dom.roomForm.reset();
        dom.roomDialogError.textContent = '';
        dom.roomDialogMode.value = mode;
        const isCreate = mode === 'create';
        dom.roomCreateFields.hidden = !isCreate;
        dom.roomJoinFields.hidden = isCreate;
        dom.roomDialogKicker.textContent = isCreate ? 'NEW ROOM' : 'JOIN A ROOM';
        dom.roomDialogTitle.textContent = isCreate ? 'Create a room' : 'Join a room';
        dom.submitRoomDialog.textContent = isCreate ? 'Create room' : 'Join room';
        dom.roomColorsInput.checked = true;
        updateRoomPasswordVisibility();
        if (!dom.roomDialog.open) dom.roomDialog.showModal();
        window.setTimeout(() => (isCreate ? dom.roomNameInput : dom.joinRoomNameInput).focus(), 0);
    }

    function updateRoomPasswordVisibility() {
        dom.roomPasswordWrap.hidden = dom.roomAccessInput.value !== 'private';
    }

    async function submitRoomDialog() {
        const mode = dom.roomDialogMode.value;
        dom.roomDialogError.textContent = '';
        dom.submitRoomDialog.disabled = true;
        try {
            if (mode === 'create') {
                const accessMode = dom.roomAccessInput.value;
                const password = dom.roomPasswordInput.value;
                if (accessMode === 'private') {
                    const issue = passwordError(password);
                    if (issue) throw new Error(issue);
                }
                const requestedName = normalizeText(dom.roomNameInput.value);
                const result = await state.cloud.createRoom({
                    name: requestedName,
                    accessMode,
                    password,
                    allowAuthorColors: dom.roomColorsInput.checked,
                    assistantEnabled: dom.roomAssistantInput.checked,
                    aiUserEnabled: dom.roomAiUserInput.checked
                });
                const room = mapRoom(result.room ?? result);
                state.rooms = [room, ...state.rooms.filter((candidate) => candidate.id !== room.id)];
                await state.store.saveRoom(room);
                dom.roomDialog.close();
                await selectRoom(room.id);
                setStatus('Created ' + room.name + '.');
            } else {
                const result = await state.cloud.joinRoom({ roomName: normalizeText(dom.joinRoomNameInput.value), password: dom.joinRoomPasswordInput.value });
                const room = mapRoom(result.room ?? result);
                const index = state.rooms.findIndex((candidate) => candidate.id === room.id);
                if (index >= 0) state.rooms[index] = room; else state.rooms.unshift(room);
                await state.store.saveRoom(room);
                dom.roomDialog.close();
                await selectRoom(room.id);
                setStatus('Joined ' + room.name + '.');
            }
        } catch (error) {
            dom.roomDialogError.textContent = errorMessage(error);
        } finally {
            dom.submitRoomDialog.disabled = false;
        }
    }

    function appConnectionRooms() {
        return state.rooms.filter((room) => room.kind === 'community'
            && !room.archived
            && Array.isArray(room.channels)
            && room.channels.some((channel) => !channel.archived && !channel.isHidden));
    }

    function populateAppConnectionChannels() {
        const room = state.rooms.find((candidate) => candidate.id === dom.appConnectionRoom.value);
        const previous = dom.appConnectionChannel.value;
        const channels = room?.channels?.filter((channel) => !channel.archived && !channel.isHidden) ?? [];
        dom.appConnectionChannel.replaceChildren();
        for (const channel of channels) {
            const option = element('option', {
                value: channel.id,
                text: '#' + channel.name
            });
            dom.appConnectionChannel.append(option);
        }
        if (channels.some((channel) => channel.id === previous)) {
            dom.appConnectionChannel.value = previous;
        }
        const available = Boolean(room && channels.length);
        dom.appConnectionChannel.disabled = !available;
        dom.appConnectionCreate.disabled = !available;
    }

    function populateAppConnectionRooms() {
        const rooms = appConnectionRooms();
        const previous = dom.appConnectionRoom.value;
        dom.appConnectionRoom.replaceChildren();
        if (!rooms.length) {
            dom.appConnectionRoom.append(element('option', {
                value: '',
                text: 'Join a community before pairing an app'
            }));
            dom.appConnectionRoom.disabled = true;
            populateAppConnectionChannels();
            return;
        }
        dom.appConnectionRoom.disabled = false;
        for (const room of rooms) {
            dom.appConnectionRoom.append(element('option', {
                value: room.id,
                text: room.name
            }));
        }
        if (rooms.some((room) => room.id === previous)) dom.appConnectionRoom.value = previous;
        populateAppConnectionChannels();
    }

    function appConnectionStatusCopy(connection) {
        if (connection.status === 'active') {
            return connection.last_used_at
                ? 'Active · last used ' + formatDate(connection.last_used_at)
                : 'Active · waiting for the app';
        }
        if (connection.status === 'pending') {
            const expiresAt = connection.pairing_expires_at;
            return expiresAt && new Date(expiresAt).getTime() > Date.now()
                ? 'Pairing code expires ' + formatDate(expiresAt)
                : 'Pairing code expired';
        }
        return 'Revoked';
    }

    function renderAppConnections() {
        dom.appConnectionList.replaceChildren();
        if (!state.appConnections.length) {
            dom.appConnectionList.append(element('p', {
                className: 'field-help',
                text: 'No apps are connected yet.'
            }));
            return;
        }
        for (const connection of state.appConnections) {
            const connectionId = typeof connection.connection_id === 'string' ? connection.connection_id : '';
            if (!connectionId) continue;
            const row = element('article', { className: 'app-connection-row' });
            const copy = element('div', { className: 'person-row-copy' });
            copy.append(
                element('strong', { text: connection.app_name ?? 'Connected app' }),
                element('small', {
                    text: (connection.room_name ?? 'Community')
                        + ' · #'
                        + (connection.channel_name ?? 'channel')
                }),
                element('small', { text: appConnectionStatusCopy(connection) })
            );

            const controls = element('div', { className: 'app-connection-controls' });
            const toggleLabel = element('label', { className: 'switch-row compact-switch' });
            const toggle = document.createElement('input');
            toggle.type = 'checkbox';
            toggle.checked = connection.typing_enabled === true;
            toggle.disabled = connection.status === 'revoked';
            toggle.addEventListener('change', () => void setAppConnectionTyping(connection, toggle.checked));
            toggleLabel.append(toggle, element('span', { text: 'Typing' }));
            controls.append(toggleLabel);
            if (connection.status !== 'revoked') {
                controls.append(button('Revoke', 'small-button danger', () => void revokeAppConnection(connection)));
            }
            row.append(copy, controls);
            dom.appConnectionList.append(row);
        }
    }

    async function loadAppConnections(quiet = false) {
        if (!state.auth.userId || typeof state.cloud?.listExternalAppConnections !== 'function') return;
        const token = ++state.appConnectionLoadToken;
        try {
            const result = await state.cloud.listExternalAppConnections();
            if (token !== state.appConnectionLoadToken || !state.auth.userId) return;
            state.appConnections = Array.isArray(result?.connections) ? result.connections : [];
            renderAppConnections();
        } catch (error) {
            if (!quiet) dom.profileError.textContent = errorMessage(error);
        }
    }

    async function createAppPairing() {
        const room = state.rooms.find((candidate) => candidate.id === dom.appConnectionRoom.value);
        const channelId = dom.appConnectionChannel.value;
        const appName = normalizeText(dom.appConnectionName.value);
        if (!room || !channelId) {
            dom.profileError.textContent = 'Choose a community and visible channel first.';
            return;
        }
        if (!appName) {
            dom.profileError.textContent = 'Give the app a name first.';
            return;
        }
        dom.profileError.textContent = '';
        dom.appConnectionCreate.disabled = true;
        try {
            const result = await state.cloud.createExternalAppPairing({
                roomId: room.remoteId,
                channelId,
                appName,
                typingEnabled: dom.appConnectionTyping.checked
            });
            const pairingCode = typeof result?.pairing_code === 'string' ? result.pairing_code : '';
            if (!pairingCode) throw new Error('Relay could not create a pairing code.');
            dom.appPairingCode.value = pairingCode;
            dom.appPairingError.textContent = '';
            if (!dom.appPairingDialog.open) dom.appPairingDialog.showModal();
            dom.appConnectionName.value = '';
            await loadAppConnections(true);
            setStatus('One-time pairing code created.');
        } catch (error) {
            dom.profileError.textContent = errorMessage(error);
        } finally {
            populateAppConnectionChannels();
        }
    }

    async function setAppConnectionTyping(connection, typingEnabled) {
        const connectionId = typeof connection?.connection_id === 'string' ? connection.connection_id : '';
        if (!connectionId) return;
        try {
            await state.cloud.setExternalAppConnectionTyping({
                connectionId,
                typingEnabled: Boolean(typingEnabled)
            });
            await loadAppConnections(true);
            setStatus(typingEnabled ? 'Live typing enabled for that app.' : 'Live typing paused for that app.');
        } catch (error) {
            dom.profileError.textContent = errorMessage(error);
            await loadAppConnections(true);
        }
    }

    async function revokeAppConnection(connection) {
        const connectionId = typeof connection?.connection_id === 'string' ? connection.connection_id : '';
        const name = connection?.app_name ?? 'this app';
        if (!connectionId || !window.confirm('Revoke ' + name + '? It will lose access immediately.')) return;
        try {
            await state.cloud.revokeExternalAppConnection({ connectionId });
            await loadAppConnections(true);
            setStatus('Connected app revoked.');
        } catch (error) {
            dom.profileError.textContent = errorMessage(error);
        }
    }

    async function copyAppPairingCode() {
        const code = dom.appPairingCode.value;
        if (!code) return;
        try {
            await navigator.clipboard.writeText(code);
            dom.appPairingError.textContent = 'Pairing code copied.';
        } catch {
            dom.appPairingCode.focus();
            dom.appPairingCode.select();
            dom.appPairingError.textContent = 'Select and copy the code manually.';
        }
    }

    function closeAppPairingDialog() {
        if (dom.appPairingDialog.open) dom.appPairingDialog.close();
    }

    function openProfileDialog() {
        const profile = state.profile;
        if (!profile) return;
        setMobileDrawer(false);
        dom.profileDialogAvatar.textContent = initials(profile.displayName);
        dom.profileDialogCurrentName.textContent = profile.displayName;
        dom.profileDialogCurrentId.textContent = profile.uniqueId;
        dom.profileDisplayName.value = profile.displayName;
        dom.profileColor.value = profile.messageColor;
        dom.profileShowCreated.checked = profile.showCreatedAt;
        dom.profileShowAliases.checked = profile.showAliases;
        dom.profileVisibility.checked = profile.profileVisibility === 'lookup';
        dom.profileError.textContent = '';
        dom.appConnectionName.value = '';
        dom.appConnectionTyping.checked = true;
        populateAppConnectionRooms();
        renderAppConnections();
        dom.platformAdminPanel.hidden = !state.isSiteAdmin;
        dom.platformAdminAssign.hidden = state.siteRole !== 'owner';
        dom.platformAdminList.replaceChildren();
        if (!dom.profileDialog.open) dom.profileDialog.showModal();
        void loadAppConnections(true);
        if (state.isSiteAdmin) void loadPlatformAdmins();
    }

    async function openPublicProfile(uniqueId) {
        const normalizedId = normalizeText(uniqueId).toUpperCase();
        if (!normalizedId) return;
        dom.profileViewError.textContent = '';
        dom.profileViewContent.replaceChildren(element('p', { className: 'field-help', text: 'Loading profile…' }));
        if (!dom.profileViewDialog.open) dom.profileViewDialog.showModal();
        try {
            const result = await state.cloud.getProfile(normalizedId);
            const profile = result.profile ?? result;
            const identity = element('div', { className: 'profile-view-identity' });
            identity.append(element('span', { className: 'profile-avatar large', text: initials(profile.display_name) }));
            const copy = element('div');
            copy.append(element('strong', { text: profile.display_name ?? 'Relay member' }), element('small', { text: profile.unique_id ?? normalizedId }));
            identity.append(copy);

            const facts = element('div', { className: 'profile-facts' });
            facts.append(element('div', { className: 'profile-fact' }, [element('span', { text: 'Account type' }), element('strong', { text: profile.account_kind === 'registered' ? 'Registered account' : 'Archived account' })]));
            if (profile.created_at) {
                facts.append(element('div', { className: 'profile-fact' }, [element('span', { text: 'Created' }), element('strong', { text: formatDate(profile.created_at, { dateStyle: 'medium' }) })]));
            }
            const aliases = Array.isArray(profile.aliases) ? profile.aliases : [];
            const aliasSection = element('section', { className: 'alias-list' });
            if (aliases.length) {
                aliasSection.append(element('span', { className: 'section-kicker', text: 'ALSO KNOWN AS' }));
                for (const alias of aliases) {
                    aliasSection.append(element('div', { className: 'alias-row' }, [element('strong', { text: alias.display_name ?? 'Previous name' }), element('span', { text: alias.changed_at ? formatDate(alias.changed_at, { dateStyle: 'medium' }) : '' })]));
                }
            }
            dom.profileViewContent.replaceChildren(identity, facts, aliasSection);
        } catch (error) {
            dom.profileViewError.textContent = errorMessage(error);
        }
    }

    function guideCard(title, copy) {
        return element('article', { className: 'guide-card' }, [element('strong', { text: title }), element('p', { text: copy })]);
    }

    function roomGuideSummary(room, channel = activeChannel(room)) {
        const messages = messagesFor(room.id, channel?.id ?? null);
        const scopeName = room.kind === 'direct' ? 'this conversation' : '#' + (channel?.name ?? room.name);
        if (!messages.length) return 'No messages have been sent in ' + scopeName + ' yet. Start the conversation and Relay Guide can provide a private channel snapshot here.';
        const participants = new Set(messages.map((message) => message.authorDisplayName).filter(Boolean));
        const stopWords = new Set(['about', 'after', 'again', 'also', 'and', 'are', 'been', 'but', 'can', 'for', 'from', 'have', 'into', 'just', 'not', 'that', 'the', 'their', 'then', 'they', 'this', 'with', 'your']);
        const counts = new Map();
        for (const message of messages.slice(-160)) {
            for (const word of String(message.body).toLocaleLowerCase().match(/[a-z][a-z0-9_-]{2,}/g) ?? []) {
                if (!stopWords.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
            }
        }
        const topics = Array.from(counts.entries()).sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).slice(0, 4).map(([word]) => word);
        const last = messages.at(-1);
        const topicCopy = topics.length ? ' Common recent topics: ' + topics.join(', ') + '.' : '';
        return messages.length + ' messages from ' + participants.size + ' participant' + (participants.size === 1 ? '' : 's') + '. Last activity ' + formatDate(last?.createdAt, { dateStyle: 'medium', timeStyle: 'short' }) + '.' + topicCopy;
    }

    function openGuide() {
        const room = activeRoom();
        dom.guideContent.replaceChildren();
        if (state.route === 'room' && room) {
            dom.guideContent.append(guideCard('Community controls', 'Open People to view community members. Every member can inspect settings; hosts and moderators control changes, channels, and safety actions.'));
            if (room.assistantEnabled) {
                dom.guideContent.append(guideCard('Private channel snapshot', roomGuideSummary(room)));
                dom.guideContent.append(guideCard('How this works', 'This no-cost Relay Guide snapshot is computed in your browser from the selected channel messages you can already see. It does not send the transcript to a third-party AI service.'));
            } else {
                dom.guideContent.append(guideCard('Room snapshots are off', 'A host or moderator can enable the AI assistant setting to make private, on-device room snapshots available in this room.'));
            }
        } else if (state.route === 'friends') {
            dom.guideContent.append(guideCard('Connect safely', 'Add a friend with their short Unique ID. They decide whether to accept, and either person can remove the connection at any time.'));
        } else if (state.route === 'discover') {
            dom.guideContent.append(guideCard('Find a public room', 'Only public rooms appear in Discover. Private rooms are never listed; join them with the exact room name and password.'));
        } else {
            dom.guideContent.append(
                guideCard('Start a conversation', 'Create a public room to make it discoverable, or a private room to require a password. Use Rooms on a phone to reach your conversations.'),
                guideCard('Need a shortcut?', 'Search Relay from the header to jump between rooms, direct messages, friends, and pages.')
            );
        }
        if (!dom.guideDialog.open) dom.guideDialog.showModal();
    }

    async function saveProfile() {
        const displayName = normalizeText(dom.profileDisplayName.value);
        if (!displayName) { dom.profileError.textContent = 'Choose a display name.'; return; }
        try {
            const result = await state.cloud.updateProfile({
                displayName,
                messageColorKey: dom.profileColor.value,
                profileVisibility: dom.profileVisibility.checked ? 'lookup' : 'private',
                showCreatedAt: dom.profileShowCreated.checked,
                showAliases: dom.profileShowAliases.checked
            });
            state.profile = mapProfile(result.profile ?? result);
            await state.store.saveProfile(state.profile);
            dom.profileDialog.close();
            renderAll();
            setStatus('Profile saved.');
        } catch (error) { dom.profileError.textContent = errorMessage(error); }
    }

    async function loadPlatformAdmins() {
        try {
            const result = await state.cloud.listPlatformAdmins();
            state.siteRole = result.site_role ?? state.siteRole;
            dom.platformAdminList.replaceChildren();
            for (const admin of result.administrators ?? []) {
                const row = element('div', { className: 'platform-admin-row' });
                const label = element('div', { className: 'person-row-copy' });
                label.append(element('strong', { text: admin.display_name }), element('small', { text: (admin.unique_id ?? '—') + ' · ' + admin.role }));
                row.append(label);
                if (state.siteRole === 'owner' && admin.role === 'admin' && !admin.is_self) {
                    row.append(button('Remove', 'small-button danger', () => void revokePlatformAdmin(admin.unique_id)));
                } else {
                    row.append(element('span', { className: 'person-role', text: admin.role }));
                }
                dom.platformAdminList.append(row);
            }
        } catch (error) { dom.profileError.textContent = errorMessage(error); }
    }

    async function grantPlatformAdmin() {
        const uniqueId = normalizeText(dom.platformAdminUniqueId.value).toUpperCase();
        if (!uniqueId) { dom.profileError.textContent = 'Enter a registered account’s Unique ID.'; return; }
        try {
            await state.cloud.grantPlatformAdmin(uniqueId);
            dom.platformAdminUniqueId.value = '';
            await loadPlatformAdmins();
            dom.profileError.textContent = 'Administrator assigned.';
        } catch (error) { dom.profileError.textContent = errorMessage(error); }
    }

    async function revokePlatformAdmin(uniqueId) {
        if (!window.confirm('Remove administrator access from ' + uniqueId + '?')) return;
        try { await state.cloud.revokePlatformAdmin(uniqueId); await loadPlatformAdmins(); dom.profileError.textContent = 'Administrator removed.'; }
        catch (error) { dom.profileError.textContent = errorMessage(error); }
    }

    function openSettingsDialog() {
        const room = activeRoom();
        if (!room) return;
        const isCommunityRoom = room.kind !== 'direct';
        const canEdit = isCommunityRoom && Boolean(roomCapabilities(room).can_edit_room);
        dom.settingsRoomName.value = room.name;
        dom.settingsRoomAccess.value = room.accessMode;
        dom.settingsRoomPassword.value = '';
        dom.settingsRoomColors.checked = room.allowAuthorColors;
        dom.settingsRoomAssistant.checked = room.assistantEnabled;
        dom.settingsRoomAiUser.checked = room.aiUserEnabled;
        dom.settingsTypingPreview.checked = room.typingPreviewEnabled;
        dom.settingsError.textContent = '';
        dom.settingsPermissionNote.textContent = canEdit
            ? 'Room hosts and moderators can update room settings.'
            : state.isSiteAdmin ? 'You are viewing this as a platform administrator. Room settings remain host/moderator-only.' : 'Only the room host or a moderator can update settings.';
        for (const input of [dom.settingsRoomName, dom.settingsRoomAccess, dom.settingsRoomPassword, dom.settingsRoomColors, dom.settingsRoomAssistant, dom.settingsRoomAiUser, dom.settingsTypingPreview]) input.disabled = !canEdit;
        dom.saveSettings.hidden = !canEdit;
        dom.aiUserManagement.hidden = !canEdit;
        dom.roomSafetyManagement.hidden = !isCommunityRoom || !Boolean(roomCapabilities(room).can_moderate);
        dom.roomActivityManagement.hidden = !isCommunityRoom || !Boolean(roomCapabilities(room).can_moderate);
        dom.leaveRoomPanel.hidden = !isCommunityRoom;
        dom.hostDeleteRoomPanel.hidden = !isCommunityRoom || !Boolean(roomCapabilities(room).can_delete_room);
        dom.platformCloseRoomPanel.hidden = !state.isSiteAdmin;
        dom.platformCloseReason.value = '';
        updateSettingsPasswordVisibility();
        if (!dom.settingsDialog.open) dom.settingsDialog.showModal();
        if (canEdit) void loadAiUsers(room);
        if (isCommunityRoom && roomCapabilities(room).can_moderate) void loadRoomBans(room);
        if (isCommunityRoom && roomCapabilities(room).can_moderate) void loadRoomModerationEvents(room);
    }

    function updateSettingsPasswordVisibility() {
        dom.settingsPasswordWrap.hidden = dom.settingsRoomAccess.value !== 'private';
    }

    async function saveRoomSettings() {
        const room = activeRoom();
        if (!room) return;
        const password = dom.settingsRoomPassword.value;
        if (dom.settingsRoomAccess.value === 'private' && password) {
            const issue = passwordError(password);
            if (issue) { dom.settingsError.textContent = issue; return; }
        }
        try {
            const result = await state.cloud.updateRoom({
                roomId: room.remoteId,
                name: normalizeText(dom.settingsRoomName.value),
                accessMode: dom.settingsRoomAccess.value,
                password,
                allowAuthorColors: dom.settingsRoomColors.checked,
                assistantEnabled: dom.settingsRoomAssistant.checked,
                aiUserEnabled: dom.settingsRoomAiUser.checked,
                typingPreviewEnabled: dom.settingsTypingPreview.checked
            });
            const updated = mapRoom(result.room ?? result);
            const index = state.rooms.findIndex((candidate) => candidate.id === updated.id);
            if (index >= 0) state.rooms[index] = updated;
            await state.store.saveRoom(updated);
            dom.settingsDialog.close();
            renderAll();
            setStatus('Room settings saved.');
        } catch (error) { dom.settingsError.textContent = errorMessage(error); }
    }

    function renderAiUsers(room) {
        if (!room || activeRoom()?.id !== room.id) return;
        const aiUsers = state.aiUsersByRoom.get(room.id) ?? [];
        dom.aiUserList.replaceChildren();
        if (!aiUsers.length) {
            dom.aiUserList.append(element('p', { className: 'field-help', text: 'No AI users have been added yet.' }));
            return;
        }
        for (const aiUser of aiUsers) {
            const row = element('div', { className: 'ai-user-row' });
            const copy = element('div', { className: 'person-row-copy' });
            copy.append(element('strong', { text: aiUser.display_name ?? 'Relay AI user' }), element('small', { text: '@' + (aiUser.handle ?? 'relay_ai') + ' · ' + (aiUser.enabled ? 'active' : 'paused') }));
            const actions = element('div', { className: 'content-row-actions' });
            actions.append(button(aiUser.enabled ? 'Pause' : 'Enable', 'small-button', () => void setAiUserEnabled(room, aiUser, !aiUser.enabled)));
            actions.append(button('Remove', 'small-button danger', () => void removeAiUser(room, aiUser)));
            row.append(copy, actions);
            dom.aiUserList.append(row);
        }
    }

    async function loadAiUsers(room = activeRoom()) {
        if (!room || !roomCapabilities(room).can_manage_ai) return;
        try {
            const result = await state.cloud.listAiUsers(room.remoteId);
            state.aiUsersByRoom.set(room.id, result.ai_users ?? []);
            renderAiUsers(room);
        } catch (error) {
            dom.aiUserList.replaceChildren(element('p', { className: 'form-error', text: errorMessage(error) }));
        }
    }

    async function addAiUser() {
        const room = activeRoom();
        if (!room || !roomCapabilities(room).can_manage_ai) return;
        const displayName = normalizeText(dom.aiUserDisplayName.value);
        if (!displayName) { dom.settingsError.textContent = 'Enter an AI user name.'; return; }
        dom.addAiUser.disabled = true;
        try {
            await state.cloud.addAiUser({
                roomId: room.remoteId,
                displayName,
                handle: normalizeText(dom.aiUserHandle.value) || undefined
            });
            room.aiUserEnabled = true;
            dom.settingsRoomAiUser.checked = true;
            dom.aiUserDisplayName.value = '';
            dom.aiUserHandle.value = '';
            await loadAiUsers(room);
            setStatus('AI user added. Existing chat history stays unchanged.');
        } catch (error) { dom.settingsError.textContent = errorMessage(error); }
        finally { dom.addAiUser.disabled = false; }
    }

    async function setAiUserEnabled(room, aiUser, enabled) {
        try {
            await state.cloud.updateAiUser({ roomId: room.remoteId, aiUserId: aiUser.id, enabled });
            await loadAiUsers(room);
            setStatus(enabled ? 'AI user enabled.' : 'AI user paused.');
        } catch (error) { dom.settingsError.textContent = errorMessage(error); }
    }

    async function removeAiUser(room, aiUser) {
        if (!window.confirm('Remove ' + (aiUser.display_name ?? 'this AI user') + '? Their existing messages will remain in the room history.')) return;
        try {
            await state.cloud.removeAiUser({ roomId: room.remoteId, aiUserId: aiUser.id });
            await loadAiUsers(room);
            setStatus('AI user removed. Existing chat history remains.');
        } catch (error) { dom.settingsError.textContent = errorMessage(error); }
    }

    function renderRoomBans(room) {
        if (!room || activeRoom()?.id !== room.id) return;
        const bans = state.bansByRoom.get(room.id) ?? [];
        dom.roomBanList.replaceChildren();
        if (!bans.length) {
            dom.roomBanList.append(element('p', { className: 'field-help', text: 'No active bans in this room.' }));
            return;
        }
        for (const ban of bans) {
            const row = element('div', { className: 'ai-user-row' });
            const copy = element('div', { className: 'person-row-copy' });
            const duration = ban.expires_at ? 'until ' + formatDate(ban.expires_at, { dateStyle: 'medium' }) : 'permanent';
            copy.append(element('strong', { text: ban.display_name ?? 'Relay member' }), element('small', { text: (ban.unique_id ?? '—') + ' · ' + duration + (ban.reason ? ' · ' + ban.reason : '') }));
            row.append(copy, button('Unban', 'small-button', () => void unbanRoomMember(room, ban)));
            dom.roomBanList.append(row);
        }
    }

    async function loadRoomBans(room = activeRoom()) {
        if (!room || !roomCapabilities(room).can_moderate) return;
        try {
            const result = await state.cloud.listRoomBans(room.remoteId);
            state.bansByRoom.set(room.id, result.bans ?? []);
            renderRoomBans(room);
        } catch (error) {
            dom.roomBanList.replaceChildren(element('p', { className: 'form-error', text: errorMessage(error) }));
        }
    }

    async function unbanRoomMember(room, ban) {
        if (!window.confirm('Restore ' + (ban.display_name ?? 'this member') + ' to ' + room.name + '?')) return;
        try {
            await state.cloud.unbanMember({ roomId: room.remoteId, uniqueId: ban.unique_id });
            await loadRoomBans(room);
            setStatus('Ban removed. The member can join again if they have room access.');
        } catch (error) { dom.settingsError.textContent = errorMessage(error); }
    }

    function moderationActionText(event) {
        const labels = {
            moderator_assigned: 'assigned moderator access',
            moderator_removed: 'removed moderator access',
            host_transferred: 'transferred host access',
            member_removed: 'removed a member',
            member_banned: 'banned a member',
            member_unbanned: 'removed a member ban',
            room_deleted: 'deleted the room',
            room_closed: 'closed the room',
            room_settings_updated: 'updated room settings',
            ai_user_added: 'added an AI user',
            ai_user_removed: 'removed an AI user',
            ai_user_enabled: 'enabled an AI user',
            ai_user_disabled: 'paused an AI user',
            message_removed: 'removed a message'
        };
        const actor = event.actor_display_name ?? 'System';
        const subject = event.subject_display_name ? ' · ' + event.subject_display_name : '';
        return actor + ' ' + (labels[event.action] ?? String(event.action ?? 'recorded an action').replaceAll('_', ' ')) + subject;
    }

    function renderModerationEvents(room) {
        if (!room || activeRoom()?.id !== room.id) return;
        const events = state.moderationByRoom.get(room.id) ?? [];
        dom.roomActivityList.replaceChildren();
        if (!events.length) {
            dom.roomActivityList.append(element('p', { className: 'field-help', text: 'No recorded moderation activity yet.' }));
            return;
        }
        for (const event of events) {
            const row = element('div', { className: 'ai-user-row' });
            const copy = element('div', { className: 'person-row-copy' });
            const reason = typeof event.metadata?.reason === 'string' && event.metadata.reason.trim() ? ' · ' + event.metadata.reason.trim() : '';
            copy.append(element('strong', { text: moderationActionText(event) }), element('small', { text: formatDate(event.created_at, { dateStyle: 'medium', timeStyle: 'short' }) + reason }));
            row.append(copy);
            dom.roomActivityList.append(row);
        }
    }

    async function loadRoomModerationEvents(room = activeRoom()) {
        if (!room || !roomCapabilities(room).can_moderate) return;
        try {
            const result = await state.cloud.listRoomModerationEvents(room.remoteId);
            state.moderationByRoom.set(room.id, result.events ?? []);
            renderModerationEvents(room);
        } catch (error) {
            dom.roomActivityList.replaceChildren(element('p', { className: 'form-error', text: errorMessage(error) }));
        }
    }

    async function deleteCurrentRoom() {
        const room = activeRoom();
        if (!room || !roomCapabilities(room).can_delete_room) return;
        if (!window.confirm('Delete ' + room.name + ' for every member? The chat history will be retained for safety and review.')) return;
        try {
            await state.cloud.deleteRoom(room.remoteId);
            stopTyping(room, activeChannel(room));
            clearRoomConversationState(room.id);
            state.rooms = state.rooms.filter((candidate) => candidate.id !== room.id);
            await state.store.removeRoom(room.id);
            dom.settingsDialog.close();
            state.activeRoomId = null;
            state.activeChannelId = null;
            await selectRoute('home');
            setStatus('Room deleted for all members.');
        } catch (error) { dom.settingsError.textContent = errorMessage(error); }
    }

    async function leaveCurrentRoom() {
        const room = activeRoom();
        if (!room || room.kind === 'direct') return;
        if (!window.confirm('Leave ' + room.name + '? You can rejoin a public room later, or a private room with its password.')) return;
        try {
            await state.cloud.leaveRoom(room.remoteId);
            stopTyping(room, activeChannel(room));
            clearRoomConversationState(room.id);
            state.rooms = state.rooms.filter((candidate) => candidate.id !== room.id);
            state.moderationByRoom.delete(room.id);
            await state.store.removeRoom(room.id);
            dom.settingsDialog.close();
            state.activeRoomId = null;
            state.activeChannelId = null;
            await selectRoute('home');
            setStatus('You left ' + room.name + '.');
        } catch (error) { dom.settingsError.textContent = errorMessage(error); }
    }

    async function closeRoomAsPlatformAdmin() {
        const room = activeRoom();
        if (!room || !state.isSiteAdmin) return;
        if (!window.confirm('Close ' + room.name + ' for every member? The chat history will be retained.')) return;
        try {
            await state.cloud.closeRoomAsPlatformAdmin({ roomId: room.remoteId, reason: normalizeText(dom.platformCloseReason.value) || null });
            stopTyping(room, activeChannel(room));
            clearRoomConversationState(room.id);
            state.rooms = state.rooms.filter((candidate) => candidate.id !== room.id);
            await state.store.removeRoom(room.id);
            dom.settingsDialog.close();
            state.activeRoomId = null;
            state.activeChannelId = null;
            await selectRoute('home');
            setStatus('Room closed for all members.');
        } catch (error) { dom.settingsError.textContent = errorMessage(error); }
    }

    async function openPeople() {
        const room = activeRoom();
        if (!room) return;
        if (dom.people.hidden) state.peopleReturnFocus = document.activeElement;
        dom.people.hidden = false;
        dom.peopleDrawerScrim.hidden = false;
        dom.app.classList.add('people-open');
        dom.headerPeopleButton.setAttribute('aria-expanded', 'true');
        setDrawerAccessibility();
        dom.peopleRoomName.textContent = room.name;
        dom.peopleContent.replaceChildren(element('p', { className: 'field-help', text: 'Loading members…' }));
        state.peopleRoomId = room.id;
        window.setTimeout(() => byId('close-people-button')?.focus(), 0);
        try {
            const result = await state.cloud.listRoomMembers(room.remoteId);
            if (state.peopleRoomId !== room.id) return;
            state.members = result.members ?? [];
            state.memberDirectoryByRoom.set(room.id, new Map(
                state.members
                    .filter((member) => member?.unique_id && member?.account_kind === 'registered')
                    .map((member) => [member.unique_id, member])
            ));
            renderPeople();
        } catch (error) {
            dom.peopleContent.replaceChildren(element('p', { className: 'form-error', text: errorMessage(error) }));
        }
    }

    function closePeople(restoreFocus = true) {
        state.peopleRoomId = null;
        dom.people.hidden = true;
        dom.peopleDrawerScrim.hidden = true;
        dom.app.classList.remove('people-open');
        dom.headerPeopleButton.setAttribute('aria-expanded', 'false');
        setDrawerAccessibility();
        const returnFocus = state.peopleReturnFocus;
        state.peopleReturnFocus = null;
        if (restoreFocus && returnFocus instanceof HTMLElement && returnFocus.isConnected) {
            window.setTimeout(() => returnFocus.focus(), 0);
        }
    }

    function renderPeople() {
        const room = activeRoom();
        if (!room || state.peopleRoomId !== room.id) return;
        dom.peopleContent.replaceChildren();
        const section = element('section', { className: 'people-section' });
        section.append(element('h3', { text: state.members.length + ' member' + (state.members.length === 1 ? '' : 's') }));
        const capabilities = roomCapabilities(room);
        for (const member of state.members) {
            const row = element('div', { className: 'person-row' });
            row.append(element('span', { className: 'content-row-avatar', text: initials(member.display_name) }));
            const copy = element('div', { className: 'person-row-copy' });
            copy.append(element('strong', { text: member.display_name ?? 'Relay member' }), element('small', { text: member.unique_id ?? 'Archived identity' }));
            row.append(copy, element('span', { className: 'person-role', text: member.role ?? 'member' }));
            const actions = element('div', { className: 'person-row-actions' });
            const isRegistered = member.account_kind === 'registered';
            if (isRegistered && member.unique_id) {
                actions.append(button(member.is_current_user ? 'My profile' : 'Profile', 'small-button', () => void openPublicProfile(member.unique_id)));
            }
            if (room.kind !== 'direct' && !member.is_current_user && member.unique_id && member.role !== 'host') {
                if (capabilities.can_manage_roles && isRegistered) {
                    actions.append(button(member.role === 'moderator' ? 'Remove mod' : 'Make mod', 'small-button', () => void changeMemberRole(room, member, member.role === 'moderator' ? 'member' : 'moderator')));
                    actions.append(button('Transfer host', 'small-button', () => void transferHost(room, member)));
                }
                if (capabilities.can_moderate) {
                    actions.append(button('Remove', 'small-button', () => void removeRoomMember(room, member)));
                    actions.append(button('Ban', 'small-button danger', () => void banRoomMember(room, member)));
                }
            }
            if (actions.childElementCount) row.append(actions);
            section.append(row);
        }
        dom.peopleContent.append(section);
    }

    async function refreshRoomMembership(roomId) {
        const bootstrap = await state.cloud.bootstrap();
        state.profile = mapProfile(bootstrap.profile);
        state.siteRole = bootstrap.site_role === 'owner' || bootstrap.site_role === 'admin' ? bootstrap.site_role : null;
        state.isSiteAdmin = Boolean(bootstrap.site_admin && state.siteRole);
        setRoomList(bootstrap.rooms);
        renderAll();
        if (activeRoom()?.id === roomId) await openPeople();
    }

    async function changeMemberRole(room, member, role) {
        try {
            await state.cloud.setMemberRole({ roomId: room.remoteId, uniqueId: member.unique_id, role });
            await refreshRoomMembership(room.id);
            setStatus(role === 'moderator' ? 'Moderator assigned.' : 'Moderator access removed.');
        } catch (error) { setStatus(errorMessage(error), true); }
    }

    async function transferHost(room, member) {
        if (!window.confirm('Transfer host of ' + room.name + ' to ' + member.display_name + '? You will become a regular member.')) return;
        try {
            await state.cloud.transferHost({ roomId: room.remoteId, uniqueId: member.unique_id });
            await refreshRoomMembership(room.id);
            setStatus('Host transferred.');
        } catch (error) { setStatus(errorMessage(error), true); }
    }

    async function removeRoomMember(room, member) {
        if (!window.confirm('Remove ' + member.display_name + ' from ' + room.name + '?')) return;
        try {
            await state.cloud.removeMember({ roomId: room.remoteId, uniqueId: member.unique_id });
            await openPeople();
            setStatus('Member removed.');
        } catch (error) { setStatus(errorMessage(error), true); }
    }

    async function banRoomMember(room, member) {
        const reason = window.prompt('Optional ban reason (visible in the room audit):', '');
        if (reason === null) return;
        if (!window.confirm('Permanently ban ' + member.display_name + ' from ' + room.name + '?')) return;
        try {
            await state.cloud.banMember({ roomId: room.remoteId, uniqueId: member.unique_id, duration: 'permanent', reason: normalizeText(reason) || undefined });
            await openPeople();
            setStatus('Member banned.');
        } catch (error) { setStatus(errorMessage(error), true); }
    }

    async function openMetrics() {
        if (!state.isSiteAdmin) return;
        dom.metricsGrid.replaceChildren(element('p', { className: 'field-help', text: 'Loading metrics…' }));
        if (!dom.metricsDialog.open) dom.metricsDialog.showModal();
        try {
            const result = await state.cloud.platformMetrics();
            const metrics = result.metrics ?? {};
            dom.metricsGrid.replaceChildren(
                metricCard('Platform role', result.site_role ?? state.siteRole ?? 'admin'),
                metricCard('Registered accounts', metrics.registered_accounts ?? 0),
                metricCard('Online registered', metrics.online_registered ?? 0),
                metricCard('Active rooms', metrics.active_rooms ?? 0),
                metricCard('Public rooms', metrics.public_rooms ?? 0),
                metricCard('D1 retention', (metrics.retention?.d1 ?? 0) + '%', true),
                metricCard('D7 retention', (metrics.retention?.d7 ?? 0) + '%', true),
                metricCard('D30 retention', (metrics.retention?.d30 ?? 0) + '%', true)
            );
        } catch (error) { dom.metricsGrid.replaceChildren(element('p', { className: 'form-error', text: errorMessage(error) })); }
    }

    function metricCard(label, value, wide = false) {
        return element('article', { className: 'metric-card' + (wide ? ' wide' : '') }, [element('span', { text: label }), element('strong', { text: String(value) })]);
    }

    function buildCommandItems(query = '') {
        const normalized = normalizeText(query).toLocaleLowerCase();
        const items = [
            { kind: 'page', mark: '✦', title: 'Home', subtitle: 'Relay overview', action: () => void selectRoute('home') },
            { kind: 'page', mark: '♧', title: 'Friends', subtitle: 'Friend requests and connections', action: () => void selectRoute('friends') },
            { kind: 'page', mark: '⌁', title: 'Inbox', subtitle: 'Requests and activity', action: () => void selectRoute('inbox') },
            { kind: 'page', mark: '◌', title: 'Discover rooms', subtitle: 'Browse public rooms', action: () => void selectRoute('discover') },
            ...state.rooms.map((room) => ({ kind: 'room', mark: room.kind === 'direct' ? '@' : '#', title: room.name, subtitle: room.kind === 'direct' ? 'Direct conversation' : (room.accessMode === 'private' ? 'Private room' : 'Public room'), action: () => void selectRoom(room.id) })),
            ...state.rooms
                .filter((room) => room.kind === 'community')
                .flatMap((room) => roomChannels(room)
                    .filter((channel) => !channel.archived && !channel.isHidden)
                    .map((channel) => ({
                        kind: 'channel',
                        mark: '#',
                        title: channel.name,
                        subtitle: room.name + ' · text channel',
                        action: () => void selectChannel(room.id, channel.id)
                    }))),
            ...state.friends.filter((friend) => friend.status === 'accepted').map((friend) => ({ kind: 'friend', mark: '@', title: friend.display_name, subtitle: friend.unique_id, action: () => void selectRoute('friends') }))
        ];
        return items.filter((item) => !normalized || (item.title + ' ' + item.subtitle).toLocaleLowerCase().includes(normalized.replace(/^[#@]/, '')));
    }

    function openCommandPalette() {
        state.commandIndex = 0;
        dom.commandInput.value = '';
        renderCommandResults();
        if (!dom.commandDialog.open) dom.commandDialog.showModal();
        window.setTimeout(() => dom.commandInput.focus(), 0);
    }

    function renderCommandResults() {
        state.commandItems = buildCommandItems(dom.commandInput.value);
        state.commandIndex = Math.max(0, Math.min(state.commandIndex, state.commandItems.length - 1));
        dom.commandResults.replaceChildren();
        if (!state.commandItems.length) {
            dom.commandResults.append(element('p', { className: 'field-help', text: 'No matching Relay destinations.' }));
            return;
        }
        state.commandItems.forEach((item, index) => {
            const control = element('button', { type: 'button', className: 'command-result' + (index === state.commandIndex ? ' is-selected' : ''), onClick: () => executeCommand(index) });
            control.append(element('span', { className: 'command-result-mark', text: item.mark }), element('span', { className: 'command-result-copy' }, [element('strong', { text: item.title }), element('small', { text: item.subtitle })]));
            dom.commandResults.append(control);
        });
    }

    function executeCommand(index = state.commandIndex) {
        const item = state.commandItems[index];
        if (!item) return;
        dom.commandDialog.close();
        item.action();
    }

    async function signIn() {
        const email = normalizeText(dom.signInEmail.value);
        const password = dom.signInPassword.value;
        if (!email || !password) { setAuthAlert('Enter your email and password.'); return; }
        try { await state.cloud.signInWithPassword(email, password); setAuthAlert('Signing in…'); }
        catch (error) { setAuthAlert(errorMessage(error)); }
    }

    async function signUp() {
        const email = normalizeText(dom.signUpEmail.value);
        const displayName = normalizeText(dom.signUpDisplayName.value);
        const password = dom.signUpPassword.value;
        const confirmation = dom.signUpPasswordConfirm.value;
        if (!email) { setAuthAlert('Enter an email address.'); return; }
        const issue = passwordError(password);
        if (issue) { setAuthAlert(issue); return; }
        if (password !== confirmation) { setAuthAlert('The password confirmation does not match.'); return; }
        try {
            const result = await state.cloud.signUpWithPassword(email, password, { redirectTo: window.location.origin + window.location.pathname, data: displayName ? { display_name: displayName } : undefined });
            if (result.confirmationRequired) {
                showAuth('sign-in', 'Check your email to confirm your account, then sign in.');
            } else {
                setAuthAlert('Account created. Signing you in…');
            }
        } catch (error) { setAuthAlert(errorMessage(error)); }
    }

    async function sendRecovery() {
        const email = normalizeText(dom.recoveryEmail.value);
        if (!email) { setAuthAlert('Enter the email address for your account.'); return; }
        try { await state.cloud.requestPasswordReset(email, window.location.origin + window.location.pathname); setAuthAlert('If that account exists, a recovery link is on its way.'); }
        catch (error) { setAuthAlert(errorMessage(error)); }
    }

    async function finishPasswordRecovery() {
        const password = dom.newPassword.value;
        const confirmation = dom.newPasswordConfirm.value;
        const issue = passwordError(password);
        if (issue) { setAuthAlert(issue); return; }
        if (password !== confirmation) { setAuthAlert('The password confirmation does not match.'); return; }
        try {
            await state.cloud.setPassword(password);
            dom.newPassword.value = '';
            dom.newPasswordConfirm.value = '';
            await queueReconcile(state.cloud.getAuthState());
        } catch (error) { setAuthAlert(errorMessage(error)); }
    }

    async function signInGoogle() {
        try { await state.cloud.signInWithGoogle(window.location.origin + window.location.pathname); }
        catch (error) { setAuthAlert(errorMessage(error)); }
    }

    async function signOut() {
        try { await state.cloud.signOut(); }
        catch (error) { dom.profileError.textContent = errorMessage(error); }
    }

    async function linkGoogle() {
        try { await state.cloud.linkGoogleIdentity(window.location.origin + window.location.pathname); }
        catch (error) { dom.profileError.textContent = errorMessage(error); }
    }

    function bindEvents() {
        dom.authSignInForm.addEventListener('submit', (event) => { event.preventDefault(); void signIn(); });
        dom.authSignUpForm.addEventListener('submit', (event) => { event.preventDefault(); void signUp(); });
        dom.authRecoveryForm.addEventListener('submit', (event) => { event.preventDefault(); void sendRecovery(); });
        dom.authNewPasswordForm.addEventListener('submit', (event) => { event.preventDefault(); void finishPasswordRecovery(); });
        dom.showSignUp.addEventListener('click', () => showAuth('sign-up'));
        dom.showSignIn.addEventListener('click', () => showAuth('sign-in'));
        dom.forgotPassword.addEventListener('click', () => showAuth('recovery'));
        dom.backToSignIn.addEventListener('click', () => showAuth('sign-in'));
        dom.googleSignIn.addEventListener('click', () => void signInGoogle());
        dom.googleSignUp.addEventListener('click', () => void signInGoogle());

        byId('nav-home').addEventListener('click', () => void selectRoute('home'));
        byId('nav-inbox').addEventListener('click', () => void selectRoute('inbox'));
        byId('nav-discover').addEventListener('click', () => void selectRoute('discover'));
        byId('sidebar-home').addEventListener('click', () => void selectRoute('home'));
        byId('sidebar-friends').addEventListener('click', () => void selectRoute('friends'));
        byId('sidebar-inbox').addEventListener('click', () => void selectRoute('inbox'));
        byId('sidebar-discover').addEventListener('click', () => void selectRoute('discover'));
        byId('create-room-rail').addEventListener('click', () => openRoomDialog('create'));
        byId('join-room-rail').addEventListener('click', () => openRoomDialog('join'));
        byId('create-room-button').addEventListener('click', () => openRoomDialog('create'));
        byId('join-room-button').addEventListener('click', () => openRoomDialog('join'));
        byId('new-direct-button').addEventListener('click', openDirectDialog);
        byId('nav-profile').addEventListener('click', openProfileDialog);
        byId('profile-button').addEventListener('click', openProfileDialog);
        byId('connection-button').addEventListener('click', () => setStatus('Relay is connected to your signed-in cloud account.'));
        dom.adminMetricsButton.addEventListener('click', () => void openMetrics());
        dom.headerPeopleButton.addEventListener('click', () => void openPeople());
        dom.headerSettingsButton.addEventListener('click', openSettingsDialog);
        dom.headerGuideButton.addEventListener('click', openGuide);
        dom.headerSearchButton.addEventListener('click', openCommandPalette);
        byId('command-button').addEventListener('click', openCommandPalette);
        byId('close-people-button').addEventListener('click', closePeople);
        dom.peopleDrawerScrim.addEventListener('click', closePeople);
        byId('mobile-home').addEventListener('click', () => void selectRoute('home'));
        dom.mobileRooms.addEventListener('click', () => setMobileDrawer(!state.mobileDrawerOpen, dom.mobileRooms));
        byId('mobile-friends').addEventListener('click', () => void selectRoute('friends'));
        byId('mobile-inbox').addEventListener('click', () => void selectRoute('inbox'));
        byId('mobile-create').addEventListener('click', () => openRoomDialog('create'));
        byId('mobile-profile').addEventListener('click', openProfileDialog);
        dom.mobileDrawerScrim.addEventListener('click', () => setMobileDrawer(false));
        byId('close-mobile-drawer-button').addEventListener('click', () => setMobileDrawer(false));

        dom.roomAccessInput.addEventListener('change', updateRoomPasswordVisibility);
        dom.roomForm.addEventListener('submit', (event) => { event.preventDefault(); void submitRoomDialog(); });
        byId('close-room-dialog').addEventListener('click', () => dom.roomDialog.close());
        byId('cancel-room-dialog').addEventListener('click', () => dom.roomDialog.close());
        dom.profileForm.addEventListener('submit', (event) => { event.preventDefault(); void saveProfile(); });
        byId('close-profile-dialog').addEventListener('click', () => dom.profileDialog.close());
        byId('profile-sign-out').addEventListener('click', () => void signOut());
        byId('profile-link-google').addEventListener('click', () => void linkGoogle());
        dom.appConnectionRoom.addEventListener('change', populateAppConnectionChannels);
        dom.appConnectionCreate.addEventListener('click', () => void createAppPairing());
        byId('close-app-pairing-dialog').addEventListener('click', closeAppPairingDialog);
        byId('close-app-pairing-dialog-secondary').addEventListener('click', closeAppPairingDialog);
        byId('copy-app-pairing-code').addEventListener('click', () => void copyAppPairingCode());
        dom.appPairingDialog.addEventListener('close', () => {
            dom.appPairingCode.value = '';
            dom.appPairingError.textContent = '';
        });
        byId('platform-admin-grant').addEventListener('click', () => void grantPlatformAdmin());
        dom.settingsRoomAccess.addEventListener('change', updateSettingsPasswordVisibility);
        dom.settingsForm.addEventListener('submit', (event) => { event.preventDefault(); void saveRoomSettings(); });
        byId('close-settings-dialog').addEventListener('click', () => dom.settingsDialog.close());
        byId('cancel-settings-dialog').addEventListener('click', () => dom.settingsDialog.close());
        dom.addAiUser.addEventListener('click', () => void addAiUser());
        for (const input of [dom.aiUserDisplayName, dom.aiUserHandle]) {
            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') { event.preventDefault(); void addAiUser(); }
            });
        }
        byId('delete-room').addEventListener('click', () => void deleteCurrentRoom());
        byId('platform-close-room').addEventListener('click', () => void closeRoomAsPlatformAdmin());
        byId('leave-room').addEventListener('click', () => void leaveCurrentRoom());
        byId('close-metrics-dialog').addEventListener('click', () => dom.metricsDialog.close());
        byId('cancel-metrics-dialog').addEventListener('click', () => dom.metricsDialog.close());
        byId('close-profile-view-dialog').addEventListener('click', () => dom.profileViewDialog.close());
        byId('close-profile-view-dialog-secondary').addEventListener('click', () => dom.profileViewDialog.close());
        byId('close-direct-dialog').addEventListener('click', () => dom.directDialog.close());
        byId('cancel-direct-dialog').addEventListener('click', () => dom.directDialog.close());
        dom.directSearch.addEventListener('input', renderDirectPicker);
        dom.channelForm.addEventListener('submit', (event) => { event.preventDefault(); void saveChannelDialog(); });
        byId('close-channel-dialog').addEventListener('click', closeChannelDialog);
        byId('cancel-channel-dialog').addEventListener('click', closeChannelDialog);
        dom.channelArchiveAction.addEventListener('click', () => {
            const target = state.channelDialog;
            const room = state.rooms.find((candidate) => candidate.id === target?.roomId);
            const channel = room?.channels?.find((candidate) => candidate.id === target?.channelId) ?? null;
            if (room && channel) openChannelDialog(room, 'archive', channel);
        });
        dom.channelDialog.addEventListener('close', () => {
            state.channelDialog = null;
            dom.channelDialogError.textContent = '';
        });
        dom.editMessageForm.addEventListener('submit', (event) => { event.preventDefault(); void saveMessageEdit(); });
        byId('close-edit-message-dialog').addEventListener('click', closeEditMessage);
        byId('cancel-edit-message-dialog').addEventListener('click', closeEditMessage);
        dom.editMessageDialog.addEventListener('close', () => { state.editingMessage = null; });
        byId('close-reaction-dialog').addEventListener('click', closeReactionPicker);
        byId('cancel-reaction-dialog').addEventListener('click', closeReactionPicker);
        dom.reactionDialog.addEventListener('close', () => { state.reactingMessage = null; });
        byId('close-guide-dialog').addEventListener('click', () => dom.guideDialog.close());
        byId('close-guide-dialog-secondary').addEventListener('click', () => dom.guideDialog.close());

        dom.commandInput.addEventListener('input', () => { state.commandIndex = 0; renderCommandResults(); });
        dom.commandInput.addEventListener('keydown', (event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); state.commandIndex = Math.min(state.commandItems.length - 1, state.commandIndex + 1); renderCommandResults(); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); state.commandIndex = Math.max(0, state.commandIndex - 1); renderCommandResults(); }
            else if (event.key === 'Enter') { event.preventDefault(); executeCommand(); }
        });
        window.addEventListener('keydown', (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); if (!dom.auth.hidden) return; openCommandPalette(); }
            if (state.mobileDrawerOpen) {
                if (event.key === 'Escape') setMobileDrawer(false);
                else trapFocus(event, dom.sidebar);
            }
            if (!dom.people.hidden) {
                if (event.key === 'Escape') closePeople();
                else trapFocus(event, dom.people);
            }
        });
        window.addEventListener('resize', () => { if (!isPhoneLayout()) setMobileDrawer(false); });
        window.addEventListener('focus', () => {
            void loadInbox(true).then(() => {
                if (!state.auth.userId) return;
                if (state.route === 'inbox') renderAll(); else renderSidebar();
            });
        });
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) return;
            const room = activeRoom();
            const channel = activeChannel(room);
            if (room?.kind === 'community') void refreshRoomChannels(room, { quiet: true });
            const history = room ? state.cursorsByRoom.get(conversationKey(room.id, channel?.id ?? null)) : null;
            if (room && history?.next && !history.loading && !history.halted) {
                queueRoomHistoryLoad(room, channel, history.token, 0);
            }
        });
        window.addEventListener('online', () => {
            if (state.cloud) void state.cloud.initialize();
            const room = activeRoom();
            const channel = activeChannel(room);
            if (room?.kind === 'community') void refreshRoomChannels(room, { quiet: true });
            const history = room ? state.cursorsByRoom.get(conversationKey(room.id, channel?.id ?? null)) : null;
            if (room && history?.next && !history.loading && !history.halted) {
                queueRoomHistoryLoad(room, channel, history.token, 0);
            }
        });
        window.addEventListener('offline', () => setStatus('You are offline. Messages cannot be sent until Relay reconnects.', true));
    }

    async function start() {
        if (!cloudConfigured()) {
            showAuth('sign-in', 'Relay is not configured for this deployment.');
            return;
        }
        try {
            const factory = window.createChat ?? (typeof createChat === 'function' ? createChat : null);
            if (typeof factory === 'function') {
                state.module = await factory();
                state.engine = new state.module.ChatEngine();
            }
        } catch (error) {
            console.error('Relay core could not start', error);
            showAuth('sign-in', 'Relay’s browser core could not start. Refresh and try again.');
            return;
        }
        state.store = new window.SessionChatStore();
        state.cloud = new window.CloudChatAdapter(window.ChatCloudConfig);
        bindEvents();
        state.cloud.onAuthChange((snapshot) => { void queueReconcile(snapshot); });
        try {
            const snapshot = await state.cloud.initialize();
            await queueReconcile(snapshot);
        } catch (error) {
            showAuth('sign-in', errorMessage(error));
        }
    }

    start().catch((error) => {
        console.error(error);
        showAuth('sign-in', errorMessage(error));
    });
})();
