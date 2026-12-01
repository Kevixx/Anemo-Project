# AnemoHub — Project Engineering Rules

These rules apply across the entire repository. Stack-specific rules live in `backend/AGENTS.md` (Python / FastAPI) and `frontend/AGENTS.md` (React / Vite).

---

## 1. Application Purpose & System Boundaries

**AnemoHub** helps marine biologists analyse underwater video footage faster by:
1. Uploading and playing underwater clips (skipping empty water via sampled keyframes).
2. Interacting with a hosted Vision-Language / LLM model (**Featherless.ai**) to ask questions about the video and inspect/re-analyse paused frames.
3. Verifying, editing, and persisting species annotations, frame analyses, and chat history in **Supabase** (PostgreSQL + Object Storage) across page reloads.

### Architectural Boundaries
- **Frontend (`frontend/`, React + Vite on Vercel)**: Presentation, video playback/timeline UX, frame capture, and user interaction. Communicates **only** with the FastAPI backend (and loads playable `video_url` media).
- **Backend (`backend/`, Python FastAPI on Railway)**: REST API, validation, frame sampling/extraction, Featherless.ai inference orchestration, and Supabase persistence.
- **Data & ML Services**: Featherless.ai handles ML inference; Supabase stores video objects and relational state (`Video`, `FrameAnalysis`, `Annotation`, `ChatMessage`).
- **Strict boundary rule**: Never call Featherless.ai directly from the frontend, and never embed private API keys or database credentials in frontend code.

---

## 2. SOLID Principles Across the Codebase

Apply SOLID pragmatically—aim for clean seams and easy readability without over-engineering for an MVP.

- **S — Single Responsibility Principle (SRP)**
  - Every module, class, hook, and component has one clear responsibility and one reason to change.
  - Keep transport/HTTP, business orchestration, external API/DB adapters, and UI rendering in separate layers.
- **O — Open/Closed Principle (OCP)**
  - Extend behavior by adding new implementations behind existing contracts rather than editing core orchestrators with growing `if/elif` or `switch` chains (e.g., adding a new frame sampler, ML provider, export format, or timeline filter).
- **L — Liskov Substitution Principle (LSP)**
  - Any concrete implementation or test double (e.g., `FeatherlessMLClient` vs. `FakeMLClient`, `SupabaseStorage` vs. `LocalStorage`) must honor the exact same contract, return types, and domain error semantics.
- **I — Interface Segregation Principle (ISP)**
  - Keep abstractions and prop contracts small and focused. Prefer splitting capabilities (e.g., `FrameAnalyzer` vs. `VideoChatClient`, or passing `onSeek(seconds)` instead of a full player controller) over "god" interfaces.
- **D — Dependency Inversion Principle (DIP)**
  - High-level domain/use-case code depends on lightweight abstractions (`Protocol`s in Python, typed service/callback contracts in React), never directly on concrete SDKs, HTTP libraries, or database drivers.

---

## 3. Domain Vocabulary & API Contract Consistency

Use consistent domain terms matching `diagrams/domain_model.mmd` across database columns, Pydantic schemas, TypeScript types, and UI labels:

- **Entities**: `Video`, `FrameAnalysis`, `Annotation`, `ChatMessage`
- **Key fields**: `video_url`, `duration_seconds`, `timestamp_seconds`, `has_marine_life`, `species_label`, `count`, `cited_timestamps`
- **Statuses & sources**:
  - `Video.status`: `uploaded | processing | ready | failed`
  - `Annotation.status`: `predicted | verified | false_positive`
  - `Annotation.source`: `auto_scan | frame_inspect | biologist`
  - `ChatMessage.role`: `user | assistant`

### API Contract Rules
- Use clear RESTful resources (`/videos`, `/videos/{id}`, `/videos/{id}/analyze`, `/videos/{id}/inspect-frame`, `/videos/{id}/chat`, `/annotations/{id}`).
- Return explicit HTTP status codes (`200`, `201`, `400`, `404`, `413`, `422`, `502`) with a consistent JSON error body (`{ "detail": "...", "code": "..." }`).
- Reloading `GET /videos/{id}` must return everything needed to restore the workspace (video metadata/URL, frame analyses, annotations, and chat history) without re-running ML inference.

---

## 4. Clean Code & Readability

- **Keep units small and focused**: Prefer concise functions (< 40 lines) and cohesive files (< 200 lines). Split when a file starts juggling multiple concerns.
- **Prefer flat control flow**: Use early returns and guard clauses instead of deeply nested conditionals.
- **Name for intent**: Avoid vague names (`data`, `utils`, `helper`, `manager`, `process`). Name files and functions after the domain action they perform (e.g., `sample_video_frames`, `parse_species_findings`, `seekToTimestamp`).
- **Explicit error handling**: Never swallow exceptions silently. Convert infrastructure failures (ML timeout, storage failure, corrupt video) into clear domain errors and user-friendly messages.
- **No dead code or speculative abstractions**: Keep code lean for the 2–3 hour take-home scope. Only introduce an abstraction when it separates a real boundary (DB, Storage, ML, Frame Extraction, HTTP).

---

## 5. Privacy, Security & Git Hygiene

- **Never commit confidential media**: Anemo Robotics sample clips (`clips/`, `*.mp4`, `*.mov`, `*.webm`, `*.avi`) must remain gitignored and excluded from the repository.
- **Never commit secrets**: `.env` files stay local and gitignored. Provide `.env.example` files with placeholder keys only.
- **Validate all user uploads**: Enforce allowed video MIME types/extensions and file size caps (≤ 50 MB for Supabase free tier) on both client (UX) and server (security).
- **Atomic Git commits**: Commit logical, reviewable increments (e.g., scaffolding, storage/DB layer, ML pipeline, UI feature) so reviewers can follow how the project evolved.
