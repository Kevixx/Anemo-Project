# Backend Rules — Python / FastAPI (AnemoHub)

These rules govern everything under `backend/` and build on the root `AGENTS.md`.

---

## 1. Layered Directory Structure

Organize the backend by clear architectural responsibility so HTTP, business logic, and external integrations never bleed into one another:

```text
backend/
├── app/
│   ├── main.py                  # FastAPI app factory, CORS, lifespan, exception handlers
│   ├── config.py                # Typed Pydantic Settings (all env vars validated on startup)
│   ├── exceptions.py            # Domain exceptions + HTTP exception mapping
│   ├── api/
│   │   ├── deps.py              # Composition root: FastAPI Depends() wiring
│   │   └── routes/              # Thin HTTP routers (videos, analysis, annotations, chat)
│   ├── schemas/                 # Pydantic request/response DTOs (strict API contract)
│   ├── domain/
│   │   ├── enums.py             # VideoStatus, AnnotationStatus, AnnotationSource, ChatRole
│   │   └── interfaces.py        # typing.Protocol abstractions for DB, Storage, ML, Sampler
│   ├── services/                # Use-case orchestration (depends ONLY on domain Protocols)
│   │   ├── video_service.py
│   │   ├── analysis_service.py
│   │   ├── annotation_service.py
│   │   └── chat_service.py
│   └── infrastructure/          # Concrete adapters implementing domain Protocols
│       ├── db/                  # SQLAlchemy engine/session, ORM models, repositories
│       ├── storage/             # Supabase Object Storage client
│       ├── ml/                  # Featherless.ai VLM/LLM clients + prompt builders/parsers
│       └── video/               # Frame sampler/extractor (OpenCV / FFmpeg)
└── tests/                       # Unit tests (using fake Protocols) & API integration tests
```

---

## 2. SOLID Principles in Python & FastAPI

- **Single Responsibility (SRP)**
  - **Routers (`api/routes/`)** only parse/validate HTTP requests, call a service, and return Pydantic response schemas. Zero SQL queries, zero `httpx`/Featherless calls, and zero OpenCV/FFmpeg code in route handlers.
  - **Services (`services/`)** orchestrate domain workflows (e.g., upload video → store clip → persist record; sample frames → invoke VLM → save `FrameAnalysis` + predicted `Annotation`s).
  - **Prompting & parsing (`infrastructure/ml/`)** stay separate from HTTP transport: keep prompt templates and structured JSON output parsers in their own small modules/functions, apart from the Featherless HTTP client.
- **Open/Closed (OCP)**
  - Model interchangeable strategies—such as frame sampling (`IntervalFrameSampler`, `MotionDeltaFrameSampler`) or ML inference providers—behind `typing.Protocol` interfaces so new implementations plug into `api/deps.py` without editing `AnalysisService`.
- **Liskov Substitution (LSP)**
  - Every concrete adapter (`SupabaseStorageClient`, `FeatherlessVisionClient`, `SqlAlchemyVideoRepository`) and test fake must strictly match its `Protocol` signature, return domain/DTO types, and translate vendor errors into domain exceptions (`NotFoundError`, `StorageError`, `MLInferenceError`, `ValidationError`). Never leak raw `SQLAlchemyError` or `httpx.HTTPError` into services or routers.
- **Interface Segregation (ISP)**
  - Prefer narrow `Protocol`s over mega-interfaces:
    - Split ML protocols into `FrameVisionAnalyzer` (analyse a single frame image + optional prompt) and `VideoChatResponder` (answer questions over video frame context + chat history).
    - Split repositories by aggregate (`VideoRepository`, `FrameAnalysisRepository`, `AnnotationRepository`, `ChatRepository`) instead of one monolithic `DatabaseRepository`.
- **Dependency Inversion (DIP)**
  - Services receive their dependencies via constructor injection (`__init__`) typed against `domain/interfaces.py` `Protocol`s.
  - `api/deps.py` is the single composition root that wires concrete infrastructure adapters into services via FastAPI `Depends(...)`.

---

## 3. Python & FastAPI Coding Standards

### Typing & Models
- Use modern Python 3.11+ type annotations everywhere (`X | None`, `list[T]`, `dict[str, Any]`, `UUID`, `Sequence[T]`)—avoid untyped `dict` payloads crossing layer boundaries.
- **Separate ORM models from API schemas**: SQLAlchemy models live strictly inside `infrastructure/db/models.py`; API inputs/outputs live in `schemas/`. Never return ORM objects directly from routes without an explicit Pydantic `response_model`.
- Use `StrEnum` / `Enum` from `domain/enums.py` for fixed statuses (`uploaded`, `processing`, `ready`, `failed`; `predicted`, `verified`, `false_positive`).

### Configuration & Secrets
- Load all configuration once via `pydantic-settings` (`BaseSettings`) in `app/config.py` (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET`, `FEATHERLESS_API_KEY`, `FEATHERLESS_VISION_MODEL`, `FEATHERLESS_CHAT_MODEL`, `ALLOWED_ORIGINS`).
- Never scatter `os.getenv(...)` calls across services or adapters.

### Async, Video Processing & External Calls
- Keep blocking CPU/IO work (e.g., FFmpeg/OpenCV frame extraction, image resizing/encoding) off FastAPI's async event loop using `starlette.concurrency.run_in_threadpool` or dedicated sync workers.
- Always set explicit HTTP timeouts on Featherless.ai and Supabase requests, and close temporary video files reliably (`tempfile.TemporaryDirectory` / context managers).
- Validate uploaded videos before persistence: enforce allowed extensions/MIME types (`.mp4`, `.mov`, `.webm`) and max size (≤ 50 MB).
- Enforce structured outputs from Featherless.ai (explicit JSON schema instructions + Pydantic validation of the parsed response, with a graceful fallback if the model emits markdown fences or malformed JSON).

### Database & Persistence
- Manage SQLAlchemy session lifecycles per request via a generator dependency (`yield session`) in `api/deps.py`, with clean commit/rollback boundaries owned by the service or unit-of-work.
- Use Supabase's session pooler URI cleanly and avoid holding open DB transactions while waiting on slow Featherless.ai network calls (commit video/status updates before calling external ML APIs, then persist results in a fresh transaction).

---

## 4. Testing & Tooling

- Unit-test `services/` with fast, deterministic in-memory fakes implementing the domain `Protocol`s (no network or live Supabase/Featherless calls required).
- Test HTTP status codes, validation, and serialization in `tests/api/` using FastAPI `TestClient` with `app.dependency_overrides`.
- Use `ruff` for linting/formatting and `pytest` as the test runner.
