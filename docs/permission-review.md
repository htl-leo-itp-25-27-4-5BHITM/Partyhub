# PartyHub permission review

This review covers the authorization changes based on main at 74a6d650. It covers the checked-in realm imports and disposable local tests. Production assignments and configuration remain unverified.

## Changes and rollout

1. [CurrentUserResolver](../src/main/java/at/htl/auth/CurrentUserResolver.java) preserves existing subject bindings. Linking an unclaimed profile now requires a unique candidate and matching verified email for real logins. [UserRepository](../src/main/java/at/htl/user/UserRepository.java) checks for ambiguity and locks the selected row before updating ownership. Registration mail waits for commit.
2. The [deployment import](../keycloak/realm-staging.json) drops the unused test client. Both realm imports retain their user entries and roles. Existing realms need separate operator review before retiring a live client.
3. [JWT configuration](../src/main/resources/application.properties) and the [human access policy](../src/main/java/at/htl/auth/HumanAccessTokenPolicy.java) require the API audience and approved public clients. Follow the [rollout guide](authorization-rollout.md) before deploying enforcement.
4. The [browser checks](../scripts/browser/authorization.cjs) exercise real authorization codes, refreshes and user versus admin permissions in the existing CI browser job.

## Guard coverage

| Boundary | Evidence and expected behavior |
| --- | --- |
| Identity | AuthenticationBoundaryTest and CurrentUserResolverTest cover deployed-mode header restrictions, numeric subjects and linked identities. |
| Party and invitation | AccessControlResourceTest and InvitationResourceTest cover stored host, mutual accepted follows for private invitations and recipient decisions. |
| Profiles, social actions and notifications | AccessControlResourceTest, PrivacyAndBlockingTest and UserNotificationSettingsResourceTest cover cross-user edits, visibility, follow actors and settings ownership. |
| Bring-along and private data | BringAlongResourceTest covers host-only item management, member writes, own pledges, private lists and rejected-write notifications. MediaResourceTest and live tests cover access to media and updates. |
| Dashboard and moderation | Five resource classes use the admin realm role for dashboard, admin account, moderation, reports and support. AdminResourceTest covers anonymous and ordinary users, the dev header and refusal to provision admins as party users. |
| Suspensions and support | ModerationTest and SupportTicketTest cover suspension visibility, own appeals, ticket ownership and admin queue permissions. SupportService.owned checks ownership before applying appeal exceptions. |

## Verification limits

The disposable dev realm passed the browser, iOS client and dashboard sessions and all 13 browser regression groups with header bypass disabled. Chromium exercised the iOS callback. Testing on a physical device and verifying live realm assignments remain separate release checks. The local realm intentionally gives its Keycloak administrator the dashboard role as well. The deployment import keeps these roles separate.
