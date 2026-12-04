# Mac Worker Auto-Start Plan (`launchd`) — Personal Voice Studio

**Target Machine:** Intel MacBook Pro (`Intel(R) Core(TM) i7-9750H`, `16 GB` RAM, macOS)  
**Scope:** Design & planning only — **do not install or modify launchd plists yet**.

---

## 1. `LaunchAgent` vs `LaunchDaemon` Evaluation

| Criterion | `LaunchAgent` (`~/Library/LaunchAgents/`) | `LaunchDaemon` (`/Library/LaunchDaemons/`) |
| --- | --- | --- |
| **When it starts** | Automatically when the owner (`mac`) logs in | At system boot (before user login) |
| **Runs as** | User `mac` (same owner as `.venv`, `data/`, `src/SPRING_F5/`) | `root` (unless `UserName` is set) |
| **File permissions & Keychain** | Seamless access to `<REPO_ROOT>/`, `.venv`, and user Login Keychain | Requires `root` / TCC Desktop folder grants; cannot easily access user Login Keychain |
| **macOS TCC / Desktop Folder Privacy** | Inherits user session permissions | Often blocked by macOS Privacy/TCC from reading `~/Desktop/` without Full Disk Access |
| **Recommendation** | **RECOMMENDED (`LaunchAgent`)** | Not recommended (Desktop path + Keychain friction) |

**Decision:** Use a **User `LaunchAgent`** (`~/Library/LaunchAgents/com.krupakar.pvs-worker.plist`) paired with macOS auto-login (or standard user login) and `caffeinate` / Energy Saver AC-power settings so the Mac stays awake while plugged in.

*(Note: If headless boot-before-login is ever required later, the project workspace would need to move out of `~/Desktop/` to `/opt/pvs/` or `/Users/Shared/pvs/` before using a `LaunchDaemon`.)*

---

## 2. Required Permissions & Environment

1. **Filesystem Access:**
   - Read/write access to `<REPO_ROOT>/` (`.venv`, `backend/`, `src/SPRING_F5/checkpoints/`, `data/`).
   - Dedicated log files: `data/logs/launchd_worker.out.log` and `data/logs/launchd_worker.err.log`.
2. **macOS Privacy (TCC):**
   - Because the project resides under `~/Desktop/`, running via `LaunchAgent` in the logged-in user session avoids background-daemon TCC blocks. If macOS prompts on first run, grant access once.
3. **Network & Keychain:**
   - Outbound HTTPS (`443`) to `*.supabase.co` only.
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` loaded from **macOS Keychain** (`security find-generic-password`) or a `chmod 600` `.env.worker` file.
4. **Power / Sleep Management (Assumptions & Recommendations):**
   - For reliable remote queueing, keep the MacBook Pro on AC power with **"Prevent automatic sleeping when display is off"** enabled (or wrap long-running inference segments with `caffeinate -i` / `IOPMAssertionCreateWithName` while a job is `running`).

---

## 3. Preventing Duplicate Workers

Even if `launchd` and a manual terminal session are accidentally triggered together, **only one worker instance** may run:
1. **`launchd` Label Uniqueness:** Single plist `com.krupakar.pvs-worker.plist` with `KeepAlive` managed by `launchd`.
2. **OS-Level Exclusive Lockfile (`fcntl.flock`):**
   - At worker startup, acquire a non-blocking exclusive lock (`LOCK_EX | LOCK_NB`) on `data/logs/cloud_worker.lock`.
   - If the lock is already held by another process, log `"Another worker instance is active; exiting"` and exit immediately with code `0` (or distinct exit code excluded from `KeepAlive` restart loop if manually invoked).
3. **Database-Level Lock:** `claim_next_job()` uses `FOR UPDATE SKIP LOCKED` + `locked_by = <worker_id>` + `lease_expires_at`.

---

## 4. Startup Health Checks, Restart Behavior & Graceful Shutdown

### Startup Sequence
1. Acquire `fcntl.flock` on `data/logs/cloud_worker.lock`.
2. Verify frozen Stage 7F checkpoint files exist (`model_170000_ema.safetensors`, `vocab.txt`, `vocos-mel-24khz/config.yaml`, `vocos-mel-24khz/pytorch_model.bin`).
3. Verify `ffmpeg` is available on `PATH` (for MP3 export).
4. Load `VoiceEngineService` onto CPU once (`~15–20s`).
5. Verify outbound HTTPS connectivity to Supabase (`worker_heartbeats` upsert).
6. Run `reclaim_stale_jobs()` to recover any interrupted `running` jobs whose lease expired.
7. Enter main poll/claim loop.

### Restart Behavior (`launchd` Configuration)
- `RunAtLoad = true`
- `KeepAlive = { SuccessfulExit = false }` (restarts automatically on crash/non-zero exit, does **not** spin-loop if the worker exits cleanly on `SIGTERM` or duplicate-lock exit `0`).
- `ThrottleInterval = 15` (waits 15 seconds between restarts to prevent rapid crash loops if internet or Supabase is down).

### Graceful Shutdown (`SIGTERM` / `SIGINT`)
- `ExitTimeOut = 30` (gives `launchd` 30s before `SIGKILL`).
- On `SIGTERM`:
  1. Set `_stop_event.set()`.
  2. Stop accepting new jobs from Supabase.
  3. If mid-segment, either allow the current segment to finish (if within timeout) or cleanly release the job lease (`status = 'queued'`, `locked_by = NULL`, `lease_expires_at = NULL`, `running` segment reset to `pending`) so no work is lost on restart.
  4. Release `cloud_worker.lock` and exit `0`.

### Draft `LaunchAgent` Plist (Reference Only — Not Installed)
```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.krupakar.pvs-worker</string>
  <key>WorkingDirectory</key>
  <string><REPO_ROOT></string>
  <key>ProgramArguments</key>
  <array>
    <string><REPO_ROOT>/.venv/bin/python</string>
    <string>-m</string>
    <string>backend.app.cloud_worker</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>15</integer>
  <key>ExitTimeOut</key>
  <integer>30</integer>
  <key>StandardOutPath</key>
  <string><REPO_ROOT>/data/logs/launchd_worker.out.log</string>
  <key>StandardErrorPath</key>
  <string><REPO_ROOT>/data/logs/launchd_worker.err.log</string>
</dict>
</plist>
```
