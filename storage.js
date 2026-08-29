(() => {
    const DB_NAME = 'offline-cpp-chat';
    const DB_VERSION = 2;
    const META_ACTIVE_ROOM = 'active-room-id';
    const META_LEGACY_MIGRATED = 'legacy-storage-migrated';

    const requestResult = (request) => new Promise((resolve, reject) => {
        request.addEventListener('success', () => resolve(request.result), { once: true });
        request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed.')), { once: true });
    });

    const transactionResult = (transaction) => new Promise((resolve, reject) => {
        transaction.addEventListener('complete', resolve, { once: true });
        transaction.addEventListener('abort', () => reject(transaction.error ?? new Error('IndexedDB transaction was aborted.')), { once: true });
        transaction.addEventListener('error', () => reject(transaction.error ?? new Error('IndexedDB transaction failed.')), { once: true });
    });

    class LocalChatRepository {
        #db;

        async open() {
            if (this.#db) return;

            const request = indexedDB.open(DB_NAME, DB_VERSION);
            request.addEventListener('upgradeneeded', () => {
                const database = request.result;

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
            }, { once: true });

            this.#db = await requestResult(request);
        }

        async snapshot() {
            const transaction = this.#db.transaction(['profiles', 'rooms', 'messages', 'outbox', 'meta'], 'readonly');
            const profiles = requestResult(transaction.objectStore('profiles').getAll());
            const rooms = requestResult(transaction.objectStore('rooms').getAll());
            const messages = requestResult(transaction.objectStore('messages').getAll());
            const outbox = requestResult(transaction.objectStore('outbox').getAll());
            const activeRoom = requestResult(transaction.objectStore('meta').get(META_ACTIVE_ROOM));
            const legacyMigrated = requestResult(transaction.objectStore('meta').get(META_LEGACY_MIGRATED));

            await transactionResult(transaction);

            return {
                profile: (await profiles)[0] ?? null,
                rooms: (await rooms).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
                messages: (await messages).sort((left, right) => left.clientCreatedAt.localeCompare(right.clientCreatedAt)),
                outbox: await outbox,
                activeRoomId: (await activeRoom)?.value ?? null,
                legacyMigrated: Boolean((await legacyMigrated)?.value)
            };
        }

        async bootstrap({ profile, room, messages, outbox }) {
            const transaction = this.#db.transaction(['profiles', 'rooms', 'messages', 'outbox', 'meta'], 'readwrite');
            transaction.objectStore('profiles').put(profile);
            transaction.objectStore('rooms').put(room);
            for (const message of messages) {
                transaction.objectStore('messages').put(message);
            }
            for (const item of outbox) {
                transaction.objectStore('outbox').put(item);
            }
            transaction.objectStore('meta').put({ key: META_ACTIVE_ROOM, value: room.id });
            transaction.objectStore('meta').put({ key: META_LEGACY_MIGRATED, value: true });
            await transactionResult(transaction);
        }

        async saveProfile(profile) {
            const transaction = this.#db.transaction('profiles', 'readwrite');
            transaction.objectStore('profiles').put(profile);
            await transactionResult(transaction);
        }

        async saveRoom(room) {
            const transaction = this.#db.transaction('rooms', 'readwrite');
            transaction.objectStore('rooms').put(room);
            await transactionResult(transaction);
        }

        async saveActiveRoom(roomId) {
            const transaction = this.#db.transaction('meta', 'readwrite');
            transaction.objectStore('meta').put({ key: META_ACTIVE_ROOM, value: roomId });
            await transactionResult(transaction);
        }

        async saveMessageAndOutbox(message, outboxItem) {
            const transaction = this.#db.transaction(['messages', 'outbox'], 'readwrite');
            transaction.objectStore('messages').put(message);
            transaction.objectStore('outbox').put(outboxItem);
            await transactionResult(transaction);
        }

        async saveMessage(message) {
            const transaction = this.#db.transaction('messages', 'readwrite');
            transaction.objectStore('messages').put(message);
            await transactionResult(transaction);
        }

        async saveRoomAndOutbox(room, outboxItem) {
            const transaction = this.#db.transaction(['rooms', 'outbox'], 'readwrite');
            transaction.objectStore('rooms').put(room);
            transaction.objectStore('outbox').put(outboxItem);
            await transactionResult(transaction);
        }

        async removeOutboxItem(outboxId) {
            const transaction = this.#db.transaction('outbox', 'readwrite');
            transaction.objectStore('outbox').delete(outboxId);
            await transactionResult(transaction);
        }
    }

    window.LocalChatRepository = LocalChatRepository;
})();
