(() => {
    const HISTORY_PAGE_SIZE = 200;
    const PASSWORD_MAX_UTF8_BYTES = 72;
    const COLOR_VALUES = {
        sky: '#62b8ff', violet: '#ae88ff', rose: '#fb87a5', amber: '#f3c665',
        mint: '#51d9b5', coral: '#ff987b', slate: '#aeb7ca', indigo: '#8588ff'
    };

    const byId = (id) => document.getElementById(id);
    const dom = {
        auth: byId('relay-auth'), app: byId('relay-app'), authTitle: byId('auth-title'), authCopy: byId('auth-copy'), authAlert: byId('auth-alert'),
        authSignInForm: byId('auth-sign-in-form'), authSignUpForm: byId('auth-sign-up-form'), authRecoveryForm: byId('auth-recovery-form'), authNewPasswordForm: byId('auth-new-password-form'),
        signInEmail: byId('auth-sign-in-email'), signInPassword: byId('auth-sign-in-password'), signUpEmail: byId('auth-sign-up-email'), signUpDisplayName: byId('auth-sign-up-display-name'), signUpPassword: byId('auth-sign-up-password'), signUpPasswordConfirm: byId('auth-sign-up-password-confirm'), recoveryEmail: byId('auth-recovery-email'), newPassword: byId('auth-new-password'), newPasswordConfirm: byId('auth-new-password-confirm'),
        forgotPassword: byId('auth-forgot-password'), showSignUp: byId('auth-show-sign-up'), showSignIn: byId('auth-show-sign-in'), backToSignIn: byId('auth-back-to-sign-in'), googleSignIn: byId('auth-google-sign-in'), googleSignUp: byId('auth-google-sign-up'),
        roomList: byId('room-list'), directList: byId('direct-list'), emptyRoomList: byId('empty-room-list'), emptyDirectList: byId('empty-direct-list'),
        profileName: byId('profile-name'), profileUniqueId: byId('profile-unique-id'), profileAvatar: byId('profile-avatar'), railProfileInitials: byId('rail-profile-initials'),
        railButtons: [byId('nav-home'), byId('nav-inbox'), byId('nav-discover')], sidebarPageButtons: [byId('sidebar-home'), byId('sidebar-friends'), byId('sidebar-inbox')],
        inboxBadge: byId('inbox-badge'), friendRequestBadge: byId('friend-request-badge'), adminMetricsButton: byId('admin-metrics-button'),
        relayHeader: byId('relay-header'), headerMark: byId('header-mark'), headerKicker: byId('header-kicker'), headerTitle: byId('header-title'), headerPeopleButton: byId('header-people-button'), headerSettingsButton: byId('header-settings-button'), headerSearchButton: byId('header-search-button'),
        status: byId('relay-status'), view: byId('relay-view'), people: byId('relay-people'), peopleRoomName: byId('people-room-name'), peopleContent: byId('people-content'),
        roomDialog: byId('room-dialog'), roomForm: byId('room-form'), roomDialogTitle: byId('room-dialog-title'), roomDialogKicker: byId('room-dialog-kicker'), roomDialogMode: byId('room-dialog-mode'), roomCreateFields: byId('room-create-fields'), roomJoinFields: byId('room-join-fields'), roomNameInput: byId('room-name-input'), roomAccessInput: byId('room-access-input'), roomPasswordWrap: byId('room-password-wrap'), roomPasswordInput: byId('room-password-input'), roomColorsInput: byId('room-colors-input'), roomAssistantInput: byId('room-assistant-input'), roomAiUserInput: byId('room-ai-user-input'), joinRoomNameInput: byId('join-room-name-input'), joinRoomPasswordInput: byId('join-room-password-input'), roomDialogError: byId('room-dialog-error'), submitRoomDialog: byId('submit-room-dialog'),
        profileDialog: byId('profile-dialog'), profileForm: byId('profile-form'), profileDialogAvatar: byId('profile-dialog-avatar'), profileDialogCurrentName: byId('profile-dialog-current-name'), profileDialogCurrentId: byId('profile-dialog-current-id'), profileDisplayName: byId('profile-display-name-input'), profileColor: byId('profile-color-input'), profileShowCreated: byId('profile-show-created-input'), profileShowAliases: byId('profile-show-aliases-input'), profileVisibility: byId('profile-visibility-input'), profileError: byId('profile-dialog-error'), platformAdminPanel: byId('platform-admin-panel'), platformAdminList: byId('platform-admin-list'), platformAdminAssign: byId('platform-admin-assign'), platformAdminUniqueId: byId('platform-admin-unique-id'),
        commandDialog: byId('command-dialog'), commandInput: byId('command-input'), commandResults: byId('command-results'),
        settingsDialog: byId('settings-dialog'), settingsForm: byId('settings-form'), settingsPermissionNote: byId('settings-permission-note'), settingsRoomName: byId('settings-room-name'), settingsRoomAccess: byId('settings-room-access'), settingsPasswordWrap: byId('settings-password-wrap'), settingsRoomPassword: byId('settings-room-password'), settingsRoomColors: byId('settings-room-colors'), settingsRoomAssistant: byId('settings-room-assistant'), settingsRoomAiUser: byId('settings-room-ai-user'), settingsTypingPreview: byId('settings-typing-preview'), settingsError: byId('settings-dialog-error'), saveSettings: byId('save-settings-dialog'), aiUserManagement: byId('ai-user-management'), aiUserList: byId('ai-user-list'), aiUserDisplayName: byId('ai-user-display-name'), aiUserHandle: byId('ai-user-handle'), addAiUser: byId('add-ai-user'), roomSafetyManagement: byId('room-safety-management'), roomBanList: byId('room-ban-list'), hostDeleteRoomPanel: byId('host-delete-room-panel'), platformCloseRoomPanel: byId('platform-close-room-panel'), platformCloseReason: byId('platform-close-reason'),
        metricsDialog: byId('metrics-dialog'), metricsGrid: byId('metrics-grid')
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
        route: 'home',
        friends: [],
        publicRooms: [],
        serviceStatus: null,
        siteRole: null,
        isSiteAdmin: false,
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
        draftsByRoom: new Map()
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

    function setAuthAlert(message = '') {
        dom.authAlert.textContent = message;
    }

    function clearAppState() {
        state.profile = null;
        state.rooms = [];
        state.messagesByRoom.clear();
        state.cursorsByRoom.clear();
        state.activeRoomId = null;
        state.friends = [];
        state.publicRooms = [];
        state.serviceStatus = null;
        state.siteRole = null;
        state.isSiteAdmin = false;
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
        state.draftsByRoom.clear();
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

    function roomCapabilities(room) {
        return room?.capabilities ?? {};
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

    function mapRoom(remote) {
        const kind = remote.room_kind === 'direct' ? 'direct' : 'community';
        const directPeer = remote.direct_peer ?? null;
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
            updatedAt: remote.updated_at ?? remote.created_at ?? new Date().toISOString(),
            createdAt: remote.created_at ?? new Date().toISOString()
        };
    }

    function mapMessage(remote) {
        const accountKind = remote?.author_account_kind === 'registered'
            ? 'registered'
            : remote?.message_kind === 'user' ? 'legacy' : 'assistant';
        return {
            id: remote.id,
            roomId: remote.room_id,
            clientMessageId: remote.client_message_id,
            authorDisplayName: remote.author_display_name ?? 'Unknown member',
            authorUniqueId: remote.sender_unique_id ?? null,
            authorAccountKind: accountKind,
            authorColor: remote.author_color_key ?? 'sky',
            messageKind: remote.message_kind ?? 'user',
            body: remote.body ?? '',
            createdAt: remote.created_at ?? new Date().toISOString(),
            editedAt: remote.edited_at ?? null
        };
    }

    function setRoomList(remotes) {
        state.rooms = (remotes ?? []).map(mapRoom).sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)));
    }

    function mergeMessages(roomId, remotes, prepend = false) {
        const map = state.messagesByRoom.get(roomId) ?? new Map();
        for (const remote of remotes ?? []) {
            const message = mapMessage(remote);
            if (message.roomId === roomId) map.set(message.id, message);
        }
        const sorted = Array.from(map.values()).sort((left, right) => (
            String(left.createdAt).localeCompare(String(right.createdAt)) || String(left.id).localeCompare(String(right.id))
        ));
        state.messagesByRoom.set(roomId, new Map(sorted.map((message) => [message.id, message])));
        void state.store?.saveMessages(sorted);
        return sorted;
    }

    function messagesFor(roomId) {
        return Array.from(state.messagesByRoom.get(roomId)?.values() ?? []);
    }

    function hasPendingFriends() {
        return state.friends.filter((friend) => friend.status === 'pending' && friend.direction === 'incoming').length;
    }

    function renderSidebar() {
        const profile = state.profile;
        dom.profileName.textContent = profile?.displayName ?? 'Relay member';
        dom.profileUniqueId.textContent = profile?.uniqueId ?? '—';
        dom.profileAvatar.textContent = initials(profile?.displayName);
        dom.railProfileInitials.textContent = initials(profile?.displayName);
        const pending = hasPendingFriends();
        dom.inboxBadge.hidden = pending === 0;
        dom.inboxBadge.textContent = String(pending);
        dom.friendRequestBadge.hidden = pending === 0;
        dom.friendRequestBadge.textContent = String(pending);
        dom.adminMetricsButton.hidden = !state.isSiteAdmin;

        dom.roomList.replaceChildren();
        dom.directList.replaceChildren();
        const directRooms = state.rooms.filter((room) => room.kind === 'direct');
        const communityRooms = state.rooms.filter((room) => room.kind !== 'direct');
        for (const room of directRooms) dom.directList.append(roomButton(room, '•'));
        for (const room of communityRooms) dom.roomList.append(roomButton(room, '#'));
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
    }

    // Preserve the composed room label while avoiding string HTML for room
    // names supplied by members.
    function roomButton(room, glyph) {
        const control = element('button', { type: 'button', className: 'relay-room-item' + (state.route === 'room' && room.id === state.activeRoomId ? ' is-active' : ''), title: room.name, ariaLabel: 'Open ' + room.name, onClick: () => void selectRoom(room.id) });
        control.append(element('span', { className: 'room-glyph', text: glyph }), element('span', { className: 'room-name', text: room.name }));
        if (room.accessMode === 'private' && room.kind !== 'direct') control.append(element('span', { className: 'room-lock', text: '◈' }));
        return control;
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
            title = room ? room.name : 'Room';
            kicker = room?.kind === 'direct' ? 'DIRECT MESSAGE' : (room?.accessMode === 'private' ? 'PRIVATE ROOM' : 'PUBLIC ROOM');
            mark = room?.kind === 'direct' ? '@' : '#';
        }
        dom.headerTitle.textContent = title;
        dom.headerKicker.textContent = kicker;
        dom.headerMark.textContent = mark;
        dom.headerPeopleButton.hidden = !room;
        dom.headerSettingsButton.hidden = !room || !(roomCapabilities(room).can_edit_room || state.isSiteAdmin);
    }

    function renderView() {
        dom.view.replaceChildren();
        if (state.route === 'home') renderHomeView();
        else if (state.route === 'friends') renderFriendsView();
        else if (state.route === 'inbox') renderInboxView();
        else if (state.route === 'discover') renderDiscoverView();
        else if (state.route === 'room') renderRoomView();
    }

    function renderAll() {
        renderSidebar();
        renderHeader();
        renderView();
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
        actions.append(button(friend.status === 'pending' ? 'Cancel' : 'Remove', 'small-button danger', () => void removeFriend(friend.unique_id)));
        row.append(copy, actions);
        return row;
    }

    function renderInboxView() {
        const page = element('section', { className: 'relay-page' });
        page.append(element('h2', { text: 'Inbox' }), element('p', { className: 'relay-page-lede', text: 'Friend requests and room activity that need your attention appear here.' }));
        const list = element('div', { className: 'content-list' });
        const requests = state.friends.filter((friend) => friend.status === 'pending' && friend.direction === 'incoming');
        if (!requests.length) list.append(emptyState('⌁', 'Your inbox is clear', 'New friend requests and future mentions will appear here.'));
        for (const friend of requests) list.append(friendRow(friend));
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

    function emptyState(mark, title, text) {
        return element('div', { className: 'relay-empty' }, [element('span', { className: 'relay-empty-mark', text: mark }), element('h3', { text: title }), element('p', { text })]);
    }

    function renderRoomView() {
        const room = activeRoom();
        if (!room) {
            state.route = 'home';
            renderView();
            return;
        }
        const chat = element('section', { className: 'chat-view' });
        const scroll = element('div', { className: 'message-scroll' });
        const cursor = state.cursorsByRoom.get(room.id);
        if (cursor?.next) scroll.append(button('Show earlier messages', 'message-load', () => void loadEarlierMessages(room)));
        const messages = messagesFor(room.id);
        if (!messages.length) {
            const welcome = element('div', { className: 'message-welcome' });
            const welcomeCopy = room.kind === 'direct'
                ? 'This direct conversation is private to the two people in it.'
                : room.accessMode === 'private'
                    ? 'This private room is ready for the people you invited.'
                    : 'Start the conversation. Public rooms are listed in Discover.';
            welcome.append(element('h2', { text: 'Welcome to ' + room.name }), element('p', { text: welcomeCopy }));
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
        chat.append(scroll, renderTypingIndicator(room), renderComposer(room));
        dom.view.append(chat);
        window.setTimeout(() => { scroll.scrollTop = scroll.scrollHeight; }, 0);
    }

    function renderMessageGroup(message) {
        const authorColor = COLOR_VALUES[message.authorColor] ?? COLOR_VALUES.slate;
        const group = element('article', { className: 'message-group' });
        const avatar = element('span', { className: 'message-avatar', text: initials(message.authorDisplayName) });
        avatar.style.setProperty('--author-color', authorColor);
        const body = element('div', { className: 'message-body' });
        const meta = element('div', { className: 'message-meta' });
        const name = element('strong', { text: message.authorDisplayName });
        name.style.setProperty('--author-color', authorColor);
        meta.append(name, element('time', { text: formatDate(message.createdAt) }));
        if (message.messageKind === 'ai_user') meta.append(element('span', { className: 'message-kind-label', text: 'AI USER' }));
        if (message.authorAccountKind === 'legacy') meta.append(element('span', { className: 'message-kind-label', text: 'ARCHIVED ACCOUNT' }));
        body.append(meta, element('p', { className: 'message-text', text: message.body }));
        group.append(avatar, body);
        return group;
    }

    function renderContinuation(message) {
        const line = element('article', { className: 'message-group', style: 'grid-template-columns:42px minmax(0,1fr);padding-top:1px;padding-bottom:4px' });
        line.append(element('span'), element('div', { className: 'message-body' }, element('p', { className: 'message-text', text: message.body })));
        return line;
    }

    function typingEntries(roomId) {
        const entries = state.typingByRoom.get(roomId);
        if (!entries) return [];
        const now = Date.now();
        for (const [uniqueId, entry] of entries) {
            if (entry.expiresAt <= now) entries.delete(uniqueId);
        }
        if (!entries.size) state.typingByRoom.delete(roomId);
        return Array.from(entries?.values() ?? []);
    }

    function typingCopy(room) {
        const entries = typingEntries(room.id);
        if (!entries.length) return '';
        const names = entries.map((entry) => entry.displayName).slice(0, 3);
        const nameText = names.length === 1 ? names[0]
            : names.length === 2 ? names[0] + ' and ' + names[1]
                : names.slice(0, -1).join(', ') + ', and ' + names.at(-1);
        const preview = room.typingPreviewEnabled && entries.length === 1
            ? String(entries[0].preview ?? '').trim()
            : '';
        return preview
            ? nameText + ' is typing: “' + preview + '”'
            : nameText + (entries.length === 1 ? ' is typing…' : ' are typing…');
    }

    function renderTypingIndicator(room) {
        return element('p', { id: 'typing-indicator', className: 'typing-indicator', text: typingCopy(room), hidden: !typingCopy(room) });
    }

    function refreshTypingIndicator(room) {
        if (!room || state.route !== 'room' || state.activeRoomId !== room.id) return;
        const indicator = byId('typing-indicator');
        if (!indicator) return;
        const copy = typingCopy(room);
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

    function receiveTyping(room, payload) {
        if (!payload || typeof payload !== 'object') return;
        const uniqueId = typeof payload.sender_unique_id === 'string' ? payload.sender_unique_id.trim().toUpperCase() : '';
        const typing = payload.typing;
        if (!/^U-[0-9A-F]{12}$/.test(uniqueId) || typeof typing !== 'boolean' || uniqueId === state.profile?.uniqueId) return;
        const member = knownTypingMember(room, uniqueId);
        if (!member) return;
        const entries = state.typingByRoom.get(room.id) ?? new Map();
        if (!typing) {
            entries.delete(uniqueId);
        } else {
            const preview = room.typingPreviewEnabled && typeof payload.preview === 'string'
                ? payload.preview.trim().slice(0, 240)
                : '';
            entries.set(uniqueId, {
                displayName: member.display_name ?? 'Relay member',
                preview,
                expiresAt: Date.now() + 1_800
            });
            window.setTimeout(() => refreshTypingIndicator(room), 1_850);
        }
        if (entries.size) state.typingByRoom.set(room.id, entries); else state.typingByRoom.delete(room.id);
        refreshTypingIndicator(room);
    }

    function clearTypingTimer(map, roomId) {
        const timer = map.get(roomId);
        if (timer) window.clearTimeout(timer);
        map.delete(roomId);
    }

    async function publishTyping(room, value, forceStop = false) {
        clearTypingTimer(state.typingSendTimers, room.id);
        const typing = !forceStop && Boolean(String(value ?? '').trim());
        const payload = {
            sender_unique_id: state.profile?.uniqueId,
            typing,
            ...(typing && room.typingPreviewEnabled
                ? { preview: String(value ?? '').trim().slice(0, 240) }
                : {})
        };
        try {
            await state.cloud?.publishTyping(room.remoteId, payload);
        } catch (error) {
            // Typing is intentionally best-effort. A failed ephemeral update
            // must never interrupt an otherwise usable room composer.
            console.warn('Relay typing update failed', error);
        }
    }

    function queueTyping(room, value) {
        clearTypingTimer(state.typingStopTimers, room.id);
        if (!String(value ?? '').trim()) {
            void publishTyping(room, '', true);
            return;
        }
        const elapsed = Date.now() - (state.typingLastSentAt.get(room.id) ?? 0);
        const send = () => {
            state.typingLastSentAt.set(room.id, Date.now());
            void publishTyping(room, value);
        };
        if (elapsed >= 250) send();
        else {
            const timer = window.setTimeout(send, 250 - elapsed);
            state.typingSendTimers.set(room.id, timer);
        }
        const stopTimer = window.setTimeout(() => {
            state.typingLastSentAt.delete(room.id);
            void publishTyping(room, '', true);
        }, 1_500);
        state.typingStopTimers.set(room.id, stopTimer);
    }

    function stopTyping(room) {
        clearTypingTimer(state.typingSendTimers, room.id);
        clearTypingTimer(state.typingStopTimers, room.id);
        state.typingLastSentAt.delete(room.id);
        void publishTyping(room, '', true);
    }

    function renderComposer(room) {
        const form = element('form', { className: 'relay-composer' });
        const input = element('textarea', { placeholder: room.kind === 'direct' ? 'Message ' + room.name : 'Message #' + room.name, ariaLabel: 'Message ' + room.name });
        input.rows = 1;
        input.maxLength = 2000;
        input.value = state.draftsByRoom.get(room.id) ?? '';
        input.addEventListener('input', () => {
            state.draftsByRoom.set(room.id, input.value);
            input.style.height = 'auto';
            input.style.height = Math.min(input.scrollHeight, 160) + 'px';
            queueTyping(room, input.value);
        });
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); }
        });
        const send = button('Send', 'button primary', () => {});
        send.type = 'submit';
        form.addEventListener('submit', (event) => { event.preventDefault(); void sendMessage(room, input, send); });
        const bottom = element('div', { className: 'composer-bottom' }, [element('small', { text: 'Enter to send · Shift Enter for a new line' }), send]);
        form.append(input, bottom);
        return form;
    }

    async function sendMessage(room, input, sendButton) {
        const body = normalizeText(input.value);
        if (!body) return;
        if (body.length > 2000) { setStatus('Messages can be at most 2,000 characters.', true); return; }
        try {
            stopTyping(room);
            state.engine?.createMessage(window.createCloudUuid(), room.id, state.profile.uniqueId, state.profile.displayName, body, new Date().toISOString(), 'cloud');
            sendButton.disabled = true;
            const result = await state.cloud.sendMessage({ roomId: room.remoteId, body, clientMessageId: window.createCloudUuid() });
            if (result?.message) mergeMessages(room.id, [result.message]);
            if (Array.isArray(result?.ai_replies)) mergeMessages(room.id, result.ai_replies);
            input.value = '';
            state.draftsByRoom.delete(room.id);
            input.style.height = 'auto';
            setStatus('');
            renderView();
        } catch (error) {
            setStatus('Message was not sent. ' + errorMessage(error), true);
        } finally {
            sendButton.disabled = false;
            input.focus();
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
            await Promise.all([loadFriends(true), loadServiceStatus(true)]);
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
        const ping = () => state.cloud?.heartbeat().catch(() => {});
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
            if (room) stopTyping(room);
            await state.cloud?.unsubscribe().catch(() => {});
        }
        state.route = route;
        if (route !== 'room') closePeople();
        if (route === 'friends') await loadFriends(true);
        if (route === 'discover') await loadPublicRooms('');
        renderAll();
    }

    async function selectRoom(roomId) {
        const room = state.rooms.find((candidate) => candidate.id === roomId);
        if (!room) return;
        const previous = activeRoom();
        if (previous && previous.id !== room.id) stopTyping(previous);
        state.route = 'room';
        state.activeRoomId = room.id;
        closePeople();
        renderAll();
        await loadRoom(room);
    }

    async function loadRoom(room) {
        const token = ++state.roomLoadToken;
        setStatus('Loading room history…');
        try {
            await state.cloud.subscribeToRoom(room.remoteId, (event) => {
                if (state.route !== 'room' || state.activeRoomId !== room.id) return;
                mergeMessages(room.id, [event]);
                renderView();
            }, (event) => {
                if (state.route !== 'room' || state.activeRoomId !== room.id) return;
                receiveTyping(room, event);
            });
            const [result, membersResult] = await Promise.all([
                state.cloud.listMessages(room.remoteId),
                state.cloud.listRoomMembers(room.remoteId).catch(() => null)
            ]);
            if (token !== state.roomLoadToken || state.activeRoomId !== room.id) return;
            if (membersResult?.members) {
                state.memberDirectoryByRoom.set(room.id, new Map(
                    membersResult.members
                        .filter((member) => member?.unique_id && member?.account_kind === 'registered')
                        .map((member) => [member.unique_id, member])
                ));
            }
            mergeMessages(room.id, result.messages ?? []);
            state.cursorsByRoom.set(room.id, { next: result.next_cursor ?? null });
            renderAll();
            setStatus('');
        } catch (error) {
            if (token !== state.roomLoadToken) return;
            setStatus('Room history could not be loaded. ' + errorMessage(error), true);
            renderAll();
        }
    }

    async function loadEarlierMessages(room) {
        const cursor = state.cursorsByRoom.get(room.id)?.next;
        if (!cursor) return;
        try {
            setStatus('Loading earlier messages…');
            const result = await state.cloud.listMessages(room.remoteId, cursor);
            mergeMessages(room.id, result.messages ?? [], true);
            state.cursorsByRoom.set(room.id, { next: result.next_cursor ?? null });
            renderView();
            setStatus('');
        } catch (error) {
            setStatus('Earlier messages could not be loaded. ' + errorMessage(error), true);
        }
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
            await selectRoom(direct.id);
            setStatus('Direct conversation ready.');
        } catch (error) { setStatus(errorMessage(error), true); }
    }

    function openRoomDialog(mode) {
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

    function openProfileDialog() {
        const profile = state.profile;
        if (!profile) return;
        dom.profileDialogAvatar.textContent = initials(profile.displayName);
        dom.profileDialogCurrentName.textContent = profile.displayName;
        dom.profileDialogCurrentId.textContent = profile.uniqueId;
        dom.profileDisplayName.value = profile.displayName;
        dom.profileColor.value = profile.messageColor;
        dom.profileShowCreated.checked = profile.showCreatedAt;
        dom.profileShowAliases.checked = profile.showAliases;
        dom.profileVisibility.checked = profile.profileVisibility === 'lookup';
        dom.profileError.textContent = '';
        dom.platformAdminPanel.hidden = !state.isSiteAdmin;
        dom.platformAdminAssign.hidden = state.siteRole !== 'owner';
        dom.platformAdminList.replaceChildren();
        if (!dom.profileDialog.open) dom.profileDialog.showModal();
        if (state.isSiteAdmin) void loadPlatformAdmins();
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
        dom.hostDeleteRoomPanel.hidden = !isCommunityRoom || !Boolean(roomCapabilities(room).can_delete_room);
        dom.platformCloseRoomPanel.hidden = !state.isSiteAdmin;
        dom.platformCloseReason.value = '';
        updateSettingsPasswordVisibility();
        if (!dom.settingsDialog.open) dom.settingsDialog.showModal();
        if (canEdit) void loadAiUsers(room);
        if (isCommunityRoom && roomCapabilities(room).can_moderate) void loadRoomBans(room);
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

    async function deleteCurrentRoom() {
        const room = activeRoom();
        if (!room || !roomCapabilities(room).can_delete_room) return;
        if (!window.confirm('Delete ' + room.name + ' for every member? The chat history will be retained for safety and review.')) return;
        try {
            await state.cloud.deleteRoom(room.remoteId);
            stopTyping(room);
            state.rooms = state.rooms.filter((candidate) => candidate.id !== room.id);
            await state.store.removeRoom(room.id);
            dom.settingsDialog.close();
            state.activeRoomId = null;
            await selectRoute('home');
            setStatus('Room deleted for all members.');
        } catch (error) { dom.settingsError.textContent = errorMessage(error); }
    }

    async function closeRoomAsPlatformAdmin() {
        const room = activeRoom();
        if (!room || !state.isSiteAdmin) return;
        if (!window.confirm('Close ' + room.name + ' for every member? The chat history will be retained.')) return;
        try {
            await state.cloud.closeRoomAsPlatformAdmin({ roomId: room.remoteId, reason: normalizeText(dom.platformCloseReason.value) || null });
            state.rooms = state.rooms.filter((candidate) => candidate.id !== room.id);
            await state.store.removeRoom(room.id);
            dom.settingsDialog.close();
            state.activeRoomId = null;
            await selectRoute('home');
            setStatus('Room closed for all members.');
        } catch (error) { dom.settingsError.textContent = errorMessage(error); }
    }

    async function openPeople() {
        const room = activeRoom();
        if (!room) return;
        dom.people.hidden = false;
        dom.peopleRoomName.textContent = room.name;
        dom.peopleContent.replaceChildren(element('p', { className: 'field-help', text: 'Loading members…' }));
        state.peopleRoomId = room.id;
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

    function closePeople() {
        state.peopleRoomId = null;
        dom.people.hidden = true;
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
            if (room.kind !== 'direct' && !member.is_current_user && member.unique_id && member.role !== 'host') {
                const actions = element('div', { className: 'person-row-actions' });
                const isRegistered = member.account_kind === 'registered';
                if (capabilities.can_manage_roles && isRegistered) {
                    actions.append(button(member.role === 'moderator' ? 'Remove mod' : 'Make mod', 'small-button', () => void changeMemberRole(room, member, member.role === 'moderator' ? 'member' : 'moderator')));
                    actions.append(button('Transfer host', 'small-button', () => void transferHost(room, member)));
                }
                if (capabilities.can_moderate) {
                    actions.append(button('Remove', 'small-button', () => void removeRoomMember(room, member)));
                    actions.append(button('Ban', 'small-button danger', () => void banRoomMember(room, member)));
                }
                if (actions.childElementCount) row.append(actions);
            }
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
        byId('create-room-rail').addEventListener('click', () => openRoomDialog('create'));
        byId('join-room-rail').addEventListener('click', () => openRoomDialog('join'));
        byId('create-room-button').addEventListener('click', () => openRoomDialog('create'));
        byId('join-room-button').addEventListener('click', () => openRoomDialog('join'));
        byId('new-direct-button').addEventListener('click', () => void selectRoute('friends'));
        byId('nav-profile').addEventListener('click', openProfileDialog);
        byId('profile-button').addEventListener('click', openProfileDialog);
        byId('connection-button').addEventListener('click', () => setStatus('Relay is connected to your signed-in cloud account.'));
        dom.adminMetricsButton.addEventListener('click', () => void openMetrics());
        dom.headerPeopleButton.addEventListener('click', () => void openPeople());
        dom.headerSettingsButton.addEventListener('click', openSettingsDialog);
        dom.headerSearchButton.addEventListener('click', openCommandPalette);
        byId('command-button').addEventListener('click', openCommandPalette);
        byId('close-people-button').addEventListener('click', closePeople);
        byId('mobile-home').addEventListener('click', () => void selectRoute('home'));
        byId('mobile-inbox').addEventListener('click', () => void selectRoute('inbox'));
        byId('mobile-create').addEventListener('click', () => openRoomDialog('create'));
        byId('mobile-discover').addEventListener('click', () => void selectRoute('discover'));
        byId('mobile-profile').addEventListener('click', openProfileDialog);

        dom.roomAccessInput.addEventListener('change', updateRoomPasswordVisibility);
        dom.roomForm.addEventListener('submit', (event) => { event.preventDefault(); void submitRoomDialog(); });
        byId('close-room-dialog').addEventListener('click', () => dom.roomDialog.close());
        byId('cancel-room-dialog').addEventListener('click', () => dom.roomDialog.close());
        dom.profileForm.addEventListener('submit', (event) => { event.preventDefault(); void saveProfile(); });
        byId('close-profile-dialog').addEventListener('click', () => dom.profileDialog.close());
        byId('profile-sign-out').addEventListener('click', () => void signOut());
        byId('profile-link-google').addEventListener('click', () => void linkGoogle());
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
        byId('close-metrics-dialog').addEventListener('click', () => dom.metricsDialog.close());
        byId('cancel-metrics-dialog').addEventListener('click', () => dom.metricsDialog.close());

        dom.commandInput.addEventListener('input', () => { state.commandIndex = 0; renderCommandResults(); });
        dom.commandInput.addEventListener('keydown', (event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); state.commandIndex = Math.min(state.commandItems.length - 1, state.commandIndex + 1); renderCommandResults(); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); state.commandIndex = Math.max(0, state.commandIndex - 1); renderCommandResults(); }
            else if (event.key === 'Enter') { event.preventDefault(); executeCommand(); }
        });
        window.addEventListener('keydown', (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); if (!dom.auth.hidden) return; openCommandPalette(); }
        });
        window.addEventListener('online', () => { if (state.cloud) void state.cloud.initialize(); });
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
