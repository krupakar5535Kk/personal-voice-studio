# Shared Engine Lock Implementation — Personal Voice Studio

**Lock File:** `data/logs/pvs_engine.lock`  
**Implementation:** [engine_lock.py](file://<HOME_DIR>/Desktop/personal%20voice%20cloner/backend/app/services/engine_lock.py)

---

## 1. How It Works

1. **OS-Level `fcntl.flock` (`LOCK_EX | LOCK_NB`):**
   - `SharedEngineLock.acquire()` opens `data/logs/pvs_engine.lock` (`0o600`) and requests a non-blocking exclusive kernel advisory lock.
   - Because locks are bound to open file descriptors in the macOS kernel, **a crashed or `SIGKILL`-terminated process automatically releases the lock** without relying on fragile lockfile deletion.
2. **Unified Enforcement in `VoiceEngineService`:**
   - `VoiceEngineService.initialize()` (`backend/app/services/voice_engine.py`) acquires `self._engine_lock` **before** importing `f5_tts` or loading `model_170000_ema.safetensors` + `vocos-mel-24khz`.
   - If the lock is held by another worker, `initialize()` refuses to load a second model instance into the 16 GB RAM and sets `ready = False`, `status = "locked_by_other_worker"`.
   - Both `backend/app/main.py` (`lifespan` `finally:`) and `backend/app/cloud_worker.py` (`main` `finally:`) call `engine.close()` to release the lock cleanly on shutdown.
   - `cloud_worker.py` retains `SingleWorkerLock` (`data/logs/cloud_worker.lock`) as well so duplicate cloud worker processes fail immediately before connecting/polling.

---

## 2. Verified Behavior (`task-2027`)

- Local lock held → `VoiceEngineService.initialize()` refused load (`status = "locked_by_other_worker"`).
- `SIGKILL` on lock holder → OS released `flock` immediately → next process acquired `pvs_engine.lock`.
- Cloud lock held → second `VoiceEngineService.initialize()` refused load (`status = "locked_by_other_worker"`).
