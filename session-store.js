(() => {
    // Relay is an online-only product. This small, volatile store lets the
    // interface reconcile paged server responses during one browser session
    // without writing chat data, drafts, rooms, or an outbox to IndexedDB or
    // localStorage.
    //
    // A specified missing channel id is deliberately treated as one
    // legacy/default channel. It is never treated as a wildcard in a
    // channel-specific read, so cached history from one channel cannot appear
    // in another after the channels rollout.
    const DEFAULT_CHANNEL_KEY = '__relay_default_channel__';

    function normalizedId(value) {
        const id = typeof value === 'string' ? value.trim() : '';
        return id || null;
    }

    function messageRoomId(message) {
        return normalizedId(message?.roomId ?? message?.room_id);
    }

    function messageChannelId(message, fallback = null) {
        return normalizedId(message?.channelId ?? message?.channel_id ?? fallback);
    }

    function channelKey(channelId) {
        return normalizedId(channelId) ?? DEFAULT_CHANNEL_KEY;
    }

    function messageMatchesChannel(message, channelId) {
        return channelKey(messageChannelId(message)) === channelKey(channelId);
    }

    function bindMessageChannel(message, channelId = null) {
        if (!message || typeof message !== 'object') return message;
        const resolvedChannelId = messageChannelId(message, channelId);
        if (!resolvedChannelId || message.channelId === resolvedChannelId) return message;
        return { ...message, channelId: resolvedChannelId };
    }

    function channelRoomId(channel) {
        return normalizedId(channel?.roomId ?? channel?.room_id);
    }

    function channelSort(left, right) {
        const leftPosition = Number.isFinite(Number(left?.position)) ? Number(left.position) : Number.MAX_SAFE_INTEGER;
        const rightPosition = Number.isFinite(Number(right?.position)) ? Number(right.position) : Number.MAX_SAFE_INTEGER;
        return leftPosition - rightPosition
            || String(left?.name ?? '').localeCompare(String(right?.name ?? ''))
            || String(left?.id ?? '').localeCompare(String(right?.id ?? ''));
    }

    function messageSort(left, right) {
        return String(left?.clientCreatedAt ?? left?.createdAt ?? '').localeCompare(String(right?.clientCreatedAt ?? right?.createdAt ?? ''))
            || String(left?.id ?? '').localeCompare(String(right?.id ?? ''));
    }

    class SessionChatStore {
        #scope = null;
        #profile = null;
        #rooms = new Map();
        #channels = new Map();
        #messages = new Map();
        #outbox = new Map();
        #activeRoomId = null;
        #activeChannelId = null;

        get scope() {
            return this.#scope;
        }

        async open(scopeId) {
            const scope = String(scopeId ?? '').trim();
            if (!scope) throw new Error('An authenticated account is required.');
            if (scope === this.#scope) return;
            this.#scope = scope;
            this.#profile = null;
            this.#rooms.clear();
            this.#channels.clear();
            this.#messages.clear();
            this.#outbox.clear();
            this.#activeRoomId = null;
            this.#activeChannelId = null;
        }

        close() {
            this.#scope = null;
            this.#profile = null;
            this.#rooms.clear();
            this.#channels.clear();
            this.#messages.clear();
            this.#outbox.clear();
            this.#activeRoomId = null;
            this.#activeChannelId = null;
        }

        #requireOpen() {
            if (!this.#scope) throw new Error('The online session store is not open.');
        }

        #saveChannel(channel) {
            const roomId = channelRoomId(channel);
            const channelId = normalizedId(channel?.id);
            if (!roomId || !channelId) return false;
            const channels = this.#channels.get(roomId) ?? new Map();
            channels.set(channelId, channel);
            this.#channels.set(roomId, channels);
            return true;
        }

        #saveChannels(channels) {
            if (!Array.isArray(channels)) return;
            for (const channel of channels) this.#saveChannel(channel);
        }

        async snapshot(options = null) {
            this.#requireOpen();
            const roomId = normalizedId(options?.roomId);
            const hasScopedRoom = Boolean(roomId);
            // A room-only snapshot is intentionally a complete room archive.
            // A caller must explicitly provide channelId (including null for
            // the legacy/default channel) to request a single conversation.
            const hasScopedChannel = hasScopedRoom
                && Object.prototype.hasOwnProperty.call(options ?? {}, 'channelId');
            const scopedChannelId = normalizedId(options?.channelId);
            const messages = Array.from(this.#messages.values())
                .filter((message) => !hasScopedRoom || messageRoomId(message) === roomId)
                .filter((message) => !hasScopedChannel || messageMatchesChannel(message, scopedChannelId))
                .sort(messageSort);
            const outbox = Array.from(this.#outbox.values())
                .filter((item) => !hasScopedRoom || messageRoomId(item) === roomId)
                .filter((item) => !hasScopedChannel || messageMatchesChannel(item, scopedChannelId))
                .sort((left, right) => (
                    String(left?.createdAt ?? '').localeCompare(String(right?.createdAt ?? ''))
                    || String(left?.id ?? '').localeCompare(String(right?.id ?? ''))
                ));
            return {
                profile: this.#profile,
                rooms: Array.from(this.#rooms.values()).sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt))),
                channels: (hasScopedRoom
                    ? Array.from(this.#channels.get(roomId)?.values() ?? [])
                    : Array.from(this.#channels.values()).flatMap((channels) => Array.from(channels.values()))
                ).sort(channelSort),
                messages,
                outbox,
                activeRoomId: this.#activeRoomId,
                activeChannelId: this.#activeChannelId
            };
        }

        async getMessage(messageId, channelId = null) {
            this.#requireOpen();
            const message = this.#messages.get(messageId) ?? null;
            if (!message || channelId === null || channelId === undefined) return message;
            return messageMatchesChannel(message, channelId) ? message : null;
        }

        async loadNewestMessagePage(roomId, channelIdOrLimit = null, maybeLimit = 200) {
            let channelId = null;
            let limit = maybeLimit;
            if (typeof channelIdOrLimit === 'number') {
                limit = channelIdOrLimit;
            } else if (channelIdOrLimit && typeof channelIdOrLimit === 'object' && !Array.isArray(channelIdOrLimit)) {
                channelId = normalizedId(channelIdOrLimit.channelId);
                limit = channelIdOrLimit.limit ?? maybeLimit;
            } else {
                channelId = normalizedId(channelIdOrLimit);
            }
            return this.loadOlderMessagePage(roomId, null, limit, channelId);
        }

        async loadOlderMessagePage(roomId, before = null, limitOrOptions = 200, channelId = null) {
            this.#requireOpen();
            let limit = limitOrOptions;
            let resolvedChannelId = normalizedId(channelId);
            if (limitOrOptions && typeof limitOrOptions === 'object' && !Array.isArray(limitOrOptions)) {
                limit = limitOrOptions.limit ?? 200;
                resolvedChannelId = normalizedId(limitOrOptions.channelId ?? channelId);
            } else if (typeof limitOrOptions === 'string' && !channelId) {
                // Convenient channel-aware form: (roomId, before, channelId).
                resolvedChannelId = normalizedId(limitOrOptions);
                limit = 200;
            }
            const numericLimit = Number(limit);
            const boundedLimit = Math.max(1, Math.min(500, Number.isFinite(numericLimit) ? Math.floor(numericLimit) : 200));
            const normalizedRoomId = normalizedId(roomId);
            const roomMessages = Array.from(this.#messages.values())
                .filter((message) => messageRoomId(message) === normalizedRoomId)
                .filter((message) => messageMatchesChannel(message, resolvedChannelId))
                .sort((left, right) => messageSort(right, left));
            const beforeIndex = before
                ? roomMessages.findIndex((message) => message.id === before.id)
                : 0;
            const start = beforeIndex < 0 ? roomMessages.length : beforeIndex;
            const page = roomMessages.slice(start, start + boundedLimit);
            return {
                messages: page.reverse(),
                hasOlder: start + boundedLimit < roomMessages.length
            };
        }

        async bootstrap({ profile, room, channels = [], messages = [], outbox = [], activeChannelId = null }) {
            this.#requireOpen();
            this.#profile = profile ?? null;
            if (room) {
                this.#rooms.set(room.id, room);
                this.#saveChannels(room.channels);
            }
            this.#saveChannels(channels);
            for (const message of messages) {
                const stored = bindMessageChannel(message);
                this.#messages.set(stored.id, stored);
            }
            for (const item of outbox) {
                const stored = bindMessageChannel(item);
                this.#outbox.set(stored.id, stored);
            }
            this.#activeRoomId = room?.id ?? null;
            this.#activeChannelId = normalizedId(activeChannelId);
        }

        async saveProfile(profile) {
            this.#requireOpen();
            this.#profile = profile;
        }

        async saveRoom(room) {
            this.#requireOpen();
            this.#rooms.set(room.id, room);
            this.#saveChannels(room?.channels);
        }

        async saveChannel(channel) {
            this.#requireOpen();
            return this.#saveChannel(channel);
        }

        async saveChannels(channels) {
            this.#requireOpen();
            this.#saveChannels(channels);
        }

        async loadChannels(roomId) {
            this.#requireOpen();
            const channels = this.#channels.get(normalizedId(roomId));
            return Array.from(channels?.values() ?? []).sort(channelSort);
        }

        async removeChannel(roomId, channelId) {
            this.#requireOpen();
            const normalizedRoomId = normalizedId(roomId);
            const normalizedChannelId = normalizedId(channelId);
            if (!normalizedRoomId || !normalizedChannelId) return false;
            const channels = this.#channels.get(normalizedRoomId);
            if (channels && normalizedChannelId) {
                channels.delete(normalizedChannelId);
                if (!channels.size) this.#channels.delete(normalizedRoomId);
            }
            // Keep sent-message history available. Only unsent local work for an
            // archived channel is discarded so it cannot be delivered later.
            for (const [id, item] of this.#outbox) {
                if (messageRoomId(item) === normalizedRoomId && messageMatchesChannel(item, normalizedChannelId)) {
                    this.#outbox.delete(id);
                }
            }
            if (this.#activeRoomId === normalizedRoomId && this.#activeChannelId === normalizedChannelId) {
                this.#activeChannelId = null;
            }
            return true;
        }

        async removeRoom(roomId) {
            this.#requireOpen();
            const normalizedRoomId = normalizedId(roomId);
            this.#rooms.delete(normalizedRoomId);
            this.#channels.delete(normalizedRoomId);
            for (const [id, message] of this.#messages) {
                if (messageRoomId(message) === normalizedRoomId) this.#messages.delete(id);
            }
            for (const [id, item] of this.#outbox) {
                if (messageRoomId(item) === normalizedRoomId) this.#outbox.delete(id);
            }
            if (this.#activeRoomId === normalizedRoomId) {
                this.#activeRoomId = null;
                this.#activeChannelId = null;
            }
        }

        async saveActiveRoom(roomId, channelId = null) {
            this.#requireOpen();
            this.#activeRoomId = normalizedId(roomId);
            this.#activeChannelId = normalizedId(channelId);
        }

        async saveActiveChannel(roomId, channelId) {
            this.#requireOpen();
            this.#activeRoomId = normalizedId(roomId);
            this.#activeChannelId = normalizedId(channelId);
        }

        async saveMessageAndOutbox(message, outboxItem, channelId = null) {
            this.#requireOpen();
            const storedMessage = bindMessageChannel(message, channelId);
            const storedOutboxItem = bindMessageChannel(outboxItem, channelId);
            this.#messages.set(storedMessage.id, storedMessage);
            this.#outbox.set(storedOutboxItem.id, storedOutboxItem);
        }

        async saveMessage(message, channelId = null) {
            this.#requireOpen();
            const stored = bindMessageChannel(message, channelId);
            this.#messages.set(stored.id, stored);
        }

        async saveMessages(messages, channelId = null) {
            this.#requireOpen();
            for (const message of messages ?? []) {
                const stored = bindMessageChannel(message, channelId);
                this.#messages.set(stored.id, stored);
            }
        }

        async removeMessage(messageId, channelId = null) {
            this.#requireOpen();
            const message = this.#messages.get(messageId);
            if (!message || channelId === null || channelId === undefined || messageMatchesChannel(message, channelId)) {
                this.#messages.delete(messageId);
            }
        }

        async saveRoomAndOutbox(room, outboxItem, channelId = null) {
            this.#requireOpen();
            this.#rooms.set(room.id, room);
            this.#saveChannels(room?.channels);
            const stored = bindMessageChannel(outboxItem, channelId);
            this.#outbox.set(stored.id, stored);
        }

        async removeOutboxItem(outboxId) {
            this.#requireOpen();
            this.#outbox.delete(outboxId);
        }
    }

    window.SessionChatStore = SessionChatStore;
})();
