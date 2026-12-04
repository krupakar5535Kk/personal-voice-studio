# Contributing to Personal Voice Studio

Thank you for contributing to Personal Voice Studio cleanly and safely.

---

## 1. Zero-Budget & Product Integrity Constraints

Before changing architecture or inference settings:
- **Zero Budget:** Do not introduce paid GPU services, paid APIs, hosted inference subscriptions, or paid third-party SaaS dependencies.
- **Protect Production Config:** Preserve the verified `NFE16` baseline (`nfe_step=16`, `cfg_strength=2.0`, `sway_sampling_coef=-1.0`, `speed=1.0`, `ode_method="euler"`, `use_ema=True`, `mel_spec_type="vocos"`, `sample_rate=24000`, `6` CPU threads) unless explicitly approved with regression audio evidence. Rollback reference lives at [`experiments/performance_optimization/config_backup_nfe32.py`](experiments/performance_optimization/config_backup_nfe32.py).
- **Preserve Existing Voice Assets:** Never overwrite or delete original user voice profiles, reference recordings, or transcripts silently.
- **Language Safety:** Keep explicit user language selection (`en` / `te`) authoritative throughout normalization, number expansion, and inference; reject unsupported scripts and uncertain inputs cleanly.

---

## 2. Development Workflow

1. Create a focused feature/fix branch from `main`.
2. Keep frontend cloud-first (`Vercel + Supabase`) and local-dev compatible (`FastAPI + SQLite`).
3. Ensure LaunchAgent / worker changes preserve single-worker locking (`cloud_worker.lock`, `pvs_engine.lock`), 15s lease renewal, cooperative mid-ODE cancellation, and transient HTTP pool reset/backoff.
4. Keep experiment scripts isolated inside `experiments/` without modifying production files accidentally.

---

## 3. Required Checks Before Pull Request / Merge

Run all checks cleanly before committing or opening a PR:

```bash
# 1. Backend tests (14+ tests)
.venv/bin/pytest backend/tests/ -q

# 2. Frontend typecheck, unit tests (13+ tests), and production build
cd frontend
npm run typecheck
npm run test
npm run build
cd ..

# 3. Verify no forbidden secrets, binaries, or audio files are tracked
git status -s
```

### Pull Request Checklist
- [ ] Backend unit & API tests pass without relaxed assertions
- [ ] Frontend `tsc --noEmit`, unit tests, and `next build` pass
- [ ] Zero `.env*`, keys, Keychain exports, `.wav`/`.mp3`/`.srt`, `.db`, or model checkpoints staged
- [ ] Any inference or reference changes include real-audio listening verification (Telugu, English, mixed TE+EN, and numbers)
