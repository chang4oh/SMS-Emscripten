(() => {
    const DB_PREFIX = 'offline-cpp-chat';
    const LEGACY_DB_NAME = 'offline-cpp-chat';
    const DB_VERSION = 3;
    const META_ACTIVE_ROOM = 'active-room-id';
    const META_LEGACY_CLAIMED = 'legacy-v2-claimed';

    const requestResult = (request) => new Promise((resolve, reject) => {
        request.addEventListener('success', () => resolve(request.result), { once: true });
        request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed.')), { once: true });
    });

    const transactionResult = (transaction) => new Promise((resolve, reject) => {
        transaction.addEventListener('complete', resolve, { once: true });
        transaction.addEventListener('abort', () => reject(transaction.error ?? new Error('IndexedDB transaction was aborted.')), { once: true });
        transaction.addEventListener('error', () => reject(transaction.error ?? new Error('IndexedDB transaction failed.')), { once: true });
    });

    function normalizedScope(scopeId) {
        const value = typeof scopeId === 'string' ? scopeId.trim() : '';
        return value || 'offline';
    }

    function scopedDatabaseName(scopeId) {
        return DB_PREFIX + ':scope:' + encodeURIComponent(normalizedScope(scopeId));
    }

    function ensureSchema(database) {
        if (!database.objectStoreNames.contains('profiles')) {
            database.createObjectStore('profiles', { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains('rooms')) {
            const rooms = database.createObjectStore('rooms', { keyPath: 'id' });
            rooms.createIndex('byUpdatedAt', 'updatedAt', { unique: false });
        }
        if (!database.objectStoreNames.contains('messages')) {
            const messages = database.createObjectStore('messages', { keyPath: 'id' });
            messages.createIndex('byRoomAndCreated', ['roomId', 'clientCreatedAt'], { unique: false });
            messages.createIndex('bySyncState', 'syncState', { unique: false });
        }
        if (!database.objectStoreNames.contains('outbox')) {
            const outbox = database.createObjectStore('outbox', { keyPath: 'id' });
            outbox.createIndex('byCreatedAt', 'createdAt', { unique: false });
        }
        if (!database.objectStoreNames.contains('meta')) {
            database.createObjectStore('meta', { keyPath: 'key' });
        }
    }

    async function databaseExists(name) {
        if (typeof indexedDB.databases !== 'function') return true;
        const databases = await indexedDB.databases();
        return databases.some((database) => database.name === name);
    }

    async function openDatabase(name) {
        const request = indexedDB.open(name, DB_VERSION);
        request.addEventListener('upgradeneeded', () => ensureSchema(request.result), { once: true });
        return requestResult(request);
    }

    async function readSnapshot(database) {
        const requiredStores = ['profiles', 'rooms', 'messages', 'outbox', 'meta'];
        if (requiredStores.some((store) => !database.objectStoreNames.contains(store))) return null;

        const transaction = database.transaction(requiredStores, 'readonly');
        const profiles = requestResult(transaction.objectStore('profiles').getAll());
        const rooms = requestResult(transaction.objectStore('rooms').getAll());
        const messages = requestResult(transaction.objectStore('messages').getAll());
        const outbox = requestResult(transaction.objectStore('outbox').getAll());
        const activeRoom = requestResult(transaction.objectStore('meta').get(META_ACTIVE_ROOM));
        await transactionResult(transaction);

        return {
            profile: (await profiles)[0] ?? null,
            rooms: (await rooms).sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt))),
            messages: (await messages).sort((left, right) => String(left.clientCreatedAt).localeCompare(String(right.clientCreatedAt))),
            outbox: await outbox,
            activeRoomId: (await activeRoom)?.value ?? null
        };
    }

    async function readLegacySnapshot() {
        if (!(await databaseExists(LEGACY_DB_NAME))) return null;
        const request = indexedDB.open(LEGACY_DB_NAME);
        const database = await requestResult(request);
        try {
            return await readSnapshot(database);
        } finally {
            database.close();
        }
    }

    class LocalChatRepository {
        #db = null;
        #scope = null;

        get scope() {
            return this.#scope;
        }

        async open(scopeId = 'offline', options = {}) {
            const scope = normalizedScope(scopeId);
            if (this.#db && this.#scope === scope) return;
            this.close();
            this.#db = await openDatabase(scopedDatabaseName(scope));
            this.#scope = scope;

            if (options.claimLegacy === true) {
                await this.#claimLegacySnapshot();
            }
        }

        close() {
            if (this.#db) this.#db.close();
            this.#db = null;
            this.#scope = null;
        }

        #requireDatabase() {
            if (!this.#db) throw new Error('Local chat storage is not open.');
            return this.#db;
        }

        async #claimLegacySnapshot() {
            const database = this.#requireDatabase();
            const readTransaction = database.transaction(['meta', 'profiles', 'rooms'], 'readonly');
            const claimed = requestResult(readTransaction.objectStore('meta').get(META_LEGACY_CLAIMED));
            const profiles = requestResult(readTransaction.objectStore('profiles').getAll());
            const rooms = requestResult(readTransaction.objectStore('rooms').getAll());
            await transactionResult(readTransaction);

            if ((await claimed)?.value || (await profiles).length || (await rooms).length) {
                const markTransaction = database.transaction('meta', 'readwrite');
                markTransaction.objectStore('meta').put({ key: META_LEGACY_CLAIMED, value: true });
                await transactionResult(markTransaction);
                return;
            }

            const legacy = await readLegacySnapshot();
            const transaction = database.transaction(['profiles', 'rooms', 'messages', 'outbox', 'meta'], 'readwrite');
            const meta = transaction.objectStore('meta');
            if (legacy?.profile) {
                transaction.objectStore('profiles').put(legacy.profile);
                for (const room of legacy.rooms) transaction.objectStore('rooms').put(room);
                for (const message of legacy.messages) transaction.objectStore('messages').put(message);
                for (const item of legacy.outbox) transaction.objectStore('outbox').put(item);
                if (legacy.activeRoomId) meta.put({ key: META_ACTIVE_ROOM, value: legacy.activeRoomId });
            }
            meta.put({ key: META_LEGACY_CLAIMED, value: true });
            await transactionResult(transaction);
        }

        async snapshot() {
            return readSnapshot(this.#requireDatabase()) ?? {
                profile: null,
                rooms: [],
                messages: [],
                outbox: [],
                activeRoomId: null
            };
        }

        async bootstrap({ profile, room, messages = [], outbox = [] }) {
            const database = this.#requireDatabase();
            const transaction = database.transaction(['profiles', 'rooms', 'messages', 'outbox', 'meta'], 'readwrite');
            transaction.objectStore('profiles').put(profile);
            transaction.objectStore('rooms').put(room);
            for (const message of messages) transaction.objectStore('messages').put(message);
            for (const item of outbox) transaction.objectStore('outbox').put(item);
            transaction.objectStore('meta').put({ key: META_ACTIVE_ROOM, value: room.id });
            await transactionResult(transaction);
        }

        async saveProfile(profile) {
            const transaction = this.#requireDatabase().transaction('profiles', 'readwrite');
            transaction.objectStore('profiles').put(profile);
            await transactionResult(transaction);
        }

        async saveRoom(room) {
            const transaction = this.#requireDatabase().transaction('rooms', 'readwrite');
            transaction.objectStore('rooms').put(room);
            await transactionResult(transaction);
        }

        async removeRoom(roomId) {
            const transaction = this.#requireDatabase().transaction('rooms', 'readwrite');
            transaction.objectStore('rooms').delete(roomId);
            await transactionResult(transaction);
        }

        async saveActiveRoom(roomId) {
            const transaction = this.#requireDatabase().transaction('meta', 'readwrite');
            transaction.objectStore('meta').put({ key: META_ACTIVE_ROOM, value: roomId });
            await transactionResult(transaction);
        }

        async saveMessageAndOutbox(message, outboxItem) {
            const transaction = this.#requireDatabase().transaction(['messages', 'outbox'], 'readwrite');
            transaction.objectStore('messages').put(message);
            transaction.objectStore('outbox').put(outboxItem);
            await transactionResult(transaction);
        }

        async saveMessage(message) {
            const transaction = this.#requireDatabase().transaction('messages', 'readwrite');
            transaction.objectStore('messages').put(message);
            await transactionResult(transaction);
        }

        async saveMessages(messages) {
            if (!Array.isArray(messages) || !messages.length) return;
            const transaction = this.#requireDatabase().transaction('messages', 'readwrite');
            const store = transaction.objectStore('messages');
            for (const message of messages) store.put(message);
            await transactionResult(transaction);
        }

        async saveRoomAndOutbox(room, outboxItem) {
            const transaction = this.#requireDatabase().transaction(['rooms', 'outbox'], 'readwrite');
            transaction.objectStore('rooms').put(room);
            transaction.objectStore('outbox').put(outboxItem);
            await transactionResult(transaction);
        }

        async removeOutboxItem(outboxId) {
            const transaction = this.#requireDatabase().transaction('outbox', 'readwrite');
            transaction.objectStore('outbox').delete(outboxId);
            await transactionResult(transaction);
        }
    }

    window.LocalChatRepository = LocalChatRepository;
})();
