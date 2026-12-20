# Autonomous Engagement Apparatus — Staging

Cloudflare Worker dashboard and durable async campaign/job staging pipeline.

## Live
- Dashboard: https://autonomous-engagement-apparatus-staging.54mrbxnz72.workers.dev/
- Health: https://autonomous-engagement-apparatus-staging.54mrbxnz72.workers.dev/api/health
- Campaign tracking: GET `/api/campaign/{campaignId}`

## Pipeline controls
- Local browser-only text variation and benchmark pacing
- Persisted campaign rows and individual job rows in D1
- Batch insert into D1 in chunks (up to 100 statements per batch)
- Asynchronous job dispatch through Cloudflare Queues
- Queue consumer records `queued → processing → processed_staging`, attempts, and per-job errors
- Staging-only: no social account connection, no external publishing, no payments

## Submit a persistent staging batch
Dashboard button: **Queue persistent batch**. The Worker accepts POST `/api/run`:

```json
{ "count": 25, "source": "your campaign master text", "strategy": "mixed" }
```

Allowed strategies: `mixed`, `headline`, `cta`, `short`. Maximum 250 jobs per request.

Response includes `campaignId` and queued count. Use `GET /api/campaign/{campaignId}` to inspect the durable campaign and job rows.

## Current truth / next gate
This proves persistent campaign/job storage and asynchronous queue execution—not video production. Queue jobs currently finish as `processed_staging` with a note that FFmpeg/R2 mutation is not attached. No MP4 variants or SHA-256 media evidence are generated yet.

Next acceptance milestone: attach R2 + FFmpeg Container, write playable output files, hash each output, and mark a job `verified` only after file existence, media validity, and unique hash checks pass.
