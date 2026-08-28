#pragma once

#include <string>

namespace chat {

struct Profile {
    std::string id;
    std::string displayName;
    std::string createdAt;
    std::string authKind;
};

struct Room {
    std::string id;
    std::string name;
    std::string ownerId;
    std::string accessMode;
    bool passwordConfigured{};
    bool aiEnabled{};
    std::string createdAt;
    std::string updatedAt;
    std::string syncState;
};

struct Message {
    std::string id;
    std::string roomId;
    std::string authorId;
    std::string authorDisplayName;
    std::string body;
    std::string clientCreatedAt;
    std::string serverCreatedAt;
    std::string syncState;
};

// This class contains portable chat rules only. Browser storage, networking,
// Emscripten bindings, and future Raylib rendering stay outside this boundary.
class ChatEngine {
public:
    Profile normalizeProfile(std::string id, std::string displayName, std::string createdAt) const;

    Room createRoom(
        std::string id,
        std::string requestedName,
        std::string ownerId,
        std::string accessMode,
        bool passwordConfigured,
        bool aiEnabled,
        std::string createdAt,
        std::string updatedAt
    ) const;

    Message createMessage(
        std::string id,
        std::string roomId,
        std::string authorId,
        std::string authorDisplayName,
        std::string body,
        std::string clientCreatedAt,
        std::string syncState
    ) const;

    std::string formatMessage(const std::string& user, const std::string& text) const;
    std::string generateRoomName(const std::string& id) const;
};

} // namespace chat
