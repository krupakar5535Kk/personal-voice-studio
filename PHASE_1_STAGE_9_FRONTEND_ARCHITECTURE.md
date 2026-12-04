# Personal Voice Studio — Stage 9 Frontend Architecture

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect / Technical Reviewer:** ChatGPT  
**Implementation Engineer:** Google Antigravity  
**Date:** November 28, 2026  
**Frontend Root:** `<REPO_ROOT>/frontend`  
**Backend API Base:** `http://127.0.0.1:8000` (Swagger Docs: `http://127.0.0.1:8000/docs`)

---

## 1. Architecture Overview

The Stage 9 frontend is a **Next.js 15 App Router + strict TypeScript** studio console built with zero unnecessary UI frameworks or cloud services. It consumes the frozen Stage 8 FastAPI + SQLite REST API directly from the browser (`CORS` enabled for `http://localhost:3000` and `http://127.0.0.1:3000`).

```
frontend/
├── package.json                 # Next.js, React, lucide-react, TypeScript
├── next.config.ts               # reactStrictMode + outputFileTracingRoot
├── tsconfig.json                # Strict mode + allowImportingTsExtensions
├── .env.example                 # NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
└── src/
    ├── types/
    │   └── api.ts               # Strict TS interfaces matching backend/app/schemas.py
    ├── lib/
    │   ├── api.ts               # Centralized HTTP/XHR/ReadableStream client & ApiError handler
    │   ├── format.ts            # Unicode script analyzer (EN/TE/Mixed), duration/bytes/hash utils
    │   └── __tests__/
    │       ├── api.test.ts      # Node test suite for HTTP error & endpoint mapping
    │       └── format.test.ts   # Node test suite for Telugu/English/Mixed metrics
    ├── context/
    │   └── StudioContext.tsx    # Live backend health/engine state, theme toggle, dock audio player
    ├── components/
    │   ├── AppShell.tsx         # Desktop sidebar + mobile drawer, live status badge, docked player
    │   ├── StudioAudioPlayer.tsx# Custom waveform player (play/pause/seek/volume/provenance/error)
    │   ├── ExportButtons.tsx    # Streamed WAV/MP3/SRT download buttons with byte/percent progress
    │   ├── StatusBadge.tsx      # Semantic status badges
    │   └── StateBoxes.tsx       # Reusable LoadingState, ErrorBanner, SuccessBanner, InfoBanner, EmptyState
    └── app/
        ├── globals.css          # Studio Dark (default) & Daylight Studio CSS variable design system
        ├── layout.tsx           # Root layout mounting StudioProvider & AppShell
        ├── page.tsx             # /            -> Dashboard
        ├── profiles/page.tsx    # /profiles    -> My Voice Profiles
        ├── scripts/page.tsx     # /scripts     -> Script Studio
        ├── projects/page.tsx    # /projects    -> My Projects
        ├── generate/page.tsx    # /generate    -> Voice Generation Studio (Primary Console)
        ├── history/page.tsx     # /history     -> Generation History
        ├── exports/page.tsx     # /exports     -> Audio and Exports
        └── settings/page.tsx    # /settings    -> Settings & Diagnostics
```

---

## 2. Screens & Routes Implemented

| Route | Section | Core Responsibilities |
|---|---|---|
| `/` | Dashboard | Live backend KPIs (profiles, projects, scripts, jobs, masters), quick studio actions, recent job progress cards, inline master WAV playback. |
| `/profiles` | My Voice Profiles | Multi-voice creation (`My Voice`, `Brother's Voice`, etc.) with mandatory consent verification, metadata edits, non-destructive upload (`XMLHttpRequest` progress), recording history + transcript editing per recording ID, `/validate` readiness checklist, profile archiving. |
| `/scripts` | Script Studio | Project-scoped Telugu/English/Mixed script management, verbatim immutable `original_text` side-by-side with editable `edited_text`, live Unicode word/char/line/chunk counts, optional local cleanup preview requiring explicit user approval. |
| `/projects` | My Projects | Create, rename, assign default voice profile & language, archive projects, browse project scripts, linked voices, and historical jobs. |
| `/generate` | Voice Generation | Prominent active profile + reference recording provenance banner, explicit `en`/`te` primary TTS selector, saved vs inline script entry, `original` vs `edited` version toggle, chunk & pause controls (`40..300`, `0..3000 ms`), read-only Stage 7F frozen parameters, `getJobProgress` polling (`2500ms`), `localStorage` refresh recovery, section play/regenerate, failed-section retry, cancellation, and inline audio export. |
| `/history` | Generation History | Multi-criteria filtering (search, project, voice profile, status), strict preservation of `(profile_id, recording_id)` provenance, expandable section inspector, section play/regenerate/retry, resume monitoring link. |
| `/exports` | Audio and Exports | Completed audio master selector, StudioAudioPlayer (Master WAV or individual section playback with interactive waveform seek, time, volume/mute), streamed WAV/MP3/SRT download buttons exposed only when backend artifacts exist. |
| `/settings` | Settings | Live backend connection health (`ok`, worker alive), truthful Stage 7F engine readiness & errors (never fakes ready), supported language capabilities, data directory architecture reference, dark/light theme preference (`localStorage`). |

---

## 3. Centralized API Integration Inventory (`src/lib/api.ts`)

Every REST endpoint in `PHASE_1_STAGE_8_API_REFERENCE.md` is mapped strictly inside `frontend/src/lib/api.ts`:

* **System & Engine:**
  * `getHealth()` $\to$ `GET /api/v1/health`
  * `getEngineStatus()` $\to$ `GET /api/v1/engine`
  * `getLanguages()` $\to$ `GET /api/v1/languages`
* **Voice Profiles:**
  * `listProfiles()`, `getProfile()` $\to$ `GET /api/v1/profiles`, `GET /api/v1/profiles/{profile_id}`
  * `createProfile()`, `updateProfile()`, `archiveProfile()` $\to$ `POST /api/v1/profiles`, `PATCH /api/v1/profiles/{profile_id}`, `POST /api/v1/profiles/{profile_id}/archive`
  * `uploadProfileRecording()` $\to$ `POST /api/v1/profiles/{profile_id}/recordings` (`XMLHttpRequest` multipart upload with live `onprogress`)
  * `updateProfileTranscript()` $\to$ `PUT /api/v1/profiles/{profile_id}/transcript`
  * `validateProfile()` $\to$ `GET /api/v1/profiles/{profile_id}/validate`
* **Projects & Scripts:**
  * `listProjects()`, `getProject()`, `createProject()`, `updateProject()`, `archiveProject()` $\to$ `/api/v1/projects*`
  * `listScripts()`, `getScript()`, `createScript()`, `updateScript()`, `cleanupScript()`, `deleteScript()` $\to$ `/api/v1/scripts*`
* **Jobs & Audio Exports:**
  * `submitGenerationJob()`, `listJobs()`, `getJob()`, `getJobProgress()`, `listJobSegments()`, `retryFailedSections()`, `regenerateSegment()`, `cancelJob()` $\to$ `/api/v1/jobs*`
  * `getSegmentAudioUrl()` $\to$ `GET /api/v1/audio/jobs/{job_id}/segments/{segment_index}`
  * `getJobExportUrl()`, `downloadAudioExportWithProgress()` $\to$ `GET /api/v1/audio/jobs/{job_id}/{wav|mp3|srt}` (`ReadableStream` byte progress)

### Error & Polling Safeguards
* `ApiError` captures HTTP `400`, `404`, `409`, `413`, `422`, `500`, `503`, and network disconnection (`status = 0, isNetworkError = true`).
* `GenerateStudioContent` polls `GET /api/v1/jobs/{jobId}/progress` every `2.5s` **only** while status is `queued` or `running`, fetches updated segments only on status/count transitions, and clears timers immediately upon terminal states (`completed`, `failed`, `partial_failed`, `cancelled`), job switches, or page unmount.
