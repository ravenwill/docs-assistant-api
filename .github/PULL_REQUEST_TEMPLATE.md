## What and why

<!-- One concern per PR. Link the backlog item (for example M2-5). -->

## How it was tested

<!-- Commands run and their result. -->

## Contract impact

- [ ] No change to `API-CONTRACT.md` behaviour
- [ ] Contract changed (describe, and link the matching PR in `docs-assistant-web`)

## Checklist

- [ ] `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build` pass
- [ ] `npm run eval:retrieval` passes (thresholds only move up)
- [ ] No secret, personal data, or `.env` file in the diff; `.env.example` and README updated if configuration changed
- [ ] No employer or client content (code, examples, prompts, corpus) in the diff
- [ ] Commit messages follow Conventional Commits
