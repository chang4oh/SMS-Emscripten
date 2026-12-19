# Relay — SMS-Emscripten

Relay is a browser-based messaging platform built with C++, Emscripten, WebAssembly (Wasm), JavaScript, and Supabase. It brings together real-time conversations, community servers, and integrations with external applications.

The C++ chat engine is separated from the browser interface and cloud services so its shared messaging and validation rules can be tested independently.

## Features

- Account-based authentication and Google sign-in
- Community servers, channels, and private conversations
- Friends, friend requests, and an unread-message inbox
- Real-time messages, typing indicators, reactions, edits, and replies
- User profiles, presence, and image uploads
- Server moderation and channel access controls
- Configurable artificial intelligence (AI) chat assistants
- Relay Connect for permission-scoped external application integrations

## Architecture

```mermaid
flowchart TD
    A[Browser interface] --> B[JavaScript application]
    B --> C[Emscripten / WebAssembly]
    C --> D[C++ chat engine]
    B --> E[Supabase client]
    E --> F[Authentication and Realtime]
    E --> G[Edge Functions]
    G --> H[PostgreSQL and Storage]
    G --> I[Optional AI services]
    J[External applications] --> K[Relay Connect]
    K --> H
```

| Component | Responsibility |
| --- | --- |
| C++ chat engine | Profiles, room creation, message validation, and formatting |
| Emscripten and Wasm | Expose the C++ engine to JavaScript through Embind |
| JavaScript, HTML, and CSS | Browser interface, session management, and user interaction |
| Supabase | Authentication, database, real-time updates, storage, and server-side functions |
| Vercel | Static frontend deployment |

## Getting Started

### Run the existing browser build

The repository includes the compiled WebAssembly module and its JavaScript loader, so rebuilding is not necessary to launch the frontend.

```bash
git clone https://github.com/chang4oh/SMS-Emscripten.git
cd SMS-Emscripten
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000).

The browser requires access to a configured Supabase backend for authentication and messaging. The committed configuration may point to an existing environment; use a separate development project for testing.

### Rebuild the WebAssembly engine

Requirements:

- Git
- CMake with C++26 standard support
- Emscripten SDK (with its environment activated and a compatible C++ standard library)
- Python 3 for local serving

```bash
emcmake cmake -S . -B build-web
cmake --build build-web
```

The build generates `relay_core.js` and `relay_core.wasm`, stages them in the repository root for deployment, and copies browser assets into the build directory.

Serve the fresh build locally:

```bash
python -m http.server 8000 --directory build-web
```

### Backend configuration

For a separate Supabase environment:

1. Create a Supabase project and configure Google authentication and redirect URLs.
2. Review and apply the database migrations under `supabase/migrations/` in order to the development database.
3. Configure and deploy the required Edge Functions under `supabase/functions/`.
4. Update the project URL and browser-safe publishable key in `cloud-config.js`.
5. Configure any required function secrets on the backend, including optional AI provider credentials.

Never place a service-role key, database password, AI provider secret, or Relay Connect token in frontend files.

## Testing

### Native C++ tests

Use a native compiler with C++26 support (outside the Emscripten toolchain):

```bash
cmake -S . -B build-native -DBUILD_TESTING=ON
cmake --build build-native
ctest --test-dir build-native --output-on-failure
```

The tests cover profile normalization, room creation, deterministic room names, message formatting, and invalid input.

### JavaScript tests

With a recent Node.js version installed:

```bash
node --test tests/*.test.mjs
```

Database regression and rollback tests are also maintained in `tests/` and `supabase/tests/`. Review them and use an isolated test database before executing them.

## Project Structure

```text
SMS-Emscripten/
├── chat.cpp              # Emscripten bindings
├── chat_core.cpp         # Portable C++ chat engine
├── chat_core.hpp         # Chat models and engine interface
├── CMakeLists.txt        # Native and WebAssembly builds
├── index.html            # Main browser interface
├── relay-app.js          # Frontend application logic
├── cloud.js              # Supabase integration
├── cloud-config.js       # Browser-safe cloud configuration
├── session-store.js      # Browser session storage
├── relay.css             # Relay interface styles
├── styles.css            # Additional styles
├── relay_core.js         # Generated WebAssembly loader
├── relay_core.wasm       # Compiled C++ engine
├── supabase/
│   ├── functions/       # Server-side Edge Functions
│   ├── migrations/      # Database schema and policies
│   └── tests/           # Database tests
├── tests/                # C++ and JavaScript regression tests
├── docs/                 # Release notes and integration documentation
└── vercel.json           # Static deployment configuration
```

## Deployment

The frontend is configured for static hosting on Vercel through `vercel.json`, including the WebAssembly content type. Rebuild and commit the generated browser artifacts whenever the C++ engine changes. Supabase migrations and Edge Functions are deployed separately.

## External Application Integration

[Relay Connect](docs/relay-connect.md) provides a scoped, revocable interface for external applications to access authorized channel history, message changes, member information, and typing events. Access depends on the permissions granted to each installation.

See [docs/](docs/) for release notes, integration details, and known limitations.
