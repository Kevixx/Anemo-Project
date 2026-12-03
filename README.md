# AnemoHub — AI-Assisted Underwater Video Analysis

**Live App:** https://anemorobotics.vercel.app

A lightweight web app built to help marine biologists move faster from raw underwater camera footage to verified species sightings, counts, and behavioral notes.

**Stack:** React + Vite + TypeScript (Vercel) · Python FastAPI (Railway) · PostgreSQL, Private Object Storage & Auth (Supabase) · Vision & Chat Inference (Featherless.ai)

---

## 1. Which Part of the Problem I Chose, and Why

Biologists spend most of their time scrubbing through uneventful footage and manually counting or re-labeling sightings. I focused on **skipping empty water and making AI predictions fast to inspect, correct, and query**:

- **Progressive "Skip Empty Water" Scan:** Samples representative frames, separates active marine-life moments from empty water, draws species bounding boxes on the video, and lets the user scan deeper on demand (filling midpoint gaps) without re-running already-scanned timestamps.
- **Interactive Frame Inspect & Human-in-the-Loop Editing:** Pause on any frame to ask a targeted vision question (e.g., *"Is that a crab or a rock?"*), drag/resize/redraw bounding boxes directly on the video, edit markers inline, and verify or dismiss AI predictions with one click.
- **Ask the Video (Q&A):** Conversational assistant grounded in the video's frame analyses and biologist annotations that answers questions about species, counts, and activity with clickable `[MM:SS]` timestamp jump links.
- **Full Persistence, Export & Large-Clip Handling:** All videos (via short-lived signed URLs), frame analyses, annotations, bounding boxes, and chat history persist in PostgreSQL across page reloads and can be exported as **CSV or JSON** (with optional verified-only filtering). Clips over 50 MB (up to 500 MB) are automatically split with `ffmpeg` into grouped playable parts.

---

## 2. How the ML Pipeline Works, and Where It Fails

### How It Works
1. **Frame Extraction (`ffmpeg`):** Extracts sampled JPEG keyframes off the event loop (`768px` wide for batch scans; `960px` for single-frame inspect). Repeated scans use dyadic midpoint offsets and skip timestamps already stored in the database.
2. **Vision Analysis (`google/gemma-4-26B-A4B-it` via Featherless.ai):** Each frame is sent with a structured JSON prompt requesting `has_marine_life`, a concise scene `summary`, and localized `detections` (`species`, `count`, and normalized `bbox` coordinates on a `0–1000` grid). Responses are validated and aggregated per species per frame in [vision_parser.py](backend/app/infrastructure/ml/vision_parser.py) and [analysis_service.py](backend/app/services/analysis_service.py).
3. **Video Q&A (`meta-llama/Llama-3.3-70B-Instruct` via Featherless.ai):** Receives the ordered timeline of frame analyses plus biologist-verified annotations, prioritizing verified human corrections over unverified predictions and citing exact `[MM:SS]` timestamps.

### Where It Fails
- **Sparse temporal coverage & double-counting:** Keyframe sampling can miss brief appearances between steps and counts animals per frame rather than tracking unique individuals across time.
- **Camouflaged, small, or low-contrast animals:** Underwater color cast and `768px` downscaling make small distant fish or camouflaged species (such as an octopus resting on rock) harder to detect reliably.
- **Loose bounding boxes & coarse labels:** General vision-language models occasionally drift on box boundaries or output generic labels (`fish`) instead of exact species—which is why direct drag/resize, redraw, inline editing, and Verify/Dismiss controls are central to the UI.
- **Hosted API latency:** Multi-frame scans take several seconds per batch and depend on external API rate limits.

---

## 3. AI Tools vs. What I Checked and Changed Myself

I used AI coding tools (Antigravity) to accelerate scaffolding—clean FastAPI layering, React/TypeScript components, CSS theming, unit tests, and architecture diagrams—guided by explicit engineering rules in [AGENTS.md](AGENTS.md).

**What I directed, tested, and changed myself:**
- **Architecture & security decisions:** Designed the REST/domain contracts, `Protocol`-based backend seams (swappable storage, frame sampler, and ML clients), private storage with signed URLs, and invite-only authentication so confidential clips stay private.
- **Model evaluation on real footage:** Tested vision and chat models against real harbour, open-water, and wind-farm clips—switching models when gated access or localization accuracy fell short.
- **Hands-on testing & UX/bug fixes:** Exercised every flow live and caught/fixed practical issues, including: preserving video playback position after single-frame inspect, syncing biologist-drawn boxes to AI frames to remove overlay lag, switching detached editing to inline in-card editing, fixing multi-part uploads to run concurrently and commit atomically (eliminating half-uploaded groups and misleading `100%` progress bars), and tuning control layout, typography, and empty-group cleanup.

---

## 4. What I Would Do Next With Another Week

1. **Hierarchical Species Taxonomy:**
   Replace flat labels with a multi-level taxonomy tree (e.g., `Fish → Cod / Sea Bream / Goby`, `Cephalopods → Octopus`), allowing biologists to tag at a broad category during fast passes and drill down to specific sub-species during review.
2. **Reinforcement / Active Learning & Species Reference Library:**
   Use verified, dismissed, and redrawn biologist annotations stored in PostgreSQL as a continuous training/feedback loop (COCO/YOLO export + periodic fine-tuning) so the model improves from real corrections, paired with a curated multi-image reference library per species (few-shot visual exemplars) for harder-to-identify marine life.
3. **Position-Based Motion & Identity Tracking:**
   Track individual animals across consecutive frames using position and trajectory prediction (e.g., ByteTrack / BoT-SORT) to maintain persistent IDs through brief occlusions, generate accurate start–end activity segments, and prevent double-counting the same individual.
4. **Higher Frame Resolution & Local / More Efficient Models:**
   - Increase sampled frame resolution (`1080p` + underwater contrast/red-channel preprocessing) and add fast CPU motion-gating to filter empty water before ML inference.
   - Move to a two-stage pipeline: a fast local underwater detector (**YOLOv11 / RT-DETR** trained on FathomNet/DeepFish at 30–60 fps, with tiled crops for small fish) feeding sharp animal crops into a VLM only when rich classification or Q&A is needed.
   - Support local GPU inference (**vLLM / Ollama** running `Qwen2.5-VL` or `Gemma-4`) through the existing OpenAI-compatible `FEATHERLESS_BASE_URL` boundary for higher frame rates without per-request API cost.
5. **Async Background Processing & COCO Training Export:**
   Add a background worker queue with live progress streaming (SSE/WebSockets) for long high-resolution videos, plus direct COCO/YOLO dataset export (images + verified boxes) alongside the existing CSV/JSON summary export.

---

## Architecture & Flow Diagrams

- [System Architecture](diagrams/architecture.mmd) — Vercel, Railway, Supabase, and Featherless.ai (swappable to local Ollama/vLLM) boundaries
- [Domain Model](diagrams/domain_model.mmd) — storage-agnostic business entities, value objects (`BoundingBox`), domain behaviors, and enums
- [Backend Class Diagram](diagrams/backend_class_diagram.mmd) — Clean Architecture / SOLID wiring (`Services → Domain Protocols ← Infrastructure Adapters`)
- [Frontend Component & Module Diagram](diagrams/frontend_class_diagram.mmd) — React UI shell, workspace views, state hooks, pure domain helpers, and typed API services
- [API & External Endpoint Connections](diagrams/api_connections.mmd) — method-level mapping from frontend services → FastAPI routes → Supabase Auth, Storage & Featherless.ai
- [Database Repository Connections](diagrams/database_repository_connections.mmd) — method-level flow from Services → SQLAlchemy Repositories → ORM Tables → Domain Entities
- [Database Schema (ERD)](diagrams/database_schema.mmd) — PostgreSQL tables, keys, `jsonb` columns, and multi-part grouping fields
- [Auth & Multi-Part Upload Sequence](diagrams/us_1_1_video_upload_sequence.mmd) — JWT sign-in, ≤50 MB direct upload, and 50–500 MB parallel atomic auto-split
- [Video Scan Sequence](diagrams/video_scan_sequence.mmd) — detailed `POST /videos/{id}/analyze` flow (dyadic midpoint passes, FFmpeg sampling, concurrent Gemma-4 inference, species aggregation, error fallback, and zero-jump UI update)
- [Interactive ML Scan, Frame Inspect & Q&A Sequence](diagrams/ml_scan_and_chat_sequence.mmd) — combined overview of scanning, targeted frame inspect, and grounded timestamped chat
- [Annotation & Bounding-Box Lifecycle](diagrams/annotation_lifecycle_state.mmd) — human-in-the-loop edit, drag/resize, Verify/Dismiss/Undo, and CSV/JSON export
- [Future Hybrid ML & Active Learning Pipeline](diagrams/future_ml_pipeline.mmd) — local detector + ByteTrack + hierarchical taxonomy + active-learning loop

---

## Running Locally

### Backend (FastAPI)
```bash
cd backend
.venv/bin/uvicorn app.main:app --reload
```

### Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```

### Tests
```bash
# Backend
cd backend && .venv/bin/pytest

# Frontend
npm --prefix frontend run test
```
