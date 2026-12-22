## 1. Implementation

- [x] 1.1 Raise `ImageType.MAX_FILE_SIZE`, the backend body limit and the ingress body limit (in #330).
- [x] 1.2 Raise the browser pre-upload limit in `photo-upload.js` (in #330).

## 2. Documentation and verification

- [x] 2.1 Align `AGENTS.md`, `docs/security-hardening.md`, `docs/uploaded-images.md` and `docs/image-focus.md` with 20 MiB per image and 22 MiB per request.
- [x] 2.2 Update `scripts/browser/input-validation.cjs` to expect 413 above 22 MiB and 400 for an image above 20 MiB.
- [ ] 2.3 Archive this change after #330 is merged.
