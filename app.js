(() => {
    const LEGACY_STORAGE_KEY = 'emscripten-chat.messages.v1';
    const MAX_LEGACY_MESSAGES = 500;

    const dom = {
        profileName: document.getElementById('profile-name'),
        profileId: document.getElementById('profile-id'),
        profileCreated: document.getElementById('profile-created'),
        createRoomButton: document.getElementById('create-room-btn'),
        roomList: document.getElementById('room-list'),
        roomTitle: document.getElementById('room-title'),
        roomAccessBadge: document.getElementById('room-access-badge'),
        roomAiBadge: document.getElementById('room-ai-badge'),
        roomId: document.getElementById('room-id'),
        editRoomButton: document.getElementById('edit-room-btn'),
        status: document.getElementById('status'),
        chatBox: document.getElementById('chat-box'),
        messageForm: document.getElementById('message-form'),
        messageInput: document.getElementById('message-input'),
        sendButton: document.getElementById('send-btn'),
        roomDialog: document.getElementById('room-dialog'),
        roomForm: document.getElementById('room-form'),
        roomFormMode: document.getElementById('room-form-mode'),
        roomDialogTitle: document.getElementById('room-dialog-title'),
        roomName: document.getElementById('room-name'),
        roomAccess: document.getElementById('room-access'),
        passwordFields: document.getElementById('password-fields'),
        roomPassword: document.getElementById('room-password'),
        roomAiEnabled: document.getElementById('room-ai-enabled'),
        roomFormError: document.getElementById('room-form-error'),
        saveRoomButton: document.getElementById('save-room-btn'),
        closeRoomDialogButton: document.getElementById('close-room-dialog-btn'),
        cancelRoomButton: document.getElementById('cancel-room-btn')
    };

    const state = {
        module: null,
        engine: null,
        repository: null,
        profile: null,
        rooms: [],
        messagesByRoom: new Map(),
        activeRoomId: null
    };

    const now = () => new Date().toISOString();

    function createId(prefix) {
        if (crypto.randomUUID) {
            return `${prefix}_${crypto.randomUUID()}`;
        }

        const values = new Uint32Array(4);
        crypto.getRandomValues(values);
        return `${prefix}_${Array.from(values, (value) => value.toString(16)).join('')}`;
    }

    function guestName(id) {
        return `Guest-${id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`;
    }

    function shortId(id) {
        return `ID: ${id.slice(0, 18)}…`;
    }

    function formatDate(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return 'Unknown date';
        return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
    }

    function messageForError(error) {
        return error instanceof Error ? error.message : String(error);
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

    function setMessages(messages) {
        state.messagesByRoom = new Map();
        for (const message of messages) {
            const roomMessages = state.messagesByRoom.get(message.roomId) ?? [];
            roomMessages.push(message);
            state.messagesByRoom.set(message.roomId, roomMessages);
        }
    }

    function accessLabel(accessMode) {
        return {
            public: 'Public',
            unlisted: 'Unlisted',
            password: 'Password draft',
            invite_only: 'Invite only'
        }[accessMode] ?? 'Unknown access';
    }

    function deliveryLabel(syncState) {
        return {
            local: 'Saved locally',
            pending: 'Saved locally · waiting for cloud sync',
            synced: 'Synced',
            failed: 'Needs retry'
        }[syncState] ?? 'Saved locally';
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

    async function createInitialSnapshot() {
        const profileId = createId('local_user');
        const profileCreatedAt = now();
        const profile = state.engine.normalizeProfile(profileId, guestName(profileId), profileCreatedAt);
        const importedMessages = legacyMessages();
        const roomCreatedAt = now();
        const room = state.engine.createRoom(
            createId('room'),
            importedMessages.length ? 'Legacy chat' : 'Local chat',
            profile.id,
            'public',
            false,
            false,
            roomCreatedAt,
            roomCreatedAt
        );

        const messages = importedMessages.map((message, index) => state.engine.createMessage(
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

    async function hydrateLocalState() {
        let snapshot = await state.repository.snapshot();
        if (!snapshot.profile) {
            snapshot = await createInitialSnapshot();
        }

        if (snapshot.rooms.length === 0) {
            const createdAt = now();
            const room = state.engine.createRoom(
                createId('room'),
                '',
                snapshot.profile.id,
                'public',
                false,
                false,
                createdAt,
                createdAt
            );
            await state.repository.saveRoom(room);
            await state.repository.saveActiveRoom(room.id);
            snapshot = await state.repository.snapshot();
        }

        state.profile = snapshot.profile;
        state.rooms = snapshot.rooms;
        setMessages(snapshot.messages);
        state.activeRoomId = state.rooms.some((room) => room.id === snapshot.activeRoomId)
            ? snapshot.activeRoomId
            : state.rooms[0].id;

        if (state.activeRoomId !== snapshot.activeRoomId) {
            await state.repository.saveActiveRoom(state.activeRoomId);
        }
    }

    function renderProfile() {
        dom.profileName.value = state.profile.displayName;
        dom.profileId.textContent = shortId(state.profile.id);
        dom.profileCreated.textContent = `Created locally ${formatDate(state.profile.createdAt)}`;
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
            meta.textContent = `${accessLabel(room.accessMode)} · ${getMessages(room.id).length} message${getMessages(room.id).length === 1 ? '' : 's'}`;

            button.append(name, meta);
            button.addEventListener('click', () => selectRoom(room.id));
            dom.roomList.appendChild(button);
        }
    }

    function renderRoom() {
        const room = getActiveRoom();
        if (!room) return;

        dom.roomTitle.textContent = room.name;
        dom.roomAccessBadge.textContent = accessLabel(room.accessMode);
        dom.roomAiBadge.textContent = room.aiEnabled ? 'AI permitted after cloud setup' : 'No room AI';
        dom.roomId.textContent = shortId(room.id);
        dom.editRoomButton.disabled = false;
    }

    function renderMessages() {
        const room = getActiveRoom();
        dom.chatBox.replaceChildren();
        if (!room) return;

        const messages = getMessages(room.id);
        if (messages.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'empty-state';
            empty.textContent = 'No messages yet. This room is saved only in this browser for now.';
            dom.chatBox.appendChild(empty);
            return;
        }

        for (const message of messages) {
            const item = document.createElement('article');
            item.className = 'message';

            const body = document.createElement('p');
            body.textContent = state.engine.formatMessage(message.authorDisplayName, message.body);

            const metadata = document.createElement('p');
            metadata.className = 'message-meta';
            metadata.textContent = `${formatDate(message.clientCreatedAt)} · ${deliveryLabel(message.syncState)}`;

            item.append(body, metadata);
            dom.chatBox.appendChild(item);
        }
        dom.chatBox.scrollTop = dom.chatBox.scrollHeight;
    }

    function render() {
        renderProfile();
        renderRoomList();
        renderRoom();
        renderMessages();
    }

    async function selectRoom(roomId) {
        if (roomId === state.activeRoomId || !state.rooms.some((room) => room.id === roomId)) return;

        state.activeRoomId = roomId;
        try {
            await state.repository.saveActiveRoom(roomId);
            render();
            setStatus('Room switched. Messages remain local until cloud sync is connected.');
        } catch (error) {
            setStatus(`Could not save the selected room: ${messageForError(error)}`, true);
        }
    }

    function setPasswordVisibility() {
        dom.passwordFields.hidden = dom.roomAccess.value !== 'password';
    }

    function clearRoomFormError() {
        dom.roomFormError.textContent = '';
    }

    function openRoomDialog(mode) {
        const room = mode === 'edit' ? getActiveRoom() : null;
        dom.roomFormMode.value = mode;
        dom.roomDialogTitle.textContent = room ? 'Edit room settings' : 'Create a chat room';
        dom.saveRoomButton.textContent = room ? 'Save changes' : 'Create room';
        dom.roomName.value = room?.name ?? '';
        dom.roomAccess.value = room?.accessMode ?? 'public';
        dom.roomPassword.value = '';
        dom.roomAiEnabled.checked = room?.aiEnabled ?? false;
        clearRoomFormError();
        setPasswordVisibility();
        dom.roomDialog.showModal();
        dom.roomName.focus();
    }

    function closeRoomDialog() {
        if (dom.roomDialog.open) dom.roomDialog.close();
    }

    async function saveRoom(event) {
        event.preventDefault();
        clearRoomFormError();

        const previous = dom.roomFormMode.value === 'edit' ? getActiveRoom() : null;
        const accessMode = dom.roomAccess.value;
        const providedPassword = dom.roomPassword.value;
        const passwordConfigured = accessMode === 'password'
            && (providedPassword.length >= 8 || Boolean(previous?.passwordConfigured));

        if (accessMode === 'password' && !passwordConfigured) {
            dom.roomFormError.textContent = 'Use at least 8 characters for a password-protected room.';
            return;
        }

        try {
            const updatedAt = now();
            const room = state.engine.createRoom(
                previous?.id ?? createId('room'),
                dom.roomName.value,
                state.profile.id,
                accessMode,
                passwordConfigured,
                dom.roomAiEnabled.checked,
                previous?.createdAt ?? updatedAt,
                updatedAt
            );

            await state.repository.saveRoom(room);
            state.rooms = [
                ...state.rooms.filter((candidate) => candidate.id !== room.id),
                room
            ].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
            state.activeRoomId = room.id;
            await state.repository.saveActiveRoom(room.id);
            closeRoomDialog();
            render();
            setStatus(previous ? 'Room settings saved locally.' : 'Room created locally.');
        } catch (error) {
            dom.roomFormError.textContent = messageForError(error);
        }
    }

    async function saveProfile() {
        const requestedName = dom.profileName.value.trim();
        if (!requestedName) {
            dom.profileName.value = state.profile.displayName;
            setStatus('Choose a display name before saving it.', true);
            return;
        }

        try {
            const profile = state.engine.normalizeProfile(state.profile.id, requestedName, state.profile.createdAt);
            await state.repository.saveProfile(profile);
            state.profile = profile;
            renderProfile();
            setStatus('Display name saved locally. It is not globally unique until cloud identity is connected.');
        } catch (error) {
            dom.profileName.value = state.profile.displayName;
            setStatus(messageForError(error), true);
        }
    }

    async function sendMessage(event) {
        event.preventDefault();
        const body = dom.messageInput.value.trim();
        const room = getActiveRoom();
        if (!body || !room) return;

        try {
            const message = state.engine.createMessage(
                createId('message'),
                room.id,
                state.profile.id,
                state.profile.displayName,
                body,
                now(),
                'pending'
            );
            const outboxItem = {
                id: createId('outbox'),
                operationType: 'message.send',
                entityId: message.id,
                roomId: room.id,
                createdAt: message.clientCreatedAt,
                retryCount: 0
            };

            await state.repository.saveMessageAndOutbox(message, outboxItem);
            const messages = getMessages(room.id);
            messages.push(message);
            state.messagesByRoom.set(room.id, messages);
            dom.messageInput.value = '';
            renderRoomList();
            renderMessages();
            setStatus('Message saved locally and queued for future cloud sync.');
            dom.messageInput.focus();
        } catch (error) {
            setStatus(`Could not save the message: ${messageForError(error)}`, true);
        }
    }

    function bindEvents() {
        dom.profileName.addEventListener('change', saveProfile);
        dom.createRoomButton.addEventListener('click', () => openRoomDialog('create'));
        dom.editRoomButton.addEventListener('click', () => openRoomDialog('edit'));
        dom.roomAccess.addEventListener('change', setPasswordVisibility);
        dom.roomForm.addEventListener('submit', saveRoom);
        dom.closeRoomDialogButton.addEventListener('click', closeRoomDialog);
        dom.cancelRoomButton.addEventListener('click', closeRoomDialog);
        dom.messageForm.addEventListener('submit', sendMessage);
    }

    async function start() {
        if (typeof createChat !== 'function') {
            throw new Error('The WebAssembly loader was not found. Serve the build folder over HTTP.');
        }
        if (!window.LocalChatRepository) {
            throw new Error('The local storage adapter was not loaded.');
        }

        state.module = await createChat();
        state.engine = new state.module.ChatEngine();
        state.repository = new window.LocalChatRepository();
        await state.repository.open();
        await hydrateLocalState();
        bindEvents();
        render();
        dom.messageInput.disabled = false;
        dom.sendButton.disabled = false;
        setStatus('Local chat is ready. Rooms and messages are stored in this browser only.');
        dom.messageInput.focus();
    }

    start().catch((error) => {
        console.error(error);
        setStatus(`Chat could not start: ${messageForError(error)}`, true);
    });
})();
