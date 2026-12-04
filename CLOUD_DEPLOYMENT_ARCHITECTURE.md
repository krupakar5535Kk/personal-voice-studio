# Personal Voice Studio — Private Cloud Deployment Architecture

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect / Technical Reviewer:** ChatGPT  
**Cloud Architect / Audit Engineer:** Google Antigravity  
**Date:** November 28, 2026  
**Scope:** Audit & Architecture Only (No code changes, no cloud provisioning, ₹0/month budget)

---

## 1. Locked Target Stack

* **Frontend Hosting:** Vercel Hobby Free Tier (`https://<app>.vercel.app`, no purchased custom domain)
* **Authentication & Database:** Supabase Auth (public registration disabled; 2 pre-provisioned users: Krupakar & Brother) + Supabase PostgreSQL Free Tier (Row Level Security enabled)
* **Audio Storage:** Hybrid / Evaluated Private Storage (Supabase Private Storage `1 GB` free cap vs Mac Local SSD)
* **Speech Inference & Audio Processing:** Existing Intel MacBook Pro running Stage 8 FastAPI + frozen Stage 7F `SPRING_F5 + Vocos` (`device="cpu"`, `CFG=2.0`, `NFE=32`, `Sway=-1.0`, `Euler`, `EMA`, `24 kHz`)

---

## 2. Recommended Connectivity Comparison & Selection

| Option | Domain Cost | Exposure | Brother Client Setup | Reliability & Fit | Finding |
|---|---|---|---|---|---|
| **1. Outbound-Only Mac Worker + Supabase (DB + Auth + Private Storage)** | **₹0** | **Zero inbound ports** on Mac | Standard browser only (`*.vercel.app`) | Mac polls/listens outbound to Supabase Postgres & Storage; works through home NAT/CGNAT without opening ports or VPN on Brother's device. | **PASS (Recommended Primary)** |
| **2. Tailscale Private Mesh (`tailscale serve` HTTPS)** | **₹0** (`*.ts.net`) | **Private WireGuard tailnet only** (zero public internet) | Brother must install & run free Tailscale app | Permanent `https://<mac>.<tailnet>.ts.net` HTTPS; keeps large WAV/MP3 files on Mac SSD (avoids Supabase `1 GB` cap). Vercel serverless cannot join tailnet; browser calls Mac directly with Supabase JWT. | **PASS (Recommended Alternative if >1 GB audio)** |
| **3. Cloudflare Named Tunnel + Access** | **Requires custom domain** (~₹700–1,000/yr) | Zero open router ports | Browser only | Permanent named URL + free Access OTP; **FAILS ₹0 no-purchased-domain constraint**. Quick Tunnels (`*.trycloudflare.com`) change every restart (**FAIL**). | **FAIL (Blocked by no-domain rule)** |
| **4. Tailscale Funnel / ngrok Free** | ₹0 | **Public internet** (`*.ts.net` / `*.ngrok-free.app`) | Browser only | Funnel exposes local Mac endpoint publicly (requires strict app-level JWT + rate limiting); ngrok free caps transfer at `1 GB/mo` (**RISK** for WAV downloads). | **RISK (Public endpoint exposure)** |

---

## 3. Target System Architecture Diagram (Recommended: Outbound-Only Mac Worker)

```
┌──────────────────────────────────┐       ┌──────────────────────────────────────┐
│  Krupakar & Brother Browsers     │       │  Vercel Hobby (*.vercel.app, ₹0)     │
│  (Desktop / Mobile)              │◄─────►│  Next.js 15 App Router UI            │
└───────────────┬──────────────────┘       │  - Supabase Auth SSR/Client Session  │
                │                          │  - Script Cleanup Route (CPU-light)  │
                │ HTTPS (JWT + Signed URLs)└──────────────────────────────────────┘
                ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│  Supabase Free Tier (₹0/mo)                                                     │
│  ├── Supabase Auth (Invite-only, signups disabled, 2 users: Krupakar & Brother) │
│  ├── PostgreSQL (500 MB, RLS enforced by auth.uid() / user_id)                  │
│  │     tables: voice_profiles, recordings, projects, scripts, jobs, segments    │
│  └── Private Storage Bucket (1 GB total, 50 MB/file, signed download URLs)      │
└───────────────▲─────────────────────────────────────────────────────────────────┘
                │ Outbound-Only TLS (PostgreSQL + HTTPS Storage API)
                │ NO inbound ports, NO public tunnel URLs
┌───────────────┴─────────────────────────────────────────────────────────────────┐
│  Intel MacBook Pro (Private Local Compute)                                      │
│  ├── FastAPI / Worker Process (1 serial inference worker, crash recovery)       │
│  ├── ffprobe + ffmpeg (24 kHz mono WAV prep, stitching, MP3 192k, SRT)          │
│  └── Frozen Stage 7F SPRING_F5 + Vocos Singleton (CPU-only, 6.3 GB local)       │
└─────────────────────────────────────────────────────────────────────────────────┘
```

*(Note: If audio archive exceeds Supabase's `1 GB` free storage limit, Option 2 (`tailscale serve` private HTTPS + local Mac SSD audio storage) preserves the exact same `*.vercel.app` + Supabase Auth/PostgreSQL isolation while streaming audio strictly inside the private 2-user WireGuard tailnet.)*

---

## 4. Operations Split: Vercel vs Intel Mac

| Operation | Host | Rationale |
|---|---|---|
| Next.js UI rendering, auth session cookies, theme | **Vercel Hobby** | Edge/CDN fast delivery, zero load on Mac. |
| Auth login / session refresh | **Supabase Auth** | Managed JWTs, zero custom password storage. |
| CRUD for Projects, Scripts, Profiles, Job listing, Progress polling | **Vercel + Supabase PostgREST/RLS** | Works even when the Mac is asleep (`queued` jobs wait safely in PostgreSQL!). |
| Local script whitespace/punctuation cleanup | **Vercel Route Handler** | Pure string processing (`<10ms`), well under Vercel's `300s` / `120s` limits. |
| `ffprobe` / `ffmpeg` reference prep & normalization | **Intel Mac Worker** | Requires `ffmpeg` binary; Mac converts uploaded raw audio to 24 kHz mono PCM16 WAV. |
| `SPRING_F5 + Vocos` speech synthesis (`4–6 min/section`) | **Intel Mac Worker** | Exceeds Vercel `300s` serverless limit and requires `6.3 GB` checkpoints + PyTorch CPU. |
| Segment stitching, MP3 transcode, SRT export | **Intel Mac Worker** | Requires `ffmpeg` and local segment WAV assembly. |
