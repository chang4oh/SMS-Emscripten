cmake_minimum_required(VERSION 3.20)
project(EmscriptenChat)

set(CMAKE_CXX_STANDARD 26)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(chat chat.cpp)

# Modularize wraps the C++ module in a safe JavaScript Promise
target_link_options(chat PRIVATE
        "-lembind"
        "-sMODULARIZE=1"
        "-sEXPORT_NAME=createChat"
)

set_target_properties(chat PROPERTIES SUFFIX ".js")

# Keep the HTML entry point beside chat.js and chat.wasm.  This is a build
# dependency (rather than a one-time manual copy), so the served page cannot
# get out of sync with the Emscripten module API.
set(WEB_INDEX "${CMAKE_CURRENT_BINARY_DIR}/index.html")
add_custom_command(
        OUTPUT "${WEB_INDEX}"
        COMMAND "${CMAKE_COMMAND}" -E copy_if_different
                "${CMAKE_CURRENT_SOURCE_DIR}/index.html"
                "${WEB_INDEX}"
        DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/index.html"
        COMMENT "Copying web entry point"
        VERBATIM
)
add_custom_target(web_assets ALL DEPENDS "${WEB_INDEX}")
add_dependencies(chat web_assets)
