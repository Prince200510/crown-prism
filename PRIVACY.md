# CrownPrism Privacy Architecture

CrownPrism enforces verifiable, code-backed privacy guarantees:

## 1. Zero Accounts & Zero Tracking

- No sign-up, no login, no email capture, no user profiles, no advertising SDKs, no third-party cloud uploads, and no AI model training on user files.
- Local preferences (theme, language, favorite tools, recently used tool IDs, saved workflow templates) stay exclusively inside the user's browser storage and explicitly strip any files, passwords, or access tokens.

## 2. Transparent Processing Location & Local-Only Mode

- Every tool displays an explicit processing location indicator before execution:
  - **Processed on your device** (browser WebAssembly / Canvas / JS engines)
  - **Temporary secure server processing required** (isolated server worker)
- When **Local-Only Mode** is toggled on in the top navigation bar, CrownPrism refuses to upload files to the backend API and disables server-dependent operations rather than silently uploading.

## 3. Anonymous Temporary Server Isolation

For tools requiring server workers:

- Each job gets a random 128-bit `job_id` and a 256-bit `job_token`. Only the HMAC-SHA256 hash of `job_token` is persisted in `meta.json`.
- Downloading (`GET /api/v1/jobs/{job_id}/download`) or deleting (`DELETE /api/v1/jobs/{job_id}`) requires matching `X-Job-Token` via constant-time `hmac.compare_digest`. Cross-user or unauthenticated requests fail with HTTP 401/403.
- **Immediate Manual Deletion**: Users can purge temporary server files with one click immediately after download.
- **Automatic Expiration**: Inactive jobs expire and are permanently removed from disk after 30 minutes (`CROWNPRISM_JOB_TTL_SECONDS=1800`), with a hard ceiling (`CROWNPRISM_JOB_MAX_RETENTION_SECONDS=7200`) and background cleanup sweeping both expired artifacts and crashed temporary working directories.
- Application logs never record document bytes, extracted text, user filenames, or passwords.
