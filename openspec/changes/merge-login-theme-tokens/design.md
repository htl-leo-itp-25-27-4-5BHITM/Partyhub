## Context

The stylesheet's later root block overrides five original tokens. Later body and card rules also replace earlier values. The continuation requires an unchanged dark appearance before adding light support.

## Goals / Non-Goals

**Goals:** One palette block, named background/input tokens, identical effective CSS values.

**Non-Goals:** Light mode, theme cookies, authentication behavior, or layout changes.

## Decisions

- Preserve the later root values in the first block and remove the second block. Delete unused primary/secondary/blue tokens; retain tertiary because newer provider-button hover styling consumes it.
- Move the winning body font/background into the original body rule. Preserve responsive body overrides.
- Use `--ph-bg` for the page and `--ph-surface` for opaque cards. Keep a separate translucent surface token for the info wrapper: merging these distinct fills would change rendering.
- Consolidate the identical card selector groups with their winning background, radius and shadow values. Use one surface token for cards and the known-user badge, and one shadow token with the currently rendered shadow.
- Tokenize input fills and borders with their existing exact values.
- Record the existing dark appearance and palette consolidation as a stylesheet contract in `login-theme-tokens`; app appearance behavior remains unchanged.

## Risks / Trade-offs

Moving declarations can affect cascade → compare computed styles and rendered output before/after on representative custom and base-template markup at desktop and mobile widths.
