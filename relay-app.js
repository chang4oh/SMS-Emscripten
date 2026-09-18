(() => {
    const PASSWORD_MAX_UTF8_BYTES = 72;
    const COLOR_VALUES = {
        sky: '#3498db', violet: '#9b59b6', rose: '#eb459e', amber: '#fee75c',
        mint: '#57f287', coral: '#ed4245', slate: '#99aab5', indigo: '#5865f2'
    };
    const REACTION_OPTIONS = ['👍', '❤️', '😂', '🎉', '👀'];
    // The API returns a bounded 200-message page. Advance one page at a time so
    // joining a room never turns into one unbounded request loop or a burst of
    // concurrent history requests.
    const HISTORY_AUTOLOAD_DELAY_MS = 160;

    const byId = (id) => document.getElementById(id);
    const dom = {
        auth: byId('relay-auth'), app: byId('relay-app'), rail: document.querySelector('.relay-rail'), sidebar: document.querySelector('.relay-sidebar'), main: document.querySelector('.relay-main'), bottomNav: document.querySelector('.relay-bottom-nav'), authTitle: byId('auth-title'), authCopy: byId('auth-copy'), authAlert: byId('auth-alert'),
        authSignInForm: byId('auth-sign-in-form'), googleSignIn: byId('auth-google-sign-in'),
        roomList: byId('room-list'), directList: byId('direct-list'), emptyRoomList: byId('empty-room-list'), emptyDirectList: byId('empty-direct-list'),
        profileName: byId('profile-name'), profileUniqueId: byId('profile-unique-id'), profileAvatar: byId('profile-avatar'), railProfileInitials: byId('rail-profile-initials'),
        railButtons: [byId('nav-home'), byId('nav-inbox'), byId('nav-discover')], sidebarPageButtons: [byId('sidebar-home'), byId('sidebar-friends'), byId('sidebar-inbox'), byId('sidebar-discover')],
        inboxBadge: byId('inbox-badge'), friendRequestBadge: byId('friend-request-badge'), adminMetricsButton: byId('admin-metrics-button'),
        relayHeader: byId('relay-header'), headerMark: byId('header-mark'), headerKicker: byId('header-kicker'), headerTitle: byId('header-title'), headerConnectedApp: byId('header-connected-app'), headerPeopleButton: byId('header-people-button'), headerSettingsButton: byId('header-settings-button'), headerSearchButton: byId('header-search-button'), headerGuideButton: byId('header-guide-button'),
        status: byId('relay-status'), announcer: byId('relay-announcer'), view: byId('relay-view'), people: byId('relay-people'), peopleRoomName: byId('people-room-name'), peopleContent: byId('people-content'), peopleDrawerScrim: byId('people-drawer-scrim'), mobileDrawerScrim: byId('mobile-drawer-scrim'), mobileRooms: byId('mobile-rooms'), mobileNavButtons: [byId('mobile-home'), byId('mobile-rooms'), byId('mobile-friends'), byId('mobile-create'), byId('mobile-inbox'), byId('mobile-profile')],
        roomDialog: byId('room-dialog'), roomForm: byId('room-form'), roomDialogTitle: byId('room-dialog-title'), roomDialogKicker: byId('room-dialog-kicker'), roomDialogMode: byId('room-dialog-mode'), roomCreateFields: byId('room-create-fields'), roomJoinFields: byId('room-join-fields'), roomNameInput: byId('room-name-input'), roomAccessInput: byId('room-access-input'), roomPasswordWrap: byId('room-password-wrap'), roomPasswordInput: byId('room-password-input'), roomColorsInput: byId('room-colors-input'), roomAssistantInput: byId('room-assistant-input'), roomAiUserInput: byId('room-ai-user-input'), joinRoomNameInput: byId('join-room-name-input'), joinRoomPasswordInput: byId('join-room-password-input'), roomDialogError: byId('room-dialog-error'), submitRoomDialog: byId('submit-room-dialog'),
        profileDialog: byId('profile-dialog'), profileForm: byId('profile-form'), profileDialogAvatar: byId('profile-dialog-avatar'), profileDialogCurrentName: byId('profile-dialog-current-name'), profileDialogCurrentId: byId('profile-dialog-current-id'), profileDisplayName: byId('profile-display-name-input'), profileDescription: byId('profile-description-input'), profileColor: byId('profile-color-input'), profileShowCreated: byId('profile-show-created-input'), profileShowAliases: byId('profile-show-aliases-input'), profileVisibility: byId('profile-visibility-input'), profileError: byId('profile-dialog-error'), appPairingDialog: byId('app-pairing-dialog'), appPairingCode: byId('app-pairing-code'), appPairingError: byId('app-pairing-error'), platformAdminPanel: byId('platform-admin-panel'), platformAdminList: byId('platform-admin-list'), platformAdminAssign: byId('platform-admin-assign'), platformAdminUniqueId: byId('platform-admin-unique-id'),
        profileViewDialog: byId('profile-view-dialog'), profileViewContent: byId('profile-view-content'), profileViewError: byId('profile-view-error'),
        directDialog: byId('direct-dialog'), directSearch: byId('direct-search-input'), directPickerList: byId('direct-picker-list'),
        channelDialog: byId('channel-dialog'), channelForm: byId('channel-form'), channelDialogKicker: byId('channel-dialog-kicker'), channelDialogTitle: byId('channel-dialog-title'), channelDialogMode: byId('channel-dialog-mode'), channelNameFields: byId('channel-name-fields'), channelNameInput: byId('channel-name-input'), channelArchiveFields: byId('channel-archive-fields'), channelDialogError: byId('channel-dialog-error'), channelArchiveAction: byId('channel-archive-action'), submitChannelDialog: byId('submit-channel-dialog'),
        editMessageDialog: byId('edit-message-dialog'), editMessageForm: byId('edit-message-form'), editMessageBody: byId('edit-message-body'), editMessageError: byId('edit-message-error'), saveEditMessage: byId('save-edit-message-dialog'),
        reactionDialog: byId('reaction-dialog'), reactionOptions: byId('reaction-options'), reactionError: byId('reaction-error'),
        commandDialog: byId('command-dialog'), commandInput: byId('command-input'), commandResults: byId('command-results'),
        settingsDialog: byId('settings-dialog'), settingsForm: byId('settings-form'), settingsPermissionNote: byId('settings-permission-note'), settingsRoomName: byId('settings-room-name'), settingsRoomAccess: byId('settings-room-access'), settingsPasswordWrap: byId('settings-password-wrap'), settingsRoomPassword: byId('settings-room-password'), settingsRoomColors: byId('settings-room-colors'), settingsRoomAssistant: byId('settings-room-assistant'), settingsRoomAiUser: byId('settings-room-ai-user'), settingsTypingPreview: byId('settings-typing-preview'), settingsError: byId('settings-dialog-error'), saveSettings: byId('save-settings-dialog'), aiUserManagement: byId('ai-user-management'), aiUserList: byId('ai-user-list'), aiUserDisplayName: byId('ai-user-display-name'), aiUserModel: byId('ai-user-model'), aiUserResponseMode: byId('ai-user-response-mode'), addAiUser: byId('add-ai-user'), connectedAppManagement: byId('connected-app-management'), connectedAppName: byId('connected-app-name'), connectedAppScope: byId('connected-app-scope'), connectedAppMessages: byId('connected-app-messages'), connectedAppMembers: byId('connected-app-members'), connectedAppTyping: byId('connected-app-typing'), connectedAppDrafts: byId('connected-app-drafts'), connectedAppAiReplies: byId('connected-app-ai-replies'), connectedAppCreate: byId('connected-app-create'), connectedAppList: byId('connected-app-list'), roomSafetyManagement: byId('room-safety-management'), roomBanList: byId('room-ban-list'), roomActivityManagement: byId('room-activity-management'), roomActivityList: byId('room-activity-list'), leaveRoomPanel: byId('leave-room-panel'), hostDeleteRoomPanel: byId('host-delete-room-panel'), platformCloseRoomPanel: byId('platform-close-room-panel'), platformCloseReason: byId('platform-close-reason'),
        metricsDialog: byId('metrics-dialog'), metricsGrid: byId('metrics-grid'), guideDialog: byId('guide-dialog'), guideContent: byId('guide-content')
    };

    const state = {
        module: null,
        engine: null,
        store: null,
        cloud: null,
        auth: { userId: null, email: null },
        profile: null,
        rooms: [],
        messagesByRoom: new Map(),
        cursorsByRoom: new Map(),
        activeRoomId: null,
        activeChannelId: null,
        route: 'home',
        listMode: 'communities',
        friends: [],
        inboxByChannel: new Map(),
        inboxLoadToken: 0,
        publicRooms: [],
        serviceStatus: null,
        siteRole: null,
        isSiteAdmin: false,
        roomAppConnectionsByRoom: new Map(),
        roomAppConnectionLoadToken: 0,
        profileSaveTimer: null,
        profileSaveInFlight: false,
        profileSaveQueued: false,
        members: [],
        peopleRoomId: null,
        reconcilePromise: Promise.resolve(),
        roomLoadToken: 0,
        commandItems: [],
        commandIndex: 0,
        friendsView: { filter: 'accepted', query: '' },
        inboxView: { filter: 'all', query: '', limit: 20 },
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
        repliesByRoom: new Map(),
        imageRequests: new Map(),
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

    let retainedImages = new Map();
    function retainImagesDuringRender(roots, render) {
        const previous = retainedImages;
        retainedImages = new Map();
        for (const root of roots) {
            for (const avatar of root.querySelectorAll('[data-image-target]')) {
                const img = avatar.querySelector('img');
                if (!img) continue;
                const key = avatar.dataset.imageTarget;
                if (!retainedImages.has(key)) retainedImages.set(key, []);
                retainedImages.get(key).push(img);
            }
        }
        try { return render(); } finally { retainedImages = previous; }
    }

    function attachImage(node, target) {
        if (target.kind === 'profile' && target.uniqueId) {
            node.dataset.presenceId = target.uniqueId;
            node.dataset.presence = memberStatuses.get(target.uniqueId) || 'offline';
        }
        if (!state.cloud || !state.auth.userId || (target.kind === 'profile' && !target.uniqueId)) return node;
        const key = JSON.stringify(target);
        node.dataset.imageTarget = key;
        const retained = retainedImages.get(key)?.shift();
        if (retained) node.replaceChildren(retained);
        let cached = state.imageRequests.get(key);
        if (!cached || cached.expires < Date.now()) {
            cached = { expires: Date.now() + 50000, promise: state.cloud.request('read_image', target).catch(() => ({ unavailable: true })) };
            state.imageRequests.set(key, cached);
        }
        const account = state.auth.userId;
        cached.promise.then(({ url, unavailable }) => {
            if (unavailable) return; // A temporary network failure is not an image removal.
            if (state.auth.userId !== account || state.imageRequests.get(key) !== cached || node.dataset.imageTarget !== key) return;
            if (!url) {
                if (node.querySelector('img')) node.textContent = node.dataset.imageFallback || '?';
                return;
            }
            if (node.querySelector('img')?.getAttribute('src') === url) return;
            const img = element('img', { className: 'uploaded-image', alt: '', src: url });
            img.addEventListener('load', () => {
                if (state.auth.userId === account && state.imageRequests.get(key) === cached && node.dataset.imageTarget === key) node.replaceChildren(img);
            });
        });
        return node;
    }

    function refreshProfileAvatar(node, profile) {
        const target = { kind: 'profile', uniqueId: profile?.uniqueId };
        node.dataset.imageFallback = initials(profile?.displayName);
        if (node.dataset.imageTarget !== JSON.stringify(target) || !node.querySelector('img')) {
            node.textContent = node.dataset.imageFallback;
        }
        attachImage(node, target);
    }

    const memberStatuses = new Map();
    let presenceRefreshAt = 0;
    let presenceRequest = null;
    function paintPresence() {
        for (const node of document.querySelectorAll('[data-presence-id]')) {
            node.dataset.presence = navigator.onLine ? memberStatuses.get(node.dataset.presenceId) || 'offline' : 'offline';
        }
        for (const dot of document.querySelectorAll('.presence-dot')) {
            dot.dataset.presence = navigator.onLine ? memberStatuses.get(state.profile?.uniqueId) || 'offline' : 'offline';
            dot.setAttribute('aria-label', 'Change status: ' + dot.dataset.presence);
        }
        const toggle = byId('presence-toggle');
        if (toggle) toggle.setAttribute('aria-label', 'Change status: ' + (navigator.onLine ? memberStatuses.get(state.profile?.uniqueId) || 'offline' : 'offline'));
    }
    async function refreshPresence(force = false) {
        if (!state.cloud || !state.auth.userId || presenceRequest || (!force && Date.now() < presenceRefreshAt)) return;
        const account = state.auth.userId;
        presenceRefreshAt = Date.now() + 15000;
        presenceRequest = state.cloud.request('member_presence', {
            uniqueIds: Array.from(new Set(Array.from(document.querySelectorAll('[data-presence-id]'), node => node.dataset.presenceId))).slice(0,99)
        });
        try {
            const result = await presenceRequest;
            if (state.auth.userId !== account) return;
            memberStatuses.clear();
            for (const member of result.members || []) memberStatuses.set(member.unique_id, member.status);
        } catch { /* Keep the last confirmed statuses on transient lookup errors. */ }
        finally { presenceRequest = null; paintPresence(); }
    }
    function openPresenceMenu(event) {
        event.preventDefault(); event.stopPropagation();
        const dialog = element('dialog', { className: 'relay-modal', ariaLabel: 'Your status' });
        dialog.append(element('h2', { text: 'Your status' }));
        for (const [status,label] of [['online','Online'],['busy','Busy'],['dnd','Do not disturb'],['offline','Offline']]) {
            dialog.append(button(label, 'button secondary', async () => {
                try {
                    await state.cloud.request('member_presence', { status });
                    await refreshPresence(true);
                    dialog.close();
                } catch (error) { setStatus(errorMessage(error)); }
            }, { 'data-presence': status }));
        }
        dialog.append(element('p', { className: 'field-help', text: 'Disconnected users appear offline after the connection timeout. Do not disturb is a visible status, not a notification setting.' }), button('Close','button secondary',()=>dialog.close()));
        dialog.addEventListener('close', () => dialog.remove());
        document.body.append(dialog); dialog.showModal();
    }

    function imageControls(target, onSaved) {
        const controls = element('div', { className: 'image-upload-controls' });
        const input = element('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', ariaLabel: 'Upload ' + target.kind + ' image' });
        input.hidden = true;
        const upload = button('Upload image', 'small-button', () => input.click());
        const status = element('span', { role: 'status', className: 'field-help' });
        input.addEventListener('change', async () => {
            const file = input.files?.[0];
            if (!file) return;
            input.disabled = true;
            upload.disabled = true;
            status.textContent = 'Preparing image…';
            try {
                if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Choose a PNG, JPEG, or WebP image under 5 MB.');
                const bitmap = await createImageBitmap(file);
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 256;
                const size = Math.min(bitmap.width, bitmap.height);
                canvas.getContext('2d').drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 256, 256);
                bitmap.close();
                const encoded = canvas.toDataURL('image/webp', .8);
                if (!encoded.startsWith('data:image/webp;base64,')) throw new Error('This browser cannot prepare WebP images.');
                await state.cloud.request('upload_image', { ...target, image: encoded.split(',')[1] });
                state.imageRequests.clear();
                status.textContent = 'Image saved.';
                onSaved();
            } catch (error) { status.textContent = errorMessage(error); }
            finally { input.disabled = false; upload.disabled = false; input.value = ''; }
        });
        controls.append(input, upload, button('Remove image', 'small-button', async () => {
            try {
                await state.cloud.request('remove_image', target);
                state.imageRequests.clear();
                status.textContent = 'Image removed.';
                onSaved();
            } catch (error) { status.textContent = errorMessage(error); }
        }), status);
        return controls;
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
        state.friendsView = { filter: 'accepted', query: '' };
        state.inboxView = { filter: 'all', query: '', limit: 20 };
        state.serviceStatus = null;
        state.siteRole = null;
        state.isSiteAdmin = false;
        state.roomAppConnectionsByRoom.clear();
        state.roomAppConnectionLoadToken += 1;
        if (state.profileSaveTimer) window.clearTimeout(state.profileSaveTimer);
        state.profileSaveTimer = null;
        state.profileSaveInFlight = false;
        state.profileSaveQueued = false;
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
        state.repliesByRoom.clear();
        state.imageRequests.clear();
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

    let maintenanceTimer = null;
    let maintenanceBlocked = false;
    let maintenanceRefreshInFlight = false;

    function leaveMaintenance() {
        maintenanceBlocked = false;
        window.clearInterval(maintenanceTimer);
        maintenanceTimer = null;
        byId('maintenance-screen')?.remove();
        dom.app.inert = false;
        dom.auth.inert = false;
    }

    function showMaintenance(status) {
        if (!status?.active || status.can_access || !state.auth.userId) return;
        if (!maintenanceBlocked) {
            maintenanceBlocked = true;
            stopHeartbeat();
            state.roomLoadToken += 1;
            for (const history of state.cursorsByRoom.values()) {
                if (history.autoTimer) window.clearTimeout(history.autoTimer);
            }
            void state.cloud?.unsubscribe().catch(() => {});
            for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
            dom.app.inert = true;
            dom.auth.inert = true;
            const screen = element('section', { id: 'maintenance-screen', className: 'maintenance-screen', role: 'main', ariaLabel: 'Relay maintenance' });
            screen.append(element('div', { className: 'maintenance-card' }, [
                element('h1', { text: 'Relay is taking a short break' }),
                element('p', { id: 'maintenance-notice', role: 'status' }),
                element('p', { id: 'maintenance-end', className: 'field-help' }),
                element('p', { text: 'Owner, platform administrators, and approved QA testers can still enter. We’ll check automatically for reopening.' }),
                element('div', { className: 'modal-actions' }, [
                    button('Check again', 'button secondary', () => void checkMaintenance()),
                    button('Sign out', 'button secondary', () => void signOut())
                ])
            ]));
            document.body.append(screen);
            screen.querySelector('button')?.focus();
            maintenanceTimer = window.setInterval(() => void checkMaintenance(), 30_000);
        }
        const notice = byId('maintenance-notice');
        const until = status.ends_at ? 'Expected reopening: ' + new Date(status.ends_at).toLocaleString() : 'We’ll reopen when maintenance is complete.';
        if (notice.textContent !== status.notice) notice.textContent = status.notice;
        if (byId('maintenance-end').textContent !== until) byId('maintenance-end').textContent = until;
    }

    async function checkMaintenance() {
        if (maintenanceRefreshInFlight || !state.auth.userId) return false;
        maintenanceRefreshInFlight = true;
        try {
            const status = await state.cloud.request('maintenance_status');
            if (status.active && !status.can_access) { showMaintenance(status); return false; }
            if (maintenanceBlocked) {
                leaveMaintenance();
                void queueReconcile({ ...state.auth, isAnonymous: false });
            }
            return true;
        } catch (error) {
            if (maintenanceBlocked && byId('maintenance-notice')) byId('maintenance-notice').textContent = errorMessage(error);
            return false;
        } finally { maintenanceRefreshInFlight = false; }
    }

    window.addEventListener('relay-maintenance', (event) => showMaintenance(event.detail));

    function showAuth(_mode = 'sign-in', message = '') {
        if (maintenanceBlocked && state.auth.userId) return;
        leaveMaintenance();
        dom.auth.hidden = false;
        dom.app.hidden = true;
        dom.authSignInForm.hidden = false;
        dom.authTitle.textContent = 'Welcome to Relay';
        dom.authCopy.textContent = 'Continue with Google to reach your rooms and messages.';
        setAuthAlert(message);
        window.setTimeout(() => dom.googleSignIn?.focus(), 0);
    }

    function showApp() {
        if (maintenanceBlocked) return;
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
        const setInert = (node, inert) => {
            if (!(node instanceof HTMLElement)) return;
            node.inert = inert;
            node.toggleAttribute('aria-hidden', inert);
        };
        setInert(dom.rail, mobileOpen);
        setInert(dom.main, mobileOpen);
        setInert(dom.bottomNav, false);
        setInert(dom.sidebar, false);
        if (mobileOpen) {
            dom.sidebar.setAttribute('role', 'dialog');
            dom.sidebar.setAttribute('aria-label', 'Conversations');
        } else {
            dom.sidebar.removeAttribute('role');
            dom.sidebar.removeAttribute('aria-modal');
        }
    }

    function trapFocus(event, container) {
        if (event.key !== 'Tab' || !(container instanceof HTMLElement)) return;
        const focusable = Array.from(container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
            .filter((node) => node instanceof HTMLElement && !node.closest('[inert]') && node.getClientRects().length > 0);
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
        byId('mobile-home').setAttribute('aria-expanded', String(next));
        byId('mobile-home').setAttribute('aria-controls', 'relay-sidebar');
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
            allowNonfriendDms: remote?.allow_nonfriend_dms === true,
            profileDescription: remote?.profile_description ?? '',
            socialLinks: remote?.social_links ?? [],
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
            // These are platform-wide Relay policies rather than per-room switches.
            assistantEnabled: true,
            aiUserEnabled: true,
            allowAuthorColors: true,
            // The retired room-wide switch stays off. Draft sharing now requires
            // a sender's per-chat opt-in or explicitly scoped Plugins.
            typingPreviewEnabled: false,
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
            replyToMessageId: remote.reply_to_message_id ?? null,
            aiProvenance: remote?.ai_provenance && typeof remote.ai_provenance === 'object'
                ? {
                    provider: normalizeText(remote.ai_provenance.provider).slice(0, 80),
                    model: normalizeText(remote.ai_provenance.model).slice(0, 120)
                }
                : null,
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

    function prepareNavigation() {
        const directPermission = element('input', { type: 'checkbox', id: 'profile-nonfriend-dms' });
        directPermission.addEventListener('change', () => scheduleProfileSave(true));
        dom.profileColor.after(element('label', { className: 'switch-row' }, [directPermission, element('span', { text: 'Allow direct messages from people who are not my friends' })]));
        dom.channelArchiveAction.after(button('Delete channel', 'button danger', () => {
            const target = state.channelDialog;
            const room = state.rooms.find((item) => item.id === target?.roomId);
            const channel = room?.channels?.find((item) => item.id === target?.channelId);
            if (channel) openChannelDialog(room, 'delete', channel);
        }, { id: 'channel-delete-action', hidden: true }));
        const nav = byId('sidebar-home').parentElement;
        const brand = element('div', { className: 'sidebar-brand', ariaLabel: 'Relay' });
        brand.append(element('span', { className: 'relay-mark', 'aria-hidden': 'true' }, [element('i'), element('i'), element('i')]), element('strong', { text: 'Relay' }));
        nav.before(brand);
        const search = byId('command-button');
        search.className = 'sidebar-page-button';
        search.replaceChildren(element('span', { text: '⌕', 'aria-hidden': 'true' }), document.createTextNode('Search'));
        byId('sidebar-home').after(search);
        search.after(byId('sidebar-friends'), byId('sidebar-inbox'), byId('sidebar-discover'));
        const join = byId('sidebar-discover');
        join.replaceChildren(element('span', { text: '◌', 'aria-hidden': 'true' }), document.createTextNode('Join'));
        dom.headerGuideButton.className = 'sidebar-page-button';
        dom.headerGuideButton.replaceChildren(element('span', { text: '✦', 'aria-hidden': 'true' }), document.createTextNode('Guide'));
        join.after(dom.headerGuideButton);
        for (const id of ['sidebar-friends', 'sidebar-inbox', 'sidebar-discover']) byId(id).hidden = false;
        for (const id of ['header-guide-button', 'header-search-button', 'connection-button', 'new-direct-button', 'create-room-button', 'join-room-button', 'mobile-rooms', 'mobile-friends', 'mobile-create']) {
            byId(id).hidden = true;
        }
        byId('header-people-button').textContent = '👥';
        byId('header-people-button').setAttribute('aria-label', 'Member list');
        byId('header-people-button').title = 'Toggle member list';
        const modes = element('div', { className: 'conversation-modes', role: 'group', ariaLabel: 'Conversation list' });
        for (const [mode, label] of [['directs', 'Directs'], ['communities', 'Servers']]) {
            modes.append(button(label, 'conversation-mode', () => {
                state.listMode = mode;
                renderSidebar();
            }, { id: 'list-mode-' + mode }));
        }
        nav.after(modes);
        const heading = dom.commandDialog.querySelector('.command-heading');
        byId('command-title').textContent = 'Search';
        dom.commandInput.placeholder = 'Search servers, channels, friends, or directs';
        dom.commandInput.setAttribute('aria-label', 'Search servers, channels, friends, or directs');
        heading.append(button('×', 'bare-icon', () => dom.commandDialog.close(), { ariaLabel: 'Close search' }));
        byId('mobile-inbox').querySelector('small').textContent = 'Inbox';
        state.listMode = 'communities';
    }

    let sidebarListSignature = null;
    function renderSidebar() {
        void refreshPresence();
        const profile = state.profile;
        dom.profileName.textContent = profile?.displayName ?? 'Relay member';
        dom.profileUniqueId.textContent = profile?.uniqueId ?? '—';
        refreshProfileAvatar(dom.profileAvatar, profile);
        dom.railProfileInitials.textContent = initials(profile?.displayName);
        const pending = hasPendingFriends();
        const unread = unreadMessageCount();
        const inboxCount = pending + unread;
        dom.inboxBadge.hidden = inboxCount === 0;
        dom.inboxBadge.textContent = String(inboxCount);
        dom.friendRequestBadge.hidden = pending === 0;
        dom.friendRequestBadge.textContent = String(pending);
        dom.adminMetricsButton.hidden = !state.isSiteAdmin;

        const directRooms = state.rooms.filter((room) => room.kind === 'direct');
        const communityRooms = state.rooms.filter((room) => room.kind !== 'direct');
        const listSignature = JSON.stringify([state.auth.userId, state.profile?.uniqueId,
            state.route, state.activeRoomId, state.activeChannelId, state.isSiteAdmin,
            state.rooms, [...state.inboxByChannel], [...state.roomAppConnectionsByRoom]]);
        if (sidebarListSignature !== listSignature) {
        retainImagesDuringRender([dom.roomList, dom.directList], () => {
        dom.roomList.replaceChildren();
        dom.directList.replaceChildren();
        for (const room of directRooms) dom.directList.append(roomButton(room, '•'));
        for (const room of communityRooms) {
            dom.roomList.append(roomButton(room, initials(room.name)));
            if (state.route === 'room' && room.id === state.activeRoomId) {
                dom.roomList.append(renderCommunityChannels(room));
            }
        }
        });
        sidebarListSignature = listSignature;
        } else {
            // Refresh expiring image URLs without rebuilding the list or menus.
            for (const avatar of dom.roomList.querySelectorAll('[data-image-target]')) {
                attachImage(avatar, JSON.parse(avatar.dataset.imageTarget));
            }
        }
        dom.emptyDirectList.hidden = directRooms.length > 0;
        dom.emptyRoomList.hidden = communityRooms.length > 0;
        const mode = state.listMode ?? 'communities';
        dom.directList.closest('.sidebar-section').hidden = mode !== 'directs';
        dom.roomList.closest('.sidebar-section').hidden = mode !== 'communities';
        for (const name of ['directs', 'communities']) {
            byId('list-mode-' + name)?.setAttribute('aria-pressed', String(mode === name));
        }

        const currentPage = ['friends', 'inbox', 'home', 'discover'].includes(state.route) ? state.route : '';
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
        const icon = element('span', { className: 'room-glyph', text: glyph });
        if (room.kind === 'community') attachImage(icon, { kind: 'server', roomId: room.remoteId });
        control.append(icon, element('span', { className: 'room-name', text: room.name }));
        if (room.accessMode === 'private' && room.kind !== 'direct') control.append(element('span', { className: 'room-lock', text: '◈', title: 'Private room', 'aria-hidden': 'true' }));
        if (room.kind === 'community' && roomAppInstallations(room).some((installation) => installation.status === 'active')) {
            control.append(element('span', { className: 'connected-app-marker', text: '↗', title: 'Plugin active', 'aria-hidden': 'true' }));
        }
        if (unread) control.append(element('b', { className: 'room-unread', text: unread > 99 ? '99+' : String(unread), 'aria-hidden': 'true' }));
        const row = element('div', { className: 'conversation-row' });
        row.append(control);
        if (active) {
            const actions = element('div', { className: 'conversation-actions', ariaLabel: room.name + ' controls' });
            actions.append(dom.headerPeopleButton, dom.headerSettingsButton);
            row.append(actions);
        }
        return row;
    }

    function renderCommunityChannelRow(room, channel, archived = false) {
        const isActive = channel.id === activeChannel(room)?.id;
        const row = element('div', { className: 'room-channel-row' + (archived ? ' is-archived' : '') });
        const label = channel.name + (archived ? ' · archived' : '');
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
        if (activeRoomAppInstallations(room, channel).length) {
            control.append(element('span', { className: 'connected-app-marker', text: '↗', title: 'Plugin active', 'aria-hidden': 'true' }));
        }
        row.append(control);
        if (unread) row.append(element('b', { className: 'room-unread channel-unread', text: unread > 99 ? '99+' : String(unread), 'aria-hidden': 'true' }));
        if (roomCapabilities(room).can_manage_channels) {
            row.append(button('⋯', 'bare-icon channel-manage-button', () => openChannelDialog(room, archived ? 'restore' : 'rename', channel), {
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
        if (['rename', 'archive', 'delete', 'restore'].includes(mode) && !channel) return;
        state.channelDialog = { roomId: room.id, channelId: channel?.id ?? null, mode };
        dom.channelDialogMode.value = mode;
        dom.channelDialogError.textContent = '';
        dom.channelNameFields.hidden = mode === 'archive' || mode === 'restore';
        dom.channelArchiveFields.hidden = !['archive', 'delete'].includes(mode);
        dom.channelArchiveFields.querySelector('p').textContent = mode === 'delete'
            ? 'Permanently delete this channel and its messages? This cannot be undone. Type the exact channel name to confirm. Account retention holds may prevent deletion.'
            : 'Archive this text channel? Its retained history stays readable, but posting, reactions, and edits will stop.';
        byId('channel-delete-action').hidden = !['rename', 'restore'].includes(mode) || Boolean(channel?.isDefault);
        dom.channelArchiveAction.hidden = mode !== 'rename' || Boolean(channel?.isDefault);
        dom.channelNameInput.value = mode === 'create' || mode === 'delete' ? '' : (channel?.name ?? '');
        dom.channelNameFields.querySelector('label').textContent = mode === 'delete' ? 'Type ' + channel.name + ' to confirm' : 'Channel name';
        dom.channelForm.querySelector('.image-upload-controls')?.remove();
        const copy = mode === 'restore' ? ['ARCHIVED CHANNEL', 'Manage ' + channel.name, 'Restore channel'] : mode === 'delete' ? ['DELETE CHANNEL', 'Delete ' + channel.name, 'Permanently delete'] : mode === 'archive'
            ? ['ARCHIVE CHANNEL', 'Archive ' + channel.name, 'Archive channel']
            : mode === 'rename'
                ? ['CHANNEL SETTINGS', 'Manage ' + channel.name, 'Save channel']
                : ['TEXT CHANNEL', 'Create channel', 'Create channel'];
        dom.channelDialogKicker.textContent = copy[0];
        dom.channelDialogTitle.textContent = copy[1];
        dom.submitChannelDialog.textContent = copy[2];
        dom.submitChannelDialog.classList.toggle('danger', mode === 'archive' || mode === 'delete');
        dom.submitChannelDialog.classList.toggle('primary', mode !== 'archive' && mode !== 'delete');
        if (!dom.channelDialog.open) dom.channelDialog.showModal();
        window.setTimeout(() => (['archive', 'restore'].includes(mode) ? dom.submitChannelDialog : dom.channelNameInput)?.focus(), 0);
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
                setStatus(created.name + ' created.');
                await selectChannel(room.id, created.id);
                return;
            }
            if (!channel) throw new Error('That channel is no longer available.');
            if (target.mode === 'restore') {
                const result = await state.cloud.request('restore_channel', { roomId: room.remoteId, channelId: channel.id });
                const restored = replaceRoomChannel(room.id, result?.channel);
                if (!result?.restored || !restored) throw new Error('Restoration was not confirmed.');
                publishChannelLifecycle(room, 'restored', restored.id);
                closeChannelDialog();
                await selectChannel(room.id, restored.id);
                setStatus(restored.name + ' restored. Its history is preserved.');
                return;
            }
            if (target.mode === 'delete') {
                if (channel.isDefault) throw new Error('The default channel cannot be deleted.');
                if (name !== channel.name) throw new Error('Type the exact channel name to confirm deletion.');
                const result = await state.cloud.request('delete_channel', { roomId: room.remoteId, channelId: channel.id, confirmName: name });
                if (!result?.deleted) throw new Error('Deletion was not confirmed.');
                cancelRoomHistoryLoad(room.id, channel.id);
                const key = conversationKey(room.id, channel.id);
                for (const map of [state.messagesByRoom, state.cursorsByRoom, state.draftsByRoom, state.repliesByRoom, state.typingByRoom]) map.delete(key);
                room.channels = room.channels.filter((item) => item.id !== channel.id);
                publishChannelLifecycle(room, 'deleted', channel.id);
                closeChannelDialog();
                if (state.activeRoomId === room.id && state.activeChannelId === channel.id) await selectChannel(room.id, defaultChannelFor(room)?.id ?? null);
                else renderAll();
                setStatus('Channel and messages permanently deleted.' + (result.image_cleanup_pending ? ' Image cleanup requires a retry by maintenance.' : ''));
                return;
            }
            if (target.mode === 'rename') {
                if (!name) throw new Error('Enter a channel name.');
                if (name === channel.name) { closeChannelDialog(); return; }
                const result = await state.cloud.updateChannel({ roomId: room.remoteId, channelId: channel.id, name });
                const updated = replaceRoomChannel(room.id, result?.channel);
                if (!updated) throw new Error('The updated channel could not be loaded.');
                publishChannelLifecycle(room, 'updated', updated.id);
                closeChannelDialog();
                renderAll();
                setStatus('Channel renamed to ' + updated.name + '.');
                return;
            }
            if (channel.isDefault) throw new Error('The default channel cannot be archived.');
            const result = await state.cloud.archiveChannel({ roomId: room.remoteId, channelId: channel.id });
            const archived = replaceRoomChannel(room.id, result?.channel ?? { ...channel, archived: true });
            if (!archived) throw new Error('The archived channel could not be loaded.');
            publishChannelLifecycle(room, 'archived', archived.id);
            closeChannelDialog();
            setStatus(archived.name + ' is archived. Its history is retained as read-only.');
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
        const room = state.route === 'room' ? activeRoom() : null;
        dom.relayHeader.hidden = !room;
        if (!room) {
            dom.headerConnectedApp.hidden = true;
            dom.headerPeopleButton.hidden = true;
            dom.headerSettingsButton.hidden = true;
            return;
        }
        const channel = activeChannel(room);
        const title = room.kind === 'direct' ? (room.name ?? 'Direct message') : (channel ? channel.name : (room.name ?? 'Room'));
        const kicker = room.kind === 'direct' ? 'DIRECT MESSAGE' : (room.accessMode === 'private' ? 'PRIVATE SERVER' : 'PUBLIC SERVER');
        dom.headerTitle.textContent = title;
        dom.headerKicker.textContent = kicker;
        dom.headerMark.hidden = true;
        dom.headerPeopleButton.hidden = false;
        dom.headerSettingsButton.hidden = false;
        const activeApps = activeRoomAppInstallations(room, channel);
        dom.headerConnectedApp.hidden = activeApps.length === 0;
        dom.headerConnectedApp.textContent = activeApps.length === 1
            ? 'App connected'
            : activeApps.length + ' apps connected';
    }

    let previousMessageGroups = new Map();
    let lastConversationSignature = null;
    function conversationRenderSignature(room, channel) {
        const key = conversationKey(room.id, channel?.id ?? null);
        const messages = messagesFor(room.id, channel?.id ?? null);
        const history = state.cursorsByRoom.get(key);
        const visibleHistory = history?.initialError ? 'error' : messages.length ? 'ready'
            : roomHistoryPresentation(history, 0);
        return JSON.stringify([state.auth.userId, state.profile?.uniqueId, key, room.name, room.kind,
            room.accessMode, channel?.name, Boolean(channel?.archived), roomCapabilities(room), messages,
            visibleHistory, history?.next ?? null, Boolean(history?.loading || history?.autoTimer),
            Boolean(history?.halted), state.repliesByRoom.get(key) ?? null]);
    }
    function renderView(options = {}) {
        const room = state.route === 'room' ? activeRoom() : null;
        const signature = room ? conversationRenderSignature(room, activeChannel(room)) : null;
        if (signature !== null && signature === lastConversationSignature && dom.view.querySelector('.chat-view')) {
            if (options.room?.focusComposer) dom.view.querySelector('.relay-composer textarea')?.focus();
            return;
        }
        previousMessageGroups = new Map(Array.from(dom.view.querySelectorAll('[data-message-group-key]'),
            (node) => [node.dataset.messageGroupKey, node]));
        // Message groups manage their own image retention; do not borrow an
        // avatar from an unchanged group that will be reattached as-is.
        for (const group of previousMessageGroups.values()) group.remove();
        try {
        retainImagesDuringRender([dom.view], () => {
        dom.view.replaceChildren();
        if (state.route === 'home') renderHomeView();
        else if (state.route === 'friends') renderFriendsView();
        else if (state.route === 'inbox') renderInboxView();
        else if (state.route === 'discover') renderDiscoverView();
        else if (state.route === 'room') renderRoomView(options.room);
        });
        lastConversationSignature = signature;
        } finally { previousMessageGroups = new Map(); }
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
            element('h2', { text: 'Home' }),
            element('p', { className: 'relay-page-lede', text: 'Your conversations and account activity.' })
        );
        const hero = element('div', { className: 'home-hero' });
        const primary = element('article', { className: 'home-hero-card highlight' });
        primary.append(element('h3', { text: 'Getting around' }), element('p', { text: 'Choose a conversation from the sidebar, or use Search to find a server or channel.' }));
        const actions = element('div', { className: 'home-actions' });
        actions.classList.add('home-destinations');
        actions.append(
            button('Guide', 'button secondary', openGuide)
        );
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

    function filterFriends(friends, filter, query) {
        const needle = String(query ?? '').trim().toLocaleLowerCase();
        return friends.filter((friend) => friend.status === filter)
            .filter((friend) => !needle || [friend.display_name, friend.unique_id].some((value) => String(value ?? '').toLocaleLowerCase().includes(needle)))
            .slice().sort((left, right) => String(left.display_name ?? '').localeCompare(String(right.display_name ?? '')));
    }

    function filterInboxEntries(entries, filter, query) {
        const needle = String(query ?? '').trim().toLocaleLowerCase();
        return entries.filter((entry) => entry.lastMessageAt || Number(entry.unreadCount) > 0)
            .filter((entry) => filter !== 'unread' || Number(entry.unreadCount) > 0)
            .filter((entry) => !needle || [entry.room.name, entry.room.kind === 'direct' ? '' : entry.channel.name].some((value) => String(value ?? '').toLocaleLowerCase().includes(needle)))
            .slice().sort((left, right) => {
                const timestamp = (value) => Number.isFinite(Date.parse(value)) ? Date.parse(value) : 0;
                return timestamp(right.lastMessageAt) - timestamp(left.lastMessageAt)
                    || String(left.channel.id).localeCompare(String(right.channel.id));
            });
    }

    function renderFriendsView() {
        const page = element('section', { className: 'relay-page' });
        page.append(element('h2', { text: 'Friends' }), element('p', { className: 'relay-page-lede', text: 'Add someone by their unique display name or Unique ID. Each person chooses whether to accept a request.' }));
        const toolbar = element('div', { className: 'relay-page-toolbar' });
        const input = element('input', { type: 'search', placeholder: 'Display name or Unique ID', ariaLabel: 'Find friends or people by display name or Unique ID', value: state.friendsView.query });
        const submit = async () => {
            if (add.disabled) return;
            add.disabled = true;
            try { await requestFriend(input.value); }
            finally { add.disabled = false; }
        };
        const add = button('Add friend', 'button primary', () => void submit());
        const messagePerson = button('Message person', 'button secondary', () => {
            const identifier = normalizeText(input.value);
            if (!identifier) { input.focus(); return; }
            void startDirect({ unique_id: identifier });
        });
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); void submit(); }
        });
        toolbar.append(input, add, messagePerson);
        page.append(toolbar);
        const filters = element('div', { className: 'page-list-filters', role: 'group', ariaLabel: 'Friend list filter' });
        for (const [filter, label] of [['accepted', 'All friends'], ['pending', 'Pending']]) {
            const count = state.friends.filter((friend) => friend.status === filter).length;
            filters.append(button(label + ' (' + count + ')', 'conversation-mode', () => {
                state.friendsView.filter = filter;
                for (const control of filters.querySelectorAll('button')) control.setAttribute('aria-pressed', String(control.dataset.filter === filter));
                updateList();
            }, { 'aria-pressed': String(state.friendsView.filter === filter), 'data-filter': filter }));
        }
        let foundPerson = null;
        let lookupTimer = null;
        const list = element('div', { className: 'content-list' });
        const updateList = () => {
            const friends = filterFriends(state.friends, state.friendsView.filter, state.friendsView.query);
            list.replaceChildren();
            if (!friends.length) list.append(emptyState('♧', state.friendsView.query ? 'No matches' : state.friendsView.filter === 'pending' ? 'No pending requests' : 'No friends yet', 'Search by display name or Unique ID. Use Add friend to send a new request.'));
            for (const friend of friends) list.append(friendRow(friend));
            if (foundPerson && !state.friends.some(friend => friend.unique_id === foundPerson.unique_id)) {
                if (!friends.length) list.replaceChildren();
                const row = element('article', { className: 'content-row' });
                row.append(attachImage(element('span', { className: 'content-row-avatar', text: initials(foundPerson.display_name) }), { kind:'profile', uniqueId:foundPerson.unique_id }));
                row.append(element('strong', { text: foundPerson.display_name }), element('small', { text: foundPerson.unique_id }));
                const person = foundPerson;
                row.append(button('Add friend','small-button',()=>void requestFriend(person.unique_id)), button('Message','small-button',()=>void startDirect(person)));
                list.append(row);
            }
        };
        input.addEventListener('input', () => {
            state.friendsView.query = input.value; foundPerson = null; updateList();
            clearTimeout(lookupTimer);
            const query = normalizeText(input.value);
            if (!query) return;
            lookupTimer = setTimeout(async () => {
                try {
                    const result = await state.cloud.request('find_person', { identifier: query });
                    if (!input.isConnected || normalizeText(input.value) !== query) return;
                    foundPerson = result.person; updateList(); void refreshPresence(true);
                } catch { /* Local friend filtering remains available. */ }
            }, 350);
        });
        updateList();
        page.append(filters, list);
        dom.view.append(page);
    }

    function friendRow(friend) {
        const row = element('article', { className: 'content-row' });
        row.append(attachImage(element('span', { className: 'content-row-avatar', text: initials(friend.display_name) }), { kind: 'profile', uniqueId: friend.unique_id }));
        const copy = element('div', { className: 'content-row-copy' });
        const stateLabel = friend.status === 'accepted' ? 'Friends' : friend.direction === 'incoming' ? 'Wants to connect' : 'Request sent';
        copy.append(element('strong', { text: friend.display_name ?? 'Relay member' }), element('small', { text: (friend.unique_id ?? '—') + ' · ' + stateLabel }));
        const actions = element('div', { className: 'content-row-actions' });
        if (friend.status === 'pending' && friend.direction === 'incoming') actions.append(button('Accept', 'small-button primary', () => void acceptFriend(friend.unique_id)));
        if (friend.status === 'accepted') actions.append(button('Message', 'small-button', () => void startDirect(friend)));
        if (friend.unique_id) actions.append(button('Profile', 'small-button', () => void openPublicProfile(friend.unique_id)));
        actions.append(button(friend.status === 'pending' ? (friend.direction === 'incoming' ? 'Decline' : 'Cancel request') : 'Remove', 'small-button danger', () => void removeFriend(friend.unique_id)));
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
        const entries = state.rooms
            .flatMap((room) => roomChannels(room).map((channel) => ({ room, channel, ...inboxEntryFor(room, channel) })));
        const toolbar = element('div', { className: 'inbox-toolbar' });
        const filters = element('div', { className: 'page-list-filters', role: 'group', ariaLabel: 'Inbox filter' });
        const searchWrap = element('label', { className: 'inbox-search' });
        searchWrap.append(element('span', { className: 'inbox-search-icon', text: '⌕', 'aria-hidden': 'true' }));
        const search = element('input', { type: 'search', placeholder: 'Filter conversations', ariaLabel: 'Search inbox', value: state.inboxView.query });
        const clearSearch = button('×', 'inbox-search-clear', () => {
            search.value = '';
            state.inboxView.query = '';
            state.inboxView.limit = 20;
            updateActivity();
            search.focus();
        }, { ariaLabel: 'Clear inbox search', hidden: !state.inboxView.query });
        searchWrap.append(search, clearSearch);
        const activity = element('div', { className: 'content-list' });
        const count = element('p', { className: 'field-help', role: 'status' });
        const more = button('Show more', 'button secondary inbox-show-more', () => { state.inboxView.limit += 20; updateActivity(); });
        for (const [filter, label] of [['all', 'All activity'], ['unread', 'Unread']]) {
            filters.append(button(label, 'conversation-mode', () => {
                state.inboxView.filter = filter;
                state.inboxView.limit = 20;
                for (const control of filters.querySelectorAll('button')) control.setAttribute('aria-pressed', String(control.dataset.filter === filter));
                updateActivity();
            }, { 'aria-pressed': String(state.inboxView.filter === filter), 'data-filter': filter }));
        }
        search.addEventListener('input', () => {
            state.inboxView.query = search.value;
            state.inboxView.limit = 20;
            clearSearch.hidden = !search.value;
            updateActivity();
        });
        const updateActivity = () => {
            activity.replaceChildren();
            const matching = filterInboxEntries(entries, state.inboxView.filter, state.inboxView.query);
            const recentConversations = matching.slice(0, state.inboxView.limit);
            count.textContent = matching.length ? 'Showing ' + recentConversations.length + ' of ' + matching.length + ' conversations' : '';
            more.hidden = recentConversations.length >= matching.length;
            if (recentConversations.length) {
                activity.append(element('p', { className: 'section-kicker inbox-section-kicker', text: 'CHANNEL ACTIVITY' }));
                for (const entry of recentConversations) {
                    const { room, channel } = entry;
                    const unread = Math.max(0, Number(entry.unreadCount) || 0);
                    const activityAt = entry.lastMessageAt;
                    const row = element('article', { className: 'content-row' });
                    row.append(element('span', { className: 'content-row-avatar', text: room.kind === 'direct' ? '@' : '•' }));
                    const copy = element('div', { className: 'content-row-copy' });
                    const conversationName = room.kind === 'direct'
                        ? room.name
                        : room.name + ' · ' + (channel.name ?? 'general');
                    const conversationType = room.kind === 'direct'
                        ? 'Direct conversation'
                        : ((channel.archived ? 'Archived ' : '') + 'text channel');
                    copy.append(
                        element('strong', { text: conversationName }),
                        element('small', { text: (unread ? unread + ' unread · ' : '') + conversationType + ' · active ' + formatDate(activityAt, { dateStyle: 'medium', timeStyle: 'short' }) })
                    );
                    row.append(copy, button('Open', 'small-button' + (unread ? ' primary' : ''), () => void selectChannel(room.id, channel.id)));
                    activity.append(row);
                }
            }
            if (!recentConversations.length) activity.append(emptyState('⌁', state.inboxView.query ? 'No matching conversations' : state.inboxView.filter === 'unread' ? 'You’re all caught up' : 'No conversation activity yet', 'Friend requests stay above. Try another filter or start a conversation from Friends.'));
        };
        updateActivity();
        toolbar.append(filters, searchWrap);
        page.append(list, toolbar, count, activity, more);
        dom.view.append(page);
    }

    function renderDiscoverView() {
        const page = element('section', { className: 'relay-page' });
        page.append(element('h2', { text: 'Join Servers' }), element('p', { className: 'relay-page-lede', text: 'Find a public server, join a private server by name and password, or create your own.' }));
        const actions = element('div', { className: 'home-actions join-actions' });
        actions.append(button('Join private server', 'button secondary', () => openRoomDialog('join')), button('Create server', 'button primary', () => openRoomDialog('create')));
        page.append(actions);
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
            row.append(element('span', { className: 'content-row-avatar', text: initials(room.name) }));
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
            row.append(attachImage(element('span', { className: 'content-row-avatar', text: initials(friend.display_name) }), { kind: 'profile', uniqueId: friend.unique_id }));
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
        const historyState = roomHistoryPresentation(cursor, messages.length);
        if (historyState === 'error' || (historyState === 'loading' && !messages.length)) {
            const notice = element('div', { className: 'room-history-notice', role: 'status' });
            if (historyState === 'error') notice.append(element('p', { text: 'Conversation could not be loaded. Your messages have not been removed.' }));
            else notice.append(loadingPlaceholder('Loading conversation'));
            if (historyState === 'error') notice.append(button('Retry', 'small-button', () => void loadRoom(room, channel)));
            scroll.append(notice);
        }
        scroll.setAttribute('aria-busy', String(historyState === 'loading'));
        if (!messages.length && historyState === 'ready') {
            const welcome = element('div', { className: 'message-welcome' });
            const welcomeCopy = room.kind === 'direct'
                ? 'This direct conversation is private to the two people in it.'
                : channel
                    ? 'You’re at the beginning of ' + channel.name + '.'
                    : room.accessMode === 'private'
                        ? 'This private server is ready for the people you invited.'
                        : 'Start the conversation. Public servers are listed in Join.';
            const welcomeTitle = room.kind === 'direct' ? 'Welcome to ' + room.name : (channel ? channel.name : 'Welcome to ' + room.name);
            welcome.append(element('h2', { text: welcomeTitle }), element('p', { text: welcomeCopy }));
            scroll.append(welcome);
        }
        for (const group of groupConsecutiveMessages(messages)) {
            const groupKey = JSON.stringify([state.auth.userId, key, group[0].id]);
            const signature = JSON.stringify([group, Boolean(channel?.archived), roomCapabilities(room),
                state.profile?.uniqueId, group.map((message) => message.replyToMessageId
                    ? messages.find((candidate) => candidate.id === message.replyToMessageId)?.authorDisplayName : null)]);
            scroll.append(stableMessageGroup(groupKey, signature, group));
        }
        if (channel?.archived) {
            chat.append(scroll, element('p', {
                className: 'archived-channel-notice',
                text: channel.name + ' is archived. Its retained history is read-only.'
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

    function loadingPlaceholder(label) {
        return element('span', { className: 'quiet-loading', role: 'status', ariaLabel: label },
            [element('span', { text: '···', 'aria-hidden': 'true' })]);
    }

    function stableMessageGroup(key, signature, messages) {
        const previous = previousMessageGroups.get(key);
        const node = previous?.dataset.messageGroupSignature === signature ? previous
            : retainImagesDuringRender(previous ? [previous] : [], () => renderMessageGroup(messages[0], messages));
        node.dataset.messageGroupKey = key;
        node.dataset.messageGroupSignature = signature;
        return node;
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
                }, { ariaLabel: action + ', ' + reaction.count + ' reactions', title: action, 'aria-pressed': String(reaction.reactedByMe) }));
            }
        }
        return bar;
    }

    function groupConsecutiveMessages(messages) {
        const groups = [];
        for (const message of messages) {
            const previous = groups.at(-1)?.at(-1);
            const sameAuthor = previous && message.authorUniqueId && previous.authorUniqueId === message.authorUniqueId
                && previous.messageKind === message.messageKind;
            const gap = previous ? new Date(message.createdAt) - new Date(previous.createdAt) : Infinity;
            if (sameAuthor && gap >= 0 && gap <= 60 * 1000) groups.at(-1).push(message);
            else groups.push([message]);
        }
        return groups;
    }

    function renderMessageActions(messages) {
        if (activeChannel(activeRoom())?.archived) return null;
        let message = messages[0];
        const menu = element('details', { className: 'message-menu' });
        menu.append(element('summary', { text: '…', ariaLabel: 'Message options for ' + message.authorDisplayName }));
        const panel = element('div', { className: 'message-menu-panel' });
        const actions = element('div', { className: 'message-actions' });
        const run = (action) => { menu.open = false; action(message); };
        const refresh = () => {
        actions.replaceChildren(button('React', 'message-action-button', () => run(openReactionPicker)));
        actions.append(button('Reply', 'message-action-button', () => run(startReply)));
        actions.append(button(messages.length > 1 ? 'Copy whole comment' : 'Copy text', 'message-action-button', () => run(() => void copyMessageText({ body: messages.map((item) => item.body).join('\n') }))));
        if (isOwnMessage(message)) {
            actions.append(button(messages.length > 1 ? 'Edit whole comment' : 'Edit', 'message-action-button', () => run(() => openEditMessage(messages[0], messages))));
        }
        if (canRemoveMessage(message)) {
            actions.append(button('Remove', 'message-action-button danger', () => run((target) => void deleteMessage(target))));
        }
        };
        if (messages.length > 1) {
            const select = element('select', { ariaLabel: 'Choose message' });
            messages.forEach((item, index) => select.append(element('option', { value: String(index), text: (index + 1) + '. ' + item.body.slice(0, 65) })));
            select.addEventListener('change', () => { message = messages[Number(select.value)]; refresh(); });
            panel.append(select);
        }
        refresh();
        panel.append(actions);
        menu.append(panel);
        return menu;
    }

    async function copyMessageText(message) {
        try {
            await navigator.clipboard.writeText(message.body);
            setStatus('Message copied.');
        } catch {
            setStatus('Could not copy automatically. Select the message text to copy it.', true);
        }
    }

    function startReply(message) {
        const room = activeRoom();
        const channel = activeChannel(room);
        if (!room || channel?.archived || message.roomId !== room.id || message.channelId !== (channel?.id ?? null)) return;
        state.repliesByRoom.set(conversationKey(room.id, channel?.id ?? null), message.id);
        renderView({ room: { viewport: captureRoomViewport(room.id, channel?.id ?? null), scrollBehavior: 'preserve', focusComposer: true } });
    }

    function renderMessageAuthor(message) {
        if (!message.authorUniqueId) return element('strong', { text: message.authorDisplayName });
        return button(message.authorDisplayName, 'message-author-button', () => void openPublicProfile(message.authorUniqueId), {
            ariaLabel: 'View profile for ' + message.authorDisplayName
        });
    }

    function renderReplyContext(message) {
        if (!message.replyToMessageId) return null;
        const target = messagesFor(message.roomId, message.channelId)
            .find((candidate) => candidate.id === message.replyToMessageId);
        const text = target
            ? 'Replying to ' + target.authorDisplayName
            : 'Replying to a message';
        return element('div', { className: 'message-reply-context', text });
    }

    function renderMessageGroup(message, messages = [message]) {
        const authorColor = COLOR_VALUES[message.authorColor] ?? COLOR_VALUES.slate;
        const group = element('article', { className: 'message-group' });
        const avatar = element('span', { className: 'message-avatar', text: initials(message.authorDisplayName) });
        avatar.style.setProperty('--author-color', authorColor);
        attachImage(avatar, { kind: 'profile', uniqueId: message.authorUniqueId });
        const body = element('div', { className: 'message-body' });
        const meta = element('div', { className: 'message-meta' });
        const name = renderMessageAuthor(message);
        name.style.setProperty('--author-color', authorColor);
        meta.append(name, element('time', { text: formatDate(message.createdAt) }));
        if (message.editedAt) meta.append(element('span', { className: 'message-edited-label', text: 'edited' }));
        if (message.messageKind === 'ai_user') meta.append(element('span', { className: 'message-kind-label', text: 'AI USER' }));
        if (message.authorAccountKind === 'legacy') meta.append(element('span', { className: 'message-kind-label', text: 'ARCHIVED ACCOUNT' }));
        body.append(meta);
        const replyContext = renderReplyContext(message);
        if (replyContext) body.append(replyContext);
        const actions = renderMessageActions(messages);
        if (actions) meta.append(actions);
        body.append(element('p', { className: 'message-text', text: message.body }));
        const reactions = renderMessageReactions(message);
        if (reactions) body.append(reactions);
        for (const continuation of messages.slice(1)) body.append(renderContinuation(continuation));
        group.append(avatar, body);
        return group;
    }

    function renderContinuation(message) {
        const line = element('article', { className: 'message-group message-continuation' });
        const messageLine = element('div', { className: 'message-line' });
        const reply = renderReplyContext(message);
        if (reply) messageLine.append(reply);
        messageLine.append(element('p', { className: 'message-text', text: message.body }));
        if (message.editedAt) messageLine.append(element('span', { className: 'message-edited-label', text: 'edited' }));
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
        const remaining = Math.max(0, entries.length - names.length);
        const listedNames = names.length === 1 ? names[0]
            : names.length === 2 ? names[0] + ' and ' + names[1]
                : names.slice(0, -1).join(', ') + ', and ' + names.at(-1);
        const nameText = remaining
            ? listedNames + ', and ' + remaining + ' other' + (remaining === 1 ? '' : 's')
            : listedNames;
        const singleEntry = entries.length === 1 ? entries[0] : null;
        const sourceSuffix = singleEntry?.sourceAppName
            ? ' via ' + singleEntry.sourceAppName
            : '';
        return nameText + (entries.length === 1 ? ' is typing' + sourceSuffix + '…' : ' are typing…');
    }

    function renderTypingIndicator(room, channel) {
        const copy = typingCopy(room, channel);
        return element('div', { id: 'typing-indicator', className: 'typing-indicator', hidden: !copy }, typingIndicatorContent(room, channel));
    }

    function typingIndicatorContent(room, channel) {
        return [element('span', { text: typingCopy(room, channel) }), ...typingEntries(room.id, channel?.id ?? null)
            .filter((entry) => entry.preview)
            .map((entry) => element('p', { className: 'live-draft-preview', text: entry.displayName + ' · unsent draft: ' + entry.preview }))];
    }

    function refreshTypingIndicator(room, channel = activeChannel(room)) {
        if (!room || state.route !== 'room' || state.activeRoomId !== room.id || state.activeChannelId !== (channel?.id ?? null)) return;
        const indicator = byId('typing-indicator');
        if (!indicator) return;
        const copy = typingCopy(room, channel);
        indicator.replaceChildren(...typingIndicatorContent(room, channel));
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
        const typing = payload.typing;
        if (typeof typing !== 'boolean') return;

        const protocolVersion = Number(payload.v) || 1;
        const actorType = protocolVersion >= 2 && typeof payload.actor_type === 'string'
            ? payload.actor_type
            : 'member';
        const uniqueId = typeof payload.sender_unique_id === 'string' ? payload.sender_unique_id.trim().toUpperCase() : '';
        let entryKey = '';
        let displayName = '';
        let sourceAppName = '';

        if (actorType === 'member') {
            if (!/^U-[0-9A-F]{12}$/.test(uniqueId) || uniqueId === state.profile?.uniqueId) return;
            const member = knownTypingMember(room, uniqueId);
            // Version 2 events are emitted only by the server-side Relay
            // bridge. Prefer its canonical display name, but retain the local
            // member directory as a safe fallback while it is still loading.
            displayName = normalizeText(payload.display_name) || member?.display_name || '';
            if (!displayName) return;
            entryKey = 'member:' + uniqueId;
            if (protocolVersion < 2) {
                if (!member) return;
                sourceAppName = payload.source === 'external'
                    && typeof payload.source_app_name === 'string'
                    ? normalizeText(payload.source_app_name).slice(0, 48)
                    : '';
            }
        } else if (actorType === 'ai_user') {
            const actorId = typeof payload.actor_id === 'string' ? payload.actor_id.trim() : '';
            displayName = normalizeText(payload.display_name).slice(0, 40);
            if (!actorId || !displayName) return;
            entryKey = 'ai:' + actorId;
        } else if (actorType === 'connected_app') {
            const actorId = typeof payload.actor_id === 'string' ? payload.actor_id.trim() : '';
            displayName = normalizeText(payload.display_name).slice(0, 80);
            if (!actorId || !displayName) return;
            entryKey = 'app:' + actorId;
            sourceAppName = 'plugin';
        } else {
            return;
        }

        const key = conversationKey(room.id, channel?.id ?? null);
        const entries = state.typingByRoom.get(key) ?? new Map();
        if (!typing) {
            entries.delete(entryKey);
        } else {
            entries.set(entryKey, {
                displayName,
                // Only the server's opt-in v3 event includes a chat draft.
                preview: protocolVersion >= 3 && typeof payload.preview === 'string' ? payload.preview.slice(0, 240) : '',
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
        const shareInChat = false;
        const draft = typing && shouldShareConnectedAppDraft(room, channel)
            ? String(value ?? '').trim().slice(0, 240)
            : '';
        const payload = {
            // The bridge derives the actor identity from the signed-in session.
            // A raw sender ID must never be trusted from the browser.
            typing,
            shareInChat,
            ...(draft
                ? { preview: draft }
                : {})
        };
        try {
            if (typeof state.cloud?.publishChannelTyping === 'function') {
                await state.cloud.publishChannelTyping(room.remoteId, channelId, payload);
            } else {
                await state.cloud?.publishTyping(room.remoteId, {
                    ...payload,
                    sender_unique_id: state.profile?.uniqueId
                }, channelId);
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
        const label = room.kind === 'direct' ? room.name : (channel?.name ?? room.name);
        const input = element('textarea', { placeholder: 'Message ' + label, ariaLabel: 'Message ' + label });
        input.rows = 1;
        input.maxLength = 2000;
        input.value = state.draftsByRoom.get(key) ?? '';
        const mentions = installMentionPicker(form, input, room);
        const replyId = state.repliesByRoom.get(key);
        if (replyId) {
            const target = messagesFor(room.id, channelId).find((message) => message.id === replyId);
            const preview = element('div', { className: 'composer-reply', role: 'status' });
            preview.append(element('span', { text: target ? 'Replying to ' + target.authorDisplayName + ': ' + target.body.slice(0, 100) : 'Reply target unavailable. Cancel this reply to send normally.' }));
            preview.append(button('×', 'bare-icon', () => {
                state.repliesByRoom.delete(key);
                renderView({ room: { viewport: captureRoomViewport(room.id, channelId), scrollBehavior: 'preserve', focusComposer: true } });
            }, { ariaLabel: 'Cancel reply' }));
            form.append(preview);
        }
        input.addEventListener('input', () => {
            state.draftsByRoom.set(key, input.value);
            input.style.height = 'auto';
            input.style.height = Math.min(input.scrollHeight, 160) + 'px';
            queueTyping(room, channel, input.value);
            mentions.refresh();
        });
        input.addEventListener('keydown', (event) => {
            if (mentions.keydown(event)) return;
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); form.requestSubmit(); }
        });
        const send = button('Send', 'button primary', () => {});
        send.type = 'submit';
        form.addEventListener('submit', (event) => { event.preventDefault(); void sendMessage(room, channel, input, send); });
        const bottom = element('div', { className: 'composer-bottom' }, [element('small', { text: 'Enter to send · Shift Enter for a new line' }), send]);
        form.append(input, bottom);
        return form;
    }

    function mentionQuery(value, caret) {
        const before = String(value).slice(0, caret);
        const match = before.match(/(?:^|\s)@([^@\n]{0,40})$/u);
        return match ? { start: before.lastIndexOf('@'), end: caret, query: match[1].toLocaleLowerCase() } : null;
    }

    function mentionCandidates(aiUsers, members, query = '') {
        const matches = (row) => (row.name + ' ' + row.handle).toLocaleLowerCase().includes(query.toLocaleLowerCase());
        const ai = aiUsers.filter(row => row.enabled && row.handle).map(row => ({ name: row.display_name, handle: row.handle, kind: 'AI' }));
        const people = members.filter(row => row.account_kind === 'registered' && row.unique_id)
            .map(row => ({ name: row.display_name, handle: row.display_name, kind: 'Member', uniqueId: row.unique_id }));
        return [...ai.filter(matches), ...people.filter(matches)];
    }

    function installMentionPicker(form, input, room) {
        const list = element('div', { className: 'mention-picker', role: 'listbox', id: 'composer-mentions', ariaLabel: 'Mention a member', hidden: true });
        form.append(list);
        input.setAttribute('aria-controls', 'composer-mentions');
        input.setAttribute('aria-autocomplete', 'list');
        let choices = [], selected = 0, query = null, dismissed = false;
        const close = () => { list.hidden = true; input.removeAttribute('aria-activedescendant'); };
        const choose = (index) => {
            if (!query || !choices[index]) return;
            const inserted = '@' + choices[index].handle + ' ';
            const next = input.value.slice(0, query.start) + inserted + input.value.slice(query.end);
            if (next.length > input.maxLength) return;
            input.value = next;
            state.draftsByRoom.set(conversationKey(room.id, activeChannel(room)?.id ?? null), next);
            close(); dismissed = true;
            input.focus(); input.setSelectionRange(query.start + inserted.length, query.start + inserted.length);
            queueTyping(room, activeChannel(room), next);
        };
        const paint = () => {
            list.replaceChildren();
            choices.forEach((choice, index) => {
                const row = button(choice.name + ' · ' + choice.kind, 'mention-option', () => choose(index), {
                    role: 'option', id: 'mention-option-' + index, 'aria-selected': String(index === selected), tabindex: '-1'
                });
                row.addEventListener('mousedown', event => event.preventDefault());
                list.append(row);
            });
            list.hidden = !choices.length;
            if (choices.length) {
                input.setAttribute('aria-activedescendant', 'mention-option-' + selected);
                list.children[selected]?.scrollIntoView({ block: 'nearest' });
            } else input.removeAttribute('aria-activedescendant');
        };
        const refresh = () => {
            dismissed = false;
            query = mentionQuery(input.value, input.selectionStart);
            if (!query) { close(); return; }
            choices = mentionCandidates(state.aiUsersByRoom.get(room.id) ?? [],
                Array.from(state.memberDirectoryByRoom.get(room.id)?.values() ?? []), query.query);
            selected = 0; paint();
        };
        input.addEventListener('click', refresh);
        input.addEventListener('blur', () => { window.setTimeout(() => { if (!form.contains(document.activeElement)) close(); }, 0); });
        form.addEventListener('mention-roster-updated', () => { if (!dismissed && document.activeElement === input) refresh(); });
        return { refresh, keydown(event) {
            if (event.isComposing || list.hidden) return false;
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismissed = true; close(); return true; }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault(); selected = (selected + (event.key === 'ArrowDown' ? 1 : choices.length - 1)) % choices.length; paint(); return true;
            }
            if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') { event.preventDefault(); choose(selected); return true; }
            return false;
        } };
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
        const replyToMessageId = state.repliesByRoom.get(key) ?? null;
        try {
            stopTyping(room, channel);
            state.engine?.createMessage(window.createCloudUuid(), room.id, state.profile.uniqueId, state.profile.displayName, body, new Date().toISOString(), 'cloud');
            sendButton.disabled = true;
            const result = await state.cloud.sendMessage({ roomId: room.remoteId, channelId, body, replyToMessageId, clientMessageId: window.createCloudUuid() });
            if (result?.message) mergeMessages(room.id, [result.message], false, channelId);
            if (Array.isArray(result?.ai_replies)) mergeMessages(room.id, result.ai_replies, false, channelId);
            input.value = '';
            state.draftsByRoom.delete(key);
            if (state.repliesByRoom.get(key) === replyToMessageId) state.repliesByRoom.delete(key);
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

    function openEditMessage(message, messages = [message]) {
        const room = activeRoom();
        const channel = activeChannel(room);
        if (!room || channel?.archived || !isOwnMessage(message)
            || message.roomId !== room.id || message.channelId !== (channel?.id ?? null)) return;
        state.editingMessage = { roomId: message.roomId, channelId: message.channelId ?? null, messageId: message.id };
        state.editingMessage.messages = messages.map((item) => ({ ...item }));
        dom.editMessageDialog.querySelectorAll('.group-edit-field').forEach((field) => field.remove());
        dom.editMessageBody.value = message.body;
        let previous = dom.editMessageBody;
        for (const [index, item] of messages.slice(1).entries()) {
            const field = element('textarea', { className: 'group-edit-field', ariaLabel: 'Comment part ' + (index + 2), rows: 3, maxLength: 2000 });
            field.value = item.body;
            previous.after(field);
            previous = field;
        }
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
        if (dom.saveEditMessage.disabled) return;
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
        const fields = [dom.editMessageBody, ...dom.editMessageDialog.querySelectorAll('.group-edit-field')];
        const bodies = fields.map((field) => normalizeText(field.value));
        const originals = target.messages ?? [current];
        if (bodies.some((body) => !body)) {
            dom.editMessageError.textContent = 'A message cannot be empty.';
            return;
        }
        if (bodies.some((body) => body.length > 2000)) {
            dom.editMessageError.textContent = 'Messages can be at most 2,000 characters.';
            return;
        }
        if (bodies.every((body, index) => body === originals[index].body)) {
            closeEditMessage();
            return;
        }
        const viewport = captureRoomViewport(room.id, channelId);
        dom.saveEditMessage.disabled = true;
        try {
            // Keep each message ID so replies and reactions retain their targets.
            // Successful parts remain saved if a later request fails; retry skips them.
            for (const [index, original] of originals.entries()) {
                if (state.editingMessage !== target) return;
                const body = bodies[index];
                if (body === original.body) continue;
                const result = await state.cloud.editMessage({ roomId: room.remoteId, channelId, messageId: original.id, body });
                if (!result?.message) throw new Error('The edit was not confirmed.');
                mergeMessages(room.id, [result.message], false, channelId);
                original.body = body;
            }
            if (state.editingMessage !== target) return;
            closeEditMessage();
            renderView({ room: { viewport, scrollBehavior: 'preserve' } });
            setStatus('Message edited.');
        } catch (error) {
            if (state.editingMessage === target) dom.editMessageError.textContent = 'Could not finish saving. Any completed parts are saved; retry to save the remaining parts. ' + errorMessage(error);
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
        const next = snapshot ?? { userId: null, isAnonymous: false, email: null };
        await state.cloud?.unsubscribe().catch(() => {});
        stopHeartbeat();
        state.auth = { userId: next.userId ?? null, email: next.email ?? null };
        if (!state.auth.userId || next.isAnonymous) {
            leaveMaintenance();
            clearAppState();
            showAuth('sign-in', next.isAnonymous ? 'This browser session is no longer supported. Continue with Google.' : '');
            return;
        }
        try {
            const access = await state.cloud.request('maintenance_status');
            if (access.active && !access.can_access) { showMaintenance(access); return; }
            leaveMaintenance();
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
            // Show Plugin markers for every community, not only the
            // first room the member opens. This is deliberately background
            // work so the signed-in transition remains immediate.
            void loadAllRoomAppConnections();
            startHeartbeat();
            if (state.route === 'room' && activeRoom()) await loadRoom(activeRoom());
            setStatus('');
        } catch (error) {
            if (error?.payload?.code === 'RELAY_MAINTENANCE') { showMaintenance(error.payload.maintenance); return; }
            clearAppState();
            if (Number(error?.status) === 410) {
                showAuth('sign-in', 'This account is scheduled for deletion. Its messages are hidden now and the retained data will be permanently erased after the 30-day hold.');
                return;
            }
            showAuth('sign-in', 'Relay could not load your account. ' + errorMessage(error));
        }
    }

    function startHeartbeat() {
        stopHeartbeat();
        const ping = async () => {
            if (!await checkMaintenance()) return;
            await state.cloud?.heartbeat().catch(() => {});
            if (maintenanceBlocked) return;
            await refreshPresence(true);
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
        const currentHistory = state.cursorsByRoom.get(conversationKey(room.id, nextChannelId));
        if (state.route === 'room' && previous?.id === room.id
            && (previousChannel?.id ?? null) === nextChannelId && currentHistory
            && !currentHistory.initialError && !currentHistory.cancelled) {
            setMobileDrawer(false);
            return;
        }
        if (previous && (previous.id !== room.id || previousChannel?.id !== nextChannelId)) {
            stopTyping(previous, previousChannel);
            cancelRoomHistoryLoad(previous.id, previousChannel?.id ?? null);
        }
        state.route = 'room';
        state.listMode = room.kind === 'direct' ? 'directs' : 'communities';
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

    function roomHistoryPresentation(history, messageCount) {
        if (history?.initialError) return 'error';
        if (history?.initialLoading || (!history && !messageCount)) return 'loading';
        return 'ready';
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
        for (const map of [state.messagesByRoom, state.typingByRoom, state.draftsByRoom, state.repliesByRoom]) {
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
            else if (automatic) setStatus('');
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
        const pendingHistory = createRoomHistoryState(null, token);
        pendingHistory.initialLoading = true;
        state.cursorsByRoom.set(key, pendingHistory);
        setStatus('');
        renderAll({ room: { viewport: captureRoomViewport(room.id, channelId), scrollBehavior: 'preserve' } });
        if (room.kind === 'community') void loadAiUsers(room);
        try {
            const current = () => token === state.roomLoadToken && state.route === 'room'
                && state.activeRoomId === room.id && state.activeChannelId === channelId;
            let bufferedEvents = [];
            const metadata = Promise.all([
                state.cloud.listRoomMembers(room.remoteId).catch(() => null),
                room.kind === 'community'
                    ? state.cloud.listChannels(room.remoteId, { includeArchived: true }).catch(() => null)
                    : Promise.resolve(null)
            ]);
            const subscribe = channelId && typeof state.cloud.subscribeToChannel === 'function'
                ? state.cloud.subscribeToChannel.bind(state.cloud)
                : state.cloud.subscribeToRoom.bind(state.cloud);
            const subscriptionArgs = channelId && typeof state.cloud.subscribeToChannel === 'function'
                ? [room.remoteId, channelId]
                : [room.remoteId];
            const connected = subscribe(...subscriptionArgs, (event) => {
                if (!current()) return;
                bufferedEvents?.push({ message: event });
                const viewport = captureRoomViewport(room.id, channelId);
                const incoming = mapMessage(event, channelId);
                const wasKnown = Boolean(state.messagesByRoom.get(key)?.has(incoming.id));
                mergeMessages(room.id, [event], false, channelId);
                renderView({ room: { viewport, scrollBehavior: viewport?.nearBottom ? 'bottom' : 'preserve' } });
                if (event._relay_event_type === 'INSERT' && !wasKnown && incoming.authorUniqueId && incoming.authorUniqueId !== state.profile?.uniqueId) {
                    announce(incoming.authorDisplayName + ' sent a new message in ' + (channel ? channel.name : room.name) + '.');
                }
                if (event._relay_event_type === 'INSERT' && viewport?.nearBottom) scheduleChannelRead(room, channel);
            }, (event) => {
                if (!current()) return;
                receiveTyping(room, channel, event);
            }, (event) => {
                if (!current()) return;
                bufferedEvents?.push({ reaction: event });
                const viewport = captureRoomViewport(room.id, channelId);
                if (!applyReactionEvent(room.id, channelId, event)) return;
                renderView({ room: { viewport, scrollBehavior: 'preserve' } });
            }, () => {
                if (!current()) return;
                const currentRoom = state.rooms.find((candidate) => candidate.id === room.id);
                if (currentRoom?.kind === 'community') void refreshRoomChannels(currentRoom, { quiet: true });
            }).then(() => true, (error) => {
                if (current()) console.warn('Live updates are unavailable; saved history is still available.', error);
                return false;
            });
            const result = await state.cloud.listMessages(room.remoteId, null, channelId);
            if (!current()) return;
            const initialPage = Array.isArray(result?.messages) ? result.messages : [];
            const replayEvents = () => {
                for (const event of bufferedEvents ?? []) {
                    if (event.message) mergeMessages(room.id, [event.message], false, channelId);
                    else applyReactionEvent(room.id, channelId, event.reaction);
                }
            };
            mergeMessages(room.id, initialPage, false, channelId);
            replayEvents();
            const history = createRoomHistoryState(result?.next_cursor ?? null, token);
            history.loadedMessages = initialPage.length;
            state.cursorsByRoom.set(key, history);
            void state.store?.saveActiveRoom(room.id, channelId);
            renderAll({ room: { scrollBehavior: 'bottom' } });
            if (room.kind === 'community') void loadRoomAppConnections(room, true);
            scheduleChannelRead(room, channel, 0);
            if (history.next) queueRoomHistoryLoad(room, channel, token);
            // Close the fetch/subscribe gap without delaying the first paint.
            // Replay live edits/deletes/reactions after snapshots so stale HTTP
            // responses cannot overwrite events received while fetching.
            void connected.then(async (ready) => {
                if (!ready || !current()) return;
                const anchorIds = new Set(initialPage.map((message) => message.id));
                let before = null;
                const seen = new Set();
                do {
                    const page = await state.cloud.listMessages(room.remoteId, before, channelId);
                    if (!current()) return;
                    const viewport = captureRoomViewport(room.id, channelId);
                    const rows = page?.messages ?? [];
                    mergeMessages(room.id, rows, false, channelId);
                    replayEvents();
                    renderView({ room: { viewport, scrollBehavior: 'preserve' } });
                    if (!anchorIds.size || rows.some((message) => anchorIds.has(message.id))) break;
                    before = page?.next_cursor ?? null;
                    const cursorKey = JSON.stringify(before);
                    if (seen.has(cursorKey)) break;
                    seen.add(cursorKey);
                } while (before && current());
            }).catch((error) => {
                if (current()) console.warn('Conversation catch-up could not complete.', error);
            }).finally(() => { bufferedEvents = null; });

            const [membersResult, channelsResult] = await metadata;
            if (!current()) return;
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
            dom.view.querySelector('.relay-composer')?.dispatchEvent(new Event('mention-roster-updated'));
            renderSidebar();
            renderHeader();
        } catch (error) {
            if (!isCurrentRoomHistoryLoad(room, channel, token, pendingHistory)) return;
            pendingHistory.initialLoading = false;
            pendingHistory.initialError = true;
            setStatus('Room history could not be loaded. ' + errorMessage(error), true);
            renderAll();
        }
    }

    async function loadEarlierMessages(room, channel = activeChannel(room)) {
        const history = state.cursorsByRoom.get(conversationKey(room.id, channel?.id ?? null));
        if (!history?.next || history.loading || history.halted) return;
        if (history.autoTimer) window.clearTimeout(history.autoTimer);
        history.autoTimer = null;
        setStatus('');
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

    async function requestFriend(identifier) {
        const value = normalizeText(identifier);
        if (!value) { setStatus('Enter a person’s display name or Unique ID first.', true); return; }
        try {
            const result = await state.cloud.requestFriend(value);
            await loadFriends();
            renderAll();
            setStatus(result.status === 'accepted' ? 'You are now friends.' : 'Friend request sent.');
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
        dom.roomAssistantInput.checked = true;
        dom.roomAiUserInput.checked = true;
        updateRoomPasswordVisibility();
        if (!dom.roomDialog.open) dom.roomDialog.showModal();
        // Avoid opening a phone keyboard just by opening a room dialog.
        if (!window.matchMedia('(max-width: 760px)').matches) {
            window.setTimeout(() => (isCreate ? dom.roomNameInput : dom.joinRoomNameInput).focus(), 0);
        }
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
                    allowAuthorColors: true,
                    assistantEnabled: true,
                    aiUserEnabled: true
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

    // Relay Connect v2 belongs to a community, not a personal profile. The
    // browser stores only the display-safe installation status; pairing codes
    // and opaque app tokens never enter state or local storage.
    function roomAppInstallations(room = activeRoom()) {
        if (!room || room.kind !== 'community') return [];
        return state.roomAppConnectionsByRoom.get(room.id) ?? [];
    }

    function installationAllowsChannel(installation, channel) {
        if (!installation || installation.status !== 'active' || !channel?.id) return false;
        if (installation.access_mode === 'community') return true;
        return Array.isArray(installation.channel_ids) && installation.channel_ids.includes(channel.id);
    }

    function activeRoomAppInstallations(room = activeRoom(), channel = activeChannel(room)) {
        return roomAppInstallations(room).filter((installation) => installationAllowsChannel(installation, channel));
    }

    function shouldShareConnectedAppDraft(room, channel = activeChannel(room)) {
        return activeRoomAppInstallations(room, channel).some((installation) => (
            Array.isArray(installation.scopes) && installation.scopes.includes('live_drafts')
        ));
    }

    function connectedAppScopeCopy(installation) {
        if (installation.access_mode === 'community') return 'Entire server';
        const count = Math.max(0, Number(installation.channel_count) || 0);
        return count === 1 ? '1 selected channel' : count + ' selected channels';
    }

    function connectedAppDurationCopy(installation) {
        if (installation.status === 'pending') {
            const expiresAt = installation.pairing_expires_at;
            return expiresAt && new Date(expiresAt).getTime() > Date.now()
                ? 'Pairing code expires ' + formatDate(expiresAt)
                : 'Pairing code expired';
        }
        if (installation.status === 'revoked') return 'Disconnected';
        const started = new Date(installation.activated_at ?? installation.created_at ?? 0).getTime();
        if (!Number.isFinite(started) || started <= 0) return 'Connected';
        const seconds = Math.max(0, Math.floor((Date.now() - started) / 1000));
        if (seconds < 60) return 'Connected just now';
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return 'Connected for ' + minutes + ' min';
        const hours = Math.floor(minutes / 60);
        if (hours < 48) return 'Connected for ' + hours + ' hr';
        return 'Connected for ' + Math.floor(hours / 24) + ' days';
    }

    function connectedAppPermissionLabel(scope) {
        return {
            status: 'status',
            context: 'context',
            history: 'history',
            messages: 'messages',
            members: 'members',
            typing: 'typing',
            live_drafts: 'live drafts'
        }[scope] ?? String(scope ?? 'access');
    }

    function renderRoomAppConnections(room = activeRoom()) {
        if (!dom.connectedAppList || !room || room.kind !== 'community') return;
        const installations = roomAppInstallations(room);
        const canManage = Boolean(roomCapabilities(room).can_edit_room);
        dom.connectedAppList.replaceChildren();

        if (!installations.length) {
            dom.connectedAppList.append(element('p', {
                className: 'field-help',
                text: canManage
                    ? 'No Plugins are installed in this server.'
                    : 'No Plugins are active in this server.'
            }));
            return;
        }

        for (const installation of installations) {
            const installationId = typeof installation.installation_id === 'string' ? installation.installation_id : '';
            const row = element('article', { className: 'connected-app-row' });
            const copy = element('div', { className: 'person-row-copy' });
            copy.append(
                element('strong', { text: installation.app_name ?? 'Plugin' }),
                element('small', { text: connectedAppScopeCopy(installation) + ' · ' + connectedAppDurationCopy(installation) })
            );
            const chips = element('div');
            for (const scope of Array.isArray(installation.scopes) ? installation.scopes : []) {
                chips.append(element('span', { className: 'connected-app-chip', text: connectedAppPermissionLabel(scope) }));
            }
            copy.append(chips);
            row.append(copy);
            if (canManage && installation.status !== 'revoked' && installationId) {
                row.append(button('Disconnect', 'small-button danger', () => void revokeRoomAppInstallation(room, installation)));
            }
            dom.connectedAppList.append(row);
        }
    }

    async function loadRoomAppConnections(room = activeRoom(), quiet = false) {
        if (!room || room.kind !== 'community' || typeof state.cloud?.listRelayConnectInstallations !== 'function') return;
        const token = ++state.roomAppConnectionLoadToken;
        try {
            const result = await state.cloud.listRelayConnectInstallations(room.remoteId);
            if (token !== state.roomAppConnectionLoadToken || state.auth.userId == null) return;
            state.roomAppConnectionsByRoom.set(room.id, Array.isArray(result?.installations) ? result.installations : []);
            if (activeRoom()?.id === room.id) {
                renderRoomAppConnections(room);
                renderSidebar();
                renderHeader();
            }
        } catch (error) {
            if (!quiet && dom.settingsError) dom.settingsError.textContent = errorMessage(error);
        }
    }

    async function loadAllRoomAppConnections() {
        const communities = state.rooms.filter((room) => room.kind === 'community' && !room.archived);
        for (const room of communities) {
            if (!state.auth.userId) return;
            await loadRoomAppConnections(room, true);
        }
    }

    function connectedAppScopesFromForm() {
        // AI reply provenance travels with message records; it is not a
        // separate hidden permission that could silently widen access.
        const wantsMessages = dom.connectedAppMessages.checked;
        const scopes = ['status', 'context'];
        if (wantsMessages) scopes.push('history', 'messages');
        if (dom.connectedAppMembers.checked) scopes.push('members');
        if (dom.connectedAppTyping.checked || dom.connectedAppDrafts.checked) scopes.push('typing');
        if (dom.connectedAppDrafts.checked) scopes.push('live_drafts');
        return scopes;
    }

    function resetConnectedAppForm() {
        // Draft text is unusually sensitive, so every installation starts from
        // a fresh least-privilege form. A previous app's consent must never
        // silently carry into a new pairing.
        dom.connectedAppName.value = '';
        dom.connectedAppScope.value = 'community';
        dom.connectedAppMessages.checked = true;
        dom.connectedAppMembers.checked = true;
        dom.connectedAppTyping.checked = true;
        dom.connectedAppDrafts.checked = false;
        dom.connectedAppAiReplies.checked = false;
    }

    async function createRoomAppPairing() {
        const room = activeRoom();
        const channel = activeChannel(room);
        if (!room || room.kind !== 'community' || !roomCapabilities(room).can_edit_room) return;
        const appName = normalizeText(dom.connectedAppName.value);
        if (!appName) { dom.settingsError.textContent = 'Give the Plugin a name first.'; return; }
        const accessMode = dom.connectedAppScope.value === 'community' ? 'community' : 'channels';
        if (accessMode === 'channels' && !channel?.id) {
            dom.settingsError.textContent = 'Open a text channel before connecting an app to it.';
            return;
        }
        dom.settingsError.textContent = '';
        dom.connectedAppCreate.disabled = true;
        try {
            const result = await state.cloud.createRelayConnectInstallation({
                roomId: room.remoteId,
                appName,
                accessMode,
                channelIds: accessMode === 'channels' ? [channel.id] : [],
                scopes: connectedAppScopesFromForm()
            });
            const pairingCode = typeof result?.pairing_code === 'string' ? result.pairing_code : '';
            if (!pairingCode) throw new Error('Relay could not create a pairing code.');
            dom.appPairingCode.value = pairingCode;
            dom.appPairingError.textContent = '';
            if (!dom.appPairingDialog.open) dom.appPairingDialog.showModal();
            resetConnectedAppForm();
            await loadRoomAppConnections(room, true);
            setStatus('One-time Plugin pairing code created.');
        } catch (error) {
            dom.settingsError.textContent = errorMessage(error);
        } finally {
            dom.connectedAppCreate.disabled = false;
        }
    }

    async function revokeRoomAppInstallation(room, installation) {
        const installationId = typeof installation?.installation_id === 'string' ? installation.installation_id : '';
        const name = installation?.app_name ?? 'this Plugin';
        if (!installationId || !window.confirm('Disconnect ' + name + '? It will lose access immediately.')) return;
        try {
            await state.cloud.revokeRelayConnectInstallation(installationId);
            await loadRoomAppConnections(room, true);
            setStatus('Plugin disconnected.');
        } catch (error) {
            dom.settingsError.textContent = errorMessage(error);
        }
    }

    function openProfileDialog() {
        const profile = state.profile;
        if (!profile) return;
        dom.profileForm.querySelector('#profile-links-editor')?.remove();
        const linksEditor = element('section',{id:'profile-links-editor',className:'profile-links'});
        linksEditor.append(element('h3',{text:'Links'}),element('p',{className:'field-help',text:'Add up to three public HTTPS links. Do not paste private URLs, tokens, or passwords.'}));
        for(let index=0;index<3;index++) {
            const input=element('input',{type:'url',id:'profile-social-link-'+index,ariaLabel:'Public profile link '+(index+1),placeholder:'https://github.com/your-name',value:profile.socialLinks[index] || '',maxLength:500});
            input.addEventListener('blur',()=>scheduleProfileSave(true));
            linksEditor.append(input);
        }
        dom.profileForm.querySelector('.modal-actions').before(linksEditor);
        setMobileDrawer(false);
        refreshProfileAvatar(dom.profileDialogAvatar, profile);
        dom.profileForm.querySelector('.image-upload-controls')?.remove();
        dom.profileForm.querySelector('.profile-dialog-identity').after(imageControls({ kind: 'profile' }, () => {
            refreshProfileAvatar(dom.profileDialogAvatar, state.profile);
            renderAll();
        }));
        dom.profileDialogCurrentName.textContent = profile.displayName;
        dom.profileDialogCurrentId.textContent = profile.uniqueId;
        dom.profileDisplayName.value = profile.displayName;
        dom.profileDescription.value = profile.profileDescription;
        dom.profileColor.value = profile.messageColor;
        byId('profile-nonfriend-dms').checked = profile.allowNonfriendDms === true;
        dom.profileError.textContent = '';
        dom.platformAdminPanel.hidden = !state.isSiteAdmin;
        dom.platformAdminAssign.hidden = state.siteRole !== 'owner';
        dom.platformAdminList.replaceChildren();
        dom.profileForm.querySelector('#platform-directory-panel')?.remove();
        let platformPanelAnchor = dom.platformAdminPanel;
        if (state.isSiteAdmin) {
            const directory = renderPlatformDirectoryPanel();
            platformPanelAnchor.after(directory);
            platformPanelAnchor = directory;
        }
        dom.profileForm.querySelector('#platform-maintenance-panel')?.remove();
        if (state.isSiteAdmin) platformPanelAnchor.after(renderMaintenancePanel());
        updateAccountDeletionControl();
        dom.profileForm.querySelector('#legacy-non-google-purge-panel')?.remove();
        if (state.siteRole === 'owner') dom.profileForm.append(renderLegacyNonGooglePurgePanel());
        if (!dom.profileDialog.open) dom.profileDialog.showModal();
        if (state.isSiteAdmin) void loadPlatformAdmins();
    }

    async function openPublicProfile(uniqueId) {
        const normalizedId = normalizeText(uniqueId).toUpperCase();
        if (!normalizedId) return;
        dom.profileViewDialog.dataset.profileId = normalizedId;
        dom.profileViewError.textContent = '';
        dom.profileViewContent.replaceChildren(loadingPlaceholder('Loading profile'));
        if (!dom.profileViewDialog.open) dom.profileViewDialog.showModal();
        try {
            const result = await state.cloud.getProfile(normalizedId);
            if (!dom.profileViewDialog.open || dom.profileViewDialog.dataset.profileId !== normalizedId) return;
            const profile = result.profile ?? result;
            memberStatuses.set(normalizedId, profile.presence || 'offline');
            dom.profileViewDialog.classList.add('member-profile-card');
            const banner = element('div', { className: 'member-profile-banner', ariaHidden: 'true' });
            const identity = element('div', { className: 'profile-view-identity' });
            identity.append(attachImage(element('span', { className: 'profile-avatar large', text: initials(profile.display_name) }), { kind: 'profile', uniqueId: profile.unique_id }));
            const copy = element('div');
            copy.append(element('strong', { text: profile.display_name ?? 'Relay member' }), element('small', { text: profile.unique_id ?? normalizedId }));
            identity.append(copy);
            copy.append(element('small', { text: ({online:'Online',busy:'Busy',dnd:'Do not disturb',offline:'Offline'})[profile.presence] || 'Offline' }));
            const self = normalizedId === state.profile?.uniqueId;
            const actions = element('div', { className: 'member-profile-actions' });
            if (self) {
                actions.append(button('Edit profile','button secondary',()=>{ dom.profileViewDialog.close(); openProfileDialog(); }));
            } else {
                actions.append(button('Message','button primary',()=>{ dom.profileViewDialog.close(); void startDirect({unique_id:normalizedId}); }));
                const friendship = state.friends.find(friend=>friend.unique_id===normalizedId);
                if (!friendship) actions.append(button('Add friend','button secondary',()=>void requestFriend(normalizedId)));
                else actions.append(element('span',{className:'field-help',text:friendship.status==='accepted'?'Friends':'Friend request pending'}));
            }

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
            const about = element('section', { className: 'member-profile-panel', role:'tabpanel', id:'member-about' });
            const description = String(profile.profile_description ?? '').trim();
            if (description) {
                about.append(element('section', { className: 'profile-about-copy' }, [
                    element('span', { className: 'section-kicker', text: 'ABOUT ME' }),
                    element('p', { text: description })
                ]));
            }
            const links = element('section', { className:'profile-links' });
            links.append(element('h3',{text:'Links'}));
            const linkList = element('div', { className: 'content-list profile-links-list' });
            for(const link of profile.social_links || []) {
                let url; try { url=new URL(link); } catch { continue; }
                if(url.protocol!=='https:' || url.username || url.password) continue;
                const row = element('a',{className:'content-row profile-link-row',href:url.href,target:'_blank',rel:'noopener noreferrer',title:url.href});
                row.append(
                    element('span',{className:'content-row-avatar profile-link-icon',text:'↗','aria-hidden':'true'}),
                    element('span',{className:'content-row-copy'},[
                        element('strong',{text:url.hostname}),
                        element('small',{text:url.href})
                    ])
                );
                linkList.append(row);
            }
            if(!linkList.childElementCount) linkList.append(element('p',{className:'field-help',text:'No links added.'}));
            links.append(linkList);
            if (!description) about.append(element('p',{className:'field-help profile-about-empty',text:'No profile description added.'}));
            about.append(facts, aliasSection, links);
            const friends = element('section',{className:'member-profile-panel',role:'tabpanel',id:'member-mutual-friends',hidden:true});
            const servers = element('section',{className:'member-profile-panel',role:'tabpanel',id:'member-mutual-servers',hidden:true});
            for(const friend of profile.mutual_friends || []) friends.append(button(friend.display_name,'profile-connection',()=>void openPublicProfile(friend.unique_id)));
            for(const server of profile.mutual_servers || []) servers.append(button(server.name,'profile-connection',()=>{
                const room=state.rooms.find(room=>room.remoteId===server.id);
                if(room){ dom.profileViewDialog.close(); void selectRoom(room.id); }
            }));
            if(!friends.childElementCount) friends.append(element('p',{className:'field-help',text:'No mutual friends.'}));
            if(!servers.childElementCount) servers.append(element('p',{className:'field-help',text:'No shared Servers.'}));
            const tabs = element('div',{className:'member-profile-tabs',role:'tablist',ariaLabel:'Profile information'});
            const panels=[about,friends,servers];
            for(const [index,label] of ['About me','Mutual friends','Mutual Servers'].entries()) {
                const tab=button(label,'profile-tab',()=>{
                    panels.forEach((panel,i)=>{panel.hidden=i!==index;});
                    Array.from(tabs.children).forEach((control,i)=>{control.setAttribute('aria-selected',String(i===index));control.tabIndex=i===index?0:-1;});
                },{role:'tab','aria-selected':String(index===0),'aria-controls':panels[index].id,tabIndex:index===0?0:-1});
                tab.addEventListener('keydown',event=>{
                    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
                    event.preventDefault();
                    const next=event.key==='Home'?0:event.key==='End'?2:(index+(event.key==='ArrowRight'?1:2))%3;
                    tabs.children[next].click();tabs.children[next].focus();
                });
                tabs.append(tab);
            }
            dom.profileViewContent.replaceChildren(banner, identity, actions, tabs, ...panels);
        } catch (error) {
            dom.profileViewError.textContent = errorMessage(error);
        }
    }

    function guideCard(title, copy) {
        return element('article', { className: 'guide-card' }, [element('strong', { text: title }), element('p', { text: copy })]);
    }

    function roomGuideSummary(room, channel = activeChannel(room)) {
        const messages = messagesFor(room.id, channel?.id ?? null);
        const scopeName = room.kind === 'direct' ? 'this conversation' : (channel?.name ?? room.name);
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
            dom.guideContent.append(guideCard('Server controls', 'Open People to view server members. Every member can inspect settings; hosts and moderators control changes, channels, and safety actions.'));
            dom.guideContent.append(guideCard('Private channel snapshot', roomGuideSummary(room)));
            dom.guideContent.append(guideCard('How this works', 'This no-cost Relay Guide snapshot is computed in your browser from the selected channel messages you can already see. It does not send the transcript to a third-party AI service.'));
        } else if (state.route === 'friends') {
            dom.guideContent.append(guideCard('Connect safely', 'Add a friend with their short Unique ID. They decide whether to accept, and either person can remove the connection at any time.'));
        } else if (state.route === 'discover') {
            dom.guideContent.append(guideCard('Join Servers', 'Search public servers on Join. For a private server, choose Join private server and enter its exact name and password. Create server is on the same page.'));
        } else {
            dom.guideContent.append(
                guideCard('Start a conversation', 'Use Friends for direct messages and Join to find or create servers. On a phone, Home opens your navigation and conversation lists.'),
                guideCard('Need a shortcut?', 'Choose Search below Home, or press Ctrl K, to jump between servers, channels, direct messages, friends, and pages.')
            );
        }
        if (!dom.guideDialog.open) dom.guideDialog.showModal();
    }

    function prepareProfileDialog() {
        // Account identity is now consistently shown on public profiles rather
        // than hidden behind three confusing switches. Keep the legacy inputs
        // in the DOM for older cached markup, but remove them from this UI.
        for (const input of [dom.profileShowCreated, dom.profileShowAliases, dom.profileVisibility]) {
            input?.closest('label')?.setAttribute('hidden', '');
        }
        byId('save-profile-dialog')?.setAttribute('hidden', '');
        ensureAccountDeletionControls();
    }

    function ensureAccountDeletionControls() {
        if (byId('profile-account-deletion')) return;
        const section = element('section', {
            id: 'profile-account-deletion',
            className: 'profile-danger-zone'
        });
        const title = element('p', { className: 'section-kicker', text: 'ACCOUNT DELETION' });
        const copy = element('p', {
            id: 'profile-account-deletion-copy',
            className: 'field-help',
            text: 'Deleting your account immediately removes your Relay access and hides your messages. The retained data is permanently erased after 30 days.'
        });
        const control = button('Delete account', 'button danger', () => openAccountDeletionDialog(), {
            id: 'profile-delete-account'
        });
        section.append(title, copy, control);
        dom.profileForm.append(section);
    }

    function updateAccountDeletionControl() {
        ensureAccountDeletionControls();
        const control = byId('profile-delete-account');
        const copy = byId('profile-account-deletion-copy');
        const isOwner = state.siteRole === 'owner';
        if (control) {
            control.disabled = isOwner;
            control.title = isOwner
                ? 'The Relay site owner cannot delete this account while ownership transfer is disabled.'
                : '';
        }
        if (copy) {
            copy.textContent = isOwner
                ? 'The Relay site owner cannot delete this account while platform ownership transfer is disabled.'
                : 'Deleting your account immediately removes your Relay access and hides your messages. The retained data is permanently erased after 30 days.';
        }
    }

    function ensureAccountDeletionDialog() {
        let dialog = byId('delete-account-dialog');
        if (dialog) return dialog;

        dialog = element('dialog', {
            id: 'delete-account-dialog',
            className: 'relay-modal',
            'aria-labelledby': 'delete-account-dialog-title'
        });
        const form = element('form', { method: 'dialog', novalidate: '' });
        const heading = element('div', { className: 'modal-heading' });
        const headingCopy = element('div');
        headingCopy.append(
            element('p', { className: 'section-kicker', text: 'PERMANENT ACCOUNT DELETION' }),
            element('h2', { id: 'delete-account-dialog-title', text: 'Delete your Relay account?' })
        );
        heading.append(
            headingCopy,
            button('×', 'bare-icon', () => dialog.close(), { ariaLabel: 'Close' })
        );

        const consequences = element('div', { className: 'delete-account-consequences' });
        consequences.append(
            element('p', { text: 'This cannot be canceled in Relay.' }),
            element('ul', {}, [
                element('li', { text: 'Your access ends immediately and your messages disappear from Relay.' }),
                element('li', { text: 'The retained account data is permanently erased after 30 days.' }),
                element('li', { text: 'You can use Google again to create a fresh account. Old messages, friends, server memberships, and permissions will not be restored.' }),
                element('li', { text: 'A server with only you as host closes automatically.' }),
                element('li', { text: 'Servers with other members must be transferred or closed first.' })
            ])
        );
        const error = element('p', { id: 'delete-account-error', className: 'form-error', role: 'alert' });
        const blockers = element('ul', { id: 'delete-account-blockers', className: 'delete-account-blockers', hidden: true });
        const actions = element('div', { className: 'modal-actions' });
        actions.append(
            button('Keep account', 'button secondary', () => dialog.close()),
            button('Delete account', 'button danger', () => void submitAccountDeletion(), { id: 'confirm-account-deletion' })
        );
        form.append(heading, consequences, error, blockers, actions);
        dialog.append(form);
        document.body.append(dialog);
        return dialog;
    }

    function openAccountDeletionDialog() {
        if (state.siteRole === 'owner') {
            dom.profileError.textContent = 'The Relay site owner cannot delete this account while platform ownership transfer is disabled.';
            return;
        }
        const dialog = ensureAccountDeletionDialog();
        const error = byId('delete-account-error');
        const blockers = byId('delete-account-blockers');
        error.textContent = '';
        blockers.replaceChildren();
        blockers.hidden = true;
        if (!dialog.open) dialog.showModal();
    }

    function renderAccountDeletionBlockers(items) {
        const blockers = byId('delete-account-blockers');
        blockers.replaceChildren();
        const rooms = Array.isArray(items) ? items : [];
        for (const room of rooms) {
            const name = normalizeText(room?.name) || 'Unnamed server';
            const count = Math.max(0, Number(room?.member_count) || 0);
            blockers.append(element('li', {
                text: name + ' — ' + count + ' other member' + (count === 1 ? '' : 's')
            }));
        }
        blockers.hidden = rooms.length === 0;
    }

    async function submitAccountDeletion() {
        const confirm = byId('confirm-account-deletion');
        const error = byId('delete-account-error');
        if (!confirm || !error) return;
        confirm.disabled = true;
        error.textContent = '';
        renderAccountDeletionBlockers([]);
        try {
            const result = await state.cloud.beginAccountDeletion();
            if (result?.started !== true) {
                if (result?.reason === 'hosted_communities') {
                    error.textContent = 'Transfer host or close these servers before deleting your account.';
                    renderAccountDeletionBlockers(result.blocking_rooms);
                    return;
                }
                throw new Error('Account deletion could not be scheduled.');
            }

            const purgeAfter = result.purge_after ? formatDate(result.purge_after) : '30 days from now';
            const dialog = byId('delete-account-dialog');
            if (dialog?.open) dialog.close();
            if (dom.profileDialog.open) dom.profileDialog.close();
            if (state.profileSaveTimer) window.clearTimeout(state.profileSaveTimer);
            state.profileSaveTimer = null;
            state.profileSaveQueued = false;

            const completion = 'Your old account is deleted and its messages are hidden. Retained data will be permanently erased after ' + purgeAfter + '. You can continue with Google to create a fresh account; old data will not return.';
            try {
                await state.cloud.signOut();
            } catch {
                // The server has already retired the account. Clear the local
                // Relay surface even if a refresh-token revocation raced this
                // browser’s sign-out request.
                clearAppState();
                showAuth('sign-in', completion);
                return;
            }
            setAuthAlert(completion);
        } catch (requestError) {
            error.textContent = errorMessage(requestError);
            if (requestError?.payload?.blocking_rooms) {
                renderAccountDeletionBlockers(requestError.payload.blocking_rooms);
            }
        } finally {
            confirm.disabled = false;
        }
    }

    function scheduleProfileSave(immediate = false) {
        if (!dom.profileDialog.open) return;
        if (state.profileSaveTimer) window.clearTimeout(state.profileSaveTimer);
        state.profileSaveTimer = null;
        if (immediate) {
            void saveProfile();
            return;
        }
        state.profileSaveTimer = window.setTimeout(() => {
            state.profileSaveTimer = null;
            void saveProfile();
        }, 550);
    }

    async function saveProfile() {
        if (state.profileSaveInFlight) {
            state.profileSaveQueued = true;
            return;
        }
        const displayName = normalizeText(dom.profileDisplayName.value);
        if (!displayName) { dom.profileError.textContent = 'Choose a display name.'; return; }
        const messageColorKey = dom.profileColor.value;
        const allowNonfriendDms = byId('profile-nonfriend-dms').checked;
        const profileDescription = dom.profileDescription.value;
        const socialLinks = [0,1,2].map(index=>byId('profile-social-link-'+index)?.value.trim() || '').filter(Boolean);
        if (state.profile && displayName === state.profile.displayName && messageColorKey === state.profile.messageColor && allowNonfriendDms === state.profile.allowNonfriendDms && profileDescription === state.profile.profileDescription && JSON.stringify(socialLinks)===JSON.stringify(state.profile.socialLinks)) {
            dom.profileError.textContent = 'Saved.';
            return;
        }
        state.profileSaveInFlight = true;
        dom.profileError.textContent = 'Saving…';
        try {
            const result = await state.cloud.updateProfile({
                displayName,
                messageColorKey,
                allowNonfriendDms,
                profileDescription,
                socialLinks
            });
            state.profile = mapProfile(result.profile ?? result);
            await state.store.saveProfile(state.profile);
            renderAll();
            refreshProfileAvatar(dom.profileDialogAvatar, state.profile);
            dom.profileDialogCurrentName.textContent = state.profile.displayName;
            dom.profileDialogCurrentId.textContent = state.profile.uniqueId;
            dom.profileError.textContent = 'Saved.';
        } catch (error) {
            dom.profileError.textContent = errorMessage(error);
        } finally {
            state.profileSaveInFlight = false;
            if (state.profileSaveQueued) {
                state.profileSaveQueued = false;
                scheduleProfileSave(true);
            }
        }
    }

    function renderPlatformDirectoryPanel() {
        const panel = element('section', { id: 'platform-directory-panel', className: 'app-connection-panel platform-directory-panel' });
        const error = element('p', { className: 'form-error', role: 'status' });
        const reason = element('input', { ariaLabel: 'Moderation reason', placeholder: 'Reason for a suspension, ban, or closure (optional)', maxLength: 240 });
        const usersTab = button('Users', 'small-button primary', () => setView('users'), { ariaPressed: 'true' });
        const serversTab = button('Servers', 'small-button', () => setView('servers'), { ariaPressed: 'false' });
        const tabs = element('div', { className: 'platform-directory-tabs', role: 'group', ariaLabel: 'Platform directory' }, [usersTab, serversTab]);
        const usersView = element('section', { className: 'platform-directory-view' });
        const serversView = element('section', { className: 'platform-directory-view', hidden: true });
        const userQuery = element('input', { type: 'search', ariaLabel: 'Search all Relay users', placeholder: 'Search by display name or Unique ID', maxLength: 80 });
        const userSearch = button('Search', 'small-button', () => { usersPage = 0; void loadUsers(); });
        const userList = element('div', { className: 'content-list platform-directory-list' });
        const userPager = element('div', { className: 'platform-directory-pagination' });
        const serverQuery = element('input', { type: 'search', ariaLabel: 'Search all Relay servers', placeholder: 'Search server name', maxLength: 80 });
        const serverSearch = button('Search', 'small-button', () => { serversPage = 0; void loadServers(); });
        const includeClosed = element('input', { type: 'checkbox', ariaLabel: 'Include closed servers' });
        const includeClosedLabel = element('label', { className: 'switch-row compact-switch' }, [includeClosed, element('span', { text: 'Show closed servers' })]);
        const serverList = element('div', { className: 'content-list platform-directory-list' });
        const serverPager = element('div', { className: 'platform-directory-pagination' });
        let view = 'users';
        let usersPage = 0;
        let serversPage = 0;
        let usersBusy = false;
        let serversBusy = false;

        const onSearchKey = (event, reload) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            reload();
        };
        userQuery.addEventListener('keydown', event => onSearchKey(event, () => { usersPage = 0; void loadUsers(); }));
        serverQuery.addEventListener('keydown', event => onSearchKey(event, () => { serversPage = 0; void loadServers(); }));
        includeClosed.addEventListener('change', () => { serversPage = 0; void loadServers(); });

        const accountStatusLabel = account => ({
            active: 'Active',
            suspended: 'Suspended',
            deletion_pending: 'Deletion pending',
            retired: 'Retired',
        })[account.account_status] ?? 'Unavailable';
        const renderPager = (target, result, page, setPage, reload) => {
            target.replaceChildren();
            const pagination = result?.pagination ?? {};
            const total = Math.max(0, Number(pagination.total) || 0);
            const count = Array.isArray(result?.users) ? result.users.length : (result?.servers?.length ?? 0);
            target.append(
                button('Previous', 'small-button', () => { setPage(page - 1); reload(); }, { disabled: page <= 0 }),
                element('span', { className: 'field-help', text: total ? (page * 25 + 1) + '–' + (page * 25 + count) + ' of ' + total : 'No matches' }),
                button('Next', 'small-button', () => { setPage(page + 1); reload(); }, { disabled: !pagination.has_next })
            );
        };
        const moderate = async (operation, account) => {
            if (!account?.unique_id || usersBusy) return;
            const message = operation === 'ban_email'
                ? 'Permanently ban ' + account.display_name + ' and their current email from Relay? This cannot be undone by Unsuspend.'
                : operation === 'unsuspend'
                    ? 'Restore ' + account.display_name + ' to Relay?'
                    : 'Suspend ' + account.display_name + ' indefinitely until an administrator reviews the account?';
            if (!window.confirm(message)) return;
            usersBusy = true;
            try {
                await state.cloud.request('platform_safety', { operation, identifier: account.unique_id, reason: reason.value });
                error.textContent = operation === 'ban_email' ? 'Account suspended and current email banned.' : 'Account updated.';
                await loadUsers(true);
            } catch (requestError) { error.textContent = errorMessage(requestError); }
            finally { usersBusy = false; }
        };
        const closeServer = async server => {
            if (!server?.id || serversBusy || server.status === 'closed') return;
            if (!window.confirm('Close ' + server.name + ' for every member? The room remains retained for safety and review.')) return;
            serversBusy = true;
            try {
                await state.cloud.closeRoomAsPlatformAdmin({ roomId: server.id, reason: normalizeText(reason.value) || null });
                error.textContent = 'Server closed.';
                const localRoom = state.rooms.find(room => room.remoteId === server.id);
                if (localRoom) {
                    state.rooms = state.rooms.filter(room => room.id !== localRoom.id);
                    await state.store.removeRoom(localRoom.id);
                    if (activeRoom()?.id === localRoom.id) {
                        stopTyping(localRoom, activeChannel(localRoom));
                        clearRoomConversationState(localRoom.id);
                        state.activeRoomId = null;
                        state.activeChannelId = null;
                        await selectRoute('home');
                    } else renderAll();
                }
                await loadServers(true);
            } catch (requestError) { error.textContent = errorMessage(requestError); }
            finally { serversBusy = false; }
        };
        const renderUsers = result => {
            userList.replaceChildren();
            const accounts = result?.users ?? [];
            if (!accounts.length) userList.append(element('p', { className: 'field-help', text: 'No Relay accounts match this search.' }));
            for (const account of accounts) {
                const row = element('article', { className: 'content-row platform-directory-row' });
                const details = [account.unique_id, accountStatusLabel(account)];
                if (account.site_role) details.push(account.site_role === 'owner' ? 'Site owner' : 'Admin');
                if (account.suspension_reason) details.push(account.suspension_reason);
                row.append(element('div', { className: 'content-row-copy' }, [
                    element('strong', { text: account.display_name }),
                    element('small', { text: details.join(' · ') }),
                ]));
                const actions = element('div', { className: 'content-row-actions' });
                const protectedAccount = account.is_self || account.site_role === 'owner' || account.account_status === 'deletion_pending' || account.account_status === 'retired';
                if (protectedAccount) actions.append(element('small', { className: 'field-help', text: account.is_self || account.site_role === 'owner' ? 'Protected' : accountStatusLabel(account) }));
                else {
                    actions.append(button(account.account_status === 'suspended' ? 'Unsuspend' : 'Suspend', account.account_status === 'suspended' ? 'small-button' : 'small-button danger', () => void moderate(account.account_status === 'suspended' ? 'unsuspend' : 'suspend', account)));
                    actions.append(button('Ban email', 'small-button danger', () => void moderate('ban_email', account)));
                }
                row.append(actions);
                userList.append(row);
            }
        };
        const renderServers = result => {
            serverList.replaceChildren();
            const servers = result?.servers ?? [];
            if (!servers.length) serverList.append(element('p', { className: 'field-help', text: 'No community servers match this search.' }));
            for (const server of servers) {
                const visibility = server.access_mode === 'private' ? 'Private server' : 'Public server';
                const memberLabel = Math.max(0, Number(server.member_count) || 0) + ' member' + (Number(server.member_count) === 1 ? '' : 's');
                const details = [visibility, memberLabel, 'Host: ' + server.host_display_name];
                if (server.status === 'closed') details.push('Closed');
                if (server.closed_reason) details.push(server.closed_reason);
                const row = element('article', { className: 'content-row platform-directory-row' });
                row.append(element('div', { className: 'content-row-copy' }, [
                    element('strong', { text: server.name }),
                    element('small', { text: details.join(' · ') }),
                ]));
                const actions = element('div', { className: 'content-row-actions' });
                if (server.status === 'active') actions.append(button('Close server', 'small-button danger', () => void closeServer(server)));
                else actions.append(element('small', { className: 'field-help', text: 'Closed' }));
                row.append(actions);
                serverList.append(row);
            }
        };
        const loadUsers = async (force = false) => {
            if (usersBusy && !force) return;
            usersBusy = true;
            userList.replaceChildren(loadingPlaceholder('Loading accounts'));
            try {
                const result = await state.cloud.listPlatformUsers({ query: userQuery.value, page: usersPage });
                if (!panel.isConnected) return;
                renderUsers(result);
                renderPager(userPager, result, usersPage, value => { usersPage = value; }, () => void loadUsers());
            } catch (requestError) { if (panel.isConnected) { userList.replaceChildren(); error.textContent = errorMessage(requestError); } }
            finally { usersBusy = false; }
        };
        const loadServers = async (force = false) => {
            if (serversBusy && !force) return;
            serversBusy = true;
            serverList.replaceChildren(loadingPlaceholder('Loading servers'));
            try {
                const result = await state.cloud.listPlatformRooms({ query: serverQuery.value, page: serversPage, includeClosed: includeClosed.checked });
                if (!panel.isConnected) return;
                renderServers(result);
                renderPager(serverPager, result, serversPage, value => { serversPage = value; }, () => void loadServers());
            } catch (requestError) { if (panel.isConnected) { serverList.replaceChildren(); error.textContent = errorMessage(requestError); } }
            finally { serversBusy = false; }
        };
        const setView = next => {
            view = next;
            const usersActive = view === 'users';
            usersView.hidden = !usersActive;
            serversView.hidden = usersActive;
            usersTab.classList.toggle('primary', usersActive);
            serversTab.classList.toggle('primary', !usersActive);
            usersTab.setAttribute('aria-pressed', String(usersActive));
            serversTab.setAttribute('aria-pressed', String(!usersActive));
            if (usersActive && !userList.children.length) void loadUsers();
            if (!usersActive && !serverList.children.length) void loadServers();
        };

        usersView.append(element('div', { className: 'platform-directory-controls' }, [userQuery, userSearch]), userList, userPager);
        serversView.append(element('div', { className: 'platform-directory-controls' }, [serverQuery, serverSearch]), includeClosedLabel, serverList, serverPager);
        panel.append(
            element('h3', { text: 'Platform directory' }),
            element('p', { className: 'field-help', text: 'Owners and admins can search every Relay account and every community server, including private servers. Direct conversations and message contents stay private.' }),
            tabs,
            usersView,
            serversView,
            reason,
            error
        );
        void loadUsers();
        return panel;
    }

    function renderMaintenancePanel() {
        const panel = element('section', { id: 'platform-maintenance-panel', className: 'app-connection-panel' });
        const status = element('p', { role: 'status', className: 'field-help', text: 'Checking maintenance status…' });
        const notice = element('textarea', { ariaLabel: 'Public maintenance notice', maxLength: 500, rows: 2 });
        const duration = element('select', { ariaLabel: 'Maintenance duration' }, [
            ...[['15', '15 minutes'], ['30', '30 minutes'], ['60', '1 hour'], ['240', '4 hours'], ['1440', '24 hours'], ['', 'Indefinitely']].map(([value, text]) => element('option', { value, text }))
        ]);
        const starts = element('input', { type: 'datetime-local', ariaLabel: 'Maintenance start (blank means now)' });
        const identifier = element('input', { placeholder: 'U-XXXXXXXXXXXX', ariaLabel: 'QA tester Unique ID', maxLength: 14 });
        const exceptions = element('div', { className: 'content-list' });
        const audit = element('details', {}, [element('summary', { text: 'Recent maintenance changes' })]);
        const auditList = element('div', { className: 'content-list' });
        audit.append(auditList);
        let busy = false;
        const render = (result) => {
            status.textContent = result.active ? 'Maintenance is active. Plugins and typing are paused.'
                : result.enabled && new Date(result.starts_at) > new Date() ? 'Scheduled for ' + new Date(result.starts_at).toLocaleString()
                    : 'Relay is open.';
            if (result.active && result.ends_at) status.textContent += ' Reopens ' + new Date(result.ends_at).toLocaleString() + '.';
            notice.value = result.notice;
            exceptions.replaceChildren();
            for (const user of result.exceptions ?? []) exceptions.append(element('div', { className: 'content-row' }, [
                element('span', { text: user.display_name + ' · ' + user.unique_id }),
                button('Remove QA access', 'small-button', () => void act('qa_remove', { unique_id: user.unique_id }))
            ]));
            if (!result.exceptions?.length) exceptions.append(element('p', { className: 'field-help', text: 'No QA exceptions.' }));
            auditList.replaceChildren(...(result.audit ?? []).map((entry) => element('p', { className: 'field-help', text: new Date(entry.created_at).toLocaleString() + ' · ' + entry.action + (entry.details.unique_id ? ' · ' + entry.details.unique_id : entry.details.enabled === true ? ' · Closure configured' : entry.action === 'configure' ? ' · Reopened' : '') })));
        };
        const act = async (operation, options = {}) => {
            if (busy) return;
            if (operation === 'configure' && !window.confirm(options.enabled ? 'Close Relay for ordinary members? Only owner/admin/QA accounts will retain access. Plugins and typing will pause.' : 'Reopen Relay and cancel any scheduled closure?')) return;
            busy = true;
            panel.querySelectorAll('button').forEach((node) => { node.disabled = true; });
            try { render(await state.cloud.request('maintenance_control', { operation, ...options })); }
            catch (error) { status.textContent = errorMessage(error); }
            finally { busy = false; panel.querySelectorAll('button').forEach((node) => { node.disabled = false; }); }
        };
        panel.append(element('h3', { text: 'Maintenance' }), status,
            element('p', { className: 'field-help', text: 'Only site owner and platform admins can manage this. QA exceptions allow entry, not administration. Timed closures reopen automatically. Existing members see the notice within one minute or on their next request.' }),
            element('label', { text: 'Public notice' }, [notice]),
            element('label', { text: 'Duration' }, [duration]),
            element('label', { text: 'Start (optional)' }, [starts]),
            element('div', { className: 'modal-actions' }, [
                button('Close / schedule', 'button danger', () => void act('configure', { enabled: true, minutes: duration.value ? Number(duration.value) : null, starts_at: starts.value ? new Date(starts.value).toISOString() : null, notice: notice.value })),
                button('Reopen now', 'button secondary', () => void act('configure', { enabled: false, notice: notice.value }))
            ]), element('h4', { text: 'QA exceptions' }), identifier,
            button('Add QA tester', 'small-button', () => void act('qa_add', { unique_id: identifier.value.trim().toUpperCase() })), exceptions, audit);
        void act('inspect');
        return panel;
    }

    function renderLegacyNonGooglePurgePanel() {
        const panel = element('section', { id: 'legacy-non-google-purge-panel', className: 'app-connection-panel profile-danger-zone' });
        const status = element('p', { className: 'field-help', role: 'status', text: 'Checking legacy account data…' });
        const details = element('p', { className: 'field-help' });
        const phrase = element('input', { ariaLabel: 'Permanent legacy account purge confirmation', placeholder: 'Confirmation phrase', autocomplete: 'off', spellcheck: 'false' });
        const acknowledge = element('input', { type: 'checkbox', ariaLabel: 'Acknowledge permanent legacy account deletion' });
        const acknowledgeLabel = element('label', { className: 'switch-row' }, [acknowledge, element('span', { text: 'I understand this permanently removes eligible legacy non-Google accounts.' })]);
        const action = button('Permanently purge legacy accounts', 'button danger', () => void purge(), { disabled: true });
        let summary = null;
        let busy = false;
        const confirmation = () => 'PURGE ' + (summary?.eligibleAccounts ?? 0) + ' LEGACY ACCOUNTS';
        const updateAction = () => {
            action.disabled = busy || !summary?.eligibleAccounts || acknowledge.checked !== true || phrase.value.trim() !== confirmation();
        };
        const render = (next) => {
            summary = next;
            const eligible = Math.max(0, Number(next?.eligibleAccounts) || 0);
            if (!eligible) {
                status.textContent = 'No legacy non-Google accounts remain.';
                details.textContent = 'Google accounts are not included in this action.';
                phrase.hidden = true;
                acknowledgeLabel.hidden = true;
                action.hidden = true;
                return;
            }
            status.textContent = eligible + ' legacy non-Google account' + (eligible === 1 ? '' : 's') + ' are eligible for permanent removal.';
            details.textContent = (Math.max(0, Number(next?.authoredMessages) || 0)) + ' authored message' + (Number(next?.authoredMessages) === 1 ? '' : 's') + ' will be removed and ' + (Math.max(0, Number(next?.roomsToClose) || 0)) + ' room' + (Number(next?.roomsToClose) === 1 ? '' : 's') + ' will be closed. Type “' + confirmation() + '” to enable this action.';
            phrase.hidden = false;
            acknowledgeLabel.hidden = false;
            action.hidden = false;
            updateAction();
        };
        const refresh = async () => {
            try { render(await state.cloud.request('legacy_non_google_purge_status')); }
            catch (error) { status.textContent = errorMessage(error); details.textContent = ''; action.disabled = true; }
        };
        const purge = async () => {
            if (busy || !summary?.eligibleAccounts) return;
            const count = summary.eligibleAccounts;
            if (!window.confirm('Permanently remove ' + count + ' legacy non-Google Relay account' + (count === 1 ? '' : 's') + ', delete their authored messages, and close their affected rooms? Google accounts are not included.')) return;
            busy = true;
            updateAction();
            status.textContent = 'Permanently removing legacy accounts…';
            try {
                const result = await state.cloud.request('purge_legacy_non_google_accounts', {
                    expectedCount: count,
                    confirmation: confirmation(),
                    confirmed: true
                });
                status.textContent = (Number(result?.purgedAccounts) || 0) + ' account' + (Number(result?.purgedAccounts) === 1 ? '' : 's') + ' permanently removed.';
                details.textContent = (Number(result?.messagesRemoved) || 0) + ' authored message' + (Number(result?.messagesRemoved) === 1 ? '' : 's') + ' removed; ' + (Number(result?.roomsClosed) || 0) + ' room' + (Number(result?.roomsClosed) === 1 ? '' : 's') + ' closed. Remaining eligible accounts: ' + (Number(result?.remainingAccounts) || 0) + '.';
                phrase.value = '';
                acknowledge.checked = false;
                await refresh();
            } catch (error) {
                status.textContent = errorMessage(error);
            } finally {
                busy = false;
                updateAction();
            }
        };
        phrase.addEventListener('input', updateAction);
        acknowledge.addEventListener('change', updateAction);
        panel.append(
            element('h3', { text: 'Legacy non-Google account purge' }),
            element('p', { className: 'field-help', text: 'Owner-only. This is irreversible in Relay. Legacy accounts are hard-deleted; Google accounts are excluded.' }),
            status,
            details,
            phrase,
            acknowledgeLabel,
            action
        );
        void refresh();
        return panel;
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
        byId('settings-dialog-title').textContent = room.name;
        const isCommunityRoom = room.kind !== 'direct';
        const canEdit = isCommunityRoom && Boolean(roomCapabilities(room).can_edit_room);
        dom.settingsForm.querySelector('.image-upload-controls')?.remove();
        if (canEdit) dom.settingsRoomName.after(imageControls({ kind: 'server', roomId: room.remoteId }, renderAll));
        dom.settingsRoomName.value = room.name;
        dom.settingsRoomAccess.value = room.accessMode;
        dom.settingsRoomPassword.value = '';
        dom.settingsRoomColors.checked = true;
        dom.settingsRoomAssistant.checked = true;
        dom.settingsRoomAiUser.checked = true;
        dom.settingsTypingPreview.checked = false;
        resetConnectedAppForm();
        dom.settingsError.textContent = '';
        dom.settingsPermissionNote.textContent = canEdit
            ? 'Room hosts and moderators can update room settings.'
            : state.isSiteAdmin ? 'You are viewing this as a platform administrator. Room settings remain host/moderator-only.' : 'Only the room host or a moderator can update settings.';
        for (const input of [dom.settingsRoomName, dom.settingsRoomAccess, dom.settingsRoomPassword, dom.settingsRoomColors, dom.settingsRoomAssistant, dom.settingsRoomAiUser, dom.settingsTypingPreview]) input.disabled = !canEdit;
        dom.saveSettings.hidden = !canEdit;
        dom.aiUserManagement.hidden = !canEdit;
        dom.connectedAppManagement.hidden = !isCommunityRoom;
        for (const input of [
            dom.connectedAppName,
            dom.connectedAppScope,
            dom.connectedAppMessages,
            dom.connectedAppMembers,
            dom.connectedAppTyping,
            dom.connectedAppDrafts,
            dom.connectedAppAiReplies
        ]) input.disabled = !canEdit;
        dom.connectedAppCreate.hidden = !canEdit;
        dom.roomSafetyManagement.hidden = !isCommunityRoom || !Boolean(roomCapabilities(room).can_moderate);
        dom.roomActivityManagement.hidden = !isCommunityRoom || !Boolean(roomCapabilities(room).can_moderate);
        dom.leaveRoomPanel.hidden = !isCommunityRoom;
        dom.hostDeleteRoomPanel.hidden = !isCommunityRoom || !Boolean(roomCapabilities(room).can_delete_room);
        dom.platformCloseRoomPanel.hidden = !state.isSiteAdmin;
        dom.platformCloseReason.value = '';
        updateSettingsPasswordVisibility();
        if (!dom.settingsDialog.open) dom.settingsDialog.showModal();
        if (canEdit) void loadAiUsers(room);
        if (isCommunityRoom) {
            renderRoomAppConnections(room);
            void loadRoomAppConnections(room, true);
        }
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
                allowAuthorColors: true,
                assistantEnabled: true,
                aiUserEnabled: true,
                typingPreviewEnabled: false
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

    function aiResponseModeCopy(mode) {
        return {
            mention_only: 'mentions only',
            questions_and_mentions: 'questions + mentions',
            every_human_message: 'every human message'
        }[mode] ?? 'mentions only';
    }

    function aiResponseModeSelect(value, onChange) {
        const select = document.createElement('select');
        select.className = 'ai-response-mode-select';
        select.setAttribute('aria-label', 'AI response mode');
        for (const [mode, label] of [
            ['mention_only', 'Mentions only'],
            ['questions_and_mentions', 'Questions + mentions'],
            ['every_human_message', 'Every human message']
        ]) {
            select.append(element('option', { value: mode, text: label }));
        }
        select.value = value;
        select.addEventListener('change', () => onChange(select.value));
        return select;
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
            const responseMode = ['mention_only', 'questions_and_mentions', 'every_human_message'].includes(aiUser.response_mode)
                ? aiUser.response_mode
                : 'mention_only';
            const row = element('div', { className: 'ai-user-row' });
            const copy = element('div', { className: 'person-row-copy' });
            copy.append(
                element('strong', { text: aiUser.display_name ?? 'Relay AI user' }),
                element('small', { text: '@' + (aiUser.handle ?? 'relay_ai') + ' · ' + (aiUser.enabled ? 'active' : 'paused') + ' · ' + aiResponseModeCopy(responseMode) })
            );
            const actions = element('div', { className: 'content-row-actions' });
            const modelSelect = dom.aiUserModel.cloneNode(true);
            modelSelect.removeAttribute('id');
            modelSelect.value = aiUser.model || 'deterministic-v1';
            modelSelect.addEventListener('change', async () => {
                modelSelect.disabled = true;
                try {
                    await state.cloud.updateAiUser({ roomId: room.remoteId, aiUserId: aiUser.id, model: modelSelect.value });
                    await loadAiUsers(room);
                } catch (error) { dom.settingsError.textContent = errorMessage(error); }
                finally { modelSelect.disabled = false; }
            });
            copy.append(element('small', { text: modelSelect.selectedOptions[0]?.textContent || aiUser.model }));
            actions.append(modelSelect);
            actions.append(aiResponseModeSelect(responseMode, (nextMode) => void setAiUserResponseMode(room, aiUser, nextMode)));
            actions.append(button(aiUser.enabled ? 'Pause' : 'Enable', 'small-button', () => void setAiUserEnabled(room, aiUser, !aiUser.enabled)));
            actions.append(button('Remove', 'small-button danger', () => void removeAiUser(room, aiUser)));
            row.append(copy, actions);
            dom.aiUserList.append(row);
        }
    }

    async function loadAiUsers(room = activeRoom()) {
        if (!room || room.kind !== 'community') return;
        const account = state.auth.userId;
        try {
            const result = await state.cloud.listAiUsers(room.remoteId);
            if (state.auth.userId !== account) return;
            state.aiUsersByRoom.set(room.id, result.ai_users ?? []);
            if (activeRoom()?.id !== room.id) return;
            if (roomCapabilities(room).can_manage_ai) renderAiUsers(room);
            if (!dom.people.hidden && state.peopleRoomId === room.id) renderPeople();
            dom.view.querySelector('.relay-composer')?.dispatchEvent(new Event('mention-roster-updated'));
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
                model: dom.aiUserModel.value,
                responseMode: dom.aiUserResponseMode.value
            });
            room.aiUserEnabled = true;
            dom.settingsRoomAiUser.checked = true;
            dom.aiUserDisplayName.value = '';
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

    async function setAiUserResponseMode(room, aiUser, responseMode) {
        try {
            await state.cloud.updateAiUser({ roomId: room.remoteId, aiUserId: aiUser.id, responseMode });
            await loadAiUsers(room);
            setStatus('AI user reply mode updated.');
        } catch (error) {
            dom.settingsError.textContent = errorMessage(error);
            await loadAiUsers(room);
        }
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
        dom.peopleDrawerScrim.hidden = true;
        dom.app.classList.add('people-open');
        dom.headerPeopleButton.setAttribute('aria-expanded', 'true');
        setDrawerAccessibility();
        dom.peopleRoomName.textContent = room.name;
        if (room.kind === 'community') void loadAiUsers(room);
        dom.peopleContent.replaceChildren(loadingPlaceholder('Loading members'));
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
            row.append(attachImage(element('span', { className: 'content-row-avatar', text: initials(member.display_name) }), { kind: 'profile', uniqueId: member.unique_id }));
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
            if (actions.childElementCount) {
                const menu = element('details', { className: 'member-menu' });
                menu.append(element('summary', { text: '…', ariaLabel: 'Options for ' + member.display_name }), actions);
                actions.addEventListener('click', () => { menu.open = false; });
                row.append(menu);
            }
            section.append(row);
        }
        dom.peopleContent.append(section);
        if (room.kind === 'community') {
            const aiSection = element('section', { className: 'people-section' });
            aiSection.append(element('h3', { text: 'AI Members' }));
            const roster = state.aiUsersByRoom.get(room.id);
            if (!roster) aiSection.append(loadingPlaceholder('Loading AI members'));
            else if (!roster.length) aiSection.append(element('p', { className: 'field-help', text: 'No AI members.' }));
            for (const ai of roster ?? []) {
                aiSection.append(element('div', { className: 'person-row' }, [
                    element('span', { className: 'content-row-avatar', text: initials(ai.display_name), 'aria-hidden': 'true' }),
                    element('div', { className: 'person-row-copy' }, [element('strong', { text: ai.display_name }),
                        element('small', { text: '@' + ai.handle + ' · ' + (ai.enabled ? 'Active' : 'Paused') })]),
                    element('span', { className: 'person-role', text: 'AI' })
                ]));
            }
            dom.peopleContent.append(aiSection);
        }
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
            { kind: 'page', mark: '◌', title: 'Join', subtitle: 'Find, join, or create servers', action: () => void selectRoute('discover') },
            ...state.rooms.map((room) => ({ kind: 'room', mark: room.kind === 'direct' ? '@' : '◌', title: room.name, subtitle: room.kind === 'direct' ? 'Direct conversation' : (room.accessMode === 'private' ? 'Private room' : 'Public room'), action: () => void selectRoom(room.id) })),
            ...state.rooms
                .filter((room) => room.kind === 'community')
                .flatMap((room) => roomChannels(room)
                    .filter((channel) => !channel.archived && !channel.isHidden)
                    .map((channel) => ({
                        kind: 'channel',
                        mark: '•',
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
            const control = element('button', { type: 'button', className: 'content-row command-result' + (index === state.commandIndex ? ' is-selected' : ''), onClick: () => executeCommand(index) });
            control.append(element('span', { className: 'content-row-avatar command-result-mark', text: initials(item.title), 'aria-hidden': 'true' }), element('span', { className: 'content-row-copy command-result-copy' }, [element('strong', { text: item.title }), element('small', { text: item.subtitle })]));
            dom.commandResults.append(control);
        });
    }

    function executeCommand(index = state.commandIndex) {
        const item = state.commandItems[index];
        if (!item) return;
        dom.commandDialog.close();
        item.action();
    }

    async function signInGoogle() {
        try { await state.cloud.signInWithGoogle(window.location.origin + window.location.pathname); }
        catch (error) { setAuthAlert(errorMessage(error)); }
    }

    async function signOut() {
        try { await state.cloud.signOut(); }
        catch (error) { dom.profileError.textContent = errorMessage(error); }
    }

    function bindEvents() {
        prepareNavigation();
        prepareProfileDialog();
        dom.googleSignIn.addEventListener('click', () => void signInGoogle());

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
        byId('presence-toggle').addEventListener('click', openPresenceMenu);
        const presenceDot = document.querySelector('.presence-dot');
        presenceDot.removeAttribute('aria-hidden');
        presenceDot.setAttribute('role','button');
        presenceDot.tabIndex = 0;
        presenceDot.addEventListener('click', openPresenceMenu);
        presenceDot.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') openPresenceMenu(event);
        });
        window.addEventListener('offline', paintPresence);
        window.addEventListener('online', () => void refreshPresence(true));
        byId('profile-button').addEventListener('click', () => void openPublicProfile(state.profile?.uniqueId));
        byId('connection-button').addEventListener('click', () => setStatus('Relay is connected to your signed-in cloud account.'));
        dom.adminMetricsButton.addEventListener('click', () => void openMetrics());
        dom.headerPeopleButton.addEventListener('click', () => { if (dom.people.hidden) void openPeople(); else closePeople(false); });
        dom.headerSettingsButton.addEventListener('click', openSettingsDialog);
        dom.headerGuideButton.addEventListener('click', openGuide);
        dom.headerSearchButton.addEventListener('click', openCommandPalette);
        byId('command-button').addEventListener('click', openCommandPalette);
        byId('close-people-button').addEventListener('click', closePeople);
        dom.peopleDrawerScrim.addEventListener('click', closePeople);
        byId('mobile-home').addEventListener('click', () => setMobileDrawer(!state.mobileDrawerOpen, byId('mobile-home')));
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
        dom.profileForm.addEventListener('submit', (event) => { event.preventDefault(); scheduleProfileSave(true); });
        dom.profileDisplayName.addEventListener('input', () => scheduleProfileSave());
        dom.profileDisplayName.addEventListener('blur', () => scheduleProfileSave(true));
        dom.profileDescription.addEventListener('input', () => scheduleProfileSave());
        dom.profileDescription.addEventListener('blur', () => scheduleProfileSave(true));
        dom.profileColor.addEventListener('change', () => scheduleProfileSave(true));
        byId('close-profile-dialog').addEventListener('click', () => {
            if (state.profileSaveTimer) {
                window.clearTimeout(state.profileSaveTimer);
                state.profileSaveTimer = null;
            }
            dom.profileDialog.close();
        });
        dom.profileDialog.addEventListener('click', (event) => {
            if (event.target !== dom.profileDialog) return;
            const rect = dom.profileDialog.getBoundingClientRect();
            if (event.clientX >= rect.left && event.clientX <= rect.right
                && event.clientY >= rect.top && event.clientY <= rect.bottom) return;
            scheduleProfileSave(true);
            dom.profileDialog.close();
        });
        byId('profile-sign-out').addEventListener('click', () => void signOut());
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
        dom.settingsDialog.addEventListener('click', (event) => {
            if (event.target !== dom.settingsDialog) return;
            const rect = dom.settingsDialog.getBoundingClientRect();
            if (event.clientX >= rect.left && event.clientX <= rect.right
                && event.clientY >= rect.top && event.clientY <= rect.bottom) return;
            dom.settingsDialog.close();
        });
        dom.addAiUser.addEventListener('click', () => void addAiUser());
        for (const input of [dom.aiUserDisplayName]) {
            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') { event.preventDefault(); void addAiUser(); }
            });
        }
        dom.connectedAppCreate.addEventListener('click', () => void createRoomAppPairing());
        dom.connectedAppDrafts.addEventListener('change', () => {
            if (dom.connectedAppDrafts.checked) dom.connectedAppTyping.checked = true;
        });
        dom.connectedAppTyping.addEventListener('change', () => {
            if (!dom.connectedAppTyping.checked) dom.connectedAppDrafts.checked = false;
        });
        byId('delete-room').addEventListener('click', () => void deleteCurrentRoom());
        byId('platform-close-room').addEventListener('click', () => void closeRoomAsPlatformAdmin());
        byId('leave-room').addEventListener('click', () => void leaveCurrentRoom());
        byId('close-metrics-dialog').addEventListener('click', () => dom.metricsDialog.close());
        byId('cancel-metrics-dialog').addEventListener('click', () => dom.metricsDialog.close());
        byId('close-profile-view-dialog').addEventListener('click', () => dom.profileViewDialog.close());
        dom.profileViewDialog.addEventListener('click',event=>{
            if(event.target!==dom.profileViewDialog)return;
            const rect=dom.profileViewDialog.getBoundingClientRect();
            if(event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom)dom.profileViewDialog.close();
        });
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
        dom.commandDialog.addEventListener('click', (event) => {
            if (event.target !== dom.commandDialog) return;
            const rect = dom.commandDialog.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dom.commandDialog.close();
        });
        document.addEventListener('click', (event) => {
            for (const menu of dom.view.querySelectorAll('.message-menu[open]')) if (!menu.contains(event.target)) menu.open = false;
        });
        dom.commandInput.addEventListener('keydown', (event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); state.commandIndex = Math.min(state.commandItems.length - 1, state.commandIndex + 1); renderCommandResults(); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); state.commandIndex = Math.max(0, state.commandIndex - 1); renderCommandResults(); }
            else if (event.key === 'Enter') { event.preventDefault(); executeCommand(); }
        });
        window.addEventListener('keydown', (event) => {
            if (maintenanceBlocked) return;
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); if (!dom.auth.hidden) return; openCommandPalette(); }
            if (state.mobileDrawerOpen) {
                if (event.key === 'Escape') setMobileDrawer(false);
                else trapFocus(event, dom.app);
            }
            if (!dom.people.hidden) {
                if (event.key === 'Escape') closePeople();
            }
            if (event.key === 'Escape') for (const menu of dom.view.querySelectorAll('.message-menu[open]')) { menu.open = false; menu.querySelector('summary')?.focus(); }
        });
        window.addEventListener('resize', () => { if (!isPhoneLayout()) setMobileDrawer(false); });
        window.addEventListener('focus', () => {
            if (maintenanceBlocked) { void checkMaintenance(); return; }
            void loadInbox(true).then(() => {
                if (!state.auth.userId) return;
                if (state.route === 'inbox') renderAll(); else renderSidebar();
            });
        });
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) return;
            if (maintenanceBlocked) { void checkMaintenance(); return; }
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
