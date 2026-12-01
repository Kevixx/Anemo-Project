# Frontend Rules — React / Vite (AnemoHub)

These rules govern everything under `frontend/` and build on the root `AGENTS.md`.

---

## 1. Feature-Oriented Directory Structure

Organize code by domain feature rather than dumping everything into flat `components/` or `utils/` folders, keeping UI, state hooks, and API transport cleanly separated:

```text
frontend/
└── src/
    ├── main.tsx                 # React entry point
    ├── app/                     # App shell, layout, routing (/videos/:id)
    ├── config/
    │   └── env.ts               # Validated public env config (VITE_API_URL)
    ├── types/
    │   └── domain.ts            # Shared DTO types mirroring backend schemas
    ├── services/                # Pure HTTP API clients (no React/UI state)
    │   ├── httpClient.ts        # Base fetch wrapper, error normalization, base URL
    │   ├── videoApi.ts
    │   ├── analysisApi.ts
    │   ├── annotationApi.ts
    │   └── chatApi.ts
    ├── features/                # Domain-specific feature slices
    │   ├── library/             # Video upload dropzone & saved video selector
    │   ├── player/              # HTML5 video player, timeline markers, frame capture
    │   ├── findings/            # Empty-water filter, keyframe cards, annotation editor
    │   └── chat/                # Ask-the-video chat, starter prompts, timestamp links
    ├── hooks/                   # Cross-feature state orchestration hooks
    └── components/              # Pure, domain-agnostic UI primitives (Button, Badge, Alert)
```

---

## 2. SOLID Principles in React

- **Single Responsibility (SRP)**
  - Strictly separate three concerns:
    1. **API transport (`services/`)**: Typed HTTP requests and error normalization—zero React imports.
    2. **State & async orchestration (custom hooks, e.g., `useVideoWorkspace`, `useFrameInspection`)**: Fetching, optimistic/persisted updates, loading/error transitions.
    3. **Rendering (components)**: Focused, readable JSX that renders props and delegates events.
  - Keep components concise (ideally < 120 lines). If a component fetches data, manages a form, and renders a complex layout, split the data/logic into a custom hook and extract child components.
- **Open/Closed (OCP)**
  - Favor composition (`children`, slot props, small composable sub-components) and declarative configuration (e.g., starter prompt lists, status badge maps, filter predicates) over sprawling boolean flags (`isCompact`, `isVerifiedMode`, `isChatView`) inside monolithic components.
- **Liskov Substitution (LSP)**
  - Shared UI primitives in `components/` must accept standard HTML/ARIA props cleanly and behave predictably wherever swapped in. Interchangeable list/card views (e.g., active findings vs. empty-water frames) should share consistent event signatures (`onSelectTimestamp`, `onUpdateAnnotation`).
- **Interface Segregation (ISP)**
  - Pass minimal, explicit props to components rather than entire workspace objects or raw DOM refs.
  - Example: pass `onSeek: (seconds: number) => void` to chat timestamp links and finding cards instead of passing `videoElementRef` down multiple levels.
- **Dependency Inversion (DIP)**
  - Feature components and hooks depend on typed functions from `services/*Api.ts` (or callback props), never calling raw `fetch(...)` directly inside JSX or hardcoding backend URLs.
  - Centralize HTTP headers, base URL, and JSON/error parsing in `services/httpClient.ts` so transport details can change in one place.

---

## 3. React, TypeScript & AnemoHub UX Standards

### Type Safety & Contracts
- Prefer **TypeScript (`strict: true`)** with explicit interfaces in `src/types/domain.ts` matching backend Pydantic schemas (`Video`, `FrameAnalysis`, `Annotation`, `ChatMessage`). Avoid `any`.
- Use named exports for components, hooks, and services so imports stay consistent and refactor-safe.

### URL-Driven Persistence & Reload Resilience
- Keep the active video ID synced with the URL (`/videos/:id` or `?video=:id`).
- On page mount or reload, hydrate the entire workspace (video URL, frame analyses, annotations, chat messages) from `GET /videos/{id}` without re-triggering ML inference.

### Video Player & Interactive ML Coordination
- Keep playback state (`currentTime`, `duration`), seeking (`seekTo(seconds)`), and paused-frame extraction (`captureCurrentFrame()` via HTML `<canvas>`) encapsulated inside the `player` feature hook/controller.
- Every timestamp shown in the UI—timeline markers, keyframe cards, annotation rows, and chat citations—must be clickable and seek the player to that exact second.
- Format timestamps consistently via one pure formatter (e.g., `formatTimestamp(seconds)` -> `01:24`).

### Async States, Uploads & Error Handling
- Explicitly handle and render `idle`, `loading`, `error`, and `empty` states for uploads, frame scanning, frame inspection, and chat requests.
- Validate video file type (`.mp4`, `.mov`, `.webm`) and size (≤ 50 MB) client-side before starting an upload, showing clear progress and actionable error feedback.
- Handle slow/cold-starting backend responses or ML provider errors gracefully with non-destructive retry actions (never wipe existing annotations or chat history on a failed request).

### Security & Environment
- Only expose public configuration via `VITE_*` variables (`VITE_API_URL`), read centrally in `src/config/env.ts`.
- Never place Featherless.ai keys, database URIs, or Supabase service keys in `frontend/`.
- Use ESLint + Prettier (or Biome) and run `npm run build` / typecheck (`tsc --noEmit`) before committing.
