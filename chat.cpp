#include <emscripten/bind.h>

#include "chat_core.hpp"

using namespace emscripten;

EMSCRIPTEN_BINDINGS(chat_module) {
    value_object<chat::Profile>("ChatProfile")
        .field("id", &chat::Profile::id)
        .field("displayName", &chat::Profile::displayName)
        .field("createdAt", &chat::Profile::createdAt)
        .field("authKind", &chat::Profile::authKind);

    value_object<chat::Room>("ChatRoom")
        .field("id", &chat::Room::id)
        .field("name", &chat::Room::name)
        .field("ownerId", &chat::Room::ownerId)
        .field("accessMode", &chat::Room::accessMode)
        .field("passwordConfigured", &chat::Room::passwordConfigured)
        .field("aiEnabled", &chat::Room::aiEnabled)
        .field("createdAt", &chat::Room::createdAt)
        .field("updatedAt", &chat::Room::updatedAt)
        .field("syncState", &chat::Room::syncState);

    value_object<chat::Message>("ChatMessage")
        .field("id", &chat::Message::id)
        .field("roomId", &chat::Message::roomId)
        .field("authorId", &chat::Message::authorId)
        .field("authorDisplayName", &chat::Message::authorDisplayName)
        .field("body", &chat::Message::body)
        .field("clientCreatedAt", &chat::Message::clientCreatedAt)
        .field("serverCreatedAt", &chat::Message::serverCreatedAt)
        .field("syncState", &chat::Message::syncState);

    class_<chat::ChatEngine>("ChatEngine")
        .constructor<>()
        .function("normalizeProfile", &chat::ChatEngine::normalizeProfile)
        .function("createRoom", &chat::ChatEngine::createRoom)
        .function("createMessage", &chat::ChatEngine::createMessage)
        .function("formatMessage", &chat::ChatEngine::formatMessage)
        .function("generateRoomName", &chat::ChatEngine::generateRoomName);
}
