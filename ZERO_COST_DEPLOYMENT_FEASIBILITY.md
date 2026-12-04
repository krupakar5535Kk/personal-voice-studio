# Zero-Cost Deployment Feasibility Audit — Personal Voice Studio

**Target Budget:** `₹0 / month` (`$0 / month`)  
**Services Evaluated:** Vercel Hobby Free Tier + Supabase Free Plan + Existing Intel MacBook Pro

---

## 1. Verified Free-Tier Limits (Current Platform Specifications)

### A. Supabase Free Plan
| Resource | Free-Tier Limit | Notes |
| --- | --- | --- |
| **PostgreSQL Database** | **500 MB** | Shared CPU/RAM (~500 MB RAM) |
| **Database & Cached Egress** | **5 GB** database egress + **5 GB** cached egress / month | Covers PostgREST + Storage downloads |
| **File Storage (Total)** | **1 GB** cumulative across all buckets | Hard cap before upgrade/cleanup |
| **Max File Upload Size** | **50 MB** per individual object | **Important:** Local backend allows 100 MB |
| **Authentication (MAU)** | **50,000 MAUs** / month | Only 2 users needed |
| **Active Projects** | **2 active projects** per org | Sufficient (1 project needed) |
| **Inactivity Pausing** | Pauses after **7 days** of zero API/DB traffic | Data preserved; manual/API wake delay |
| **Automated Backups** | **None** on Free tier | Local Mac backups recommended |

### B. Vercel Hobby Plan
| Resource | Free-Tier Limit | Notes |
| --- | --- | --- |
| **Fast Data Transfer (Egress)** | **100 GB / month** | Frontend bundle only (~few MB per load) |
| **Fast Origin Transfer** | **10 GB / month** | Static/SSR pages |
| **Serverless Function Timeout** | Up to **300s** (4.5–5 MB body payload cap) | Not needed for inference/uploads (direct to Supabase) |
| **Usage Policy** | Personal, non-commercial use | Matches Krupakar & brother's personal studio |

---

## 2. Feasibility Analysis for Personal Voice Studio

### 1. Database Storage (`500 MB` limit) — **HIGHLY FEASIBLE**
- **Verified baseline:** Current local `data/database/studio.db` is **116 KB**.
- Even with hundreds of long-form Telugu/English scripts and thousands of segment rows, PostgreSQL usage will remain **< 10–30 MB** (< 6% of the 500 MB limit).

### 2. File Storage (`1 GB` total) & Individual File Size (`50 MB` limit) — **FEASIBLE WITH AUDIO HYGIENE**
- **Verified baseline:** Current `data/` audio (`voice_profiles` + `generated_audio` + `exports` + `segments`) is **3.3 MB** total (`576 KB` WAV, `260 KB` MP3+SRT for 3 jobs).
- **Audio Math (24 kHz, 16-bit Mono PCM WAV):**
  - `24,000 samples/sec × 2 bytes = 48,000 bytes/sec ≈ 2.88 MB/minute`.
  - A 15-minute master WAV is `~43.2 MB` (**near the 50 MB Supabase Free upload cap**).
  - A 20-minute master WAV is `~57.6 MB` (**exceeds the 50 MB Supabase Free single-file cap!**).
  - By contrast, 192 kbps MP3 is `~1.44 MB/minute` (`~28.8 MB` for 20 minutes).
- **Key Bottleneck & Recommendation:**
  1. **Individual 50 MB Cap:** Lower frontend/cloud reference upload limit from `100 MB` to `50 MB` (or `25 MB` — recommended 8–15s reference clips are `< 2 MB`!). For long-form **output** (> 17 min WAV), always upload the **192 kbps MP3 + SRT** to Supabase Storage (`< 50 MB`) and only upload the **master WAV** when `size <= 48 MB` (keeping the full WAV archived on the Mac, or offering segment-level WAVs).
  2. **1 GB Total Storage Cap:** Do **not** upload intermediate `seg_XXXX.wav` files to Supabase Storage unless needed for cloud section audition; or enforce a **retention/cleanup policy** (e.g., store master MP3 + SRT in cloud, purge cloud intermediate segments after stitching or after 14 days, keeping full masters on Mac disk).

### 3. Bandwidth / Egress (`5 GB/month` Supabase egress) — **FEASIBLE**
- For 2 users, `5 GB/month` supports ~1,700+ minutes of MP3 streaming/downloads or ~100+ minutes of uncompressed WAV downloads per month.
- Prefer **MP3 (`192 kbps`)** for browser playback in `StudioAudioPlayer` on the cloud frontend, reserving WAV download for final mastering when under 50 MB.

### 4. Authentication (`50,000 MAU` limit) — **TRIVIALLY FEASIBLE**
- 2 users (`0.004%` of limit).

### 5. Worker Polling & API Requests — **FEASIBLE (Avoid Wasteful Polling)**
- Supabase Free allows unlimited API requests, **but** aggressive polling (e.g. every 1s) creates unnecessary database wake/egress load.
- **Recommendation:**
  - Mac worker polls `claim_next_job` every **10–15 seconds** when idle (or uses **Supabase Realtime** WebSocket subscription with a 60s fallback poll — zero wasted DB queries while idle).
  - Frontend polls active job progress every **3 seconds** *only* while a job is `queued` or `running` (matching existing `generate/page.tsx` pattern).

### 6. 7-Day Inactivity Pausing — **OPERATIONAL CONSTRAINT**
- If neither user nor the Mac worker hits Supabase for **7 consecutive days**, Supabase Free pauses the project.
- **Mitigation:**
  - If the Mac worker runs continuously via `launchd` and sends a heartbeat every 5–15 minutes, Supabase remains active.
  - If the Mac is powered off for > 7 days, the owner simply clicks **Restore/Unpause** in the Supabase dashboard before starting a session (no data loss).

---

## 3. Estimated Monthly Cost

| Service | Tier | Monthly Cost |
| --- | --- | --- |
| Vercel Hosting (`your-studio-app.vercel.app`) | Hobby Free | **₹0** |
| Supabase (Auth + PostgreSQL + Private Storage) | Free Plan | **₹0** |
| Intel MacBook Pro (Local CPU Inference) | Existing Hardware | **₹0** |
| Custom Domain | None (`.vercel.app`) | **₹0** |
| **Total Recurring Cloud Cost** | | **₹0 / month** |
