# AI Model Selection — AnemoHub

| Field | Value |
| --- | --- |
| **Status** | Accepted (MVP) |
| **Inference Host** | [Featherless.ai](https://featherless.ai) (OpenAI-compatible REST API) |
| **Target Footage** | Harbour (fish & octopus), Open Water (turbid / empty), Offshore Wind Farm |
| **Config Keys** | `FEATHERLESS_VISION_MODEL`, `FEATHERLESS_CHAT_MODEL` |

---

## 1. Selected Models

| Role | Environment Variable | Primary Model | Type | Alternatives |
| --- | --- | --- | --- | --- |
| **Vision** (frame scan & inspection) | `FEATHERLESS_VISION_MODEL` | `google/gemma-4-26B-A4B-it` | 26B MoE (4B active, Warm) | `Qwen/Qwen3.8-27B` (accuracy) · `Qwen/Qwen3-VL-8B-Instruct` (speed) |
| **Chat** (Ask the Video Q&A) | `FEATHERLESS_CHAT_MODEL` | `meta-llama/Llama-3.3-70B-Instruct` | 70B Dense (Warm) | `google/gemma-4-26B-A4B-it` (unified) · `Qwen/Qwen3-14B` (fast) |

> **Design Note:** Both model IDs are loaded from environment variables behind our SOLID `FrameVisionAnalyzer` and `VideoChatResponder` `Protocol`, so models can be swapped or benchmarked without code changes.

---

## 2. Why a Hosted VLM Over Pretrained YOLO?

| Dimension | Pretrained YOLO (COCO) | Hosted VLM (Featherless.ai) |
| --- | --- | --- |
| **Marine species support** | None out of the box (no `fish`, `octopus`, or `crab` classes in COCO) | Strong zero-shot recognition for fish, octopuses, crabs, algae, and empty water |
| **Interactive Q&A (US-3.1 / US-3.2)** | Not supported (fixed labels only) | Answers open biologist questions on paused frames and timelines |
| **Railway backend size** | Heavy (`torch` + weights = 1–2 GB container, slow CPU inference) | Lightweight (`httpx` REST calls only; stays fast and warm) |
| **30 fps tracking & boxes** | **Stronger at scale** (ms/frame deterministic boxes) | Slower (seconds per keyframe); best for sampled keyframes |

**Decision:** For an interactive MVP focused on *skipping empty water*, *asking the video*, and *inspecting paused frames*, a hosted VLM delivers far higher biologist value without bloating the backend.

---

## 3. Candidate Shortlist Rationale

We evaluated **Warm** models on Featherless.ai (to avoid cold-start delays) and excluded `Base`, `OCR`, `Coder`, `abliterated`, and `heretic` variants.

### Vision Candidates

| Model | Size | Strengths | Best Use |
| --- | --- | --- | --- |
| `google/gemma-4-26B-A4B-it` | 26B MoE (4B active) | Fast per-frame latency with strong visual reasoning | **Primary choice** for 6–10 frame scans + inspection |
| `Qwen/Qwen3.8-27B` | 27B Dense | High accuracy on turbid frames & camouflaged species (e.g., octopus) | **High-accuracy option** when speed is secondary |
| `Qwen/Qwen3-VL-8B-Instruct` | 8B Dense | Very low latency per keyframe | **Speed option** for longer clips |

### Chat Candidates

| Model | Size | Strengths | Best Use |
| --- | --- | --- | --- |
| `meta-llama/Llama-3.3-70B-Instruct` | 70B Dense | Clean instruction following, reliable `[MM:SS]` citations, no `<think>` clutter | **Primary choice** for Ask the Video Q&A |
| `google/gemma-4-26B-A4B-it` | 26B MoE (4B active) | Handles both vision and chat natively | **Simplest single-model setup** |
| `Qwen/Qwen3-14B` | 14B Dense | Fast and lightweight text synthesis | **Low-latency budget option** |

---

## 4. Reliability & Security Guardrails

- **Backend-only inference:** Featherless.ai is called exclusively from `backend/app/infrastructure/ml/`. `FEATHERLESS_API_KEY` never enters the frontend bundle.
- **Credit protection:** All analysis and chat endpoints require a valid Supabase JWT (`Authorization: Bearer <token>`), preventing unauthorized credit usage.
- **Defensive JSON parsing:** Vision prompts request a strict JSON schema (`has_marine_life`, `summary`, `detections`). The parser strips markdown fences and `<think>...</think>` blocks and validates via Pydantic before saving to PostgreSQL.

---

## 5. Known Limitations

- **Turbidity false positives:** Floating sediment, glare, or rocks in murky clips can trigger false detections (mitigated via biologist verification in US-3.3: `verified` / `false_positive`).
- **Approximate per-frame counts:** Sampling every 1–2 seconds counts visible animals per keyframe rather than tracking unique individuals across frames.
- **Latency per clip:** VLM scan time scales linearly with the number of sampled frames, so MVP scans cap frame count per video.

---

## 6. Future Roadmap ("With Another Week")

For production scale over hours of mostly empty ocean footage, combine both paradigms into a two-stage pipeline:

```mermaid
flowchart TD
    A["Raw Underwater Video"] --> B["Stage 1: Motion Delta Filter + FathomNet-Trained YOLO"]
    B -->|"Drops 80–95% empty water cheaply"| C["Candidate Active Keyframes / Crops"]
    C --> D["Stage 2: Hosted VLM (Featherless.ai)"]
    D -->|"Species ID, behaviour notes & interactive Q&A"| E["Biologist Verification UI"]
    E -->|"Verified labels feed active learning"| B
```
