(() => {
    const PROFILE_PREPARING = /account profile is still being prepared/i;

    const wait = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

    function cloudUuid() {
        if (crypto.randomUUID) return crypto.randomUUID();

        const values = new Uint32Array(4);
        crypto.getRandomValues(values);
        const hex = Array.from(values, (value) => value.toString(16).padStart(8, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    }

    function messageForCloudError(payload, fallback) {
        return typeof payload?.error === 'string' ? payload.error : fallback;
    }

    function requestError(message, status) {
        const error = new Error(message);
        error.status = status;
        return error;
    }

    class CloudChatAdapter {
        #config;
        #client = null;
        #channel = null;
        #connected = false;

        constructor(config) {
            this.#config = config ?? {};
        }

        get isConfigured() {
            return Boolean(this.#config.enabled && this.#config.url && this.#config.publishableKey);
        }

        get isConnected() {
            return this.#connected;
        }

        async connect() {
            if (!this.isConfigured) {
                throw new Error('Cloud chat is not configured for this build.');
            }

            const createClient = window.supabase?.createClient;
            if (typeof createClient !== 'function') {
                throw new Error('The cloud chat library did not load.');
            }

            this.#client ??= createClient(this.#config.url, this.#config.publishableKey, {
                auth: {
                    autoRefreshToken: true,
                    persistSession: true,
                    detectSessionInUrl: true
                }
            });

            let { data: { session }, error } = await this.#client.auth.getSession();
            if (error) throw error;

            if (!session) {
                const result = await this.#client.auth.signInAnonymously();
                if (result.error || !result.data.session) {
                    throw result.error ?? new Error('A temporary cloud profile could not be created.');
                }
                session = result.data.session;
            }

            this.#connected = true;
            try {
                return await this.#bootstrapWithRetry();
            } catch (error) {
                this.#connected = false;
                throw error;
            }
        }

        async #bootstrapWithRetry() {
            let lastError;
            for (let attempt = 0; attempt < 4; attempt += 1) {
                try {
                    return await this.request('bootstrap');
                } catch (error) {
                    lastError = error;
                    if (!PROFILE_PREPARING.test(error instanceof Error ? error.message : String(error)) || attempt === 3) {
                        throw error;
                    }
                    await wait(250 * (attempt + 1));
                }
            }

            throw lastError ?? new Error('Cloud chat could not prepare your profile.');
        }

        async request(action, payload = {}) {
            if (!this.#client) throw new Error('Cloud chat is not connected.');

            const { data: { session }, error: sessionError } = await this.#client.auth.getSession();
            if (sessionError || !session) {
                this.#connected = false;
                throw new Error('Your cloud session has expired.');
            }

            const response = await fetch(`${this.#config.url}/functions/v1/chat-api`, {
                method: 'POST',
                headers: {
                    apikey: this.#config.publishableKey,
                    Authorization: `Bearer ${session.access_token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ action, ...payload })
            });

            const result = await response.json().catch(() => null);
            if (!response.ok) {
                if (response.status === 401) this.#connected = false;
                throw requestError(
                    messageForCloudError(result, `Cloud chat request failed (${response.status}).`),
                    response.status
                );
            }

            return result;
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

        listMessages(roomId) {
            return this.request('list_messages', { roomId });
        }

        sendMessage(payload) {
            return this.request('send_message', payload);
        }

        async subscribeToRoom(roomId, onMessage) {
            if (!this.#client) return;
            await this.unsubscribe();

            this.#channel = this.#client
                .channel(`room:${roomId}:messages`)
                .on('postgres_changes', {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'message_events',
                    filter: `room_id=eq.${roomId}`
                }, (payload) => onMessage(payload.new))
                .subscribe();
        }

        async unsubscribe() {
            if (!this.#channel || !this.#client) return;
            await this.#client.removeChannel(this.#channel);
            this.#channel = null;
        }
    }

    window.CloudChatAdapter = CloudChatAdapter;
    window.createCloudUuid = cloudUuid;
})();
