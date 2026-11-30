# Contextual onboarding

First-use guidance lives in the task rather than in a mandatory tour:

- An empty hosted-party list on your own profile links to party creation. Past/upcoming filters and other people's profiles retain neutral empty results.
- Empty favorites link to discovery and explain that saving a party does not join it.
- Empty connection menus on your own profile offer a button that closes the menu and focuses username search.
- The host wizard explains choosing an address suggestion and verifying the map pin. Its guest step explains public visibility and the mutual accepted follows needed for private invitations. With no mutual connections, it links to profile search.

These are persistent task instructions, not popups; there is no completion state to dismiss or profile-completion requirement. Authentication and invitation authorization are unchanged.

## Validation

Run `node --test scripts/tests/*.test.cjs src/test/js/*.test.cjs` for the existing frontend regressions. Manually check the following with an authenticated test account:

1. On your own profile with no hosted parties, follow **Create a party**; on past/upcoming filters and another empty profile, verify that this prompt is absent.
2. Open empty favorites, follow **Find a party**, and confirm discovery opens.
3. Open an empty follower/following menu, activate **Find friends** with the keyboard, and verify focus moves to username search.
4. Create a private party with no mutual connections. Follow **Find friends**, establish accepted follows in both directions with a test account, then return to the guest step and select it.
5. Read the address help, select a suggestion and verify the map pin before publishing. Switch public/private visibility and verify the public message is shown only for public parties.
6. Check mobile and desktop layouts in both themes, keyboard focus, and load failures. A failed hosted-party request must show an error, not the first-party prompt.

During implementation, isolated Chromium fixtures at 390px and 1440px checked owner/filter/other-profile rendering, favorite action destinations, keyboard focus, address help association and guest-guidance fit. Those fixtures stub authentication/API data and do not replace the authenticated checks above.

## Measuring value

If analytics are added, compare new-user cohorts for first-week joins/saves, first published parties, time to first useful action and seven-day return rate. Keep event availability comparable. No uplift estimate or analytics collection is included in this change.
