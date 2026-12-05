# docs-assistant-api

NestJS backend-for-frontend for Docs Assistant: grounded, cited, streamed answers over a curated
subset of the NestJS documentation. Work in progress; the full README lands with milestone M4.

## Quick start (no API key needed)

```bash
npm ci
cp .env.example .env     # LLM_MODE is empty: without a key the deterministic fake client is used
npm run start:dev        # http://localhost:3000
curl http://localhost:3000/api/health
```
