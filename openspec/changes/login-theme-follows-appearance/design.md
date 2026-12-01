## Context

The app caches appearance in localStorage. Keycloak runs on a different port locally, sharing the hostname; production uses the same hostname under /keycloak. All custom login templates import the base template.

## Goals / Non-Goals

**Goals:** LIGHT/DARK/SYSTEM across every authentication screen, immediate system changes, app palette reuse, and CSS system fallback without JavaScript.

**Non-Goals:** Identity/authentication changes, custom palettes, cross-host preference sharing, or changing the previously accepted pink-link contrast tradeoff.

## Decisions

- Write a host-only `partyhub_theme` cookie in app theme application and cache synchronization. Use Path=/, SameSite=Lax, one-year Max-Age, and Secure on HTTPS. Only the validated enum is stored; no account or credential data. Writing during startup migrates existing localStorage caches. Failed saves restore the previous appearance and cookie.
- Register a synchronous Keycloak script via theme.properties. The shared base template loads it in the head for custom and inherited pages. Missing, invalid, or inaccessible cookies resolve to SYSTEM. Read only the preference, set data-theme and color-scheme, and listen for OS changes while SYSTEM is selected.
- Use palette tokens for alerts, links, input surfaces, password success text, and card shadows. Light tokens reuse the app palette, including pale page-colored input and nested-info fills. CSS media fallback applies only without data-theme, so explicit choices win.
- The CSS refactor remains a separate OpenSpec change and PR. Merge it before appearance support; preserve newer provider styling when integrating main.

## Risks / Trade-offs

- Cookies blocked → Keycloak follows system; app still works with its existing cache/server preferences.
- Shared browser → the last account's choice appears before authentication, as already accepted.
- Pink links have the inherited palette contrast limitation (~4.3:1 on white); retain the agreed palette.
- Authentication screens needing account actions may be hard to reach → exercise real available screens and supplement with representative inherited-template markup, reporting coverage precisely.

## Migration Plan

Deploy the app and theme together. No realm configuration changes. Existing localStorage preferences populate the cookie when an app page opens. Reverting the changed scripts/CSS restores prior behavior; the enum cookie is harmless.
