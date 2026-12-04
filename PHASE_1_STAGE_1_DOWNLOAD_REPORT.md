# Personal Voice Studio — Phase 1.0 Stage 1 Download Report
**Project:** Personal Voice Studio (`personal-voice-studio`)  
**Project Owner:** Krupakar  
**Lead Architect:** ChatGPT  
**Implementation Engineer:** Google Antigravity  
**Date:** November 27, 2026  
**Workspace:** `<REPO_ROOT>`  
**Status:** **STAGE 1 COMPLETE & VERIFIED — STOPPED BEFORE STAGE 2**

---

## 1. Repository & Pinned Revision

* **Hugging Face Repository:** `SPRINGLab/SPRING_F5`
* **Pinned Repository Revision (`sha`):** `7c9a18e697184658a34b2e30be81cdac33349067`
* **Local Destination:** `<REPO_ROOT>/src/SPRING_F5/checkpoints/`
* **Pre-Download Destination Check:** Confirmed `src/SPRING_F5/checkpoints/` did not exist prior to download (zero conflicting files).
* **Download Method:** `huggingface_hub.hf_hub_download` pinned to `revision="7c9a18e697184658a34b2e30be81cdac33349067"` with `local_dir="src/SPRING_F5"`.

---

## 2. Downloaded Filenames & Exact Sizes

Only the two authorized files were retrieved:

| Filename | Local Path | Remote Size (Bytes) | Local Size (Bytes) | Size Match |
| :--- | :--- | :---: | :---: | :---: |
| `checkpoints/model_170000.pt` | `src/SPRING_F5/checkpoints/model_170000.pt` | `5,401,308,398` | `5,401,308,398` | **Exact Match** |
| `checkpoints/vocab.txt` | `src/SPRING_F5/checkpoints/vocab.txt` | `14,649` | `14,649` | **Exact Match** |

---

## 3. Integrity Metadata & Hash Verification

### 3.1. `checkpoints/model_170000.pt` (Git LFS Artifact)
* **Remote Authoritative `lfs.sha256`:**  
  `6824673c8b5e570b2f5ef231e19be2f9e756cfccddee63650ed96f77510092ba`
* **Remote `blob_id` (LFS pointer Git SHA-1):**  
  `cee83d6dc36bd6dd74366508a5401c4e2aae6e07`
* **Local Calculated SHA256:**  
  `6824673c8b5e570b2f5ef231e19be2f9e756cfccddee63650ed96f77510092ba`
* **Verification Result:** **PASS** (Local SHA256 matches authoritative remote `lfs.sha256` byte-for-byte).

### 3.2. `checkpoints/vocab.txt` (Non-LFS Git Artifact)
* **Remote SHA256 Metadata:** **Unavailable** (`lfs: None`; Hugging Face API does not publish SHA256 digests for non-LFS files).
* **Remote Authoritative `blob_id` (Git Blob SHA-1):**  
  `a8f4cf0c6e1346bedd81bd128e6e0d900b7fc687`
* **Local Calculated Git Blob SHA-1 (`sha1("blob 14649\0" + content)`):**  
  `a8f4cf0c6e1346bedd81bd128e6e0d900b7fc687`
* **Local Calculated SHA256 (for local audit record):**  
  `880361520170a77a0936f7e3fd81a38dc1a6faf139d6daede781d67d63cc5a0d`
* **Verification Result:** **PASS (Git Blob SHA-1)** — Local Git blob SHA-1 matches remote `blob_id` (`a8f4cf0c6e1346bedd81bd128e6e0d900b7fc687`). Remote SHA256 comparison could not be performed because Hugging Face does not expose SHA256 for non-LFS objects.

---

## 4. Download Completion & Disk Space

* **Download Completion Status:** **COMPLETE** (Exit Code `0` for both `vocab.txt` and `model_170000.pt`).
* **Available Disk Space (`/System/Volumes/Data`):**
  * **Before Download:** `256Gi` available (`182Gi` used, 42% capacity)
  * **After Download:** `250Gi` available (`187Gi` used, 43% capacity)

---

## 5. Environment & Safeguard Confirmations

1. **Strict Download Scope Enforced:** Only `checkpoints/model_170000.pt` and `checkpoints/vocab.txt` were downloaded. No Vocos weights, Whisper weights, IndicF5 weights, additional checkpoints, or training datasets were retrieved.
2. **Virtual Environment Unchanged:** Used existing Python 3.10.22 `.venv`; `.venv/bin/pip freeze | wc -l` remains `89`. Zero packages were installed, upgraded, or removed, and `requirements.txt` was not modified.
3. **System Python Unchanged:** `/usr/bin/python3 --version` confirmed as `Python 3.9.6`.
4. **Source Repository Unmodified:** `git -C src/SPRING_F5 status -s` shows only `?? checkpoints/`; zero tracked source files were modified (`c5efea95143503e8571b739a95972c65740e7946` intact).
5. **No Execution / No Model Loading:** `trust_remote_code=True` was not used. Neither `model_170000.pt` nor any other checkpoint was loaded or deserialized, and no audio was generated.

---

## STOP CONDITION

Phase 1.0 Stage 1 is complete and verified. **Stopped prior to Stage 2.**  
Awaiting Lead Architect review and explicit authorization before checkpoint inspection, EMA extraction, or model loading.
