# Corpus

|                           |                                                                                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Corpus                    | NestJS documentation, curated subset (56 pages)                                                                                                   |
| Upstream                  | https://github.com/nestjs/docs.nestjs.com, directory `content/`                                                                                   |
| Pinned commit             | `aff27a725e8f581bee307230b071b89d96435405` (snapshot date 2026-12-04)                                                                             |
| Licence                   | MIT, text in `corpus/LICENSE-nestjs-docs.txt`                                                                                                     |
| Attribution               | Copyright (c) Kamil Myśliwiec and the NestJS contributors. Used under the MIT License. This project is not affiliated with or endorsed by NestJS. |
| Allowlist of source paths | `corpus/pages.json` (the only pages ingested)                                                                                                     |
| Details                   | `corpus/NOTICE.md`                                                                                                                                |

Rules: only public, openly licensed documentation; nothing from any employer or client; the licence
and attribution are served by `GET /api/sources` and shown in the web footer.

## Rebuild

```bash
npm run corpus:build            # offline: re-chunks the vendored pages (CI re-runs this and diffs)
npm run corpus:build -- --fetch # re-downloads the pages at the pinned commit first
```

To change the page list or the pinned commit, edit `corpus/pages.json`, run the command with
`--fetch`, review the diff of the vendored pages, and re-run `npm run eval:retrieval`.
Open item for the owner: confirm the licence choice (R1 in SPEC.md) before publishing the repository.
