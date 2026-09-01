(() => {
    // Relay is an online-only product. This small, volatile store lets the
    // interface reconcile paged server responses during one browser session
    // without writing chat data, drafts, rooms, or an outbox to IndexedDB or
    // localStorage.
    class SessionChatStore {
        #scope = null;
        #profile = null;
        #rooms = new Map();
        #messages = new Map();
        #outbox = new Map();
        #activeRoomId = null;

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
            this.#messages.clear();
            this.#outbox.clear();
            this.#activeRoomId = null;
        }

        close() {
            this.#scope = null;
            this.#profile = null;
            this.#rooms.clear();
            this.#messages.clear();
            this.#outbox.clear();
            this.#activeRoomId = null;
        }

        #requireOpen() {
            if (!this.#scope) throw new Error('The online session store is not open.');
        }

        async snapshot() {
            this.#requireOpen();
            return {
                profile: this.#profile,
                rooms: Array.from(this.#rooms.values()).sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt))),
                messages: Array.from(this.#messages.values()).sort((left, right) => (
                    String(left.clientCreatedAt).localeCompare(String(right.clientCreatedAt))
                    || String(left.id).localeCompare(String(right.id))
                )),
                outbox: Array.from(this.#outbox.values()).sort((left, right) => (
                    String(left?.createdAt ?? '').localeCompare(String(right?.createdAt ?? ''))
                    || String(left?.id ?? '').localeCompare(String(right?.id ?? ''))
                )),
                activeRoomId: this.#activeRoomId
            };
        }

        async getMessage(messageId) {
            this.#requireOpen();
            return this.#messages.get(messageId) ?? null;
        }

        async loadNewestMessagePage(roomId, limit = 200) {
            return this.loadOlderMessagePage(roomId, null, limit);
        }

        async loadOlderMessagePage(roomId, before = null, limit = 200) {
            this.#requireOpen();
            const boundedLimit = Math.max(1, Math.min(500, Number.isFinite(limit) ? Math.floor(limit) : 200));
            const roomMessages = Array.from(this.#messages.values())
                .filter((message) => message.roomId === roomId)
                .sort((left, right) => (
                    String(right.clientCreatedAt).localeCompare(String(left.clientCreatedAt))
                    || String(right.id).localeCompare(String(left.id))
                ));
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

        async bootstrap({ profile, room, messages = [], outbox = [] }) {
            this.#requireOpen();
            this.#profile = profile ?? null;
            if (room) this.#rooms.set(room.id, room);
            for (const message of messages) this.#messages.set(message.id, message);
            for (const item of outbox) this.#outbox.set(item.id, item);
            this.#activeRoomId = room?.id ?? null;
        }

        async saveProfile(profile) {
            this.#requireOpen();
            this.#profile = profile;
        }

        async saveRoom(room) {
            this.#requireOpen();
            this.#rooms.set(room.id, room);
        }

        async removeRoom(roomId) {
            this.#requireOpen();
            this.#rooms.delete(roomId);
            for (const [id, message] of this.#messages) {
                if (message.roomId === roomId) this.#messages.delete(id);
            }
            for (const [id, item] of this.#outbox) {
                if (item?.roomId === roomId) this.#outbox.delete(id);
            }
            if (this.#activeRoomId === roomId) this.#activeRoomId = null;
        }

        async saveActiveRoom(roomId) {
            this.#requireOpen();
            this.#activeRoomId = roomId ?? null;
        }

        async saveMessageAndOutbox(message, outboxItem) {
            this.#requireOpen();
            this.#messages.set(message.id, message);
            this.#outbox.set(outboxItem.id, outboxItem);
        }

        async saveMessage(message) {
            this.#requireOpen();
            this.#messages.set(message.id, message);
        }

        async saveMessages(messages) {
            this.#requireOpen();
            for (const message of messages ?? []) this.#messages.set(message.id, message);
        }

        async removeMessage(messageId) {
            this.#requireOpen();
            this.#messages.delete(messageId);
        }

        async saveRoomAndOutbox(room, outboxItem) {
            this.#requireOpen();
            this.#rooms.set(room.id, room);
            this.#outbox.set(outboxItem.id, outboxItem);
        }

        async removeOutboxItem(outboxId) {
            this.#requireOpen();
            this.#outbox.delete(outboxId);
        }
    }

    window.SessionChatStore = SessionChatStore;
})();
