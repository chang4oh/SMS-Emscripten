(() => {
    const LEGACY_STORAGE_KEY = 'emscripten-chat.messages.v1';
    const MAX_LEGACY_MESSAGES = 500;
    // Keep browser startup and room switches responsive. Older saved messages
    // remain reachable through explicit, bounded history pages.
    const HISTORY_PAGE_SIZE = 200;
    const MAX_REALTIME_BUFFER_EVENTS = 1000;
    const TIMELINE_INITIAL_WINDOW = 180;
    const TIMELINE_WINDOW_STEP = 180;
    const HISTORY_CURSOR_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
    const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const PENDING_ACCOUNT_PASSWORD_KEY = 'relay.pending-account-password.v1';

    const dom = {
        profileAvatar: document.getElementById('profile-avatar'),
        profileHeading: document.getElementById('profile-heading'),
        profileName: document.getElementById('profile-name'),
        profileColor: document.getElementById('profile-color'),
        saveProfileButton: document.getElementById('save-profile-btn'),
        copyUniqueIdButton: document.getElementById('copy-unique-id-btn'),
        profileAccountState: document.getElementById('profile-account-state'),
        profileCreated: document.getElementById('profile-created'),
        accountButton: document.getElementById('account-btn'),
        browseRoomsButton: document.getElementById('browse-rooms-btn'),
        friendsButton: document.getElementById('friends-btn'),
        metricsButton: document.getElementById('metrics-btn'),
        createRoomButton: document.getElementById('create-room-btn'),
        joinRoomButton: document.getElementById('join-room-btn'),
        roomList: document.getElementById('room-list'),
        emptyRoomList: document.getElementById('empty-room-list'),
        connectionLabel: document.getElementById('connection-label'),
        roomKicker: document.getElementById('room-kicker'),
        roomTitle: document.getElementById('room-title'),
        roomAccessBadge: document.getElementById('room-access-badge'),
        roomAiBadge: document.getElementById('room-ai-badge'),
        roomSubtitle: document.getElementById('room-subtitle'),
        membersButton: document.getElementById('members-btn'),
        editRoomButton: document.getElementById('edit-room-btn'),
        status: document.getElementById('status'),
        showEarlierMessagesButton: document.getElementById('show-earlier-messages-btn'),
        chatBox: document.getElementById('chat-box'),
        jumpToLatestButton: document.getElementById('jump-to-latest-btn'),
        messageForm: document.getElementById('message-form'),
        messageInput: document.getElementById('message-input'),
        sendButton: document.getElementById('send-btn'),
        contextRail: document.getElementById('context-rail'),
        mobileContextCloseButton: document.getElementById('mobile-context-close-btn'),
        contextTabs: Array.from(document.querySelectorAll('.context-tab')),
        contextPanes: Array.from(document.querySelectorAll('.context-pane')),
        contextRoomName: document.getElementById('context-room-name'),
        contextAccess: document.getElementById('context-access'),
        contextColors: document.getElementById('context-colors'),
        contextAi: document.getElementById('context-ai'),
        leaveRoomButton: document.getElementById('leave-room-btn'),
        refreshMembersButton: document.getElementById('refresh-members-btn'),
        contextMemberList: document.getElementById('context-member-list'),
        assistantState: document.getElementById('assistant-state'),
        assistantResponse: document.getElementById('assistant-response'),
        assistantPromptButtons: Array.from(document.querySelectorAll('[data-assistant-prompt]')),
        assistantForm: document.getElementById('assistant-form'),
        assistantInput: document.getElementById('assistant-input'),
        summarizeRoomButton: document.getElementById('summarize-room-btn'),
        mobileRoomsButton: document.getElementById('mobile-rooms-btn'),
        mobileBrowseButton: document.getElementById('mobile-browse-btn'),
        mobileCreateButton: document.getElementById('mobile-create-btn'),
        mobilePeopleButton: document.getElementById('mobile-people-btn'),
        mobileAccountButton: document.getElementById('mobile-account-btn'),
        roomDialog: document.getElementById('room-dialog'),
        roomForm: document.getElementById('room-form'),
        roomFormMode: document.getElementById('room-form-mode'),
        roomDialogTitle: document.getElementById('room-dialog-title'),
        roomPermissionNote: document.getElementById('room-permission-note'),
        roomSettingsFields: document.getElementById('room-settings-fields'),
        roomName: document.getElementById('room-name'),
        roomNameOptional: document.getElementById('room-name-optional'),
        roomAccess: document.getElementById('room-access'),
        passwordFields: document.getElementById('password-fields'),
        roomPassword: document.getElementById('room-password'),
        roomAiEnabled: document.getElementById('room-ai-enabled'),
        roomColorsEnabled: document.getElementById('room-colors-enabled'),
        roomAiUserList: document.getElementById('room-ai-user-list'),
        newAiUserName: document.getElementById('new-ai-user-name'),
        newAiUserHandle: document.getElementById('new-ai-user-handle'),
        addAiUserButton: document.getElementById('add-ai-user-btn'),
        roomSettingsMemberList: document.getElementById('room-settings-member-list'),
        moderationControls: document.getElementById('moderation-controls'),
        openModerationButton: document.getElementById('open-moderation-btn'),
        roomDangerZone: document.getElementById('room-danger-zone'),
        deleteRoomButton: document.getElementById('delete-room-btn'),
        roomFormError: document.getElementById('room-form-error'),
        saveRoomButton: document.getElementById('save-room-btn'),
        closeRoomDialogButton: document.getElementById('close-room-dialog-btn'),
        cancelRoomButton: document.getElementById('cancel-room-btn'),
        banMemberDialog: document.getElementById('ban-member-dialog'),
        banMemberForm: document.getElementById('ban-member-form'),
        banMemberSummary: document.getElementById('ban-member-summary'),
        banMemberReason: document.getElementById('ban-member-reason'),
        banMemberDuration: document.getElementById('ban-member-duration'),
        banMemberFormError: document.getElementById('ban-member-form-error'),
        confirmBanMemberButton: document.getElementById('confirm-ban-member-btn'),
        closeBanMemberDialogButton: document.getElementById('close-ban-member-dialog-btn'),
        cancelBanMemberButton: document.getElementById('cancel-ban-member-btn'),
        moderationDialog: document.getElementById('moderation-dialog'),
        moderationDialogNote: document.getElementById('moderation-dialog-note'),
        roomBanList: document.getElementById('room-ban-list'),
        roomModerationEventList: document.getElementById('room-moderation-event-list'),
        refreshModerationButton: document.getElementById('refresh-moderation-btn'),
        closeModerationDialogButton: document.getElementById('close-moderation-dialog-btn'),
        cancelModerationButton: document.getElementById('cancel-moderation-btn'),
        joinRoomDialog: document.getElementById('join-room-dialog'),
        joinRoomForm: document.getElementById('join-room-form'),
        joinRoomName: document.getElementById('join-room-name'),
        joinRoomPassword: document.getElementById('join-room-password'),
        joinRoomFormError: document.getElementById('join-room-form-error'),
        joinRoomSubmitButton: document.getElementById('join-room-submit-btn'),
        closeJoinRoomDialogButton: document.getElementById('close-join-room-dialog-btn'),
        cancelJoinRoomButton: document.getElementById('cancel-join-room-btn'),
        browseRoomsDialog: document.getElementById('browse-rooms-dialog'),
        browseRoomsForm: document.getElementById('browse-rooms-form'),
        browseQuery: document.getElementById('browse-query'),
        browseResultsStatus: document.getElementById('browse-results-status'),
        browseResults: document.getElementById('browse-results'),
        closeBrowseRoomsDialogButton: document.getElementById('close-browse-rooms-dialog-btn'),
        cancelBrowseRoomsButton: document.getElementById('cancel-browse-rooms-btn'),
        accountDialog: document.getElementById('account-dialog'),
        accountSummary: document.getElementById('account-summary'),
        guestUpgradePanel: document.getElementById('guest-upgrade-panel'),
        upgradeEmail: document.getElementById('upgrade-email'),
        upgradeEmailButton: document.getElementById('upgrade-email-btn'),
        linkGoogleButton: document.getElementById('link-google-btn'),
        setPasswordPanel: document.getElementById('set-password-panel'),
        newAccountPassword: document.getElementById('new-account-password'),
        confirmAccountPassword: document.getElementById('confirm-account-password'),
        setPasswordButton: document.getElementById('set-password-btn'),
        signInPanel: document.getElementById('sign-in-panel'),
        signInEmail: document.getElementById('sign-in-email'),
        signInPassword: document.getElementById('sign-in-password'),
        signInButton: document.getElementById('sign-in-btn'),
        signInGoogleButton: document.getElementById('sign-in-google-btn'),
        showPasswordRecoveryButton: document.getElementById('show-password-recovery-btn'),
        passwordRecoveryPanel: document.getElementById('password-recovery-panel'),
        passwordRecoveryEmail: document.getElementById('password-recovery-email'),
        sendPasswordRecoveryButton: document.getElementById('send-password-recovery-btn'),
        hidePasswordRecoveryButton: document.getElementById('hide-password-recovery-btn'),
        signedInPanel: document.getElementById('signed-in-panel'),
        signOutButton: document.getElementById('sign-out-btn'),
        signedOutPanel: document.getElementById('signed-out-panel'),
        continueGuestButton: document.getElementById('continue-guest-btn'),
        accountFormError: document.getElementById('account-form-error'),
        closeAccountDialogButton: document.getElementById('close-account-dialog-btn'),
        cancelAccountButton: document.getElementById('cancel-account-btn'),
        userProfileDialog: document.getElementById('user-profile-dialog'),
        userProfileAvatar: document.getElementById('user-profile-avatar'),
        userProfileName: document.getElementById('user-profile-name'),
        userProfileUniqueId: document.getElementById('user-profile-unique-id'),
        userProfileAccountKind: document.getElementById('user-profile-account-kind'),
        userProfileCreated: document.getElementById('user-profile-created'),
        userProfileRegistered: document.getElementById('user-profile-registered'),
        userProfileAliasesSection: document.getElementById('user-profile-aliases-section'),
        userProfileAliases: document.getElementById('user-profile-aliases'),
        userProfileNote: document.getElementById('user-profile-note'),
        userProfileFriendActionButton: document.getElementById('user-profile-friend-action-btn'),
        userProfileFormError: document.getElementById('user-profile-form-error'),
        closeUserProfileDialogButton: document.getElementById('close-user-profile-dialog-btn'),
        cancelUserProfileButton: document.getElementById('cancel-user-profile-btn'),
        friendsDialog: document.getElementById('friends-dialog'),
        friendsGuestNote: document.getElementById('friends-guest-note'),
        friendAddControls: document.getElementById('friend-add-controls'),
        friendUniqueId: document.getElementById('friend-unique-id'),
        requestFriendButton: document.getElementById('request-friend-btn'),
        friendsList: document.getElementById('friends-list'),
        friendsFormError: document.getElementById('friends-form-error'),
        closeFriendsDialogButton: document.getElementById('close-friends-dialog-btn'),
        cancelFriendsButton: document.getElementById('cancel-friends-btn'),
        metricsDialog: document.getElementById('metrics-dialog'),
        metricsNote: document.getElementById('metrics-note'),
        metricsGrid: document.getElementById('metrics-grid'),
        closeMetricsDialogButton: document.getElementById('close-metrics-dialog-btn'),
        cancelMetricsButton: document.getElementById('cancel-metrics-btn')
    };

    const state = {
        module: null,
        engine: null,
        repository: null,
        repositoryScope: null,
        profile: null,
        rooms: [],
        messagesByRoom: new Map(),
        roomHistoryByRoom: new Map(),
        activeRoomId: null,
        cloud: null,
        cloudReady: false,
        cloudSubscriptionRoomId: null,
        liveUpdatesUnavailable: false,
        auth: { userId: null, isAnonymous: true, email: null, isPasswordRecovery: false, ready: false },
        authEpoch: 0,
        roomLoadGeneration: 0,
        historyAccumulator: null,
        authReconcilePromise: Promise.resolve(),
        passwordRecoveryVisible: false,
        accountPasswordSetupRequested: false,
        assistantResponse: null,
        viewedProfile: null,
        userProfileRequestId: 0,
        isSiteAdmin: false,
        context: 'info',
        members: [],
        aiUsers: [],
        bans: [],
        moderationEvents: [],
        pendingBanMember: null,
        visibleMessageCountByRoom: new Map(),
        timelineWasAtBottom: true,
        publicRooms: [],
        friends: [],
        presenceTimer: null,
        browseTimer: null,
        browseRequestId: 0
    };

    const now = () => new Date().toISOString();
    const cloudUuid = () => window.createCloudUuid?.() ?? crypto.randomUUID();
    const remoteRoom = (room) => Boolean(room?.remoteId);
    const cloudConfigured = () => Boolean(window.ChatCloudConfig?.enabled && window.CloudChatAdapter);

    function createId(prefix) {
        if (crypto.randomUUID) return prefix + '_' + crypto.randomUUID();
        const values = new Uint32Array(4);
        crypto.getRandomValues(values);
        return prefix + '_' + Array.from(values, (value) => value.toString(16)).join('');
    }

    function localGuestName(id) {
        return 'Guest-' + id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();
    }

    function formatDate(value, dateOnly = false) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return 'Unknown date';
        return new Intl.DateTimeFormat(undefined, dateOnly
            ? { dateStyle: 'medium' }
            : { dateStyle: 'medium', timeStyle: 'short' }).format(date);
    }

    function messageForError(error) {
        return error instanceof Error ? error.message : String(error);
    }

    function passwordError(password) {
        if (!password) return '';
        const bytes = new TextEncoder().encode(password).length;
        if (password.length < 8 || password.length > 128 || bytes > 72) {
            return 'Room passwords need 8 to 128 characters and may not exceed 72 UTF-8 bytes.';
        }
        return '';
    }

    function accountPasswordError(password) {
        const bytes = new TextEncoder().encode(password).length;
        if (password.length < 8 || bytes > 72) {
            return 'Use 8 or more characters and no more than 72 UTF-8 bytes for your password.';
        }
        return '';
    }

    function setStatus(message, isError = false) {
        dom.status.textContent = message;
        dom.status.classList.toggle('error', isError);
    }

    function getActiveRoom() {
        return state.rooms.find((room) => room.id === state.activeRoomId) ?? null;
    }

    function getMessages(roomId) {
        return state.messagesByRoom.get(roomId) ?? [];
    }

    function roomHistory(roomId) {
        let history = state.roomHistoryByRoom.get(roomId);
        if (!history) {
            history = {
                cachedOlder: false,
                cloudOlderCursor: null,
                cloudHistoryKnown: false,
                loadingOlder: false
            };
            state.roomHistoryByRoom.set(roomId, history);
        }
        return history;
    }

    function accessLabel(roomOrAccess) {
        const access = typeof roomOrAccess === 'string' ? roomOrAccess : roomOrAccess?.accessMode;
        return access === 'private' || access === 'password' ? 'Private' : 'Public';
    }

    function localOrCloudLabel(room) {
        if (remoteRoom(room)) return 'Cloud room';
        return 'Saved only in this browser';
    }

    function deliveryLabel(message) {
        return {
            local: 'Saved locally',
            pending: 'Saved locally · waiting for cloud',
            synced: 'Delivered',
            failed: 'Needs attention'
        }[message.syncState] ?? 'Saved locally';
    }

    function roomCapabilities(room) {
        return room?.capabilities ?? {};
    }

    function canEditRoom(room) {
        return Boolean(room && (!remoteRoom(room) || roomCapabilities(room).can_edit_room));
    }

    function canManageAi(room) {
        return Boolean(room && (!remoteRoom(room) || roomCapabilities(room).can_manage_ai));
    }

    function canManageRoles(room) {
        return Boolean(roomCapabilities(room).can_manage_roles);
    }

    function canModerate(room) {
        return Boolean(roomCapabilities(room).can_moderate);
    }

    function canDeleteRoom(room) {
        return Boolean(room && (!remoteRoom(room) || roomCapabilities(room).can_delete_room));
    }

    function activeCloudIdentity() {
        return Boolean(state.cloudReady && state.auth.userId);
    }

    function isGuest() {
        return Boolean(state.auth.userId && state.auth.isAnonymous);
    }

    function isRegistered() {
        return Boolean(state.auth.userId && !state.auth.isAnonymous);
    }

    function accountPasswordRedirectUrl() {
        const url = new URL(window.location.href);
        url.searchParams.set('account', 'set-password');
        return url.toString();
    }

    function accountPasswordMarkerPresent() {
        return new URL(window.location.href).searchParams.get('account') === 'set-password';
    }

    function removeAccountPasswordMarker() {
        const url = new URL(window.location.href);
        if (url.searchParams.get('account') !== 'set-password') return;
        url.searchParams.delete('account');
        window.history.replaceState({}, document.title, url.toString());
    }

    function rememberPendingAccountPassword(userId) {
        try {
            if (userId) window.sessionStorage.setItem(PENDING_ACCOUNT_PASSWORD_KEY, userId);
        } catch {
            // The redirect marker still carries this non-sensitive UI hint when
            // browser storage is unavailable.
        }
    }

    function pendingAccountPasswordFor(userId) {
        try {
            return Boolean(userId && window.sessionStorage.getItem(PENDING_ACCOUNT_PASSWORD_KEY) === userId);
        } catch {
            return false;
        }
    }

    function clearPendingAccountPassword() {
        state.accountPasswordSetupRequested = false;
        try {
            window.sessionStorage.removeItem(PENDING_ACCOUNT_PASSWORD_KEY);
        } catch {
            // Nothing else is required when storage is unavailable.
        }
        removeAccountPasswordMarker();
    }

    function confirmGuestIdentitySwitch(action) {
        if (!isGuest()) return true;
        const identity = state.profile?.uniqueId ?? 'this guest identity';
        return window.confirm(
            action + ' will switch away from ' + identity + '. Its rooms and messages stay with that guest identity and will not merge into another account. Continue?'
        );
    }

    function isGuestAccount(accountKind) {
        return accountKind === 'guest';
    }

    function displayNameWithGuestLabel(displayName, accountKind) {
        return String(displayName ?? 'Unknown user') + (isGuestAccount(accountKind) ? ' (guest)' : '');
    }

    function avatarInitials(displayName) {
        const words = String(displayName ?? '')
            .trim()
            .split(/\s+/)
            .filter(Boolean);
        const initials = words.slice(0, 2).map((word) => word.slice(0, 1)).join('');
        return (initials || '?').toLocaleUpperCase();
    }

    function setMessages(messages) {
        state.messagesByRoom = new Map();
        for (const message of messages) {
            const list = state.messagesByRoom.get(message.roomId) ?? [];
            list.push(message);
            state.messagesByRoom.set(message.roomId, list);
        }
        for (const [roomId, roomMessages] of state.messagesByRoom) {
            state.messagesByRoom.set(roomId, roomMessages.sort(compareMessages));
        }
    }

    function compareMessages(left, right) {
        const leftTimestamp = String(left?.serverCreatedAt ?? left?.clientCreatedAt ?? '');
        const rightTimestamp = String(right?.serverCreatedAt ?? right?.clientCreatedAt ?? '');
        const leftTime = Date.parse(leftTimestamp);
        const rightTime = Date.parse(rightTimestamp);
        if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) {
            return leftTime - rightTime;
        }
        const timestampOrder = leftTimestamp.localeCompare(rightTimestamp);
        if (timestampOrder) return timestampOrder;
        const leftId = String(left?.remoteId ?? left?.id ?? '');
        const rightId = String(right?.remoteId ?? right?.id ?? '');
        return leftId.localeCompare(rightId);
    }

    function createMessageLookup(messages) {
        const lookup = {
            byId: new Map(),
            byRemoteId: new Map(),
            byClientMessageId: new Map()
        };
        for (const message of messages) addMessageToLookup(lookup, message);
        return lookup;
    }

    function addMessageToLookup(lookup, message) {
        if (!message) return;
        if (message.id) lookup.byId.set(message.id, message);
        if (message.remoteId) lookup.byRemoteId.set(message.remoteId, message);
        if (message.clientMessageId) lookup.byClientMessageId.set(message.clientMessageId, message);
    }

    function currentHistoryAccumulator(roomId) {
        const accumulator = state.historyAccumulator;
        return accumulator?.roomId === roomId ? accumulator : null;
    }

    function createHistoryAccumulator(roomId) {
        const existing = getMessages(roomId);
        return {
            roomId,
            lookup: createMessageLookup(existing),
            messagesById: new Map(existing.map((message) => [message.id, message]))
        };
    }

    function addMessageToHistoryAccumulator(accumulator, message) {
        if (!accumulator || !message) return;
        accumulator.messagesById.set(message.id, message);
        addMessageToLookup(accumulator.lookup, message);
    }

    function commitHistoryAccumulator(accumulator) {
        if (state.historyAccumulator !== accumulator) return;
        state.messagesByRoom.set(
            accumulator.roomId,
            Array.from(accumulator.messagesById.values()).sort(compareMessages)
        );
    }

    function releaseHistoryAccumulator(accumulator, commit = false) {
        if (state.historyAccumulator !== accumulator) return;
        if (commit) commitHistoryAccumulator(accumulator);
        state.historyAccumulator = null;
    }

    function existingMessageForRemote(lookup, remote) {
        if (typeof remote?.id === 'string') {
            const byRemoteId = lookup.byRemoteId.get(remote.id);
            if (byRemoteId) return byRemoteId;
        }
        if (typeof remote?.client_message_id === 'string') {
            const byClientMessageId = lookup.byClientMessageId.get(remote.client_message_id);
            if (byClientMessageId) return byClientMessageId;
        }
        return null;
    }

    function replaceRoom(room) {
        state.rooms = [
            ...state.rooms.filter((candidate) => candidate.id !== room.id),
            room
        ].sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)));
    }

    function replaceMessage(message) {
        const messages = getMessages(message.roomId);
        const index = messages.findIndex((candidate) => candidate.id === message.id
            || (message.remoteId && candidate.remoteId === message.remoteId)
            || (message.clientMessageId && candidate.clientMessageId === message.clientMessageId));
        if (index >= 0) messages[index] = message;
        else messages.push(message);
        messages.sort(compareMessages);
        state.messagesByRoom.set(message.roomId, messages);
        addMessageToHistoryAccumulator(currentHistoryAccumulator(message.roomId), message);
    }

    async function persistRoom(room) {
        await state.repository.saveRoom(room);
        replaceRoom(room);
        return room;
    }

    async function saveMessage(message) {
        await state.repository.saveMessage(message);
        replaceMessage(message);
        return message;
    }

    function mergeRoomMessages(roomId, messages) {
        const merged = new Map(getMessages(roomId).map((message) => [message.id, message]));
        for (const message of messages) merged.set(message.id, message);
        state.messagesByRoom.set(roomId, Array.from(merged.values()).sort(compareMessages));
    }

    async function loadCachedRoomMessages(roomId, { replace = false, before = null } = {}) {
        if (!roomId) return [];
        const page = before
            ? await state.repository.loadOlderMessagePage(roomId, before, HISTORY_PAGE_SIZE)
            : await state.repository.loadNewestMessagePage(roomId, HISTORY_PAGE_SIZE);
        const messages = Array.isArray(page?.messages) ? page.messages : [];
        if (replace) {
            state.messagesByRoom.set(roomId, messages.sort(compareMessages));
            state.visibleMessageCountByRoom.delete(roomId);
        } else if (messages.length) {
            mergeRoomMessages(roomId, messages);
        }
        roomHistory(roomId).cachedOlder = Boolean(page?.hasOlder);
        return messages;
    }

    function legacyMessages() {
        try {
            const saved = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) ?? '[]');
            if (!Array.isArray(saved)) return [];
            return saved
                .filter((message) => message && typeof message.user === 'string' && typeof message.text === 'string')
                .slice(-MAX_LEGACY_MESSAGES);
        } catch {
            return [];
        }
    }

    async function createLocalSeed() {
        const profileId = createId('local_user');
        const createdAt = now();
        const profile = state.engine.normalizeProfile(profileId, localGuestName(profileId), createdAt);
        const imported = legacyMessages();
        const room = state.engine.createRoom(
            createId('local_room'),
            imported.length ? 'Legacy chat' : 'Local chat',
            profile.id,
            'public',
            false,
            false,
            createdAt,
            createdAt
        );
        const messages = imported.map((message, index) => state.engine.createMessage(
            createId('legacy_message'),
            room.id,
            profile.id,
            message.user.trim() || profile.displayName,
            message.text,
            new Date(Date.now() + index).toISOString(),
            'local'
        ));
        await state.repository.bootstrap({ profile, room, messages, outbox: [] });
        return state.repository.snapshot();
    }

    async function hydrateRepository({ seedWhenEmpty = false } = {}) {
        let snapshot = await state.repository.snapshot();
        if (!snapshot.profile && seedWhenEmpty) snapshot = await createLocalSeed();

        state.profile = snapshot.profile;
        state.rooms = snapshot.rooms;
        state.messagesByRoom = new Map();
        state.roomHistoryByRoom = new Map();
        state.activeRoomId = state.rooms.some((room) => room.id === snapshot.activeRoomId)
            ? snapshot.activeRoomId
            : (state.rooms[0]?.id ?? null);

        if (state.activeRoomId !== snapshot.activeRoomId) {
            await state.repository.saveActiveRoom(state.activeRoomId);
        }

        if (state.activeRoomId) {
            await loadCachedRoomMessages(state.activeRoomId, { replace: true });
        }

        // Pending sends can belong to a room that is not currently open. Keep
        // their source messages in memory so reconnect cannot mistake them for
        // orphaned outbox work and discard them.
        for (const item of snapshot.outbox) {
            if (item?.operationType !== 'message.send' || typeof item.entityId !== 'string') continue;
            const queuedMessage = await state.repository.getMessage(item.entityId);
            if (queuedMessage) mergeRoomMessages(queuedMessage.roomId, [queuedMessage]);
        }
    }

    async function upsertCloudProfile(remote) {
        if (!remote) return null;
        const existing = state.profile;
        const id = state.auth.userId ?? existing?.id ?? createId('cloud_profile');
        const createdAt = typeof remote.created_at === 'string' ? remote.created_at : existing?.createdAt ?? now();
        const displayName = typeof remote.display_name === 'string'
            ? remote.display_name
            : existing?.displayName ?? localGuestName(id);
        const canonical = state.engine.normalizeProfile(id, displayName, createdAt);
        const profile = {
            ...existing,
            ...canonical,
            uniqueId: typeof remote.unique_id === 'string' ? remote.unique_id : existing?.uniqueId ?? 'Local only',
            accountKind: typeof remote.account_kind === 'string'
                ? remote.account_kind
                : (state.auth.isAnonymous ? 'guest' : 'registered'),
            authKind: state.auth.isAnonymous ? 'guest' : 'registered',
            messageColorKey: typeof remote.message_color_key === 'string'
                ? remote.message_color_key
                : existing?.messageColorKey ?? 'sky',
            cloudCreatedAt: typeof remote.created_at === 'string' ? remote.created_at : existing?.cloudCreatedAt,
            registeredAt: typeof remote.registered_at === 'string' ? remote.registered_at : existing?.registeredAt,
            profileVisibility: remote.profile_visibility ?? existing?.profileVisibility ?? 'lookup',
            showCreatedAt: Boolean(remote.show_created_at ?? existing?.showCreatedAt),
            showAliases: Boolean(remote.show_aliases ?? existing?.showAliases)
        };
        await state.repository.saveProfile(profile);
        state.profile = profile;
        return profile;
    }

    function mapRemoteRoom(remote) {
        if (!remote || typeof remote.id !== 'string') throw new Error('Cloud chat returned an invalid room.');
        const existing = state.rooms.find((room) => room.remoteId === remote.id || room.id === remote.id) ?? null;
        const accessMode = remote.access_mode === 'private' ? 'private' : 'public';
        const createdAt = typeof remote.created_at === 'string' ? remote.created_at : existing?.createdAt ?? now();
        const updatedAt = typeof remote.updated_at === 'string' ? remote.updated_at : createdAt;
        const canonical = state.engine.createRoom(
            remote.id,
            typeof remote.name === 'string' ? remote.name : existing?.name ?? '',
            state.profile?.id ?? state.auth.userId ?? 'cloud-room',
            accessMode,
            accessMode === 'private',
            Boolean(remote.assistant_enabled),
            createdAt,
            updatedAt
        );
        return {
            ...existing,
            ...canonical,
            remoteId: remote.id,
            memberRole: typeof remote.member_role === 'string' ? remote.member_role : existing?.memberRole ?? 'member',
            capabilities: remote.capabilities ?? existing?.capabilities ?? {},
            assistantEnabled: Boolean(remote.assistant_enabled),
            aiUserEnabled: Boolean(remote.ai_user_enabled),
            allowAuthorColors: remote.allow_author_colors !== false,
            settingsRevision: remote.settings_revision ?? existing?.settingsRevision ?? 1,
            syncState: 'synced'
        };
    }

    async function upsertRemoteRoom(remote) {
        return persistRoom(mapRemoteRoom(remote));
    }

    function mapRemoteMessage(remote, localRoomId = null, existingMessage = undefined) {
        if (!remote || typeof remote.id !== 'string') return null;
        const roomId = localRoomId ?? state.rooms.find((room) => room.remoteId === remote.room_id)?.id;
        if (!roomId) return null;
        const existing = existingMessage === undefined
            ? (getMessages(roomId).find((message) => message.remoteId === remote.id
                || (remote.client_message_id && message.clientMessageId === remote.client_message_id)) ?? null)
            : existingMessage;
        const createdAt = typeof remote.created_at === 'string' ? remote.created_at : existing?.clientCreatedAt ?? now();
        const authorId = typeof remote.sender_unique_id === 'string'
            ? remote.sender_unique_id
            : (typeof remote.ai_user_id === 'string'
                ? 'ai:' + remote.ai_user_id
                : existing?.authorId ?? 'unknown-user');
        const canonical = state.engine.createMessage(
            existing?.id ?? 'remote_message_' + remote.id,
            roomId,
            authorId,
            typeof remote.author_display_name === 'string' ? remote.author_display_name : existing?.authorDisplayName ?? 'Unknown user',
            typeof remote.body === 'string' ? remote.body : existing?.body ?? '',
            createdAt,
            'synced'
        );
        return {
            ...existing,
            ...canonical,
            remoteId: remote.id,
            clientMessageId: typeof remote.client_message_id === 'string'
                ? remote.client_message_id
                : existing?.clientMessageId,
            serverCreatedAt: createdAt,
            authorColorKey: typeof remote.author_color_key === 'string'
                ? remote.author_color_key
                : existing?.authorColorKey ?? 'sky',
            messageKind: typeof remote.message_kind === 'string'
                ? remote.message_kind
                : existing?.messageKind ?? 'user',
            aiUserId: typeof remote.ai_user_id === 'string' ? remote.ai_user_id : existing?.aiUserId,
            authorAccountKind: remote.author_account_kind === 'registered' || remote.author_account_kind === 'guest'
                ? remote.author_account_kind
                : (state.members.find((member) => member.unique_id === authorId)?.account_kind
                    ?? (authorId === state.profile?.uniqueId ? state.profile?.accountKind : existing?.authorAccountKind)),
            syncState: 'synced'
        };
    }

    async function upsertRemoteMessage(remote, localRoomId = null) {
        const messages = await upsertRemoteMessages([remote], localRoomId);
        return messages[0] ?? null;
    }

    async function upsertRemoteMessages(remotes, localRoomId = null) {
        if (!Array.isArray(remotes) || !remotes.length) return [];
        const roomId = localRoomId ?? state.rooms.find((room) => room.remoteId === remotes[0]?.room_id)?.id;
        if (!roomId) return [];

        const accumulator = currentHistoryAccumulator(roomId);
        const current = accumulator ? null : getMessages(roomId);
        const lookup = accumulator?.lookup ?? createMessageLookup(current);
        const changed = [];
        for (const remote of remotes) {
            const existing = existingMessageForRemote(lookup, remote);
            const message = mapRemoteMessage(remote, roomId, existing);
            if (!message) continue;
            changed.push(message);
            addMessageToLookup(lookup, message);
        }
        if (!changed.length) return [];

        await state.repository.saveMessages(changed);
        if (accumulator) {
            for (const message of changed) addMessageToHistoryAccumulator(accumulator, message);
            return changed;
        }
        const merged = new Map(current.map((message) => [message.id, message]));
        for (const message of changed) merged.set(message.id, message);
        state.messagesByRoom.set(roomId, Array.from(merged.values()).sort(compareMessages));
        return changed;
    }

    function renderProfile() {
        const profile = state.profile;
        const title = profile?.displayName ?? 'Local chat';
        dom.profileHeading.textContent = displayNameWithGuestLabel(title, profile?.accountKind);
        dom.profileAvatar.textContent = title.slice(0, 2).toUpperCase();
        if (document.activeElement !== dom.profileName) dom.profileName.value = profile?.displayName ?? '';
        if (document.activeElement !== dom.profileColor) dom.profileColor.value = profile?.messageColorKey ?? 'sky';

        const uniqueId = profile?.uniqueId ?? (activeCloudIdentity() ? 'Preparing…' : 'Local only');
        dom.copyUniqueIdButton.textContent = uniqueId;
        dom.copyUniqueIdButton.disabled = !String(uniqueId).startsWith('U-');
        dom.saveProfileButton.disabled = !profile;

        if (isGuest()) {
            dom.profileAccountState.textContent = 'Guest · save this chat with an account';
        } else if (isRegistered()) {
            dom.profileAccountState.textContent = 'Signed in';
        } else {
            dom.profileAccountState.textContent = 'Local-only session';
        }

        const created = profile?.cloudCreatedAt ?? profile?.createdAt;
        const registered = profile?.registeredAt;
        dom.profileCreated.textContent = registered
            ? 'Sign-in added ' + formatDate(registered, true)
            : (created ? 'Identity created ' + formatDate(created, true) : '');
    }

    function renderRoomList() {
        dom.roomList.replaceChildren();
        for (const room of state.rooms) {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.roomId = room.id;
            button.setAttribute('aria-current', room.id === state.activeRoomId ? 'page' : 'false');

            const name = document.createElement('span');
            name.className = 'room-list-name';
            name.textContent = room.name;
            const meta = document.createElement('span');
            meta.className = 'room-list-meta';
            const role = room.memberRole ? ' · ' + room.memberRole : '';
            const hasLoadedMessages = state.messagesByRoom.has(room.id);
            const messageSummary = hasLoadedMessages
                ? getMessages(room.id).length + ' loaded messages'
                : 'saved history available';
            meta.textContent = accessLabel(room) + ' · ' + messageSummary + role;
            button.append(name, meta);
            button.addEventListener('click', () => void selectRoom(room.id));
            dom.roomList.appendChild(button);
        }
        dom.emptyRoomList.hidden = state.rooms.length !== 0;
    }

    function renderRoomHeader() {
        const room = getActiveRoom();
        const hasRoom = Boolean(room);
        dom.roomTitle.textContent = room?.name ?? 'Choose a room';
        dom.roomKicker.textContent = remoteRoom(room) ? 'CLOUD CONVERSATION' : 'LOCAL CONVERSATION';
        dom.roomAccessBadge.hidden = !hasRoom;
        dom.roomAccessBadge.textContent = hasRoom ? accessLabel(room) : '';
        const aiOn = Boolean(room?.assistantEnabled || room?.aiUserEnabled);
        dom.roomAiBadge.hidden = !aiOn;
        dom.roomAiBadge.textContent = room?.assistantEnabled ? 'AI assistant enabled' : 'AI user available';
        dom.roomSubtitle.textContent = room
            ? (remoteRoom(room)
                ? 'Share the room name. Private rooms also require their password.'
                : 'This room is stored only in this browser until you use cloud chat.')
            : 'Discover a public room or join one by its name.';
        dom.editRoomButton.disabled = !hasRoom;
        dom.editRoomButton.textContent = hasRoom && !canEditRoom(room) ? 'View settings' : 'Room settings';
        dom.editRoomButton.title = hasRoom && !canEditRoom(room)
            ? 'View room settings and roles'
            : 'Open room settings';
        dom.membersButton.disabled = !hasRoom;
        dom.leaveRoomButton.hidden = !remoteRoom(room);
    }

    function timelineAtBottom() {
        return dom.chatBox.scrollHeight - dom.chatBox.scrollTop - dom.chatBox.clientHeight < 72;
    }

    function visibleMessageCount(room, total) {
        const saved = state.visibleMessageCountByRoom.get(room.id);
        if (saved === undefined) return Math.min(total, TIMELINE_INITIAL_WINDOW);
        return Math.min(total, Math.max(TIMELINE_INITIAL_WINDOW, saved));
    }

    function hasOlderHistoryAvailable(room, messages) {
        const history = roomHistory(room.id);
        if (visibleMessageCount(room, messages.length) < messages.length) return true;
        if (remoteRoom(room) && state.cloudReady && history.cloudHistoryKnown) {
            return Boolean(history.cloudOlderCursor);
        }
        return Boolean(history.cachedOlder || history.cloudOlderCursor);
    }

    function renderMessages({ preserveAnchor = false } = {}) {
        const room = getActiveRoom();
        const priorHeight = dom.chatBox.scrollHeight;
        const priorTop = dom.chatBox.scrollTop;
        const wasAtBottom = timelineAtBottom();
        dom.chatBox.replaceChildren();
        dom.showEarlierMessagesButton.hidden = true;
        dom.jumpToLatestButton.hidden = true;
        if (!room) {
            const empty = document.createElement('p');
            empty.className = 'empty-state';
            empty.textContent = 'You do not have an active room yet. Discover a public room, join one by name, or create an account to host one.';
            dom.chatBox.appendChild(empty);
            return;
        }

        const messages = getMessages(room.id);
        if (!messages.length) {
            const empty = document.createElement('p');
            empty.className = 'empty-state';
            empty.textContent = remoteRoom(room)
                ? 'No messages yet. Start the conversation.'
                : 'No messages yet. This conversation stays in this browser.';
            dom.chatBox.appendChild(empty);
            return;
        }

        const configuredCount = state.visibleMessageCountByRoom.get(room.id);
        const visibleCount = visibleMessageCount(room, messages.length);
        state.visibleMessageCountByRoom.set(room.id, visibleCount);
        const firstVisible = Math.max(0, messages.length - visibleCount);
        const history = roomHistory(room.id);
        const hasOlderInMemory = firstVisible > 0;
        const hasOlderOnDiskOrCloud = hasOlderHistoryAvailable(room, messages);
        if (hasOlderInMemory || hasOlderOnDiskOrCloud) {
            dom.showEarlierMessagesButton.hidden = false;
            dom.showEarlierMessagesButton.disabled = history.loadingOlder;
            dom.showEarlierMessagesButton.textContent = history.loadingOlder
                ? 'Loading earlier messages…'
                : (hasOlderInMemory
                    ? 'Show ' + Math.min(TIMELINE_WINDOW_STEP, firstVisible) + ' earlier messages'
                    : 'Load earlier messages');
        }

        for (const message of messages.slice(firstVisible)) {
            const item = document.createElement('article');
            item.className = 'message';
            item.dataset.messageId = message.id;
            const isRoomHelper = message.messageKind === 'ai_user';
            if (isRoomHelper) item.classList.add('is-room-helper');
            item.dataset.color = room.allowAuthorColors ? (message.authorColorKey ?? 'sky') : 'slate';
            item.dataset.initials = avatarInitials(message.authorDisplayName);
            if (!isRoomHelper && (message.authorId === state.profile?.uniqueId || message.authorId === state.profile?.id)) {
                item.classList.add('is-self');
            }

            const head = document.createElement('div');
            head.className = 'message-head';
            const canOpenProfile = !isRoomHelper && isCloudUniqueId(message.authorId);
            const author = document.createElement(canOpenProfile ? 'button' : 'span');
            author.className = 'message-author' + (canOpenProfile ? ' profile-trigger' : '');
            if (canOpenProfile) {
                author.type = 'button';
                author.title = 'View ' + message.authorDisplayName + "'s profile";
                author.addEventListener('click', () => void openUserProfile(message.authorId, {
                    displayName: message.authorDisplayName,
                    accountKind: message.authorAccountKind
                }));
            }
            author.textContent = isRoomHelper
                ? message.authorDisplayName
                : displayNameWithGuestLabel(message.authorDisplayName, message.authorAccountKind);
            const authorMeta = document.createElement('span');
            authorMeta.className = isRoomHelper ? 'bot-chip' : 'message-unique';
            if (isRoomHelper) {
                const helper = state.aiUsers.find((candidate) => candidate.id === message.aiUserId);
                authorMeta.textContent = helper?.handle ? '@' + helper.handle + ' · helper' : 'Room Helper';
            } else {
                authorMeta.textContent = String(message.authorId).startsWith('U-') ? message.authorId : '';
            }
            const unique = document.createElement('span');
            unique.className = 'sr-only';
            unique.textContent = '';
            head.append(author, authorMeta, unique);

            const body = document.createElement('p');
            body.className = 'message-body';
            body.textContent = message.body;
            const metadata = document.createElement('p');
            metadata.className = 'message-meta';
            metadata.textContent = formatDate(message.clientCreatedAt) + ' · ' + deliveryLabel(message);
            item.append(head, body, metadata);
            dom.chatBox.appendChild(item);
        }
        if (preserveAnchor) {
            dom.chatBox.scrollTop = priorTop + (dom.chatBox.scrollHeight - priorHeight);
        } else if (wasAtBottom || configuredCount === undefined) {
            dom.chatBox.scrollTop = dom.chatBox.scrollHeight;
        } else {
            dom.chatBox.scrollTop = priorTop;
            dom.jumpToLatestButton.hidden = false;
        }
        state.timelineWasAtBottom = timelineAtBottom();
    }

    async function showEarlierMessages() {
        const room = getActiveRoom();
        if (!room) return;
        const messages = getMessages(room.id);
        const visible = visibleMessageCount(room, messages.length);
        if (visible < messages.length) {
            state.visibleMessageCountByRoom.set(room.id, Math.min(messages.length, visible + TIMELINE_WINDOW_STEP));
            renderMessages({ preserveAnchor: true });
            return;
        }

        const history = roomHistory(room.id);
        if (history.loadingOlder || !hasOlderHistoryAvailable(room, messages)) return;
        history.loadingOlder = true;
        renderMessages();
        try {
            let loaded = [];
            if (remoteRoom(room) && state.cloudReady && history.cloudOlderCursor) {
                const result = await state.cloud.listMessages(room.remoteId, history.cloudOlderCursor);
                if (!Array.isArray(result?.messages)) {
                    throw new Error('The cloud chat history response was invalid.');
                }
                loaded = await upsertRemoteMessages(result.messages, room.id);
                const next = result.next_cursor ?? null;
                if (next !== null && !validHistoryCursor(next)) {
                    throw new Error('The cloud chat history cursor was invalid.');
                }
                history.cloudOlderCursor = next;
                history.cloudHistoryKnown = true;
            } else if (history.cachedOlder) {
                const oldest = getMessages(room.id)[0] ?? null;
                loaded = await loadCachedRoomMessages(room.id, { before: oldest });
            }

            const total = getMessages(room.id).length;
            state.visibleMessageCountByRoom.set(
                room.id,
                Math.min(total, Math.max(visible, visible + Math.max(TIMELINE_WINDOW_STEP, loaded.length)))
            );
            renderMessages({ preserveAnchor: true });
        } catch (error) {
            setStatus('Could not load earlier messages: ' + messageForError(error), true);
            renderMessages({ preserveAnchor: true });
        } finally {
            history.loadingOlder = false;
            renderMessages({ preserveAnchor: true });
        }
    }

    function jumpToLatestMessages() {
        dom.chatBox.scrollTop = dom.chatBox.scrollHeight;
        state.timelineWasAtBottom = true;
        dom.jumpToLatestButton.hidden = true;
    }

    function renderContextInfo() {
        const room = getActiveRoom();
        dom.contextRoomName.textContent = room?.name ?? 'No room selected';
        dom.contextAccess.textContent = room ? accessLabel(room) : '—';
        dom.contextColors.textContent = room ? (room.allowAuthorColors ? 'Allowed' : 'Host disabled') : '—';
        dom.contextAi.textContent = room
            ? (room.assistantEnabled ? 'Assistant enabled' : (room.aiUserEnabled ? 'AI user configured' : 'Off'))
            : '—';
        if (!room) {
            dom.assistantState.textContent = 'Relay Guide runs in this browser. It can explain Relay before you join a room.';
        } else if (room.assistantEnabled) {
            dom.assistantState.textContent = 'Relay Guide can make an on-device brief only when you request it. This room also permits a future provider-backed assistant.';
        } else {
            dom.assistantState.textContent = 'Relay Guide can make an on-device brief only when you request it. The room host has not enabled an in-room AI assistant.';
        }
        renderAssistantResponse();
    }

    function assistantDefaultResponse() {
        return {
            title: 'Relay Guide',
            paragraphs: [
                'Ask about rooms, private access, guests, profiles, friends, or moderation.',
                'A room brief is generated on this device only after you explicitly request it.'
            ],
            highlights: [],
            roomId: null
        };
    }

    function renderAssistantResponse() {
        const activeRoomId = getActiveRoom()?.id ?? null;
        const response = state.assistantResponse?.roomId && state.assistantResponse.roomId !== activeRoomId
            ? assistantDefaultResponse()
            : (state.assistantResponse ?? assistantDefaultResponse());
        dom.assistantResponse.replaceChildren();
        const title = document.createElement('strong');
        title.className = 'assistant-response-title';
        title.textContent = response.title;
        dom.assistantResponse.appendChild(title);
        for (const paragraph of response.paragraphs ?? []) {
            const item = document.createElement('p');
            item.textContent = paragraph;
            dom.assistantResponse.appendChild(item);
        }
        if (response.highlights?.length) {
            const list = document.createElement('ul');
            for (const highlight of response.highlights) {
                const item = document.createElement('li');
                item.textContent = highlight;
                list.appendChild(item);
            }
            dom.assistantResponse.appendChild(list);
        }
    }

    function setAssistantResponse(title, paragraphs, highlights = [], roomId = null) {
        state.assistantResponse = {
            title,
            paragraphs: paragraphs.filter(Boolean),
            highlights: highlights.filter(Boolean),
            roomId
        };
        renderAssistantResponse();
    }

    function messageExcerpt(message, maximum = 170) {
        const compact = String(message?.body ?? '').replace(/\s+/g, ' ').trim();
        if (compact.length <= maximum) return compact;
        return compact.slice(0, Math.max(0, maximum - 1)).trimEnd() + '…';
    }

    function frequentRoomTerms(messages) {
        const ignored = new Set([
            'about', 'after', 'again', 'also', 'been', 'being', 'because', 'could', 'from', 'have', 'here', 'into', 'just',
            'like', 'more', 'need', 'only', 'other', 'should', 'that', 'their', 'there', 'these', 'they', 'this', 'those',
            'through', 'today', 'under', 'want', 'were', 'what', 'when', 'where', 'which', 'with', 'would', 'your', 'you',
            'chat', 'room', 'message', 'messages', 'relay'
        ]);
        const counts = new Map();
        for (const message of messages) {
            for (const term of String(message?.body ?? '').toLocaleLowerCase().match(/[a-z0-9][a-z0-9'-]{2,}/g) ?? []) {
                if (ignored.has(term)) continue;
                counts.set(term, (counts.get(term) ?? 0) + 1);
            }
        }
        return Array.from(counts.entries())
            .filter(([, count]) => count > 1)
            .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
            .slice(0, 5)
            .map(([term]) => term);
    }

    function createOnDeviceRoomBrief() {
        const room = getActiveRoom();
        if (!room) {
            setAssistantResponse('Choose a room first', [
                'Open or join a room, then ask for a room brief. The guide will only inspect messages that are loaded in this browser.'
            ]);
            return;
        }

        const messages = getMessages(room.id);
        if (!messages.length) {
            setAssistantResponse('Nothing to brief yet', [
                'There are no saved messages in ' + room.name + ' yet. Start the conversation, then request a fresh brief.'
            ], [], room.id);
            return;
        }

        const people = Array.from(new Map(messages.map((message) => [
            message.authorId,
            displayNameWithGuestLabel(message.authorDisplayName, message.authorAccountKind)
        ])).values());
        const first = messages[0];
        const last = messages[messages.length - 1];
        const terms = frequentRoomTerms(messages);
        const recent = messages.slice(-3).map((message) => {
            const author = displayNameWithGuestLabel(message.authorDisplayName, message.authorAccountKind);
            return author + ': “' + messageExcerpt(message) + '”';
        });
        const participantLabel = people.length === 1 ? 'participant' : 'participants';
        const messageLabel = messages.length === 1 ? 'message' : 'messages';
        const paragraphs = [
            'This on-device brief covers ' + messages.length + ' saved ' + messageLabel + ' from ' + people.length + ' ' + participantLabel + '.',
            'Visible history runs from ' + formatDate(first.serverCreatedAt ?? first.clientCreatedAt) + ' to ' + formatDate(last.serverCreatedAt ?? last.clientCreatedAt) + '.',
            terms.length ? 'Repeated terms in the visible history: ' + terms.join(', ') + '.' : 'No repeated terms stood out in the visible history.'
        ];
        setAssistantResponse('On-device brief for ' + room.name, paragraphs, recent, room.id);
    }

    function answerAssistantQuestion(question) {
        const normalized = String(question ?? '').trim();
        if (!normalized) {
            setAssistantResponse('Ask Relay Guide', ['Try “What can I do?”, “How do private rooms work?”, or “Summarize this room.”']);
            return;
        }
        const lower = normalized.toLocaleLowerCase();
        if (/summar|brief|recap|catch.?up/.test(lower)) {
            createOnDeviceRoomBrief();
            return;
        }
        if (/private|password|join/.test(lower)) {
            setAssistantResponse('Private rooms', [
                'Public rooms appear in Discover and can be joined by room name. Private rooms are not listed publicly and require the exact room name plus its password.',
                'Passwords are verified by the server and are not stored in this browser.'
            ]);
            return;
        }
        if (/guest|account|sign.?in|google|password/.test(lower)) {
            setAssistantResponse('Guests and accounts', [
                'A guest keeps a browser-backed temporary identity and can chat or join rooms. Creating an account with email confirmation or linking Google keeps that same identity and its history.',
                'Only signed-in accounts can host rooms, become moderators or hosts, and use friends. You can reset an existing password from Profile → Forgot password.'
            ]);
            return;
        }
        if (/friend|profile|unique.?id|display.?name/.test(lower)) {
            setAssistantResponse('Profiles and friends', [
                'Your display name is public and unique; your short Unique ID is the stable way to identify a person. A guest label makes temporary accounts clear.',
                'Signed-in accounts can send a friend request using a Unique ID. Either person can remove the friendship later.'
            ]);
            return;
        }
        if (/host|moderator|mod|ban|remove|role/.test(lower)) {
            setAssistantResponse('Room roles', [
                'Everyone can view room settings, but only the host or moderators can change them. The host can add or remove moderators and transfer hosting to a signed-in room member.',
                'Hosts and moderators can remove or ban people from a room. Guests cannot hold moderator or host roles.'
            ]);
            return;
        }
        if (/color|font|message/.test(lower)) {
            setAssistantResponse('Messages', [
                'Choose a profile color to use it on future messages. A room host can disable message colors for everyone in that room.',
                'Saved room messages are loaded when you join a room and kept in this browser for offline access.'
            ]);
            return;
        }
        if (/create|room|discover/.test(lower)) {
            setAssistantResponse('Rooms', [
                'Use Create to make a shared room after signing in. Leave the name blank for a short generated name, choose Public to list it in Discover, or choose Private to protect it with a password.',
                'Use Discover for public rooms, or Join to enter an exact room name and password when one is required.'
            ]);
            return;
        }
        setAssistantResponse('Relay Guide', [
            'I can help with rooms, private access, guest accounts, profiles, friends, moderation, colors, and an on-device room brief.',
            'This free guide does not send your question or chat history to an external AI provider.'
        ]);
    }

    function submitAssistantQuestion(event) {
        event?.preventDefault?.();
        answerAssistantQuestion(dom.assistantInput.value);
        dom.assistantInput.value = '';
    }

    function isCloudUniqueId(value) {
        return /^U-[0-9A-F]{12}$/i.test(String(value ?? ''));
    }

    function friendRelationFor(uniqueId) {
        return state.friends.find((friend) => friend.unique_id === uniqueId) ?? null;
    }

    function renderUserProfile() {
        const profile = state.viewedProfile;
        if (!profile) return;
        const displayName = profile.display_name ?? profile.displayName ?? 'Unknown user';
        const accountKind = profile.account_kind ?? profile.accountKind ?? 'guest';
        const uniqueId = profile.unique_id ?? profile.uniqueId ?? '—';
        dom.userProfileAvatar.textContent = avatarInitials(displayName);
        dom.userProfileName.textContent = displayNameWithGuestLabel(displayName, accountKind);
        dom.userProfileUniqueId.textContent = uniqueId;
        dom.userProfileUniqueId.disabled = !isCloudUniqueId(uniqueId);
        dom.userProfileAccountKind.textContent = profile.loading
            ? 'Loading…'
            : (accountKind === 'registered' ? 'Signed-in account' : 'Guest account');
        dom.userProfileCreated.textContent = profile.loading
            ? 'Loading…'
            : (profile.created_at ? formatDate(profile.created_at, true) : 'Not shared');
        dom.userProfileRegistered.textContent = profile.loading
            ? 'Loading…'
            : (profile.registered_at
                ? formatDate(profile.registered_at, true)
                : (accountKind === 'guest' ? 'Guest identity' : 'Not shared'));

        dom.userProfileAliases.replaceChildren();
        const aliases = Array.isArray(profile.aliases) ? profile.aliases : [];
        dom.userProfileAliasesSection.hidden = profile.loading || !aliases.length;
        for (const alias of aliases) {
            const item = document.createElement('li');
            const when = alias.changed_at ? ' · changed ' + formatDate(alias.changed_at, true) : '';
            item.textContent = alias.display_name + when;
            dom.userProfileAliases.appendChild(item);
        }

        dom.userProfileFormError.textContent = profile.error || profile.actionError || '';
        dom.userProfileNote.textContent = profile.loading
            ? 'Looking up the profile…'
            : (profile.error
                ? 'This profile is unavailable or is private.'
                : (aliases.length
                    ? 'Previous display names are shown above when this profile allows it.'
                    : 'No public previous display names are available.'));

        const isSelf = uniqueId === state.profile?.uniqueId;
        const relation = friendRelationFor(uniqueId);
        const canUseFriends = isRegistered() && !isSelf && accountKind === 'registered' && !profile.loading && !profile.error;
        const action = canUseFriends
            ? (relation?.status === 'accepted'
                ? { kind: 'remove', label: 'Remove friend', style: 'secondary' }
                : (relation?.direction === 'incoming'
                    ? { kind: 'accept', label: 'Accept friend', style: 'primary' }
                    : (relation?.direction === 'outgoing'
                        ? { kind: 'pending', label: 'Friend request sent', style: 'secondary' }
                        : { kind: 'request', label: 'Add friend', style: 'primary' })))
            : null;
        dom.userProfileFriendActionButton.hidden = !action;
        if (action) {
            dom.userProfileFriendActionButton.textContent = action.label;
            dom.userProfileFriendActionButton.dataset.action = action.kind;
            dom.userProfileFriendActionButton.className = 'button ' + action.style + ' wide';
            dom.userProfileFriendActionButton.disabled = action.kind === 'pending';
        }
    }

    async function openUserProfile(uniqueId, fallback = {}) {
        const normalizedUniqueId = String(uniqueId ?? '').trim().toUpperCase();
        if (!isCloudUniqueId(normalizedUniqueId)) return;
        if (!state.cloudReady) {
            setStatus('Connect to cloud chat before opening a profile.', true);
            return;
        }
        const requestId = ++state.userProfileRequestId;
        state.viewedProfile = {
            unique_id: normalizedUniqueId,
            display_name: fallback.displayName ?? fallback.display_name ?? 'Loading profile…',
            account_kind: fallback.accountKind ?? fallback.account_kind ?? 'guest',
            aliases: [],
            loading: true,
            error: '',
            actionError: ''
        };
        renderUserProfile();
        if (!dom.userProfileDialog.open) dom.userProfileDialog.showModal();

        try {
            const [result, friends] = await Promise.all([
                state.cloud.getProfile(normalizedUniqueId),
                isRegistered() ? state.cloud.listFriends().catch(() => null) : Promise.resolve(null)
            ]);
            if (requestId !== state.userProfileRequestId) return;
            if (friends?.friends) state.friends = friends.friends;
            const profile = result?.profile;
            if (!profile) throw new Error('That profile could not be found.');
            state.viewedProfile = {
                ...fallback,
                ...profile,
                account_kind: profile.account_kind ?? fallback.accountKind ?? fallback.account_kind ?? 'guest',
                loading: false,
                error: '',
                actionError: ''
            };
            renderUserProfile();
        } catch (error) {
            if (requestId !== state.userProfileRequestId) return;
            state.viewedProfile = {
                ...state.viewedProfile,
                loading: false,
                error: messageForError(error)
            };
            renderUserProfile();
        }
    }

    function closeUserProfileDialog() {
        state.userProfileRequestId += 1;
        if (dom.userProfileDialog.open) dom.userProfileDialog.close();
        state.viewedProfile = null;
    }

    async function copyViewedProfileUniqueId() {
        const uniqueId = state.viewedProfile?.unique_id ?? state.viewedProfile?.uniqueId;
        if (!isCloudUniqueId(uniqueId)) return;
        try {
            await navigator.clipboard.writeText(uniqueId);
            dom.userProfileNote.textContent = 'Unique ID copied.';
        } catch {
            dom.userProfileFormError.textContent = 'Could not copy the Unique ID automatically.';
        }
    }

    async function changeViewedProfileFriendship() {
        const uniqueId = state.viewedProfile?.unique_id ?? state.viewedProfile?.uniqueId;
        const action = dom.userProfileFriendActionButton.dataset.action;
        if (!isRegistered() || !isCloudUniqueId(uniqueId) || action === 'pending') return;
        dom.userProfileFriendActionButton.disabled = true;
        dom.userProfileFormError.textContent = '';
        state.viewedProfile = { ...state.viewedProfile, actionError: '' };
        try {
            if (action === 'request') await state.cloud.requestFriend(uniqueId);
            else if (action === 'accept') await state.cloud.acceptFriend(uniqueId);
            else if (action === 'remove') await state.cloud.removeFriend(uniqueId);
            const result = await state.cloud.listFriends();
            state.friends = result.friends ?? [];
            state.viewedProfile = { ...state.viewedProfile, actionError: '' };
            renderUserProfile();
        } catch (error) {
            state.viewedProfile = { ...state.viewedProfile, actionError: messageForError(error) };
            renderUserProfile();
        }
    }

    function memberRow(member, room, inSettings = false) {
        const row = document.createElement('div');
        row.className = 'member-row';
        const identity = document.createElement('div');
        identity.className = 'member-identity';
        const canOpenProfile = isCloudUniqueId(member.unique_id);
        const name = document.createElement(canOpenProfile ? 'button' : 'span');
        name.className = 'member-name' + (canOpenProfile ? ' profile-trigger' : '');
        if (canOpenProfile) {
            name.type = 'button';
            name.title = 'View ' + member.display_name + "'s profile";
            name.addEventListener('click', () => void openUserProfile(member.unique_id, {
                displayName: member.display_name,
                accountKind: member.account_kind
            }));
        }
        name.textContent = displayNameWithGuestLabel(member.display_name, member.account_kind);
        const id = document.createElement('span');
        id.className = 'member-id';
        id.textContent = member.unique_id ?? '';
        identity.append(name, id);
        row.appendChild(identity);

        const actions = document.createElement('div');
        actions.className = 'row-actions';
        const role = document.createElement('span');
        role.className = 'role-chip ' + String(member.role ?? 'member');
        role.textContent = member.role ?? 'member';
        actions.appendChild(role);

        const isSelf = Boolean(member.is_current_user);
        if (inSettings && !isSelf && canManageRoles(room) && member.role !== 'host') {
            const promote = document.createElement('button');
            promote.type = 'button';
            promote.className = 'row-button';
            promote.textContent = member.role === 'moderator' ? 'Make member' : 'Make mod';
            promote.addEventListener('click', () => void changeMemberRole(member, member.role === 'moderator' ? 'member' : 'moderator'));
            actions.appendChild(promote);

            const transfer = document.createElement('button');
            transfer.type = 'button';
            transfer.className = 'row-button';
            transfer.textContent = 'Transfer host';
            transfer.addEventListener('click', () => void transferHost(member));
            actions.appendChild(transfer);
        }
        if (inSettings && !isSelf && member.role !== 'host' && canModerate(room)) {
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'row-button';
            remove.textContent = 'Remove';
            remove.addEventListener('click', () => void removeMember(member));
            actions.appendChild(remove);
            const ban = document.createElement('button');
            ban.type = 'button';
            ban.className = 'row-button danger';
            ban.textContent = 'Ban';
            ban.addEventListener('click', () => openBanMemberDialog(member));
            actions.appendChild(ban);
        }
        row.appendChild(actions);
        return row;
    }

    function renderMembers() {
        dom.contextMemberList.replaceChildren();
        dom.roomSettingsMemberList.replaceChildren();
        const room = getActiveRoom();
        if (!room) return;
        if (!state.members.length) {
            const note = document.createElement('p');
            note.className = 'form-help';
            note.textContent = 'Open People to load room members.';
            dom.contextMemberList.appendChild(note);
            return;
        }
        for (const member of state.members) {
            dom.contextMemberList.appendChild(memberRow(member, room, false));
            dom.roomSettingsMemberList.appendChild(memberRow(member, room, true));
        }
    }

    function renderAiUsers() {
        dom.roomAiUserList.replaceChildren();
        const room = getActiveRoom();
        if (!state.aiUsers.length) {
            const note = document.createElement('p');
            note.className = 'form-help';
            note.textContent = 'No AI chat participants have been added.';
            dom.roomAiUserList.appendChild(note);
        } else {
            for (const aiUser of state.aiUsers) {
                const row = document.createElement('div');
                row.className = 'ai-user-row';
                const name = document.createElement('span');
                name.textContent = aiUser.display_name
                    + (aiUser.handle ? ' · @' + aiUser.handle : '')
                    + (aiUser.enabled ? '' : ' · disabled');
                row.appendChild(name);
                const actions = document.createElement('div');
                actions.className = 'row-actions';
                if (canManageAi(room) && remoteRoom(room) && state.cloudReady) {
                    const toggle = document.createElement('button');
                    toggle.type = 'button';
                    toggle.className = 'row-button';
                    toggle.textContent = aiUser.enabled ? 'Disable' : 'Enable';
                    toggle.addEventListener('click', () => void toggleAiUser(aiUser, !aiUser.enabled));
                    actions.appendChild(toggle);
                    const remove = document.createElement('button');
                    remove.type = 'button';
                    remove.className = 'row-button danger';
                    remove.textContent = 'Remove';
                    remove.addEventListener('click', () => void removeAiUser(aiUser));
                    actions.appendChild(remove);
                }
                row.appendChild(actions);
                dom.roomAiUserList.appendChild(row);
            }
        }
        const editable = Boolean(canManageAi(room) && remoteRoom(room) && state.cloudReady);
        dom.newAiUserName.disabled = !editable;
        dom.newAiUserHandle.disabled = !editable;
        dom.addAiUserButton.disabled = !editable;
    }

    function formatBanExpiry(expiresAt) {
        return expiresAt ? 'Ends ' + formatDate(expiresAt) : 'Permanent';
    }

    function moderationActionLabel(action) {
        return ({
            room_created: 'Room created',
            room_settings_updated: 'Room settings updated',
            moderator_granted: 'Moderator granted',
            moderator_removed: 'Moderator removed',
            host_transferred: 'Host transferred',
            member_removed: 'Member removed',
            member_banned: 'Member banned',
            member_unbanned: 'Member unbanned',
            room_deleted: 'Room deleted',
            ai_user_added: 'Room Helper added',
            ai_user_enabled: 'Room Helper enabled',
            ai_user_disabled: 'Room Helper disabled',
            ai_user_removed: 'Room Helper removed',
            ai_user_updated: 'Room Helper updated'
        })[action] ?? String(action ?? 'Room activity').replace(/_/g, ' ');
    }

    function moderationEventDetail(event) {
        const metadata = event?.metadata ?? {};
        const details = [];
        if (typeof metadata.reason === 'string' && metadata.reason) details.push('Reason: ' + metadata.reason);
        if (typeof metadata.expires_at === 'string' && metadata.expires_at) details.push(formatBanExpiry(metadata.expires_at));
        if (typeof metadata.handle === 'string' && metadata.handle) details.push('@' + metadata.handle);
        return details.join(' · ');
    }

    function renderModeration() {
        dom.roomBanList.replaceChildren();
        dom.roomModerationEventList.replaceChildren();
        const room = getActiveRoom();
        if (!room || !canModerate(room)) return;

        if (!state.bans.length) {
            const empty = document.createElement('p');
            empty.className = 'form-help';
            empty.textContent = 'No active bans in this room.';
            dom.roomBanList.appendChild(empty);
        } else {
            for (const ban of state.bans) {
                const row = document.createElement('article');
                row.className = 'moderation-row';
                const copy = document.createElement('div');
                const title = document.createElement('strong');
                title.textContent = ban.display_name + (ban.unique_id ? ' · ' + ban.unique_id : '');
                const detail = document.createElement('p');
                detail.textContent = (ban.reason ? 'Reason: ' + ban.reason + ' · ' : '')
                    + formatBanExpiry(ban.expires_at) + ' · by ' + ban.banned_by_display_name;
                copy.append(title, detail);
                const unban = document.createElement('button');
                unban.type = 'button';
                unban.className = 'row-button';
                unban.textContent = 'Unban';
                unban.disabled = !ban.unique_id;
                unban.addEventListener('click', () => void unbanMember(ban));
                row.append(copy, unban);
                dom.roomBanList.appendChild(row);
            }
        }

        if (!state.moderationEvents.length) {
            const empty = document.createElement('p');
            empty.className = 'form-help';
            empty.textContent = 'No moderator activity has been recorded yet.';
            dom.roomModerationEventList.appendChild(empty);
        } else {
            for (const event of state.moderationEvents) {
                const row = document.createElement('article');
                row.className = 'moderation-row event';
                const title = document.createElement('strong');
                title.textContent = moderationActionLabel(event.action);
                const copy = document.createElement('p');
                const subject = event.subject_display_name ? ' · ' + event.subject_display_name : '';
                copy.textContent = event.actor_display_name + subject + ' · ' + formatDate(event.created_at);
                const detailText = moderationEventDetail(event);
                row.append(title, copy);
                if (detailText) {
                    const detail = document.createElement('p');
                    detail.className = 'moderation-detail';
                    detail.textContent = detailText;
                    row.appendChild(detail);
                }
                dom.roomModerationEventList.appendChild(row);
            }
        }
    }

    function renderConnection() {
        if (state.cloudReady) {
            dom.connectionLabel.textContent = isGuest() ? 'Guest connected' : 'Cloud connected';
        } else if (cloudConfigured()) {
            dom.connectionLabel.textContent = state.auth.userId ? 'Cloud reconnecting' : 'Local storage ready';
        } else {
            dom.connectionLabel.textContent = 'Local storage ready';
        }
    }

    function render() {
        renderProfile();
        renderRoomList();
        renderRoomHeader();
        renderMessages();
        renderContextInfo();
        renderMembers();
        renderAiUsers();
        renderConnection();

        const room = getActiveRoom();
        const canSend = Boolean(room && (!remoteRoom(room) || activeCloudIdentity()));
        dom.messageInput.disabled = !canSend;
        dom.sendButton.disabled = !canSend;
        const localCreateAvailable = !cloudConfigured() || !state.cloudReady;
        const canCreate = localCreateAvailable || isRegistered();
        dom.joinRoomButton.disabled = !state.cloudReady;
        dom.browseRoomsButton.disabled = !state.cloudReady;
        dom.createRoomButton.disabled = !canCreate;
        dom.mobileBrowseButton.disabled = !state.cloudReady;
        dom.mobileCreateButton.disabled = !canCreate;
        dom.createRoomButton.title = localCreateAvailable
            ? 'Create a local room in this browser'
            : (isRegistered() ? 'Create a shared room' : 'Create an account before hosting a shared room');
        dom.mobileCreateButton.title = dom.createRoomButton.title;
        dom.metricsButton.hidden = !state.isSiteAdmin;
        dom.metricsButton.disabled = !state.isSiteAdmin;
        dom.moderationControls.hidden = !(room && remoteRoom(room) && canModerate(room));
    }

    function setContext(context) {
        state.context = context;
        for (const tab of dom.contextTabs) {
            const active = tab.dataset.context === context;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', String(active));
        }
        for (const pane of dom.contextPanes) {
            pane.hidden = pane.id !== 'context-' + context;
        }
        if (context === 'members') void loadRoomDetails();
    }

    function openMobileContext(context = 'info') {
        if (!window.matchMedia('(max-width: 1190px)').matches) {
            setContext(context);
            return;
        }
        setContext(context);
        dom.contextRail.classList.add('is-mobile-open');
        dom.mobileContextCloseButton.focus();
    }

    function closeMobileContext() {
        dom.contextRail.classList.remove('is-mobile-open');
    }

    function stopPresenceTimer() {
        if (state.presenceTimer) window.clearInterval(state.presenceTimer);
        state.presenceTimer = null;
    }

    function startPresenceTimer() {
        stopPresenceTimer();
        if (!state.cloudReady) return;
        const ping = () => state.cloud.heartbeat().catch(() => {});
        void ping();
        state.presenceTimer = window.setInterval(ping, 60_000);
    }

    function queueAuthReconciliation(snapshot) {
        state.authReconcilePromise = state.authReconcilePromise
            .catch(() => {})
            .then(() => reconcileAuth(snapshot));
        return state.authReconcilePromise;
    }

    async function reconcileAuth(nextAuth) {
        const epoch = ++state.authEpoch;
        state.roomLoadGeneration += 1;
        state.historyAccumulator = null;
        await state.cloud.unsubscribe().catch(() => {});
        state.cloudSubscriptionRoomId = null;
        state.liveUpdatesUnavailable = false;
        state.isSiteAdmin = false;
        const userId = nextAuth?.userId ?? null;
        const isAnonymous = nextAuth?.isAnonymous !== false;
        state.auth = {
            userId,
            isAnonymous,
            email: nextAuth?.email ?? null,
            isPasswordRecovery: Boolean(nextAuth?.isPasswordRecovery),
            ready: true
        };
        state.accountPasswordSetupRequested = Boolean(
            userId
            && !isAnonymous
            && (pendingAccountPasswordFor(userId) || accountPasswordMarkerPresent())
        );
        state.cloudReady = Boolean(state.auth.userId);
        stopPresenceTimer();

        const scope = state.auth.userId ?? 'offline';
        if (state.repositoryScope !== scope) {
            state.rooms = [];
            state.messagesByRoom = new Map();
            state.roomHistoryByRoom = new Map();
            state.members = [];
            state.aiUsers = [];
            state.bans = [];
            state.moderationEvents = [];
            state.activeRoomId = null;
            await state.repository.open(scope, {
                claimLegacy: !state.auth.userId || state.auth.isAnonymous
            });
            if (epoch !== state.authEpoch) return;
            state.repositoryScope = scope;
            await hydrateRepository({ seedWhenEmpty: !state.auth.userId });
            if (epoch !== state.authEpoch) return;
        }

        if (!state.auth.userId) {
            render();
            setStatus('You are signed out. Local storage remains available; choose Continue as guest to reconnect.', false);
            return;
        }

        try {
            const bootstrap = await state.cloud.bootstrap();
            if (epoch !== state.authEpoch) return;
            state.isSiteAdmin = Boolean(bootstrap.site_admin);
            await upsertCloudProfile(bootstrap.profile);
            const remoteIds = new Set();
            for (const remote of bootstrap.rooms ?? []) {
                remoteIds.add(remote.id);
                await upsertRemoteRoom(remote);
            }
            if (epoch !== state.authEpoch) return;

            const removedRemote = state.rooms.filter((room) => remoteRoom(room) && !remoteIds.has(room.remoteId));
            for (const room of removedRemote) {
                state.rooms = state.rooms.filter((candidate) => candidate.id !== room.id);
                await state.repository.removeRoom(room.id);
                state.messagesByRoom.delete(room.id);
                state.roomHistoryByRoom.delete(room.id);
            }
            if (!state.activeRoomId || !state.rooms.some((room) => room.id === state.activeRoomId)) {
                state.activeRoomId = state.rooms[0]?.id ?? null;
                await state.repository.saveActiveRoom(state.activeRoomId);
            }

            state.cloudReady = true;
            render();
            startPresenceTimer();
            await flushOutbox(epoch);
            const room = getActiveRoom();
            if (room && remoteRoom(room)) await loadCloudRoom(room, false, epoch);
            if (epoch !== state.authEpoch) return;
            render();
            if (state.auth.isPasswordRecovery || state.accountPasswordSetupRequested) {
                state.passwordRecoveryVisible = false;
                openAccountDialog({ focusPassword: true });
                setStatus(state.auth.isPasswordRecovery
                    ? 'Choose a new password to finish recovering your account.'
                    : 'Your email is confirmed. Choose a password to finish creating your account.');
            } else {
                setStatus(state.liveUpdatesUnavailable
                    ? 'Cloud chat is connected and saved messages are available, but live updates are temporarily unavailable.'
                    : (isGuest()
                        ? 'You are connected as a guest. You can browse and join rooms; create an account to host or use friends.'
                        : 'Cloud chat is connected. Your rooms and messages stay synchronized.'),
                state.liveUpdatesUnavailable);
            }
        } catch (error) {
            if (epoch !== state.authEpoch) return;
            state.cloudReady = false;
            await hydrateRepository({ seedWhenEmpty: true });
            render();
            setStatus('Cloud chat is not ready yet. Your local data stays in this browser. (' + messageForError(error) + ')', true);
        }
    }

    function validHistoryCursor(cursor) {
        return Boolean(cursor
            && typeof cursor.created_at === 'string'
            && HISTORY_CURSOR_TIMESTAMP.test(cursor.created_at)
            && typeof cursor.id === 'string'
            && UUID_PATTERN.test(cursor.id));
    }

    async function applyIncomingRoomMessages(remotes, roomId) {
        const messages = await upsertRemoteMessages(remotes, roomId);
        if (messages.length && state.activeRoomId === roomId) {
            renderRoomList();
            renderMessages();
        }
        return messages;
    }

    async function loadCloudRoom(room, announce = true, expectedEpoch = state.authEpoch) {
        if (!remoteRoom(room) || !state.cloudReady) return;
        const loadGeneration = ++state.roomLoadGeneration;
        const isCurrent = () => expectedEpoch === state.authEpoch
            && state.activeRoomId === room.id
            && state.roomLoadGeneration === loadGeneration;
        const historyAccumulator = createHistoryAccumulator(room.id);
        state.historyAccumulator = historyAccumulator;
        const realtimeBuffer = [];
        let loadingHistory = true;
        let realtimeError = null;
        let realtimeBufferOverflowed = false;

        try {
            await state.cloud.subscribeToRoom(room.remoteId, (event) => {
                if (loadingHistory) {
                    if (realtimeBuffer.length < MAX_REALTIME_BUFFER_EVENTS) realtimeBuffer.push(event);
                    else realtimeBufferOverflowed = true;
                    return;
                }
                void applyIncomingRoomMessages([event], room.id)
                    .catch((error) => setStatus('Could not receive a cloud message: ' + messageForError(error), true));
            });
            if (isCurrent()) {
                state.cloudSubscriptionRoomId = room.id;
                state.liveUpdatesUnavailable = false;
            }
        } catch (error) {
            realtimeError = error;
            if (isCurrent()) {
                state.cloudSubscriptionRoomId = null;
                state.liveUpdatesUnavailable = true;
            }
        }
        if (!isCurrent()) {
            // A newer room load or auth reconciliation owns any replacement
            // subscription. Do not unsubscribe here or a stale completion could
            // tear down that newer channel.
            releaseHistoryAccumulator(historyAccumulator);
            return;
        }

        const flushRealtimeBuffer = async () => {
            while (realtimeBuffer.length) {
                if (!isCurrent()) return;
                const events = realtimeBuffer.splice(0, realtimeBuffer.length);
                await upsertRemoteMessages(events, room.id);
            }
        };

        try {
            const result = await state.cloud.listMessages(room.remoteId);
            if (!isCurrent()) {
                releaseHistoryAccumulator(historyAccumulator);
                return;
            }
            if (!Array.isArray(result?.messages)) {
                throw new Error('The cloud chat history response was invalid.');
            }
            await upsertRemoteMessages(result.messages, room.id);
            const next = result.next_cursor ?? null;
            if (next !== null && !validHistoryCursor(next)) {
                throw new Error('The cloud chat history cursor was invalid.');
            }
            const history = roomHistory(room.id);
            history.cloudOlderCursor = next;
            history.cloudHistoryKnown = true;
            if (!isCurrent()) {
                releaseHistoryAccumulator(historyAccumulator);
                return;
            }
            await flushRealtimeBuffer();
            loadingHistory = false;
        } catch (error) {
            if (isCurrent()) {
                try {
                    await flushRealtimeBuffer();
                } catch {
                    // The history request failure below remains the useful error.
                }
                loadingHistory = false;
                releaseHistoryAccumulator(historyAccumulator, true);
                renderRoomList();
                renderMessages();
            } else {
                releaseHistoryAccumulator(historyAccumulator);
            }
            throw error;
        }

        if (!isCurrent()) {
            releaseHistoryAccumulator(historyAccumulator);
            return;
        }
        releaseHistoryAccumulator(historyAccumulator, true);
        renderRoomList();
        renderMessages();
        if (realtimeError) {
            setStatus('Newest saved messages loaded. Live updates are temporarily unavailable; earlier history remains available on request.', true);
        } else if (announce) {
            setStatus(realtimeBufferOverflowed
                ? 'Newest saved messages loaded. Some live updates arrived during loading; use earlier history if needed.'
                : 'Newest saved messages loaded. Use earlier history to read back further.');
        }
    }

    async function flushOutbox(expectedEpoch = state.authEpoch) {
        if (!state.cloudReady) return;
        const snapshot = await state.repository.snapshot();
        for (const item of snapshot.outbox) {
            if (expectedEpoch !== state.authEpoch) return;
            if (item.operationType !== 'message.send') continue;
            const message = await state.repository.getMessage(item.entityId);
            const room = state.rooms.find((candidate) => candidate.id === item.roomId);
            if (!message || !room || !remoteRoom(room)) {
                await state.repository.removeOutboxItem(item.id);
                continue;
            }
            try {
                const result = await state.cloud.sendMessage({
                    roomId: room.remoteId,
                    clientMessageId: message.clientMessageId,
                    body: message.body
                });
                await upsertRemoteMessage(result.message, room.id);
                if (Array.isArray(result.ai_replies) && result.ai_replies.length) {
                    await upsertRemoteMessages(result.ai_replies, room.id);
                }
                await state.repository.removeOutboxItem(item.id);
            } catch (error) {
                if (Number(error?.status) >= 400 && Number(error?.status) < 500) {
                    await saveMessage({ ...message, syncState: 'failed' });
                    await state.repository.removeOutboxItem(item.id);
                }
            }
        }
    }

    async function selectRoom(roomId) {
        if (!state.rooms.some((room) => room.id === roomId)) return;
        state.roomLoadGeneration += 1;
        state.historyAccumulator = null;
        if (roomId === state.activeRoomId) {
            const selected = getActiveRoom();
            await loadCachedRoomMessages(roomId, { replace: true });
            if (remoteRoom(selected) && state.cloudReady) {
                setStatus('Reloading saved room messages…');
                try {
                    await loadCloudRoom(selected);
                    await loadRoomDetails();
                    render();
                } catch (error) {
                    setStatus('Could not reload this room: ' + messageForError(error), true);
                }
            }
            return;
        }
        state.activeRoomId = roomId;
        await state.repository.saveActiveRoom(roomId);
        state.members = [];
        state.aiUsers = [];
        state.bans = [];
        state.moderationEvents = [];
        await loadCachedRoomMessages(roomId, { replace: true });
        render();
        const room = getActiveRoom();
        if (remoteRoom(room) && state.cloudReady) {
            setStatus('Loading room messages…');
            try {
                await loadCloudRoom(room);
                await loadRoomDetails();
                render();
            } catch (error) {
                setStatus('Could not load this room: ' + messageForError(error), true);
            }
        } else {
            await state.cloud?.unsubscribe().catch(() => {});
            state.cloudSubscriptionRoomId = null;
            state.liveUpdatesUnavailable = false;
            setStatus('This room is stored locally in this browser.');
        }
    }

    function setPasswordVisibility() {
        dom.passwordFields.hidden = dom.roomAccess.value !== 'private';
    }

    function closeRoomDialog() {
        if (dom.roomDialog.open) dom.roomDialog.close();
    }

    function resetRoomDialogError() {
        dom.roomFormError.textContent = '';
    }

    async function loadRoomDetails() {
        const room = getActiveRoom();
        if (!room || !remoteRoom(room) || !state.cloudReady) return false;
        try {
            const [membersResult, aiResult, moderationResult] = await Promise.all([
                state.cloud.listRoomMembers(room.remoteId),
                state.cloud.listAiUsers(room.remoteId),
                canModerate(room)
                    ? Promise.all([
                        state.cloud.listRoomBans(room.remoteId),
                        state.cloud.listRoomModerationEvents(room.remoteId)
                    ])
                    : Promise.resolve([null, null])
            ]);
            if (getActiveRoom()?.id !== room.id) return false;
            state.members = membersResult.members ?? [];
            state.aiUsers = aiResult.ai_users ?? [];
            state.bans = moderationResult[0]?.bans ?? [];
            state.moderationEvents = moderationResult[1]?.events ?? [];
            renderMembers();
            renderAiUsers();
            renderModeration();
            return true;
        } catch (error) {
            setStatus('Could not load room details: ' + messageForError(error), true);
            return false;
        }
    }

    async function openRoomDialog(mode) {
        const room = mode === 'edit' ? getActiveRoom() : null;
        if (mode === 'create' && state.cloudReady && !isRegistered()) {
            openAccountDialog();
            setStatus('Create an account before hosting a shared room.', true);
            return;
        }
        if (mode === 'edit' && !room) return;

        dom.roomFormMode.value = mode;
        dom.roomDialogTitle.textContent = mode === 'create' ? 'Create a chat room' : 'Room settings';
        dom.saveRoomButton.textContent = mode === 'create' ? 'Create room' : 'Save changes';
        dom.roomName.value = room?.name ?? '';
        dom.roomNameOptional.hidden = mode !== 'create';
        dom.roomAccess.value = room?.accessMode === 'private' ? 'private' : 'public';
        dom.roomPassword.value = '';
        dom.roomAiEnabled.checked = room?.assistantEnabled ?? false;
        dom.roomColorsEnabled.checked = room?.allowAuthorColors ?? true;
        dom.newAiUserName.value = '';
        state.aiUsers = [];
        state.members = [];

        const editable = mode === 'create' || canEditRoom(room);
        dom.roomSettingsFields.disabled = !editable;
        dom.saveRoomButton.disabled = !editable;
        dom.addAiUserButton.disabled = !editable;
        dom.newAiUserName.disabled = !editable;
        dom.roomDangerZone.hidden = !(mode === 'edit' && canDeleteRoom(room));
        dom.roomPermissionNote.hidden = editable;
        if (!editable) {
            dom.roomPermissionNote.textContent = roomCapabilities(room).management_requires_account
                ? 'This room was created under a guest identity. Upgrade that same identity to manage it without losing its history.'
                : 'You can view these settings, but only the host or a moderator can change them.';
        }
        resetRoomDialogError();
        setPasswordVisibility();
        renderMembers();
        renderAiUsers();
        dom.roomDialog.showModal();
        if (mode === 'create') dom.roomName.focus();
        if (mode === 'edit') await loadRoomDetails();
    }

    async function saveRoom(event) {
        event?.preventDefault?.();
        resetRoomDialogError();
        const mode = dom.roomFormMode.value;
        const room = mode === 'edit' ? getActiveRoom() : null;
        const accessMode = dom.roomAccess.value;
        const password = dom.roomPassword.value;
        const error = passwordError(password);
        if (error) {
            dom.roomFormError.textContent = error;
            return;
        }
        if (accessMode === 'private' && mode === 'create' && state.cloudReady && !password) {
            dom.roomFormError.textContent = 'Private rooms need a password.';
            return;
        }
        if (mode === 'edit' && !canEditRoom(room)) {
            dom.roomFormError.textContent = 'You do not have permission to change these settings.';
            return;
        }

        dom.saveRoomButton.disabled = true;
        try {
            if (mode === 'create') {
                if (!state.cloudReady) {
                    const timestamp = now();
                    const local = state.engine.createRoom(
                        createId('local_room'),
                        dom.roomName.value.trim(),
                        state.profile?.id ?? createId('local_owner'),
                        accessMode,
                        accessMode === 'private',
                        dom.roomAiEnabled.checked,
                        timestamp,
                        timestamp
                    );
                    const saved = await persistRoom({
                        ...local,
                        assistantEnabled: dom.roomAiEnabled.checked,
                        aiUserEnabled: false,
                        allowAuthorColors: dom.roomColorsEnabled.checked,
                        memberRole: 'host',
                        syncState: 'local'
                    });
                    state.activeRoomId = saved.id;
                    await state.repository.saveActiveRoom(saved.id);
                    closeRoomDialog();
                    render();
                    setStatus('Local room created. It stays in this browser until you connect to cloud chat.');
                    return;
                }
                const result = await state.cloud.createRoom({
                    name: dom.roomName.value.trim() || undefined,
                    accessMode,
                    assistantEnabled: dom.roomAiEnabled.checked,
                    allowAuthorColors: dom.roomColorsEnabled.checked,
                    ...(password ? { password } : {})
                });
                const saved = await upsertRemoteRoom(result.room);
                state.activeRoomId = saved.id;
                await state.repository.saveActiveRoom(saved.id);
                closeRoomDialog();
                render();
                await loadCloudRoom(saved, false);
                setStatus('Room created. Public rooms are now discoverable; private rooms stay hidden.');
                return;
            }

            if (!remoteRoom(room)) {
                const timestamp = now();
                const local = state.engine.createRoom(
                    room.id,
                    dom.roomName.value.trim(),
                    room.ownerId ?? state.profile?.id ?? createId('local_owner'),
                    accessMode,
                    accessMode === 'private' ? (Boolean(password) || Boolean(room.passwordConfigured)) : false,
                    dom.roomAiEnabled.checked,
                    room.createdAt,
                    timestamp
                );
                await persistRoom({
                    ...room,
                    ...local,
                    assistantEnabled: dom.roomAiEnabled.checked,
                    allowAuthorColors: dom.roomColorsEnabled.checked,
                    syncState: 'local'
                });
                closeRoomDialog();
                render();
                setStatus('Local room settings saved.');
                return;
            }

            const result = await state.cloud.updateRoom({
                roomId: room.remoteId,
                name: dom.roomName.value.trim(),
                accessMode,
                assistantEnabled: dom.roomAiEnabled.checked,
                allowAuthorColors: dom.roomColorsEnabled.checked,
                ...(password ? { password } : {})
            });
            await upsertRemoteRoom(result.room);
            closeRoomDialog();
            render();
            await loadRoomDetails();
            setStatus('Room settings saved.');
        } catch (exception) {
            dom.roomFormError.textContent = messageForError(exception);
        } finally {
            dom.saveRoomButton.disabled = false;
        }
    }

    function closeJoinRoomDialog() {
        if (dom.joinRoomDialog.open) dom.joinRoomDialog.close();
    }

    function openJoinRoomDialog() {
        if (!state.cloudReady) {
            setStatus('Connect to cloud chat before joining a shared room.', true);
            return;
        }
        dom.joinRoomForm.reset();
        dom.joinRoomFormError.textContent = '';
        dom.joinRoomDialog.showModal();
        dom.joinRoomName.focus();
    }

    async function joinRoom(event) {
        event?.preventDefault?.();
        const name = dom.joinRoomName.value.trim();
        const password = dom.joinRoomPassword.value;
        dom.joinRoomFormError.textContent = '';
        if (!name) {
            dom.joinRoomFormError.textContent = 'Enter the room name.';
            return;
        }
        const error = passwordError(password);
        if (error) {
            dom.joinRoomFormError.textContent = error;
            return;
        }

        dom.joinRoomSubmitButton.disabled = true;
        try {
            const result = await state.cloud.joinRoom({ roomName: name, ...(password ? { password } : {}) });
            const room = await upsertRemoteRoom(result.room);
            state.activeRoomId = room.id;
            await state.repository.saveActiveRoom(room.id);
            closeJoinRoomDialog();
            render();
            await loadCloudRoom(room, false);
            await loadRoomDetails();
            setStatus('Joined ' + room.name + '.');
        } catch (exception) {
            dom.joinRoomFormError.textContent = messageForError(exception);
        } finally {
            dom.joinRoomSubmitButton.disabled = false;
        }
    }

    function renderPublicRooms() {
        dom.browseResults.replaceChildren();
        if (!state.publicRooms.length) {
            const empty = document.createElement('p');
            empty.className = 'form-help';
            empty.textContent = 'No public rooms match that search.';
            dom.browseResults.appendChild(empty);
            return;
        }
        for (const room of state.publicRooms) {
            const card = document.createElement('article');
            card.className = 'browse-card';
            const content = document.createElement('div');
            const title = document.createElement('h3');
            title.textContent = room.name;
            const meta = document.createElement('p');
            meta.textContent = room.member_count + ' people · ' + (room.assistant_enabled ? 'assistant enabled' : 'no assistant');
            content.append(title, meta);
            const join = document.createElement('button');
            join.type = 'button';
            join.className = 'compact-button primary-compact';
            join.textContent = 'Join';
            join.addEventListener('click', () => void joinPublicRoom(room));
            card.append(content, join);
            dom.browseResults.appendChild(card);
        }
    }

    async function loadPublicRooms() {
        if (!state.cloudReady) return;
        const requestId = ++state.browseRequestId;
        const query = dom.browseQuery.value.trim();
        dom.browseResultsStatus.textContent = 'Loading public rooms…';
        try {
            const result = await state.cloud.listPublicRooms(query);
            if (requestId !== state.browseRequestId || !dom.browseRoomsDialog.open) return;
            state.publicRooms = result.rooms ?? [];
            dom.browseResultsStatus.textContent = state.publicRooms.length
                ? state.publicRooms.length + ' public room' + (state.publicRooms.length === 1 ? '' : 's') + ' found'
                : 'No public rooms found';
            renderPublicRooms();
        } catch (error) {
            if (requestId !== state.browseRequestId || !dom.browseRoomsDialog.open) return;
            dom.browseResultsStatus.textContent = messageForError(error);
            state.publicRooms = [];
            renderPublicRooms();
        }
    }

    function openBrowseRoomsDialog() {
        if (!state.cloudReady) {
            setStatus('Connect to cloud chat before browsing public rooms.', true);
            return;
        }
        dom.browseQuery.value = '';
        state.publicRooms = [];
        renderPublicRooms();
        dom.browseResultsStatus.textContent = 'Loading public rooms…';
        dom.browseRoomsDialog.showModal();
        void loadPublicRooms();
    }

    async function joinPublicRoom(room) {
        try {
            const result = await state.cloud.joinRoom({ roomName: room.name });
            const joined = await upsertRemoteRoom(result.room);
            state.activeRoomId = joined.id;
            await state.repository.saveActiveRoom(joined.id);
            if (dom.browseRoomsDialog.open) dom.browseRoomsDialog.close();
            render();
            await loadCloudRoom(joined, false);
            await loadRoomDetails();
            setStatus('Joined ' + joined.name + '.');
        } catch (error) {
            dom.browseResultsStatus.textContent = messageForError(error);
        }
    }

    async function sendMessage(event) {
        event?.preventDefault?.();
        const room = getActiveRoom();
        const body = dom.messageInput.value.trim();
        if (!room || !body) return;
        const localMessage = state.engine.createMessage(
            createId('message'),
            room.id,
            state.profile?.uniqueId ?? state.profile?.id ?? 'local-user',
            state.profile?.displayName ?? 'Guest',
            body,
            now(),
            remoteRoom(room) ? 'pending' : 'local'
        );
        const message = {
            ...localMessage,
            authorColorKey: state.profile?.messageColorKey ?? 'sky',
            authorAccountKind: state.profile?.accountKind ?? (isGuest() ? 'guest' : 'registered'),
            messageKind: 'user',
            ...(remoteRoom(room) ? { clientMessageId: cloudUuid() } : {})
        };
        let outbox = null;
        try {
            if (remoteRoom(room)) {
                outbox = {
                    id: createId('outbox'),
                    operationType: 'message.send',
                    entityId: message.id,
                    roomId: room.id,
                    createdAt: message.clientCreatedAt
                };
                await state.repository.saveMessageAndOutbox(message, outbox);
                replaceMessage(message);
            } else {
                await saveMessage(message);
            }
            dom.messageInput.value = '';
            resizeComposer();
            renderRoomList();
            renderMessages();

            if (outbox && state.cloudReady) {
                const result = await state.cloud.sendMessage({
                    roomId: room.remoteId,
                    clientMessageId: message.clientMessageId,
                    body: message.body
                });
                await upsertRemoteMessage(result.message, room.id);
                if (Array.isArray(result.ai_replies) && result.ai_replies.length) {
                    await upsertRemoteMessages(result.ai_replies, room.id);
                }
                await state.repository.removeOutboxItem(outbox.id);
                renderMessages();
                setStatus('Message delivered.');
            } else if (outbox) {
                setStatus('Message saved locally and queued until cloud reconnects.');
            } else {
                setStatus('Message saved in this browser.');
            }
        } catch (error) {
            if (remoteRoom(room)) {
                const permanentFailure = Number(error?.status) >= 400 && Number(error?.status) < 500;
                await saveMessage({ ...message, syncState: permanentFailure ? 'failed' : 'pending' });
                if (permanentFailure && outbox) await state.repository.removeOutboxItem(outbox.id);
                if (!permanentFailure) {
                    setStatus('Message saved locally and queued until cloud reconnects.', true);
                    return;
                }
            }
            setStatus('Could not send message: ' + messageForError(error), true);
        }
    }

    async function saveProfile() {
        if (!state.profile) return;
        const displayName = dom.profileName.value.trim();
        if (!displayName) {
            dom.profileName.value = state.profile.displayName;
            setStatus('Choose a display name before saving it.', true);
            return;
        }
        try {
            if (state.cloudReady) {
                const result = await state.cloud.updateProfile({
                    displayName,
                    messageColorKey: dom.profileColor.value
                });
                await upsertCloudProfile(result.profile);
                renderProfile();
                setStatus('Profile saved. Your new color applies to future messages.');
            } else {
                const canonical = state.engine.normalizeProfile(state.profile.id, displayName, state.profile.createdAt);
                const profile = { ...state.profile, ...canonical, messageColorKey: dom.profileColor.value };
                await state.repository.saveProfile(profile);
                state.profile = profile;
                renderProfile();
                setStatus('Profile saved locally. Global display-name uniqueness starts after cloud connection.');
            }
        } catch (error) {
            dom.profileName.value = state.profile.displayName;
            setStatus(messageForError(error), true);
        }
    }

    async function copyUniqueId() {
        const value = String(state.profile?.uniqueId ?? '');
        if (!value.startsWith('U-')) return;
        try {
            await navigator.clipboard.writeText(value);
            setStatus('Unique ID copied.');
        } catch {
            setStatus('Could not copy your Unique ID automatically.', true);
        }
    }

    function renderAccountDialog() {
        const guest = isGuest();
        const signedIn = isRegistered();
        const signedOut = !state.auth.userId;
        const completingRecovery = Boolean(state.auth.isPasswordRecovery);
        const requestingRecovery = !signedIn && state.passwordRecoveryVisible;
        dom.guestUpgradePanel.hidden = !guest || requestingRecovery || completingRecovery;
        dom.setPasswordPanel.hidden = !signedIn;
        dom.signedInPanel.hidden = !signedIn || completingRecovery;
        dom.signedOutPanel.hidden = !signedOut || requestingRecovery || completingRecovery;
        dom.signInPanel.hidden = signedIn || requestingRecovery || completingRecovery;
        dom.passwordRecoveryPanel.hidden = !requestingRecovery;
        dom.accountSummary.textContent = completingRecovery
            ? 'Your recovery link is verified. Choose a new password to finish signing in.'
            : (requestingRecovery
                ? 'We will send a recovery link if this email belongs to a Relay account.'
                : (guest
                    ? 'You are using ' + (state.profile?.uniqueId ?? 'a temporary identity') + '. Upgrading keeps the same chat history.'
                    : (signedIn
                        ? 'You are signed in as ' + (state.auth.email ?? 'a connected account') + '.'
                        : 'You are signed out. Local browser data is separate from any account you sign into.')));
    }

    function openAccountDialog({ focusPassword = false } = {}) {
        dom.accountFormError.textContent = '';
        renderAccountDialog();
        if (!dom.accountDialog.open) dom.accountDialog.showModal();
        if (focusPassword) window.setTimeout(() => dom.newAccountPassword.focus(), 0);
    }

    function closeAccountDialog() {
        if (dom.accountDialog.open) dom.accountDialog.close();
        state.passwordRecoveryVisible = false;
    }

    function submitAccountForm() {
        if (!dom.passwordRecoveryPanel.hidden) {
            void requestPasswordRecovery();
        } else if (!dom.setPasswordPanel.hidden) {
            void setPassword();
        } else if (!dom.guestUpgradePanel.hidden) {
            void upgradeEmail();
        } else if (!dom.signInPanel.hidden) {
            void signInWithPassword();
        }
    }

    function showPasswordRecovery() {
        if (isRegistered()) return;
        state.passwordRecoveryVisible = true;
        dom.accountFormError.textContent = '';
        dom.passwordRecoveryEmail.value = dom.signInEmail.value.trim();
        renderAccountDialog();
        window.setTimeout(() => dom.passwordRecoveryEmail.focus(), 0);
    }

    function hidePasswordRecovery() {
        state.passwordRecoveryVisible = false;
        dom.accountFormError.textContent = '';
        renderAccountDialog();
        window.setTimeout(() => dom.signInEmail.focus(), 0);
    }

    async function upgradeEmail() {
        dom.accountFormError.textContent = '';
        const email = dom.upgradeEmail.value.trim();
        if (!email) {
            dom.accountFormError.textContent = 'Enter an email address.';
            return;
        }
        dom.upgradeEmailButton.disabled = true;
        try {
            await state.cloud.beginEmailUpgrade(email, accountPasswordRedirectUrl());
            rememberPendingAccountPassword(state.auth.userId);
            dom.accountFormError.textContent = 'Confirmation sent. Open the email link, then Relay will guide you to set a password.';
        } catch (error) {
            dom.accountFormError.textContent = messageForError(error);
        } finally {
            dom.upgradeEmailButton.disabled = false;
        }
    }

    async function setPassword() {
        const password = dom.newAccountPassword.value;
        const confirmation = dom.confirmAccountPassword.value;
        const error = accountPasswordError(password);
        if (error) {
            dom.accountFormError.textContent = error;
            return;
        }
        if (password !== confirmation) {
            dom.accountFormError.textContent = 'The password confirmation does not match.';
            return;
        }
        dom.setPasswordButton.disabled = true;
        try {
            await state.cloud.setPassword(password);
            dom.newAccountPassword.value = '';
            dom.confirmAccountPassword.value = '';
            state.auth.isPasswordRecovery = false;
            state.passwordRecoveryVisible = false;
            clearPendingAccountPassword();
            renderAccountDialog();
            dom.accountFormError.textContent = 'Password saved.';
        } catch (error) {
            dom.accountFormError.textContent = messageForError(error);
        } finally {
            dom.setPasswordButton.disabled = false;
        }
    }

    async function requestPasswordRecovery() {
        const email = dom.passwordRecoveryEmail.value.trim();
        if (!email) {
            dom.accountFormError.textContent = 'Enter the email address for your account.';
            return;
        }
        if (!confirmGuestIdentitySwitch('Password recovery')) return;
        dom.sendPasswordRecoveryButton.disabled = true;
        try {
            await state.cloud.requestPasswordReset(email, window.location.origin);
            dom.accountFormError.textContent = 'If that email has a Relay account, a recovery link is on its way.';
        } catch (error) {
            dom.accountFormError.textContent = messageForError(error);
        } finally {
            dom.sendPasswordRecoveryButton.disabled = false;
        }
    }

    async function signInWithPassword() {
        const email = dom.signInEmail.value.trim();
        const password = dom.signInPassword.value;
        if (!email || !password) {
            dom.accountFormError.textContent = 'Enter your email and password.';
            return;
        }
        if (!confirmGuestIdentitySwitch('Signing in')) return;
        dom.signInButton.disabled = true;
        try {
            await state.cloud.signInWithPassword(email, password);
            dom.accountFormError.textContent = 'Signing in…';
        } catch (error) {
            dom.accountFormError.textContent = messageForError(error);
        } finally {
            dom.signInButton.disabled = false;
        }
    }

    async function linkGoogle() {
        try {
            await state.cloud.linkGoogleIdentity(window.location.origin);
        } catch (error) {
            dom.accountFormError.textContent = messageForError(error);
        }
    }

    async function signInGoogle() {
        if (!confirmGuestIdentitySwitch('Google sign-in')) return;
        try {
            await state.cloud.signInWithGoogle(window.location.origin);
        } catch (error) {
            dom.accountFormError.textContent = messageForError(error);
        }
    }

    async function signOut() {
        try {
            await state.cloud.signOut();
            closeAccountDialog();
        } catch (error) {
            dom.accountFormError.textContent = messageForError(error);
        }
    }

    async function continueAsGuest() {
        try {
            await state.cloud.initialize({ createGuest: true });
            closeAccountDialog();
        } catch (error) {
            dom.accountFormError.textContent = messageForError(error);
        }
    }

    function renderFriends() {
        dom.friendsList.replaceChildren();
        if (!state.friends.length) {
            const empty = document.createElement('p');
            empty.className = 'form-help';
            empty.textContent = 'No friend requests or friends yet.';
            dom.friendsList.appendChild(empty);
            return;
        }
        for (const friend of state.friends) {
            const row = document.createElement('div');
            row.className = 'friend-row';
            const identity = document.createElement('div');
            identity.className = 'friend-identity';
            const name = document.createElement('button');
            name.type = 'button';
            name.className = 'friend-name profile-trigger';
            name.title = 'View ' + friend.display_name + "'s profile";
            name.addEventListener('click', () => void openUserProfile(friend.unique_id, {
                displayName: friend.display_name,
                accountKind: 'registered'
            }));
            name.textContent = friend.display_name;
            const id = document.createElement('span');
            id.className = 'friend-id';
            id.textContent = friend.unique_id;
            identity.append(name, id);
            const actions = document.createElement('div');
            actions.className = 'row-actions';
            const status = document.createElement('span');
            status.className = 'friend-status ' + (friend.direction ?? '');
            status.textContent = friend.status === 'pending' ? (friend.direction === 'incoming' ? 'Request' : 'Pending') : 'Friends';
            actions.appendChild(status);
            if (friend.status === 'pending' && friend.direction === 'incoming') {
                const accept = document.createElement('button');
                accept.type = 'button';
                accept.className = 'row-button';
                accept.textContent = 'Accept';
                accept.addEventListener('click', () => void acceptFriend(friend.unique_id));
                actions.appendChild(accept);
            }
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'row-button danger';
            remove.textContent = friend.status === 'pending' ? 'Cancel' : 'Remove';
            remove.addEventListener('click', () => void removeFriend(friend.unique_id));
            actions.appendChild(remove);
            row.append(identity, actions);
            dom.friendsList.appendChild(row);
        }
    }

    async function loadFriends() {
        const result = await state.cloud.listFriends();
        state.friends = result.friends ?? [];
        renderFriends();
    }

    async function openFriendsDialog() {
        dom.friendsFormError.textContent = '';
        const guest = !isRegistered();
        dom.friendsGuestNote.hidden = !guest;
        dom.friendAddControls.hidden = guest;
        dom.friendsList.replaceChildren();
        if (guest) {
            const note = document.createElement('p');
            note.className = 'form-help';
            note.textContent = 'Sign in to send, accept, or manage friend requests.';
            dom.friendsList.appendChild(note);
        } else {
            try {
                await loadFriends();
            } catch (error) {
                dom.friendsFormError.textContent = messageForError(error);
            }
        }
        dom.friendsDialog.showModal();
    }

    async function requestFriend() {
        try {
            await state.cloud.requestFriend(dom.friendUniqueId.value.trim().toUpperCase());
            dom.friendUniqueId.value = '';
            await loadFriends();
            dom.friendsFormError.textContent = 'Friend request sent.';
        } catch (error) {
            dom.friendsFormError.textContent = messageForError(error);
        }
    }

    async function acceptFriend(uniqueId) {
        try {
            await state.cloud.acceptFriend(uniqueId);
            await loadFriends();
        } catch (error) {
            dom.friendsFormError.textContent = messageForError(error);
        }
    }

    async function removeFriend(uniqueId) {
        try {
            await state.cloud.removeFriend(uniqueId);
            await loadFriends();
        } catch (error) {
            dom.friendsFormError.textContent = messageForError(error);
        }
    }

    function metricCard(label, value) {
        const item = document.createElement('article');
        item.className = 'metric-card';
        const name = document.createElement('span');
        name.textContent = label;
        const number = document.createElement('strong');
        number.textContent = String(value);
        item.append(name, number);
        return item;
    }

    async function openMetricsDialog() {
        dom.metricsGrid.replaceChildren();
        dom.metricsNote.textContent = 'Loading metrics…';
        dom.metricsDialog.showModal();
        try {
            const metrics = (await state.cloud.platformMetrics()).metrics ?? {};
            dom.metricsNote.textContent = 'Live platform health. Online means active in the last '
                + Math.round((metrics.online_window_seconds ?? 120) / 60) + ' minutes. Retention is registered-account D1 / D7 / D30.';
            dom.metricsGrid.append(
                metricCard('Online now', metrics.online_total ?? 0),
                metricCard('Signed in', metrics.online_registered ?? 0),
                metricCard('Guests', metrics.online_guests ?? 0),
                metricCard('Registered accounts', metrics.registered_accounts ?? 0),
                metricCard('Guest identities', metrics.guest_accounts ?? 0),
                metricCard('Total rooms', metrics.total_rooms ?? 0),
                metricCard('Active rooms', metrics.active_rooms ?? 0),
                metricCard('D1 retention', String(metrics.retention?.d1 ?? 0) + '%'),
                metricCard('D7 retention', String(metrics.retention?.d7 ?? 0) + '%'),
                metricCard('D30 retention', String(metrics.retention?.d30 ?? 0) + '%')
            );
        } catch (error) {
            dom.metricsNote.textContent = messageForError(error);
        }
    }

    async function changeMemberRole(member, role) {
        const room = getActiveRoom();
        if (!room) return;
        try {
            await state.cloud.setMemberRole({ roomId: room.remoteId, uniqueId: member.unique_id, role });
            await loadRoomDetails();
            setStatus('Member role updated.');
        } catch (error) {
            dom.roomFormError.textContent = messageForError(error);
        }
    }

    async function transferHost(member) {
        const room = getActiveRoom();
        if (!room || !window.confirm('Transfer host to ' + member.display_name + '? You will become a moderator.')) return;
        try {
            await state.cloud.transferHost({ roomId: room.remoteId, uniqueId: member.unique_id });
            await reconcileAuth(state.cloud.getAuthState());
            await loadRoomDetails();
            setStatus('Host transferred.');
        } catch (error) {
            dom.roomFormError.textContent = messageForError(error);
        }
    }

    async function removeMember(member) {
        const room = getActiveRoom();
        if (!room || !window.confirm('Remove ' + member.display_name + ' from this room?')) return;
        try {
            await state.cloud.removeMember({ roomId: room.remoteId, uniqueId: member.unique_id });
            await loadRoomDetails();
            setStatus('Member removed.');
        } catch (error) {
            dom.roomFormError.textContent = messageForError(error);
        }
    }

    function closeBanMemberDialog() {
        state.pendingBanMember = null;
        if (dom.banMemberDialog.open) dom.banMemberDialog.close();
    }

    function openBanMemberDialog(member) {
        const room = getActiveRoom();
        if (!room || !remoteRoom(room) || !canModerate(room)) return;
        state.pendingBanMember = member;
        const roleNote = member.role === 'moderator'
            ? ' Their moderator role will also be removed before any future rejoin.'
            : '';
        dom.banMemberSummary.textContent = 'Ban ' + member.display_name + ' from ' + room.name + '. They can rejoin only if a moderator lifts the ban or its duration ends.' + roleNote;
        dom.banMemberReason.value = '';
        dom.banMemberDuration.value = 'permanent';
        dom.banMemberFormError.textContent = '';
        dom.banMemberDialog.showModal();
        window.setTimeout(() => dom.banMemberReason.focus(), 0);
    }

    async function submitBanMember(event) {
        event?.preventDefault?.();
        const room = getActiveRoom();
        const member = state.pendingBanMember;
        if (!room || !member || !remoteRoom(room)) return;
        dom.banMemberFormError.textContent = '';
        dom.confirmBanMemberButton.disabled = true;
        try {
            await state.cloud.banMember({
                roomId: room.remoteId,
                uniqueId: member.unique_id,
                reason: dom.banMemberReason.value.trim(),
                duration: dom.banMemberDuration.value
            });
            closeBanMemberDialog();
            await loadRoomDetails();
            setStatus('Member banned.');
        } catch (error) {
            dom.banMemberFormError.textContent = messageForError(error);
        } finally {
            dom.confirmBanMemberButton.disabled = false;
        }
    }

    async function unbanMember(ban) {
        const room = getActiveRoom();
        if (!room || !remoteRoom(room) || !ban?.unique_id) return;
        if (!window.confirm('Lift the ban for ' + ban.display_name + '? They will need to join the room again.')) return;
        try {
            await state.cloud.unbanMember({ roomId: room.remoteId, uniqueId: ban.unique_id });
            await loadRoomDetails();
            setStatus('Ban lifted.');
        } catch (error) {
            dom.moderationDialogNote.textContent = messageForError(error);
        }
    }

    async function openModerationDialog() {
        const room = getActiveRoom();
        if (!room || !remoteRoom(room) || !canModerate(room)) return;
        dom.moderationDialogNote.textContent = 'Loading moderator-only room details…';
        renderModeration();
        dom.moderationDialog.showModal();
        const loaded = await loadRoomDetails();
        if (loaded) {
            dom.moderationDialogNote.textContent = 'Active bans and the latest 80 moderation events for ' + room.name + '.';
        } else {
            dom.moderationDialogNote.textContent = 'Could not refresh moderator-only room details. Try again.';
        }
    }

    async function addAiUser() {
        const room = getActiveRoom();
        const displayName = dom.newAiUserName.value.trim();
        if (!room || !displayName) return;
        try {
            const handle = dom.newAiUserHandle.value.trim().replace(/^@/, '');
            await state.cloud.addAiUser({ roomId: room.remoteId, displayName, ...(handle ? { handle } : {}) });
            dom.newAiUserName.value = '';
            dom.newAiUserHandle.value = '';
            await loadRoomDetails();
            setStatus('Room Helper added. Mention its @handle with help, brief, topics, rules, or status.');
        } catch (error) {
            dom.roomFormError.textContent = messageForError(error);
        }
    }

    async function toggleAiUser(aiUser, enabled) {
        const room = getActiveRoom();
        if (!room) return;
        try {
            await state.cloud.updateAiUser({ roomId: room.remoteId, aiUserId: aiUser.id, enabled });
            await loadRoomDetails();
        } catch (error) {
            dom.roomFormError.textContent = messageForError(error);
        }
    }

    async function removeAiUser(aiUser) {
        const room = getActiveRoom();
        if (!room || !window.confirm('Remove ' + aiUser.display_name + '? Its past messages will remain.')) return;
        try {
            await state.cloud.removeAiUser({ roomId: room.remoteId, aiUserId: aiUser.id });
            await loadRoomDetails();
        } catch (error) {
            dom.roomFormError.textContent = messageForError(error);
        }
    }

    async function leaveRoom() {
        const room = getActiveRoom();
        if (!room || !remoteRoom(room) || !window.confirm('Leave ' + room.name + '?')) return;
        try {
            await state.cloud.leaveRoom(room.remoteId);
            await state.repository.removeRoom(room.id);
            state.rooms = state.rooms.filter((candidate) => candidate.id !== room.id);
            state.messagesByRoom.delete(room.id);
            state.roomHistoryByRoom.delete(room.id);
            state.activeRoomId = state.rooms[0]?.id ?? null;
            await state.repository.saveActiveRoom(state.activeRoomId);
            await state.cloud.unsubscribe();
            render();
            setStatus('You left the room.');
        } catch (error) {
            setStatus(messageForError(error), true);
        }
    }

    async function deleteRoom() {
        const room = getActiveRoom();
        if (!room || !canDeleteRoom(room)) return;
        const scope = remoteRoom(room) ? 'for everyone' : 'from this browser';
        if (!window.confirm('Delete ' + room.name + ' ' + scope + '? This cannot be undone from the app.')) return;
        try {
            if (remoteRoom(room)) await state.cloud.deleteRoom(room.remoteId);
            await state.repository.removeRoom(room.id);
            state.rooms = state.rooms.filter((candidate) => candidate.id !== room.id);
            state.messagesByRoom.delete(room.id);
            state.roomHistoryByRoom.delete(room.id);
            state.activeRoomId = state.rooms[0]?.id ?? null;
            await state.repository.saveActiveRoom(state.activeRoomId);
            closeRoomDialog();
            render();
            setStatus('Room deleted.');
        } catch (error) {
            dom.roomFormError.textContent = messageForError(error);
        }
    }

    function resizeComposer() {
        dom.messageInput.style.height = 'auto';
        dom.messageInput.style.height = Math.min(dom.messageInput.scrollHeight, 150) + 'px';
    }

    function bindEvents() {
        dom.profileName.addEventListener('change', () => void saveProfile());
        dom.profileColor.addEventListener('change', () => void saveProfile());
        dom.saveProfileButton.addEventListener('click', () => void saveProfile());
        dom.copyUniqueIdButton.addEventListener('click', () => void copyUniqueId());
        dom.accountButton.addEventListener('click', openAccountDialog);
        dom.mobileAccountButton.addEventListener('click', openAccountDialog);
        dom.browseRoomsButton.addEventListener('click', openBrowseRoomsDialog);
        dom.mobileBrowseButton.addEventListener('click', openBrowseRoomsDialog);
        dom.createRoomButton.addEventListener('click', () => void openRoomDialog('create'));
        dom.mobileCreateButton.addEventListener('click', () => void openRoomDialog('create'));
        dom.joinRoomButton.addEventListener('click', openJoinRoomDialog);
        dom.editRoomButton.addEventListener('click', () => void openRoomDialog('edit'));
        dom.membersButton.addEventListener('click', () => {
            if (window.matchMedia('(max-width: 1190px)').matches) openMobileContext('members');
            else setContext('members');
        });
        dom.mobilePeopleButton.addEventListener('click', () => openMobileContext('members'));
        dom.mobileRoomsButton.addEventListener('click', () => document.querySelector('.rooms-section')?.scrollIntoView({ behavior: 'smooth' }));
        dom.mobileContextCloseButton.addEventListener('click', closeMobileContext);
        dom.friendsButton.addEventListener('click', () => void openFriendsDialog());
        dom.metricsButton.addEventListener('click', () => void openMetricsDialog());
        dom.leaveRoomButton.addEventListener('click', () => void leaveRoom());
        dom.refreshMembersButton.addEventListener('click', () => void loadRoomDetails());
        dom.summarizeRoomButton.addEventListener('click', createOnDeviceRoomBrief);
        dom.assistantForm.addEventListener('submit', submitAssistantQuestion);
        for (const button of dom.assistantPromptButtons) {
            button.addEventListener('click', () => answerAssistantQuestion(button.dataset.assistantPrompt));
        }
        for (const tab of dom.contextTabs) tab.addEventListener('click', () => setContext(tab.dataset.context));

        dom.roomAccess.addEventListener('change', setPasswordVisibility);
        dom.roomForm.addEventListener('submit', (event) => void saveRoom(event));
        dom.closeRoomDialogButton.addEventListener('click', closeRoomDialog);
        dom.cancelRoomButton.addEventListener('click', closeRoomDialog);
        dom.addAiUserButton.addEventListener('click', () => void addAiUser());
        dom.openModerationButton.addEventListener('click', () => void openModerationDialog());
        dom.deleteRoomButton.addEventListener('click', () => void deleteRoom());
        dom.roomDialog.addEventListener('close', () => {
            dom.roomPassword.value = '';
            dom.roomFormError.textContent = '';
        });

        dom.banMemberForm.addEventListener('submit', (event) => void submitBanMember(event));
        dom.closeBanMemberDialogButton.addEventListener('click', closeBanMemberDialog);
        dom.cancelBanMemberButton.addEventListener('click', closeBanMemberDialog);
        dom.banMemberDialog.addEventListener('close', () => {
            state.pendingBanMember = null;
            dom.banMemberFormError.textContent = '';
        });
        dom.refreshModerationButton.addEventListener('click', () => void loadRoomDetails());
        dom.closeModerationDialogButton.addEventListener('click', () => dom.moderationDialog.close());
        dom.cancelModerationButton.addEventListener('click', () => dom.moderationDialog.close());

        dom.joinRoomForm.addEventListener('submit', (event) => void joinRoom(event));
        dom.closeJoinRoomDialogButton.addEventListener('click', closeJoinRoomDialog);
        dom.cancelJoinRoomButton.addEventListener('click', closeJoinRoomDialog);
        dom.joinRoomDialog.addEventListener('close', () => {
            dom.joinRoomForm.reset();
            dom.joinRoomFormError.textContent = '';
        });

        dom.closeBrowseRoomsDialogButton.addEventListener('click', () => dom.browseRoomsDialog.close());
        dom.cancelBrowseRoomsButton.addEventListener('click', () => dom.browseRoomsDialog.close());
        dom.browseRoomsForm.addEventListener('submit', (event) => {
            event?.preventDefault?.();
            void loadPublicRooms();
        });
        dom.browseQuery.addEventListener('input', () => {
            window.clearTimeout(state.browseTimer);
            state.browseTimer = window.setTimeout(() => void loadPublicRooms(), 220);
        });

        dom.closeAccountDialogButton.addEventListener('click', closeAccountDialog);
        dom.cancelAccountButton.addEventListener('click', closeAccountDialog);
        dom.accountDialog.querySelector('form').addEventListener('submit', (event) => {
            event?.preventDefault?.();
            submitAccountForm();
        });
        dom.upgradeEmailButton.addEventListener('click', () => void upgradeEmail());
        dom.setPasswordButton.addEventListener('click', () => void setPassword());
        dom.signInButton.addEventListener('click', () => void signInWithPassword());
        dom.linkGoogleButton.addEventListener('click', () => void linkGoogle());
        dom.signInGoogleButton.addEventListener('click', () => void signInGoogle());
        dom.showPasswordRecoveryButton.addEventListener('click', showPasswordRecovery);
        dom.sendPasswordRecoveryButton.addEventListener('click', () => void requestPasswordRecovery());
        dom.hidePasswordRecoveryButton.addEventListener('click', hidePasswordRecovery);
        dom.signOutButton.addEventListener('click', () => void signOut());
        dom.continueGuestButton.addEventListener('click', () => void continueAsGuest());

        dom.closeUserProfileDialogButton.addEventListener('click', closeUserProfileDialog);
        dom.cancelUserProfileButton.addEventListener('click', closeUserProfileDialog);
        dom.userProfileUniqueId.addEventListener('click', () => void copyViewedProfileUniqueId());
        dom.userProfileFriendActionButton.addEventListener('click', () => void changeViewedProfileFriendship());
        dom.userProfileDialog.querySelector('form').addEventListener('submit', (event) => event?.preventDefault?.());
        dom.userProfileDialog.addEventListener('close', () => {
            state.userProfileRequestId += 1;
            state.viewedProfile = null;
        });

        dom.closeFriendsDialogButton.addEventListener('click', () => dom.friendsDialog.close());
        dom.cancelFriendsButton.addEventListener('click', () => dom.friendsDialog.close());
        dom.requestFriendButton.addEventListener('click', () => void requestFriend());
        dom.friendsDialog.querySelector('form').addEventListener('submit', (event) => {
            event?.preventDefault?.();
            if (isRegistered()) void requestFriend();
        });
        dom.closeMetricsDialogButton.addEventListener('click', () => dom.metricsDialog.close());
        dom.cancelMetricsButton.addEventListener('click', () => dom.metricsDialog.close());

        dom.messageForm.addEventListener('submit', (event) => void sendMessage(event));
        dom.showEarlierMessagesButton.addEventListener('click', showEarlierMessages);
        dom.jumpToLatestButton.addEventListener('click', jumpToLatestMessages);
        dom.chatBox.addEventListener('scroll', () => {
            state.timelineWasAtBottom = timelineAtBottom();
            if (state.timelineWasAtBottom) dom.jumpToLatestButton.hidden = true;
        });
        dom.messageInput.addEventListener('input', resizeComposer);
        dom.messageInput.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                dom.messageForm.requestSubmit();
            }
        });

        window.addEventListener('online', () => {
            if (state.cloud) void state.cloud.initialize({ createGuest: false });
        });
        window.addEventListener('offline', () => {
            state.cloudReady = false;
            stopPresenceTimer();
            render();
            setStatus('You are offline. Local messages remain safe in this browser.');
        });
        window.addEventListener('resize', () => {
            if (!window.matchMedia('(max-width: 1190px)').matches) closeMobileContext();
        });
    }

    async function start() {
        const coreFactory = window.createChat ?? (typeof createChat === 'function' ? createChat : null);
        if (typeof coreFactory !== 'function') throw new Error('The WebAssembly loader was not found. Serve the build folder over HTTP.');
        if (!window.LocalChatRepository) throw new Error('The local storage adapter was not loaded.');

        state.module = await coreFactory();
        state.engine = new state.module.ChatEngine();
        state.repository = new window.LocalChatRepository();
        bindEvents();

        if (cloudConfigured()) {
            state.cloud = new window.CloudChatAdapter(window.ChatCloudConfig);
            state.cloud.onAuthChange((snapshot) => {
                void queueAuthReconciliation(snapshot);
            });
            try {
                await state.cloud.initialize({ createGuest: true });
                await state.authReconcilePromise;
            } catch (error) {
                await state.repository.open('offline', { claimLegacy: true });
                state.repositoryScope = 'offline';
                await hydrateRepository({ seedWhenEmpty: true });
                state.cloudReady = false;
                render();
                setStatus('Cloud chat is unavailable right now. Local rooms and messages still work in this browser. (' + messageForError(error) + ')', true);
            }
        } else {
            await state.repository.open('offline', { claimLegacy: true });
            state.repositoryScope = 'offline';
            await hydrateRepository({ seedWhenEmpty: true });
            render();
            setStatus('Local chat is ready. Rooms and messages are stored in this browser.');
        }

        render();
        resizeComposer();
        if (!dom.messageInput.disabled) dom.messageInput.focus();
    }

    start().catch((error) => {
        console.error(error);
        setStatus('Chat could not start: ' + messageForError(error), true);
    });
})();
