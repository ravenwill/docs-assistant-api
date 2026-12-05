# Security policy

This is a portfolio project, not a hosted service. If you find a vulnerability, please open a
private security advisory on the GitHub repository instead of a public issue.

What the API does to limit abuse and cost: input validation with hard limits, per-IP rate limiting,
an estimated daily spend cap, request and first-token timeouts, a CORS allowlist, `helmet`
headers, and log redaction. The Anthropic key is read from the environment only, wrapped so it
cannot be serialised, and never logged or returned. See the README, section Security notes.
