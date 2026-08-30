#include "chat_core.hpp"

#include <array>
#include <cctype>
#include <cstdint>
#include <format>
#include <stdexcept>
#include <string_view>

namespace chat {
namespace {

constexpr std::size_t kMaxProfileNameLength = 40;
constexpr std::size_t kMaxRoomNameLength = 80;
constexpr std::size_t kMaxMessageLength = 2000;

std::string trim(std::string value) {
    const auto first = value.find_first_not_of(" \t\r\n");
    if (first == std::string::npos) {
        return {};
    }

    const auto last = value.find_last_not_of(" \t\r\n");
    return value.substr(first, last - first + 1);
}

void requireValue(const std::string& value, std::string_view label) {
    if (value.empty()) {
        throw std::invalid_argument(std::format("{} is required.", label));
    }
}

void requireAtMost(const std::string& value, std::size_t limit, std::string_view label) {
    if (value.size() > limit) {
        throw std::invalid_argument(std::format("{} is too long.", label));
    }
}

bool isValidAccessMode(const std::string& value) {
    // "private" is the product-facing v2 term. The legacy values remain
    // readable so old IndexedDB snapshots can be opened and upgraded safely.
    return value == "public" || value == "private" || value == "unlisted"
        || value == "password" || value == "invite_only";
}

std::uint32_t hashIdentifier(const std::string& value) {
    std::uint32_t hash = 2166136261u;
    for (const unsigned char character : value) {
        hash ^= character;
        hash *= 16777619u;
    }
    return hash;
}

} // namespace

Profile ChatEngine::normalizeProfile(std::string id, std::string displayName, std::string createdAt) const {
    id = trim(std::move(id));
    displayName = trim(std::move(displayName));
    createdAt = trim(std::move(createdAt));

    requireValue(id, "Profile ID");
    requireValue(displayName, "Display name");
    requireValue(createdAt, "Profile creation time");
    requireAtMost(displayName, kMaxProfileNameLength, "Display name");

    return {std::move(id), std::move(displayName), std::move(createdAt), "local_guest"};
}

Room ChatEngine::createRoom(
    std::string id,
    std::string requestedName,
    std::string ownerId,
    std::string accessMode,
    bool passwordConfigured,
    bool aiEnabled,
    std::string createdAt,
    std::string updatedAt
) const {
    id = trim(std::move(id));
    requestedName = trim(std::move(requestedName));
    ownerId = trim(std::move(ownerId));
    accessMode = trim(std::move(accessMode));
    createdAt = trim(std::move(createdAt));
    updatedAt = trim(std::move(updatedAt));

    requireValue(id, "Room ID");
    requireValue(ownerId, "Room owner ID");
    requireValue(createdAt, "Room creation time");
    requireValue(updatedAt, "Room update time");
    if (!isValidAccessMode(accessMode)) {
        throw std::invalid_argument("Room access mode is not supported.");
    }
    if ((accessMode == "private" || accessMode == "password") && !passwordConfigured) {
        throw std::invalid_argument("Private rooms require a password configuration.");
    }

    if (requestedName.empty()) {
        requestedName = generateRoomName(id);
    }
    requireAtMost(requestedName, kMaxRoomNameLength, "Room name");

    return {
        std::move(id),
        std::move(requestedName),
        std::move(ownerId),
        std::move(accessMode),
        passwordConfigured,
        aiEnabled,
        std::move(createdAt),
        std::move(updatedAt),
        "local"
    };
}

Message ChatEngine::createMessage(
    std::string id,
    std::string roomId,
    std::string authorId,
    std::string authorDisplayName,
    std::string body,
    std::string clientCreatedAt,
    std::string syncState
) const {
    id = trim(std::move(id));
    roomId = trim(std::move(roomId));
    authorId = trim(std::move(authorId));
    authorDisplayName = trim(std::move(authorDisplayName));
    body = trim(std::move(body));
    clientCreatedAt = trim(std::move(clientCreatedAt));
    syncState = trim(std::move(syncState));

    requireValue(id, "Message ID");
    requireValue(roomId, "Room ID");
    requireValue(authorId, "Author ID");
    requireValue(authorDisplayName, "Author display name");
    requireValue(body, "Message");
    requireValue(clientCreatedAt, "Message creation time");
    requireValue(syncState, "Message delivery state");
    requireAtMost(authorDisplayName, kMaxProfileNameLength, "Author display name");
    requireAtMost(body, kMaxMessageLength, "Message");

    return {
        std::move(id),
        std::move(roomId),
        std::move(authorId),
        std::move(authorDisplayName),
        std::move(body),
        std::move(clientCreatedAt),
        {},
        std::move(syncState)
    };
}

std::string ChatEngine::formatMessage(const std::string& user, const std::string& text) const {
    return std::format("{}: {}", user, text);
}

std::string ChatEngine::generateRoomName(const std::string& id) const {
    static constexpr std::array<std::string_view, 12> adjectives{
        "amber", "brisk", "calm", "dawn", "ember", "frost",
        "golden", "harbor", "indigo", "juniper", "lunar", "moss"
    };
    static constexpr std::array<std::string_view, 12> nouns{
        "badger", "comet", "fox", "garden", "otter", "pine",
        "quartz", "river", "sparrow", "tiger", "willow", "zenith"
    };

    const auto hash = hashIdentifier(id);
    return std::format(
        "{}-{}-{:03}",
        adjectives[hash % adjectives.size()],
        nouns[(hash / adjectives.size()) % nouns.size()],
        hash % 1000
    );
}

} // namespace chat
