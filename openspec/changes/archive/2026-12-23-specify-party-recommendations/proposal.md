## Why

The personalized "For you" ranking (#337) and the weekly recommendation email (#339) are live, but their behavior is only described in `docs/party-recommendations.md`. The project treats `openspec/specs/` as the source of truth, so the accepted contract is missing there. Issue #171 asked for exactly this feature.

## What Changes

- Specify the authenticated recommendation endpoint: who may call it, which parties are eligible, the documented ranking signals and weights, the repeat-host deduction, the explanation caption, stable ordering and pagination.
- Specify that ordinary discovery stays the default and personalization is opt-in, and that device coordinates are request input only.
- Specify the opt-in weekly recommendation email, its selection rules and its unsubscribe flow.
- No behavior change. This documents what is implemented and tested.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `party-discovery-and-management`: personalized recommendations.
- `social-and-notifications`: weekly recommendation email.

## Impact

Specs only. Implementation: `PartyResource.recommendedParties`, `PartyRecommendationService`, `PartyEmailDigestService`, `RecommendationUnsubscribeResource`. Tests: `PartyRecommendationResourceTest`, `PartyRecommendationServiceTest`, `PartyEmailDigestServiceTest`, `NotificationGatingTest`.
