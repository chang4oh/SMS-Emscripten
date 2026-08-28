#include <emscripten/bind.h>
#include <format>
#include <string>

// Browser concerns such as rendering and persistence stay in JavaScript.
// This keeps the WebAssembly module reusable and prevents the UI from being
// coupled to Emscripten's DOM bridge.
std::string formatMessage(const std::string& user, const std::string& text) {
    return std::format("{}: {}", user, text);
}

EMSCRIPTEN_BINDINGS(chat_module) {
    emscripten::function("formatMessage", &formatMessage);
}
