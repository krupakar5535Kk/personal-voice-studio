# Vercel Deployment Test Report — Personal Voice Studio

**Deployed URL:** `https://your-studio-app.vercel.app`  
**Deployment ID:** `dpl_8xbiKbDzBi3U5woRNsF4A2SxHo1u`  
**Verification Method:** Live Chromium browser verification (`browser` subagent) + host-verified `BROWSER_HOST_FACTS`

---

## 1. Host-Verified Origin & Access

- **Visited Origin:** `https://your-studio-app.vercel.app`
- **Blocked Origins:** `none`
- **Authentication Gate:** None on production alias; all 8 routes loaded directly with HTTP `200`.

---

## 2. Desktop Verification (`1440x900`) — All 8 Routes

| Route | HTTP Status | SVG Icons | Console / Page Errors | Requests to `127.0.0.1:8000` or `localhost:8000` | Observed Status Banner & UI State |
| --- | --- | --- | --- | --- | --- |
| `/` (Dashboard) | `200` | `23` | `0` | `0` (23 requests) | Shows `Backend Integration Pending` badge & banner; no `CPU Engine Ready` |
| `/profiles` | `200` | `15` | `0` | `0` (25 requests) | Shows `Backend Integration Pending` badge & banner; clean layout |
| `/scripts` | `200` | `16` | `0` | `0` (15 requests) | Shows `Backend Integration Pending` badge & banner; clean layout |
| `/projects` | `200` | `15` | `0` | `0` (15 requests) | Shows `Backend Integration Pending` badge & banner; clean layout |
| `/generate` | `200` | `18` | `0` | `0` (16 requests) | Shows `Backend Integration Pending` and `Voice Engine Unavailable: Remote backend integration is pending.`; submit disabled |
| `/history` | `200` | `14` | `0` | `0` (25 requests) | Shows `Backend Integration Pending` badge & banner; clean layout |
| `/exports` | `200` | `14` | `0` | `0` (25 requests) | Shows `Backend Integration Pending` badge & banner; clean layout |
| `/settings` | `200` | `21` | `0` | `0` (25 requests) | Shows `Backend Origin: Not configured (Local Mac backend kept private)`, `Connection: Integration Pending`, `Engine Ready: Pending Cloud Integration (Local Mac Only)` |

---

## 3. Mobile Verification (`390x844`)

- **`/` (Dashboard)**: HTTP `200`, `html`/`body`/`main`/`banner` bounding-box widths all measured `390px` (zero horizontal overflow). `Open navigation menu` opened the mobile drawer cleanly with all 8 workspace links.
- **`/generate` (Voice Generation)**: HTTP `200`, `html`/`body`/`main`/`banner` bounding-box widths all measured `390px` (zero horizontal overflow). `Open navigation menu` and `Close navigation menu` functioned cleanly.

---

## 4. Security & Privacy Verification

- Zero requests to `127.0.0.1:8000` or `localhost:8000` on any of the 8 deployed routes.
- Zero `/Users/` filesystem paths or secrets rendered in the UI.
- Zero test voice profiles, scripts, projects, or synthesis jobs created during verification.

---

## 5. Visual Evidence

- Desktop Dashboard (`1440x900`): `docs/vercel_screenshots/vercel_desktop_dashboard.png`
- Mobile Voice Generation (`390x844`): `docs/vercel_screenshots/vercel_mobile_generate.png`
