# Autonomous Engagement Apparatus — Staging

A Cloudflare Worker dashboard for a media-distribution bullet-train style test harness.

## Features
- Text-to-variant transformations (mixed, headline, CTA, short-form)
- Batch count controls
- Dispatch throttle toggle and delay setting
- Benchmark toggle with repeat-pass output counts
- Browser-side elapsed-time, average-job, and jobs-per-second measurements
- `GET /api/health` status and `POST /api/measure` benchmark request contract

## Limits
This staging build measures local variation and dispatch pacing. It is not wired to social platforms, publishing APIs, persistent campaign storage, or payments. Generated variants are in-memory/browser output. Before production distribution: add authenticated campaign storage, platform adapters, queue-backed delivery, analytics ingestion, a verifier gate, and opt-out/rate-limit policies.

## Deploy
Worker name: `autonomous-engagement-apparatus-staging`
Cloudflare Workers `workers.dev` staging endpoint, no custom route or production domain.
