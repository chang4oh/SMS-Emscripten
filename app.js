(() => {
    const LEGACY_STORAGE_KEY = 'emscripten-chat.messages.v1';
    const MAX_LEGACY_MESSAGES = 500;

    const dom = {
        profileName: document.getElementById('profile-name'),
        profileUsername: document.getElementById('profile-username'),
        profileId: document.getElementById('profile-id'),
        profileCreated: document.getElementById('profile-created'),
        createRoomButton: document.getElementById('create-room-btn'),
        joinRoomButton: document.getElementById('join-room-btn'),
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
        cancelRoomButton: document.getElementById('cancel-room-btn'),
        joinRoomDialog: document.getElementById('join-room-dialog'),
        joinRoomForm: document.getElementById('join-room-form'),
        joinRoomId: document.getElementById('join-room-id'),
        joinRoomPassword: document.getElementById('join-room-password'),
        joinRoomFormError: document.getElementById('join-room-form-error'),
        joinRoomSubmitButton: document.getElementById('join-room-submit-btn'),
        closeJoinRoomDialogButton: document.getElementById('close-join-room-dialog-btn'),
        cancelJoinRoomButton: document.getElementById('cancel-join-room-btn')
    };

    const state = {
        module: null,
        engine: null,
        repository: null,
        profile: null,
        rooms: [],
        messagesByRoom: new Map(),
        activeRoomId: null,
        cloud: null,
        cloudReady: false,
        cloudConnectPromise: null,
        cloudSubscriptionRoomId: null
    };

    const now = () => new Date().toISOString();

    const cloudUuid = () => window.createCloudUuid?.() ?? crypto.randomUUID();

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

    function joinPasswordError(password) {
        if (!password) return '';
        const byteLength = new TextEncoder().encode(password).length;
        if (password.length < 8 || password.length > 128 || byteLength > 72) {
            return 'Room passwords need 8 to 128 characters and may not exceed 72 UTF-8 bytes.';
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

    function setMessages(messages) {
        state.messagesByRoom = new Map();
        for (const message of messages) {
            const roomMessages = state.messagesByRoom.get(message.roomId) ?? [];
            roomMessages.push(message);
            state.messagesByRoom.set(message.roomId, roomMessages);
        }
    }

    function cloudIsConfigured() {
        return Boolean(window.ChatCloudConfig?.enabled && window.CloudChatAdapter);
    }

    function hasRemoteRoom(room) {
        return Boolean(room?.remoteId);
    }

    function accessLabel(room) {
        const accessMode = typeof room === 'string' ? room : room?.accessMode;
        return {
            public: 'Public',
            unlisted: 'Unlisted',
            password: hasRemoteRoom(room) ? 'Password protected' : 'Password needs cloud',
            invite_only: 'Invite only'
        }[accessMode] ?? 'Unknown access';
    }

    function roomLocationLabel(room) {
        if (hasRemoteRoom(room)) return 'Cloud room';
        if (room?.syncState === 'pending') return 'Cloud sync pending';
        if (room?.syncState === 'failed') return 'Cloud sync needs attention';
        return 'Local only';
    }

    function deliveryLabel(syncState) {
        return {
            local: 'Saved locally',
            pending: 'Saved locally · waiting for cloud sync',
            synced: 'Synced',
            failed: 'Needs retry'
        }[syncState] ?? 'Saved locally';
    }

    function isPermanentCloudFailure(error) {
        const status = Number(error?.status);
        return status >= 400 && status < 500 && ![401, 409, 429].includes(status);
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
        if (document.activeElement !== dom.profileName) {
            dom.profileName.value = state.profile.displayName;
        }
        if (document.activeElement !== dom.profileUsername) {
            dom.profileUsername.value = state.profile.username ?? '';
        }
        dom.profileUsername.disabled = !state.cloudReady;
        dom.profileUsername.placeholder = state.cloudReady ? 'guest-name or your custom name' : 'Available after cloud connection';
        dom.profileId.textContent = state.profile.remotePublicId
            ? `Public ID: ${state.profile.remotePublicId}`
            : shortId(state.profile.id);
        dom.profileCreated.textContent = state.profile.cloudCreatedAt
            ? `Account created ${formatDate(state.profile.cloudCreatedAt)}`
            : `Created locally ${formatDate(state.profile.createdAt)}`;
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
            meta.textContent = `${accessLabel(room)} · ${getMessages(room.id).length} message${getMessages(room.id).length === 1 ? '' : 's'} · ${roomLocationLabel(room)}`;

            button.append(name, meta);
            button.addEventListener('click', () => selectRoom(room.id));
            dom.roomList.appendChild(button);
        }
    }

    function renderRoom() {
        const room = getActiveRoom();
        if (!room) return;

        dom.roomTitle.textContent = room.name;
        dom.roomAccessBadge.textContent = accessLabel(room);
        dom.roomAiBadge.textContent = room.aiEnabled
            ? (hasRemoteRoom(room) ? 'AI setting saved · AI is off for now' : 'AI can be enabled after cloud setup')
            : 'No room AI';
        dom.roomId.textContent = room.remotePublicId ? `Room ID: ${room.remotePublicId}` : shortId(room.id);
        const canEditRoom = !hasRemoteRoom(room) || room.memberRole === 'owner';
        dom.editRoomButton.disabled = !canEditRoom;
        dom.editRoomButton.title = canEditRoom
            ? 'Change this room’s settings'
            : 'Only the room owner can change these settings';
    }

    function renderMessages() {
        const room = getActiveRoom();
        dom.chatBox.replaceChildren();
        if (!room) return;

        const messages = getMessages(room.id);
        if (messages.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'empty-state';
            empty.textContent = hasRemoteRoom(room)
                ? 'No cloud messages yet. Send the first one when the room is connected.'
                : 'No messages yet. This room is saved only in this browser for now.';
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
        dom.joinRoomButton.disabled = !state.cloudReady;
        dom.joinRoomButton.title = state.cloudReady
            ? 'Join a cloud chat room by its room ID'
            : 'Join rooms becomes available after cloud chat connects';
        renderRoomList();
        renderRoom();
        renderMessages();
    }

    function replaceRoomInState(room) {
        state.rooms = [
            ...state.rooms.filter((candidate) => candidate.id !== room.id),
            room
        ].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    }

    function replaceMessageInState(message) {
        const messages = getMessages(message.roomId);
        const index = messages.findIndex((candidate) => candidate.id === message.id
            || (message.remoteId && candidate.remoteId === message.remoteId)
            || (message.clientMessageId && candidate.clientMessageId === message.clientMessageId));

        if (index >= 0) {
            messages[index] = message;
        } else {
            messages.push(message);
        }
        messages.sort((left, right) => left.clientCreatedAt.localeCompare(right.clientCreatedAt));
        state.messagesByRoom.set(message.roomId, messages);
    }

    async function saveRoomLocally(room) {
        await state.repository.saveRoom(room);
        replaceRoomInState(room);
        return room;
    }

    async function saveMessageLocally(message) {
        await state.repository.saveMessage(message);
        replaceMessageInState(message);
        return message;
    }

    function mapRemoteRoom(remote, preferredRoom = null) {
        if (!remote || typeof remote.id !== 'string') {
            throw new Error('Cloud chat returned an invalid room.');
        }

        const existing = preferredRoom ?? state.rooms.find((room) => room.remoteId === remote.id) ?? null;
        const localId = existing?.id ?? `remote_room_${remote.id}`;
        const accessMode = ['public', 'unlisted', 'password', 'invite_only'].includes(remote.access_mode)
            ? remote.access_mode
            : 'public';
        const createdAt = typeof remote.created_at === 'string' ? remote.created_at : existing?.createdAt ?? now();
        const updatedAt = typeof remote.updated_at === 'string' ? remote.updated_at : createdAt;
        const ownerId = existing?.ownerId ?? state.profile?.remotePublicId ?? state.profile?.id ?? 'cloud-room-owner';
        const canonical = state.engine.createRoom(
            localId,
            typeof remote.name === 'string' ? remote.name : existing?.name ?? '',
            ownerId,
            accessMode,
            accessMode === 'password',
            remote.ai_mode !== 'off',
            createdAt,
            updatedAt
        );

        return {
            ...existing,
            ...canonical,
            remoteId: remote.id,
            remotePublicId: typeof remote.public_id === 'string' ? remote.public_id : existing?.remotePublicId,
            memberRole: typeof remote.member_role === 'string' ? remote.member_role : existing?.memberRole ?? 'member',
            cloudRequestId: existing?.cloudRequestId,
            cloudRequestedName: existing?.cloudRequestedName,
            syncState: 'synced'
        };
    }

    async function upsertRemoteRoom(remote, preferredRoom = null) {
        const room = mapRemoteRoom(remote, preferredRoom);
        return saveRoomLocally(room);
    }

    function mapRemoteMessage(remote, localRoomId = null) {
        if (!remote || typeof remote.id !== 'string') return null;

        const roomId = localRoomId ?? state.rooms.find((room) => room.remoteId === remote.room_id)?.id;
        if (!roomId) return null;

        const existing = getMessages(roomId).find((message) => message.remoteId === remote.id
            || (typeof remote.client_message_id === 'string' && message.clientMessageId === remote.client_message_id)) ?? null;
        const createdAt = typeof remote.created_at === 'string' ? remote.created_at : existing?.clientCreatedAt ?? now();
        const canonical = state.engine.createMessage(
            existing?.id ?? `remote_message_${remote.id}`,
            roomId,
            typeof remote.sender_public_id === 'string' ? remote.sender_public_id : existing?.authorId ?? 'unknown-user',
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
            syncState: 'synced'
        };
    }

    async function upsertRemoteMessage(remote, localRoomId = null) {
        const message = mapRemoteMessage(remote, localRoomId);
        if (!message) return null;
        return saveMessageLocally(message);
    }

    async function upsertCloudProfile(remote) {
        if (!remote || !state.profile) return state.profile;

        const canonical = state.engine.normalizeProfile(
            state.profile.id,
            typeof remote.display_name === 'string' ? remote.display_name : state.profile.displayName,
            state.profile.createdAt
        );
        const profile = {
            ...state.profile,
            ...canonical,
            authKind: 'cloud_guest',
            remotePublicId: typeof remote.public_id === 'string' ? remote.public_id : state.profile.remotePublicId,
            username: typeof remote.username === 'string' ? remote.username : state.profile.username,
            cloudCreatedAt: typeof remote.created_at === 'string' ? remote.created_at : state.profile.cloudCreatedAt
        };

        await state.repository.saveProfile(profile);
        state.profile = profile;
        return profile;
    }

    async function setRoomSyncState(room, syncState) {
        return saveRoomLocally({ ...room, syncState });
    }

    async function setMessageSyncState(message, syncState) {
        return saveMessageLocally({ ...message, syncState });
    }

    function roomCreatePayload(room, password = '') {
        return {
            clientRequestId: room.cloudRequestId,
            name: room.cloudRequestedName ?? room.name,
            accessMode: room.accessMode,
            aiMode: room.aiEnabled ? 'on_demand' : 'off',
            ...(password ? { password } : {})
        };
    }

    async function syncRoomCreate(room, outboxItem = null) {
        if (!state.cloudReady || !room?.cloudRequestId || room.remoteId) return room;

        const result = await state.cloud.createRoom(roomCreatePayload(room));
        const syncedRoom = await upsertRemoteRoom(result.room, room);
        if (outboxItem) await state.repository.removeOutboxItem(outboxItem.id);
        return syncedRoom;
    }

    async function syncQueuedMessage(message, outboxItem = null) {
        const room = state.rooms.find((candidate) => candidate.id === message.roomId);
        if (!state.cloudReady || !room?.remoteId || !message.clientMessageId) return message;

        const result = await state.cloud.sendMessage({
            roomId: room.remoteId,
            clientMessageId: message.clientMessageId,
            body: message.body
        });
        const syncedMessage = await upsertRemoteMessage(result.message, room.id);
        if (outboxItem) await state.repository.removeOutboxItem(outboxItem.id);
        return syncedMessage;
    }

    async function flushCloudOutbox() {
        if (!state.cloudReady) return;

        const snapshot = await state.repository.snapshot();
        const queued = [...snapshot.outbox].sort((left, right) => left.createdAt.localeCompare(right.createdAt));

        for (const item of queued) {
            if (item.operationType === 'room.create') {
                const room = state.rooms.find((candidate) => candidate.id === item.entityId);
                if (!room || room.remoteId) {
                    await state.repository.removeOutboxItem(item.id);
                    continue;
                }

                try {
                    await syncRoomCreate(room, item);
                } catch (error) {
                    if (isPermanentCloudFailure(error)) {
                        await setRoomSyncState(room, 'failed');
                        await state.repository.removeOutboxItem(item.id);
                    }
                }
            }

            if (item.operationType === 'message.send') {
                const message = getMessages(item.roomId).find((candidate) => candidate.id === item.entityId);
                if (!message?.clientMessageId) continue;

                try {
                    await syncQueuedMessage(message, item);
                } catch (error) {
                    if (isPermanentCloudFailure(error)) {
                        await setMessageSyncState(message, 'failed');
                        await state.repository.removeOutboxItem(item.id);
                    }
                }
            }
        }
    }

    async function stopCloudSubscription() {
        if (!state.cloud || !state.cloudSubscriptionRoomId) return;
        await state.cloud.unsubscribe();
        state.cloudSubscriptionRoomId = null;
    }

    async function loadCloudRoom(room, announce = true) {
        if (!state.cloudReady || !room?.remoteId) return;

        const selectedRoomId = room.id;
        const result = await state.cloud.listMessages(room.remoteId);
        for (const remoteMessage of result.messages ?? []) {
            await upsertRemoteMessage(remoteMessage, selectedRoomId);
        }

        if (state.activeRoomId !== selectedRoomId) return;

        await state.cloud.subscribeToRoom(room.remoteId, (remoteMessage) => {
            void upsertRemoteMessage(remoteMessage, selectedRoomId)
                .then(() => {
                    if (state.activeRoomId === selectedRoomId) {
                        renderRoomList();
                        renderMessages();
                    }
                })
                .catch((error) => setStatus(`Could not receive a cloud message: ${messageForError(error)}`, true));
        });
        state.cloudSubscriptionRoomId = selectedRoomId;
        renderRoomList();
        renderMessages();
        if (announce) setStatus('Cloud room connected. New messages update automatically.');
    }

    function cloudUnavailableMessage(error) {
        const detail = messageForError(error);
        if (/anonymous/i.test(detail)) {
            return 'Cloud guest accounts are not enabled yet. Your local chat is still available.';
        }
        if (/network|fetch|offline/i.test(detail)) {
            return 'Cloud chat is offline. Your local chat is still available.';
        }
        return `Cloud chat is not ready yet. Your local chat is still available. (${detail})`;
    }

    async function connectCloud({ quiet = false } = {}) {
        if (!cloudIsConfigured()) return false;
        if (state.cloudReady) return true;
        if (state.cloudConnectPromise) return state.cloudConnectPromise;

        const connection = (async () => {
            state.cloud ??= new window.CloudChatAdapter(window.ChatCloudConfig);
            try {
                const bootstrap = await state.cloud.connect();
                await upsertCloudProfile(bootstrap.profile);
                for (const remoteRoom of bootstrap.rooms ?? []) {
                    await upsertRemoteRoom(remoteRoom);
                }

                state.cloudReady = true;
                render();
                const activeRoom = getActiveRoom();
                if (activeRoom?.remoteId) await loadCloudRoom(activeRoom, false);
                await flushCloudOutbox();
                if (!quiet) setStatus('Cloud chat connected. New cloud rooms and messages will synchronize automatically.');
                return true;
            } catch (error) {
                state.cloudReady = false;
                try {
                    await stopCloudSubscription();
                } catch {
                    state.cloudSubscriptionRoomId = null;
                }
                renderProfile();
                if (!quiet) setStatus(cloudUnavailableMessage(error), true);
                return false;
            }
        })();

        state.cloudConnectPromise = connection;
        try {
            return await connection;
        } finally {
            state.cloudConnectPromise = null;
        }
    }

    async function selectRoom(roomId) {
        if (roomId === state.activeRoomId || !state.rooms.some((room) => room.id === roomId)) return;

        state.activeRoomId = roomId;
        try {
            await state.repository.saveActiveRoom(roomId);
            render();
            const room = getActiveRoom();
            if (room?.remoteId && state.cloudReady) {
                setStatus('Loading cloud messages…');
                await loadCloudRoom(room);
            } else {
                await stopCloudSubscription();
                setStatus(room?.syncState === 'pending'
                    ? 'Room switched. This room will be created online when cloud chat reconnects.'
                    : 'Room switched. This room is stored locally.');
            }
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

    function clearJoinRoomFormError() {
        dom.joinRoomFormError.textContent = '';
    }

    function openJoinRoomDialog() {
        if (!state.cloudReady) {
            setStatus('Connect to cloud chat before joining a shared room.', true);
            return;
        }

        dom.joinRoomForm.reset();
        clearJoinRoomFormError();
        dom.joinRoomDialog.showModal();
        dom.joinRoomId.focus();
    }

    function closeJoinRoomDialog() {
        dom.joinRoomForm.reset();
        if (dom.joinRoomDialog.open) dom.joinRoomDialog.close();
    }

    async function joinRoom(event) {
        event.preventDefault();
        clearJoinRoomFormError();

        if (!state.cloudReady) {
            dom.joinRoomFormError.textContent = 'Cloud chat is not connected yet. Please try again in a moment.';
            return;
        }

        const roomPublicId = dom.joinRoomId.value.trim();
        const password = dom.joinRoomPassword.value;
        if (!roomPublicId) {
            dom.joinRoomFormError.textContent = 'Enter the room ID shared by the room owner.';
            return;
        }
        if (roomPublicId.length > 120) {
            dom.joinRoomFormError.textContent = 'That room ID is too long.';
            return;
        }

        const passwordError = joinPasswordError(password);
        if (passwordError) {
            dom.joinRoomFormError.textContent = passwordError;
            return;
        }

        dom.joinRoomSubmitButton.disabled = true;
        try {
            const result = await state.cloud.joinRoom({
                roomPublicId,
                ...(password ? { password } : {})
            });
            const room = await upsertRemoteRoom(result.room);
            state.activeRoomId = room.id;
            await state.repository.saveActiveRoom(room.id);
            closeJoinRoomDialog();
            render();
            setStatus('Joined the room. Loading its cloud messages…');

            try {
                await loadCloudRoom(room, false);
                setStatus(`Joined ${room.name}. New messages will update automatically.`);
            } catch (error) {
                setStatus(`Joined ${room.name}, but could not load its messages: ${messageForError(error)}`, true);
            }
        } catch (error) {
            dom.joinRoomFormError.textContent = messageForError(error);
        } finally {
            dom.joinRoomSubmitButton.disabled = false;
        }
    }

    async function saveRoom(event) {
        event.preventDefault();
        clearRoomFormError();

        const previous = dom.roomFormMode.value === 'edit' ? getActiveRoom() : null;
        const accessMode = dom.roomAccess.value;
        const providedPassword = dom.roomPassword.value;
        const requestedName = dom.roomName.value.trim();
        const passwordConfigured = accessMode === 'password'
            && (providedPassword.length >= 8 || Boolean(previous?.remoteId && previous?.passwordConfigured));

        if (accessMode === 'password' && !passwordConfigured) {
            dom.roomFormError.textContent = 'Use at least 8 characters for a password-protected room.';
            return;
        }
        if (accessMode === 'password' && !state.cloudReady) {
            dom.roomFormError.textContent = 'Password-protected rooms need an active cloud connection. The password is never stored locally.';
            return;
        }
        if (previous?.remoteId && !state.cloudReady) {
            dom.roomFormError.textContent = 'Cloud room settings need an active cloud connection.';
            return;
        }

        try {
            const updatedAt = now();
            if (previous?.remoteId) {
                const result = await state.cloud.updateRoom({
                    roomId: previous.remoteId,
                    name: requestedName,
                    accessMode,
                    aiMode: dom.roomAiEnabled.checked ? 'on_demand' : 'off',
                    ...(providedPassword ? { password: providedPassword } : {})
                });
                const room = await upsertRemoteRoom(result.room, previous);
                state.activeRoomId = room.id;
                await state.repository.saveActiveRoom(room.id);
                closeRoomDialog();
                render();
                setStatus('Room settings saved to the cloud.');
                return;
            }

            const canonical = state.engine.createRoom(
                previous?.id ?? createId('room'),
                requestedName,
                state.profile.id,
                accessMode,
                passwordConfigured,
                dom.roomAiEnabled.checked,
                previous?.createdAt ?? updatedAt,
                updatedAt
            );

            if (accessMode === 'password') {
                const cloudRoom = {
                    ...previous,
                    ...canonical,
                    cloudRequestId: cloudUuid(),
                    cloudRequestedName: requestedName,
                    syncState: 'pending'
                };
                const result = await state.cloud.createRoom(roomCreatePayload(cloudRoom, providedPassword));
                const room = await upsertRemoteRoom(result.room, cloudRoom);
                state.activeRoomId = room.id;
                await state.repository.saveActiveRoom(room.id);
                closeRoomDialog();
                render();
                setStatus('Password-protected room created in the cloud.');
                return;
            }

            const shouldQueueForCloud = cloudIsConfigured();
            const cloudRequestId = shouldQueueForCloud
                ? (previous?.syncState === 'pending' && previous.cloudRequestId ? previous.cloudRequestId : cloudUuid())
                : null;
            const room = {
                ...previous,
                ...canonical,
                ...(cloudRequestId ? {
                    cloudRequestId,
                    cloudRequestedName: requestedName,
                    syncState: 'pending'
                } : { syncState: 'local' })
            };
            let outboxItem = null;

            if (cloudRequestId) {
                const snapshot = await state.repository.snapshot();
                outboxItem = snapshot.outbox.find((item) => item.operationType === 'room.create' && item.entityId === room.id) ?? null;
                if (outboxItem) {
                    await saveRoomLocally(room);
                } else {
                    outboxItem = {
                        id: createId('outbox'),
                        operationType: 'room.create',
                        entityId: room.id,
                        createdAt: room.createdAt,
                        retryCount: 0
                    };
                    await state.repository.saveRoomAndOutbox(room, outboxItem);
                    replaceRoomInState(room);
                }
            } else {
                await saveRoomLocally(room);
            }

            state.activeRoomId = room.id;
            await state.repository.saveActiveRoom(room.id);
            closeRoomDialog();
            render();

            if (state.cloudReady && outboxItem) {
                try {
                    await syncRoomCreate(room, outboxItem);
                    render();
                    setStatus(previous ? 'Room settings saved and synchronized.' : 'Room created in the cloud.');
                    return;
                } catch (error) {
                    if (isPermanentCloudFailure(error)) {
                        await setRoomSyncState(room, 'failed');
                        await state.repository.removeOutboxItem(outboxItem.id);
                    }
                }
            }

            setStatus(outboxItem
                ? 'Room saved locally and queued for cloud creation.'
                : (previous ? 'Room settings saved locally.' : 'Room created locally.'));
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
            const requestedUsername = dom.profileUsername.value.trim().toLowerCase();
            if (state.cloudReady) {
                const result = await state.cloud.updateProfile({
                    displayName: requestedName,
                    ...(requestedUsername && requestedUsername !== state.profile.username ? { username: requestedUsername } : {})
                });
                await upsertCloudProfile(result.profile);
                renderProfile();
                setStatus('Profile saved to your cloud account.');
                return;
            }

            const canonical = state.engine.normalizeProfile(state.profile.id, requestedName, state.profile.createdAt);
            const profile = {
                ...state.profile,
                ...canonical,
                username: state.profile.username,
                remotePublicId: state.profile.remotePublicId,
                cloudCreatedAt: state.profile.cloudCreatedAt,
                authKind: state.profile.authKind
            };
            await state.repository.saveProfile(profile);
            state.profile = profile;
            renderProfile();
            setStatus('Display name saved locally. It is not globally unique until cloud identity is connected.');
        } catch (error) {
            dom.profileName.value = state.profile.displayName;
            dom.profileUsername.value = state.profile.username ?? '';
            setStatus(messageForError(error), true);
        }
    }

    async function sendMessage(event) {
        event.preventDefault();
        const body = dom.messageInput.value.trim();
        const room = getActiveRoom();
        if (!body || !room) return;

        try {
            const shouldQueueForCloud = Boolean(room.remoteId && cloudIsConfigured());
            const canonical = state.engine.createMessage(
                createId('message'),
                room.id,
                state.profile.id,
                state.profile.displayName,
                body,
                now(),
                shouldQueueForCloud ? 'pending' : 'local'
            );
            const message = {
                ...canonical,
                ...(shouldQueueForCloud ? { clientMessageId: cloudUuid() } : {})
            };
            let outboxItem = null;

            if (shouldQueueForCloud) {
                outboxItem = {
                    id: createId('outbox'),
                    operationType: 'message.send',
                    entityId: message.id,
                    roomId: room.id,
                    createdAt: message.clientCreatedAt,
                    retryCount: 0
                };
                await state.repository.saveMessageAndOutbox(message, outboxItem);
                replaceMessageInState(message);
            } else {
                await saveMessageLocally(message);
            }

            dom.messageInput.value = '';
            renderRoomList();
            renderMessages();

            if (state.cloudReady && outboxItem) {
                try {
                    await syncQueuedMessage(message, outboxItem);
                    renderRoomList();
                    renderMessages();
                    setStatus('Message synchronized to the cloud.');
                    dom.messageInput.focus();
                    return;
                } catch (error) {
                    if (isPermanentCloudFailure(error)) {
                        await setMessageSyncState(message, 'failed');
                        await state.repository.removeOutboxItem(outboxItem.id);
                    }
                }
            }

            setStatus(outboxItem
                ? 'Message saved locally and queued for cloud sync.'
                : 'Message saved locally. This local-only room will not upload it automatically.');
            dom.messageInput.focus();
        } catch (error) {
            setStatus(`Could not save the message: ${messageForError(error)}`, true);
        }
    }

    function bindEvents() {
        dom.profileName.addEventListener('change', saveProfile);
        dom.profileUsername.addEventListener('change', saveProfile);
        dom.createRoomButton.addEventListener('click', () => openRoomDialog('create'));
        dom.joinRoomButton.addEventListener('click', openJoinRoomDialog);
        dom.editRoomButton.addEventListener('click', () => openRoomDialog('edit'));
        dom.roomAccess.addEventListener('change', setPasswordVisibility);
        dom.roomForm.addEventListener('submit', saveRoom);
        dom.closeRoomDialogButton.addEventListener('click', closeRoomDialog);
        dom.cancelRoomButton.addEventListener('click', closeRoomDialog);
        dom.roomDialog.addEventListener('close', () => {
            dom.roomPassword.value = '';
            clearRoomFormError();
        });
        dom.joinRoomForm.addEventListener('submit', joinRoom);
        dom.closeJoinRoomDialogButton.addEventListener('click', closeJoinRoomDialog);
        dom.cancelJoinRoomButton.addEventListener('click', closeJoinRoomDialog);
        dom.joinRoomDialog.addEventListener('close', () => {
            dom.joinRoomForm.reset();
            clearJoinRoomFormError();
        });
        dom.messageForm.addEventListener('submit', sendMessage);
        window.addEventListener('online', () => {
            void connectCloud();
        });
        window.addEventListener('offline', () => {
            state.cloudReady = false;
            renderProfile();
            setStatus('You are offline. New local messages remain safe in this browser.');
        });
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
        setStatus(cloudIsConfigured()
            ? 'Local chat is ready. Connecting to your temporary cloud profile…'
            : 'Local chat is ready. Rooms and messages are stored in this browser only.');
        dom.messageInput.focus();
        if (cloudIsConfigured()) {
            void connectCloud();
        }
    }

    start().catch((error) => {
        console.error(error);
        setStatus(`Chat could not start: ${messageForError(error)}`, true);
    });
})();
