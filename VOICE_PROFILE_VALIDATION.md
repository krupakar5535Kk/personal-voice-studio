# Voice Profile Validation — Phase 2 Expressive Speech R&D

**Date:** 2026-12-01  
**Scope:** Verification of speaker identity, explicit consent, and reference recordings across Supabase Cloud and local SQLite (`data/database/studio.db`).

---

## 1. Profile Inventory & Consent Verification

| Profile ID | Display Name | Owner Label | Consent Confirmed | Status | Verified Recordings |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `vp_7b986bdd8d5840f7` | `Krupakar Voice` | `Self (Krupakar)` | **Yes** (`true` / `1`) | `active` | `rec_7f454589336e453e` (`english_ref_7e.wav`, `en`, `10.15s`, `valid`), `rec_937780861116485a` (`telugu_ref_7e.wav`, `te`, `9.30s`, `valid`) |
| *(Brother profile)* | — | — | **Not confirmed (Missing)** | **Pending** | None found in Supabase or local SQLite. |

---

## 2. Isolation & Consent Policy Enforcement

- **Krupakar Voice (`vp_7b986bdd8d5840f7`):**
  - Telugu experiments used **only** `Krupakar Voice`'s own Telugu recording (`rec_937780861116485a_telugu_ref_7e.wav`) and its verified Telugu transcript.
  - English experiments used **only** `Krupakar Voice`'s own English recording (`rec_7f454589336e453e_english_ref_7e.wav`) and its verified English transcript.
  - Note: In Supabase Cloud, `vp_7b986bdd8d5840f7` currently has `active_recording_id = rec_7f454589336e453e` (`english_ref_7e.wav`), whereas local SQLite has `rec_937780861116485a` (`telugu_ref_7e.wav`).
- **Brother's Voice Profile (Pending):**
  - No brother voice profile, consent confirmation, or reference recording exists in either database.
  - Per project consent policy, **zero** audio generation or cloning was attempted for the brother's voice. Multi-speaker validation on the brother's voice remains **pending** until he provides explicit consent and uploads his own verified reference recording and transcript.
