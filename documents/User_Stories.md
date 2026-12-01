s# User Stories — AnemoHub Underwater Video Analysis App

> Based on [Anemo_Robotics_take-home_task.md](./Anemo_Robotics_take-home_task.md) and [Deployment_Approach.md](./Deployment_Approach.md)  
> **Target Stack:** React (Vercel) · Python FastAPI (Railway) · Featherless.ai (ML Inference) · Supabase (Auth + PostgreSQL + Private Object Storage)

---

## Personas

| Persona | Description | Primary Goal |
| --- | --- | --- |
| **Marine Biologist** | Analyses hours of underwater camera footage (harbours, open water, offshore wind farms). | Quickly find moments with marine life, identify species/counts/interactions, and save verified annotations without tedious manual scrubbing. |
| **Reviewer (Biel & Razvan)** | Evaluates the live deployed app with their own underwater clips. | Upload a test video without needing API keys, interact with the ML model in the browser, and verify that work persists across reloads. |

---

## Priority Legend

- **P0 (Must-Have / MVP):** Required to satisfy the 3 core take-home criteria within the 2–3 hour budget.
- **P1 (Should-Have):** High-impact UX polish that makes the demo stand out if time permits.
- **P2 (Could-Have / Next Week):** Good candidates for the README's *"what I would do next with another week"* section.

---

## Epic 1: Video Upload & Playback ✅

### US-1.1 — Upload an Underwater Video `P0` ✅
**As a** Marine Biologist,  
**I want to** upload any short underwater video clip from my computer through the web app,  
**so that** I can immediately start analysing my own footage online.

**Acceptance Criteria:**
- [x] Supports common video formats (e.g., `.mp4`, `.mov`, `.webm`) within the storage limit (up to 50 MB on Supabase free tier).
- [x] Displays upload progress and clear validation/error messages if the file is unsupported or too large.
- [x] Uploads the file to Supabase Storage and creates a corresponding video record (`id`, `filename`, `video_url`, `created_at`) in PostgreSQL.
- [x] Automatically opens the newly uploaded video in the analysis workspace once upload completes.

### US-1.2 — Play and Scrub Video with Event Markers `P0` ✅
**As a** Marine Biologist,  
**I want to** play the uploaded video and jump directly to timestamps flagged by the ML model,  
**so that** I can visually verify species sightings without manually scrubbing through empty water.

**Acceptance Criteria:**
- [x] HTML5 video player loads the stored `video_url` with play/pause, scrub bar, and current timestamp display.
- [x] Clicking any detected event, keyframe card, or timestamp citation seeks the video player to that exact second.
- [x] Active/interesting moments are visually highlighted on or alongside the timeline. *(Also supports multi-species sightings, segment ranges `start → end`, editing, and deletion.)*

### US-1.3 — Browse Previously Uploaded Videos `P1` ✅
**As a** Marine Biologist,  
**I want to** see a list of previously uploaded videos and switch between them,  
**so that** I can revisit earlier analyses (e.g., Harbour vs. Open Water vs. Wind Farm clips).

**Acceptance Criteria:**
- [x] Sidebar or header lists saved videos fetched from `GET /videos`. *(Includes collapsible toggle, loading indicators, and clip deletion.)*
- [x] Selecting a video loads its player, saved ML findings, and annotations via `GET /videos/{id}`.

---

## Epic 2: Activity Filtering ("Skip the Empty Water") ✅

### US-2.1 — Automated Frame Sampling & Analysis Trigger `P0` ✅
**As a** Marine Biologist,  
**I want** the app to automatically sample frames from my uploaded video and identify where marine life is present,  
**so that** I can skip empty-water segments and focus only on relevant moments.

**Acceptance Criteria:**
- [x] Backend extracts representative frames at a configurable interval (`1s / 2s / 3s`) with **progressive interleaved re-scanning** (automatic dyadic midpoint offsets on Pass 2, Pass 3, … so previous scans accumulate rather than go to waste).
- [x] Frames are sent to Featherless.ai for structured analysis (whether marine life is present, species candidates, approximate count, short scene description), with a collapsible **AI Trace** showing sampled thumbnails, pass/offset tags, prompts, latency, and verbatim AI responses.
- [x] Empty-water frames are clearly separated or filterable from active frames.
- [x] UI shows a clear loading/processing indicator while inference is running.

---

## Epic 3: Interactive ML Analysis (Featherless.ai) ✅

### US-3.1 — Ask the Video (Interactive Q&A) `P0` ✅
**As a** Marine Biologist,  
**I want to** ask natural-language questions about the uploaded video (e.g., *"When did an octopus appear?"* or *"Which clips are worth checking?"*),  
**so that** I can get answers directly from the ML model without writing queries or manually reviewing every frame.

**Acceptance Criteria:**
- [x] Chat/prompt input lets the user submit custom questions about the currently loaded video.
- [x] Backend sends the question alongside the extracted frame analyses and saved annotations to Featherless.ai (`POST /videos/{id}/chat`).
- [x] Response references specific timestamps that are rendered as clickable links and jump chips to seek the video player.
- [x] Includes 3 one-click starter prompts (*"List all species seen"*, *"Find the most active moments"*, *"Any interactions between animals?"*).

### US-3.2 — Inspect and Re-analyse a Specific Frame `P0` ✅
**As a** Marine Biologist,  
**I want to** pause on any frame and ask the ML model to inspect or re-analyse that exact moment with a custom prompt,  
**so that** I can work interactively with the model on ambiguous sightings.

**Acceptance Criteria:**
- [x] User can click **"Inspect"** in player controls (or **"Auto-scan this second"** in the marker form) at any video timestamp.
- [x] Extracts the exact video frame server-side via FFmpeg and sends it to Featherless.ai (`POST /videos/{id}/inspect-frame`) with an optional user prompt (e.g., *"Is that a crab or a rock?"*).
- [x] Returns and displays the model's response, bounding boxes, and AI Trace tied to that exact timestamp and persists it to the video's timeline.

### US-3.3 — Verify, Correct, and Label ML Findings `P1` ✅
**As a** Marine Biologist,  
**I want to** confirm, edit, or dismiss the species labels and counts suggested by the ML model,  
**so that** I can turn noisy AI predictions into trustworthy biological data.

**Acceptance Criteria:**
- [x] Each detected event/frame shows editable species label, count, and biologist notes.
- [x] User can mark a detection as **Verified** or **False Positive / Empty Water**.
- [x] Edits persist immediately via `PATCH /annotations/{id}` (or `POST /videos/{id}/annotations`).

---

## Epic 4: Persistence & Data Export 🟡 *(P0 Complete · P2 Export Optional)*

### US-4.1 — Persist All Work Across Page Reloads `P0` ✅
**As a** Marine Biologist,  
**I want** my uploaded video, ML analysis results, chat history, and manual edits to remain intact when I refresh or reopen the page,  
**so that** I never lose my progress.

**Acceptance Criteria:**
- [x] Video URL, frame analysis rows, user/ML annotations, and chat Q&A messages are stored in Supabase PostgreSQL.
- [x] URL includes the active video ID (e.g., `/videos/:id` or `?video=:id`) so refreshing the browser reloads the exact same workspace state via `GET /videos/{id}`.
- [x] Reloading the page restores the playable video, timeline markers, ML frame analyses, AI trace, bounding boxes, chat history, and manual edits without re-running inference.

### US-4.2 — Export Analysis Summary `P2` ⬜
**As a** Marine Biologist,  
**I want to** export the verified species sightings and timestamps as CSV or JSON,  
**so that** I can import the results into my research spreadsheets or AnemoHub pipeline.

**Acceptance Criteria:**
- [ ] "Export CSV / JSON" button downloads a file containing `timestamp`, `species`, `count`, `confidence/notes`, and `verified` status.

---

## Epic 5: Live Deployment & Reviewer Experience ✅

### US-5.1 — Zero-Config Hosted Experience `P0` ✅
**As a** Reviewer (Biel or Razvan),  
**I want to** open a single public URL and test the app with my own video without entering any API keys or running local setup,  
**so that** I can evaluate the solution quickly and reliably.

**Acceptance Criteria:**
- [x] Frontend is deployed on Vercel, FastAPI backend on Railway, and DB/Storage on Supabase.
- [x] Featherless.ai and Supabase credentials are stored securely as backend environment variables (never exposed in frontend bundles or Git).
- [x] App handles backend/ML errors gracefully with clear user-facing messages.

### US-5.2 — Keep Provided Sample Clips Private `P0` ✅
**As a** Developer,  
**I want to** ensure none of Anemo Robotics' provided camera clips are committed to the public Git repository,  
**so that** I respect the confidentiality rules of the take-home task.

**Acceptance Criteria:**
- [x] `.gitignore` excludes local video files (`*.mp4`, `*.mov`, `*.avi`, `*.webm`, `clips/`).
- [x] Reviewers can upload any video directly in the UI (and private storage + invite-only JWT Signed URLs keep uploaded clips private).

---

## Requirement Traceability Matrix (MVP Check)

| Take-Home Requirement | Covered By | Current Status |
| --- | --- | --- |
| **1. Live web app that takes any video** | US-1.1, US-1.2, US-5.1, US-5.2 | ✅ **Complete** (live on Vercel + Railway + Supabase, private clips + JWT auth) |
| **2. One interactive ML model in the browser** | US-2.1 ✅, US-3.1 ✅, US-3.2 ✅, US-3.3 ✅ | ✅ **Complete** — Automated progressive frame scan with interactive bounding boxes & AI Trace, **Ask the Video Q&A**, **Inspect Current Frame**, and Verify/Unverify/Dismiss/Restore are all live |
| **3. Saved data across page reloads** | US-4.1 ✅, US-1.3 ✅ | ✅ **Complete** — Videos, ML scans, bounding boxes, annotations & Q&A chat history persist across reloads |
| **Submission Deliverable: Half-page README** | `README.md` | ⬜ **Missing** — fill in problem choice, ML workings/failures, AI tool usage, and next-week roadmap |
