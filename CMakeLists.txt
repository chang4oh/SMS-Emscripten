cmake_minimum_required(VERSION 3.20)
project(EmscriptenChat)

set(CMAKE_CXX_STANDARD 26)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(chat_core STATIC chat_core.cpp)
target_include_directories(chat_core PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")

include(CTest)

# chat.cpp contains Embind exports, so it is browser-only. chat_core stays
# portable for native CTest coverage of the shared validation rules.
if (EMSCRIPTEN)
    add_executable(chat chat.cpp)
    target_link_libraries(chat PRIVATE chat_core)

    # Modularize wraps the C++ module in a safe JavaScript Promise
    target_link_options(chat PRIVATE
            "-lembind"
            "-sMODULARIZE=1"
            "-sEXPORT_NAME=createChat"
    )

    set_target_properties(chat PROPERTIES
        OUTPUT_NAME "relay_core"
        SUFFIX ".js"
    )

    # Vercel's static deployment reads the Emscripten loader and WebAssembly file
    # from the project root. Keep that deploy surface in sync whenever the web
    # target is built, while retaining the normal CMake output in the build tree.
    add_custom_command(TARGET chat POST_BUILD
        COMMAND "${CMAKE_COMMAND}" -E copy_if_different
                "$<TARGET_FILE:chat>"
                "${CMAKE_CURRENT_SOURCE_DIR}/relay_core.js"
        COMMAND "${CMAKE_COMMAND}" -E copy_if_different
                "${CMAKE_CURRENT_BINARY_DIR}/relay_core.wasm"
                "${CMAKE_CURRENT_SOURCE_DIR}/relay_core.wasm"
        COMMENT "Staging Relay browser-core artifacts for Vercel"
        VERBATIM
    )

    # Keep all browser assets beside relay_core.js and relay_core.wasm. This is a build
    # dependency (rather than a manual copy), so the served application cannot
    # get out of sync with the Emscripten module API.
    set(WEB_ASSETS
            index.html
            privacy.html
            terms.html
            cloud-config.js
            cloud.js
            session-store.js
            relay-app.js
            styles.css
            relay.css
            relay-icon.svg
            favicon.png
    )

    set(WEB_ASSET_OUTPUTS)
    foreach(WEB_ASSET IN LISTS WEB_ASSETS)
        set(WEB_ASSET_SOURCE "${CMAKE_CURRENT_SOURCE_DIR}/${WEB_ASSET}")
        set(WEB_ASSET_OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/${WEB_ASSET}")
        add_custom_command(
                OUTPUT "${WEB_ASSET_OUTPUT}"
                COMMAND "${CMAKE_COMMAND}" -E copy_if_different
                        "${WEB_ASSET_SOURCE}"
                        "${WEB_ASSET_OUTPUT}"
                DEPENDS "${WEB_ASSET_SOURCE}"
                COMMENT "Copying web asset ${WEB_ASSET}"
                VERBATIM
        )
        list(APPEND WEB_ASSET_OUTPUTS "${WEB_ASSET_OUTPUT}")
    endforeach()

    add_custom_target(web_assets ALL DEPENDS ${WEB_ASSET_OUTPUTS})
    add_dependencies(chat web_assets)
endif()

if (BUILD_TESTING AND NOT EMSCRIPTEN)
    add_executable(chat_core_tests tests/chat_core_tests.cpp)
    target_link_libraries(chat_core_tests PRIVATE chat_core)
    add_test(NAME chat_core_tests COMMAND chat_core_tests)
endif()
