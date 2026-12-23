# login-theme-tokens Specification

## Purpose
Keeps the colours of the PartyHub Keycloak login theme in one set of `--ph-*` design tokens, so light and dark login pages stay consistent with the app.

## Requirements

### Requirement: Login dark palette has one token definition
The Keycloak login stylesheet SHALL define its dark palette in one root token block. Page, card, translucent information surface, and input backgrounds and input borders SHALL reference named tokens. The consolidation SHALL preserve the existing rendered dark appearance across custom and inherited login pages.

#### Scenario: Login theme renders after consolidation
- **WHEN** a login page renders with the consolidated stylesheet
- **THEN** its effective colors, typography, spacing, and layout SHALL match the stylesheet before consolidation at desktop and mobile widths
- **AND** the page background SHALL remain #151128, opaque cards #211b38, translucent information surfaces rgba(255, 255, 255, 0.08), and input backgrounds rgba(11, 8, 24, 0.45)
