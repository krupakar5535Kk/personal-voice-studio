# Personal Voice Studio — Zero-Cost Feasibility Report

**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Date:** November 28, 2026  
**Status:** Verified directly against official Vercel, Supabase, Cloudflare, and Tailscale documentation (November 2026).

---

## 1. Provider Free-Tier Verification Matrix

| Provider | Free Tier Verified Limits | Restrictions / Gotchas | Payment Trigger | Finding |
|---|---|---|---|---|
| **Vercel Hobby** | • `*.vercel.app` subdomain<br>• `100 GB/mo` Fast Data Transfer<br>• `10 GB/mo` Fast Origin Transfer<br>• `1,000,000` CDN & Function invocations/mo<br>• Fluid Compute max duration `300s` (`120s` proxied request timeout)<br>• `4` CPU-hrs / `360 GB-hrs`/mo, `100` deploys/day | • **Strictly non-commercial personal use only.**<br>• Hitting caps pauses/rate-limits project until 30-day cycle resets (no auto-charge).<br>• Cannot run persistent VPN clients or `SPRING_F5` (`6.3 GB` model, `>300s` synthesis). | Commercial use, team seats, or exceeding bandwidth/compute (`$20/user/mo` Pro). | **PASS** *(for non-commercial 2-user UI)* |
| **Supabase Free** | • `500 MB` PostgreSQL database<br>• `50,000` MAUs (Auth)<br>• `1 GB` Private Storage<br>• `5 GB/mo` egress<br>• `50 MB` max single-file upload<br>• `2` active projects, shared CPU, `500 MB` RAM | • **Auto-pauses after 7 days of inactivity** (no data loss; manual dashboard unpause required unless pinged).<br>• Exceeding `500 MB` DB triggers read-only mode.<br>• No automated daily backups.<br>• **`50 MB` file cap** is lower than Stage 8's current `100 MB` upload setting. | Continuous zero-pause SLA, automated backups, `>500 MB` DB, `>1 GB` storage, or `>50 MB` uploads (`$25/mo` Pro). | **PASS with RISK** *(7-day pause + 1 GB storage + 50 MB upload cap)* |
| **Tailscale Personal** | • Up to `6` users (`3` ACL groups)<br>• **Unlimited** personal devices<br>• `50` tagged resources<br>• `1,000 min/mo` ephemeral nodes<br>• Tailscale `serve` & `funnel` included | • Private tailnet (`tailscale serve`) requires Tailscale client on Brother's device.<br>• `tailscale funnel` exposes endpoint to public internet (no tailnet-only isolation). | `>6` users or enterprise SSO/audit (`$6+/user/mo`). | **PASS** *(₹0 for 2 users)* |
| **Cloudflare Tunnel** | • Unlimited free Quick Tunnels (`*.trycloudflare.com`)<br>• Named Tunnels & Access (`<=50` users) free **only with a Cloudflare DNS domain** | • **Cannot create a permanent named tunnel without owning a custom domain.**<br>• Quick Tunnels rotate random URLs on restart (**unsuitable for production**). | Registering a domain (~₹700–1,000/yr). | **FAIL** *(for permanent URL without custom domain)* |

---

## 2. Capacity & Budget Math for 2 Users (Krupakar & Brother)

* **PostgreSQL (`500 MB` limit):** Current local SQLite DB (`data/database/studio.db`) is `< 0.5 MB`. Even 1,000 scripts + 5,000 segment records occupy `< 25 MB` (`<5%` of `500 MB`). **PASS.**
* **Private Storage (`1 GB` limit, `50 MB`/file):**
  * Reference recordings (`2–120s`, 24 kHz mono WAV): `0.1 MB – 5.7 MB` each (well under `50 MB`).
  * Generated `30-min` long-form master: `~86.4 MB` WAV + `~28.8 MB` MP3 + `~86.4 MB` segments (`~202 MB` total per 30-min run; note an `86.4 MB` single 30-min WAV **exceeds Supabase's `50 MB` single-object limit**!).
  * **CRITICAL FINDING (`RISK`):** A single 18+ minute uncompressed 24 kHz mono PCM16 WAV (`>50 MB`) cannot be uploaded as one object to Supabase Free Storage!
    * **Mitigation A:** Store master exports as `MP3` (`192 kbps` $\approx$ `43 MB` for 30 min) + per-segment WAVs (`<5 MB` each) in Supabase Storage, OR
    * **Mitigation B:** Use **Tailscale Private Tailnet (`tailscale serve`)** so full `24 kHz` WAV masters stay on the Mac's local SSD (`>50 MB` unlimited) and stream directly to Krupakar & Brother over WireGuard!
* **Uptime / Availability Reality Check:** Because inference runs on Krupakar's Intel MacBook Pro, speech generation pauses whenever the Mac sleeps, shuts down, or loses Wi-Fi. Queued jobs persist safely in PostgreSQL and resume automatically when the Mac wakes. **Do NOT promise 24/7 uptime.**
