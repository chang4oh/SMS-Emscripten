#include "chat_core.hpp"

#include <functional>
#include <iostream>
#include <stdexcept>
#include <string>

namespace {

int failures = 0;

void check(bool condition, const std::string& label) {
    if (condition) return;
    std::cerr << "FAILED: " << label << '\n';
    ++failures;
}

void expectInvalidArgument(const std::string& label, const std::function<void()>& operation) {
    try {
        operation();
        check(false, label + " should reject invalid input");
    } catch (const std::invalid_argument&) {
        check(true, label);
    } catch (const std::exception& error) {
        std::cerr << "FAILED: " << label << " threw unexpected exception: " << error.what() << '\n';
        ++failures;
    }
}

} // namespace

int main() {
    const chat::ChatEngine engine;

    const auto profile = engine.normalizeProfile(" user-1 ", "  Ada Lovelace  ", " 2026-08-31T00:00:00Z ");
    check(profile.id == "user-1", "profile ID is trimmed");
    check(profile.displayName == "Ada Lovelace", "profile name is trimmed");
    check(profile.authKind == "registered", "profile kind is registered");
    expectInvalidArgument("blank profile name", [&] {
        engine.normalizeProfile("user", "   ", "2026-08-31T00:00:00Z");
    });
    expectInvalidArgument("long profile name", [&] {
        engine.normalizeProfile("user", std::string(41, 'a'), "2026-08-31T00:00:00Z");
    });

    const auto generatedOne = engine.generateRoomName("room-alpha");
    const auto generatedTwo = engine.generateRoomName("room-alpha");
    check(generatedOne == generatedTwo, "generated room name is deterministic");
    const auto generatedRoom = engine.createRoom(
        "room-alpha", "", "user-1", "public", false, false,
        "2026-08-31T00:00:00Z", "2026-08-31T00:00:00Z"
    );
    check(generatedRoom.name == generatedOne, "blank room name uses generated room name");
    check(generatedRoom.syncState == "cloud", "new room is marked for cloud sync");
    const auto privateRoom = engine.createRoom(
        "room-private", "Private room", "user-1", "private", true, true,
        "2026-08-31T00:00:00Z", "2026-08-31T00:00:00Z"
    );
    check(privateRoom.passwordConfigured, "private room accepts configured password");
    expectInvalidArgument("private room without password", [&] {
        engine.createRoom(
            "room-private", "Private room", "user-1", "private", false, false,
            "2026-08-31T00:00:00Z", "2026-08-31T00:00:00Z"
        );
    });
    expectInvalidArgument("unsupported room access", [&] {
        engine.createRoom(
            "room-other", "Other", "user-1", "secret", false, false,
            "2026-08-31T00:00:00Z", "2026-08-31T00:00:00Z"
        );
    });

    const auto message = engine.createMessage(
        "message-1", "room-alpha", "user-1", " Ada ", " Hello world ",
        "2026-08-31T00:00:00Z", "pending"
    );
    check(message.authorDisplayName == "Ada", "message author name is trimmed");
    check(message.body == "Hello world", "message body is trimmed");
    check(message.serverCreatedAt.empty(), "new message has no server timestamp before cloud delivery");
    check(engine.formatMessage("Ada", "Hello") == "Ada: Hello", "message formatting is stable");
    expectInvalidArgument("blank message", [&] {
        engine.createMessage(
            "message-2", "room-alpha", "user-1", "Ada", " ",
            "2026-08-31T00:00:00Z", "pending"
        );
    });
    expectInvalidArgument("long message", [&] {
        engine.createMessage(
            "message-3", "room-alpha", "user-1", "Ada", std::string(2001, 'm'),
            "2026-08-31T00:00:00Z", "pending"
        );
    });

    if (failures == 0) {
        std::cout << "chat_core_tests passed\n";
        return 0;
    }
    std::cerr << failures << " chat core test(s) failed\n";
    return 1;
}
