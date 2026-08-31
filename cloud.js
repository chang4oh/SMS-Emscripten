(() => {
    const PROFILE_PREPARING = /account profile is still being prepared/i;
    const MANUAL_LINKING_DISABLED = /manual\s+link/i;
    const REALTIME_READY_TIMEOUT_MS = 12_000;

    const wait = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

    function cloudUuid() {
        if (crypto.randomUUID) return crypto.randomUUID();
        const values = new Uint32Array(4);
        crypto.getRandomValues(values);
        const hex = Array.from(values, (value) => value.toString(16).padStart(8, '0')).join('');
        return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-4' + hex.slice(13, 16)
            + '-8' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
    }

    function requestError(message, status) {
        const error = new Error(message);
        error.status = status;
        return error;
    }

    function messageForCloudError(payload, fallback) {
        return typeof payload?.error === 'string' ? payload.error : fallback;
    }

    function accountLinkingError(error) {
        if (MANUAL_LINKING_DISABLED.test(String(error?.message ?? error ?? ''))) {
            return new Error('Account conversion is not enabled yet. Turn on Manual Linking in Supabase Auth, then try again.');
        }
        return error;
    }

    function authSnapshot(session, event = 'INITIAL_SESSION', isPasswordRecovery = false) {
        const user = session?.user ?? null;
        return {
            event,
            userId: user?.id ?? null,
            isAnonymous: user?.is_anonymous !== false,
            email: user?.email ?? null,
            isPasswordRecovery,
            session: session ?? null
        };
    }

    class CloudChatAdapter {
        #config;
        #client = null;
        #channel = null;
        #authSubscription = null;
        #authListeners = new Set();
        #session = null;
        #connected = false;
        #passwordRecovery = false;
        #clientSessionId = cloudUuid();

        constructor(config) {
            this.#config = config ?? {};
        }

        get isConfigured() {
            return Boolean(this.#config.enabled && this.#config.url && this.#config.publishableKey);
        }

        get isConnected() {
            return this.#connected;
        }

        getAuthState() {
            return authSnapshot(this.#session, 'INITIAL_SESSION', this.#passwordRecovery);
        }

        onAuthChange(listener) {
            if (typeof listener !== 'function') throw new Error('Auth listener must be a function.');
            this.#authListeners.add(listener);
            return () => this.#authListeners.delete(listener);
        }

        #publishAuth(event, session) {
            if (event === 'PASSWORD_RECOVERY') this.#passwordRecovery = true;
            // Supabase can emit SIGNED_IN again while a recovery session is being
            // restored. Keep the recovery state latched until the password change
            // succeeds (which emits USER_UPDATED) or the user signs out.
            if (event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
                this.#passwordRecovery = false;
            }
            this.#session = session ?? null;
            this.#connected = Boolean(session);
            const snapshot = authSnapshot(this.#session, event, this.#passwordRecovery);
            for (const listener of this.#authListeners) {
                try {
                    listener(snapshot);
                } catch (error) {
                    console.error('Cloud auth listener failed', error);
                }
            }
        }

        #createClient() {
            if (this.#client) return this.#client;
            if (!this.isConfigured) throw new Error('Cloud chat is not configured for this build.');

            const createClient = window.supabase?.createClient;
            if (typeof createClient !== 'function') throw new Error('The cloud chat library did not load.');

            this.#client = createClient(this.#config.url, this.#config.publishableKey, {
                auth: {
                    autoRefreshToken: true,
                    persistSession: true,
                    detectSessionInUrl: true
                }
            });

            const { data } = this.#client.auth.onAuthStateChange((event, session) => {
                // Supabase cautions that this callback should finish synchronously.
                // The app schedules any loading/reconciliation work after receiving
                // this small immutable snapshot.
                this.#publishAuth(event, session);
            });
            this.#authSubscription = data.subscription;
            return this.#client;
        }

        async initialize({ createGuest = true } = {}) {
            const client = this.#createClient();
            const { data, error } = await client.auth.getSession();
            if (error) throw error;

            let session = data.session;
            if (!session && createGuest) {
                const result = await client.auth.signInAnonymously();
                if (result.error || !result.data.session) {
                    throw result.error ?? new Error('A temporary cloud profile could not be created.');
                }
                session = result.data.session;
            }

            this.#publishAuth('INITIAL_SESSION', session);
            return authSnapshot(session, 'INITIAL_SESSION', this.#passwordRecovery);
        }

        async bootstrap() {
            let lastError;
            for (let attempt = 0; attempt < 4; attempt += 1) {
                try {
                    return await this.request('bootstrap');
                } catch (error) {
                    lastError = error;
                    const message = error instanceof Error ? error.message : String(error);
                    if (!PROFILE_PREPARING.test(message) || attempt === 3) throw error;
                    await wait(250 * (attempt + 1));
                }
            }
            throw lastError ?? new Error('Cloud chat could not prepare your profile.');
        }

        async request(action, payload = {}) {
            const client = this.#createClient();
            const { data, error: sessionError } = await client.auth.getSession();
            const session = data.session;
            if (sessionError || !session) {
                this.#publishAuth('SIGNED_OUT', null);
                throw new Error('Your cloud session has expired.');
            }

            this.#session = session;
            const response = await fetch(this.#config.url + '/functions/v1/chat-api', {
                method: 'POST',
                headers: {
                    apikey: this.#config.publishableKey,
                    Authorization: 'Bearer ' + session.access_token,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ action, ...payload })
            });

            const result = await response.json().catch(() => null);
            if (!response.ok) {
                if (response.status === 401) this.#publishAuth('SIGNED_OUT', null);
                throw requestError(
                    messageForCloudError(result, 'Cloud chat request failed (' + response.status + ').'),
                    response.status
                );
            }
            return result;
        }

        async heartbeat() {
            return this.request('heartbeat', { clientSessionId: this.#clientSessionId });
        }

        async beginEmailUpgrade(email, redirectTo = window.location.origin) {
            const client = this.#createClient();
            const state = this.getAuthState();
            if (!state.userId || !state.isAnonymous) {
                throw new Error('Only a guest profile can be upgraded this way.');
            }
            const { error } = await client.auth.updateUser({ email }, { emailRedirectTo: redirectTo });
            if (error) throw accountLinkingError(error);
            return { confirmationRequired: true };
        }

        async setPassword(password) {
            const client = this.#createClient();
            const state = this.getAuthState();
            if (!state.userId || state.isAnonymous) {
                throw new Error('Confirm your email before setting a password.');
            }
            const { error } = await client.auth.updateUser({ password });
            if (error) throw error;
            this.#passwordRecovery = false;
            return { updated: true };
        }

        async requestPasswordReset(email, redirectTo = window.location.origin) {
            const client = this.#createClient();
            const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
            if (error) throw error;
            return { requested: true };
        }

        async signInWithPassword(email, password) {
            const client = this.#createClient();
            const { data, error } = await client.auth.signInWithPassword({ email, password });
            if (error || !data.session) throw error ?? new Error('Could not sign in.');
            return authSnapshot(data.session, 'SIGNED_IN');
        }

        async linkGoogleIdentity(redirectTo = window.location.origin) {
            const client = this.#createClient();
            const state = this.getAuthState();
            if (!state.userId || !state.isAnonymous) {
                throw new Error('Only a guest profile can be linked this way.');
            }
            const { data, error } = await client.auth.linkIdentity({
                provider: 'google',
                options: { redirectTo }
            });
            if (error) throw accountLinkingError(error);
            return data;
        }

        async signInWithGoogle(redirectTo = window.location.origin) {
            const client = this.#createClient();
            const { data, error } = await client.auth.signInWithOAuth({
                provider: 'google',
                options: { redirectTo }
            });
            if (error) throw error;
            return data;
        }

        async signOut() {
            const client = this.#createClient();
            await this.unsubscribe();
            const { error } = await client.auth.signOut();
            if (error) throw error;
            this.#publishAuth('SIGNED_OUT', null);
        }

        createRoom(payload) {
            return this.request('create_room', {
                ...payload,
                clientRequestId: payload.clientRequestId ?? cloudUuid()
            });
        }

        updateRoom(payload) {
            return this.request('update_room', payload);
        }

        joinRoom(payload) {
            return this.request('join_room', payload);
        }

        updateProfile(payload) {
            return this.request('update_profile', payload);
        }

        listPublicRooms(query = '') {
            return this.request('list_public_rooms', { query });
        }

        listMessages(roomId, before = null) {
            return this.request('list_messages', {
                roomId,
                ...(before ? { before } : {})
            });
        }

        sendMessage(payload) {
            return this.request('send_message', payload);
        }

        listRoomMembers(roomId) {
            return this.request('list_room_members', { roomId });
        }

        listAiUsers(roomId) {
            return this.request('list_ai_users', { roomId });
        }

        addAiUser(payload) {
            return this.request('add_ai_user', payload);
        }

        updateAiUser(payload) {
            return this.request('update_ai_user', payload);
        }

        removeAiUser(payload) {
            return this.request('remove_ai_user', payload);
        }

        listFriends() {
            return this.request('list_friends');
        }

        requestFriend(uniqueId) {
            return this.request('request_friend', { uniqueId });
        }

        acceptFriend(uniqueId) {
            return this.request('accept_friend', { uniqueId });
        }

        removeFriend(uniqueId) {
            return this.request('remove_friend', { uniqueId });
        }

        getProfile(uniqueId) {
            return this.request('get_profile', { uniqueId });
        }

        platformMetrics() {
            return this.request('platform_metrics');
        }

        setMemberRole(payload) {
            return this.request('set_member_role', payload);
        }

        transferHost(payload) {
            return this.request('transfer_host', payload);
        }

        removeMember(payload) {
            return this.request('remove_member', payload);
        }

        banMember(payload) {
            return this.request('ban_member', payload);
        }

        unbanMember(payload) {
            return this.request('unban_member', payload);
        }

        listRoomBans(roomId) {
            return this.request('list_room_bans', { roomId });
        }

        listRoomModerationEvents(roomId) {
            return this.request('list_room_moderation_events', { roomId });
        }

        leaveRoom(roomId) {
            return this.request('leave_room', { roomId });
        }

        deleteRoom(roomId) {
            return this.request('delete_room', { roomId });
        }

        async subscribeToRoom(roomId, onMessage) {
            const client = this.#createClient();
            if (typeof onMessage !== 'function') throw new Error('A room message listener is required.');
            await this.unsubscribe();
            const channel = client
                .channel('room:' + roomId + ':messages')
                .on('postgres_changes', {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'message_events',
                    filter: 'room_id=eq.' + roomId
                }, (payload) => {
                    try {
                        onMessage(payload.new);
                    } catch (error) {
                        console.error('Cloud room message listener failed', error);
                    }
                });
            this.#channel = channel;
            try {
                await new Promise((resolve, reject) => {
                    let settled = false;
                    const finish = (callback, value) => {
                        if (settled) return;
                        settled = true;
                        window.clearTimeout(timeout);
                        callback(value);
                    };
                    const timeout = window.setTimeout(() => {
                        finish(reject, new Error('Live room updates took too long to connect.'));
                    }, REALTIME_READY_TIMEOUT_MS);

                    channel.subscribe((status) => {
                        if (status === 'SUBSCRIBED') {
                            finish(resolve);
                        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                            finish(reject, new Error('Live room updates could not connect (' + String(status).toLowerCase() + ').'));
                        }
                    });
                });
            } catch (error) {
                if (this.#channel === channel) this.#channel = null;
                await client.removeChannel(channel).catch(() => {});
                throw error;
            }
        }

        async unsubscribe() {
            if (!this.#channel || !this.#client) return;
            const channel = this.#channel;
            this.#channel = null;
            await this.#client.removeChannel(channel);
        }

        async dispose() {
            await this.unsubscribe();
            this.#authSubscription?.unsubscribe();
            this.#authSubscription = null;
            this.#authListeners.clear();
        }
    }

    window.CloudChatAdapter = CloudChatAdapter;
    window.createCloudUuid = cloudUuid;
})();
