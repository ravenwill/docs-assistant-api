# Changelog

All notable changes to this project are documented here. The format follows Keep a Changelog.

## [0.1.0] - 2026-12-04

### Added

- M1: NestJS skeleton with `GET /api/health`, strict config validation, contract error envelope,
  request ids, structured logging with redaction, and the `POST /api/chat` SSE transport.
- M2: curated NestJS docs corpus (pinned commit, MIT attribution), deterministic corpus pipeline
  with an injection scan, in-memory BM25 retrieval, `GET /api/sources`, retrieval eval with
  thresholds enforced in CI.
- M3: grounded generation behind an `LlmClient` port (Anthropic and deterministic fake), citation
  validation, `[[NO_ANSWER]]` handling, per-question usage and cost log with a daily budget,
  rate limiting, input and output guardrails.
- M4: GitHub Actions (CI, optional generation eval), generation eval runner, README, SECURITY.
