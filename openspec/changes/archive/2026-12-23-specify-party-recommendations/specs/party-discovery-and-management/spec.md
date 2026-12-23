## ADDED Requirements

### Requirement: Signed-in users can rank discovery results for themselves
PartyHub SHALL offer an authenticated recommendation list that ranks the parties the caller may discover. It SHALL accept the same search, content language, date, theme, age, price, location and pagination filters as ordinary discovery and SHALL ignore sort and past-event overrides. It SHALL resolve the caller from authentication and SHALL apply the ordinary visibility rules, including pending private invitations, blocks in either direction and host suspensions. It SHALL exclude ended parties and parties the caller hosts or has joined. It SHALL rank at most the 500 earliest eligible parties (by start, then ID). The response SHALL be private and not cacheable. Ordinary discovery SHALL remain the default; personalization is an explicit choice of the caller.

#### Scenario: Anonymous caller requests recommendations
- **WHEN** a caller without login requests the recommendation list
- **THEN** the system SHALL reject the request as unauthenticated

#### Scenario: Recommendations respect visibility and membership
- **WHEN** a signed-in user requests recommendations
- **THEN** the list SHALL contain no party the user cannot see through ordinary discovery, no party of a blocked or blocking user, no ended party and no party the user hosts or has joined

#### Scenario: Invalid filters
- **WHEN** a recommendation request has an invalid filter, or a distance filter without both coordinates
- **THEN** the system SHALL reject it with a validation error and SHALL NOT return a ranking

#### Scenario: Browser keeps ordinary browsing as the default
- **WHEN** a signed-in user opens the party list
- **THEN** it SHALL use the ordinary soonest-first order until the user selects "For you", and selecting a hosted or invited view SHALL return to ordinary browsing

### Requirement: Recommendation ranking is deterministic and explained
The ranking SHALL add these points per party: 10 per attending mutual accepted follow, up to 30; 25 when the trimmed, lowercased theme matches a non-empty theme of another visible party the caller saved or joined; up to 20 for proximity, falling linearly to zero at 50 km and zero without coordinates; 10 when the caller follows the host or saved or joined another visible party of that host; half a point per attendee, up to 10; and 5 for discovery when neither host nor theme matches the caller's history or follows. A party's own save SHALL NOT give it theme or host points. Within each host, the second-best party SHALL lose 3 points, the third 6, and so on. Parties SHALL be sorted by adjusted score, then earlier start, then lower ID, before pagination with a default page size of 50. Each party SHALL carry a caption key naming its strongest qualifying signal: friends, theme, nearby (at most 20 km), host, or popular (at least five attendees), with ties in that order, and discovery as the fallback. Device coordinates SHALL be request input only and SHALL NOT be stored.

#### Scenario: Strongest signal explains the party
- **WHEN** a party gets points from both a matching theme and one attending friend
- **THEN** it SHALL be explained by the theme, because the theme gives more points

#### Scenario: Many parties of one host
- **WHEN** the three best-scoring parties all belong to one host
- **THEN** the second SHALL lose three points and the third six before the final sort, so closely scored parties of other hosts can move ahead

#### Scenario: New user without history or coordinates
- **WHEN** a user with no follows, saves, joins or coordinates requests recommendations
- **THEN** attendance and the repeat-host deduction SHALL determine the order, ties SHALL fall back to earlier start and lower ID, and no caption SHALL claim a location or history match

#### Scenario: Ranking before pagination
- **WHEN** a user requests the second page of recommendations
- **THEN** it SHALL continue the ranking of the whole eligible set rather than ranking each page separately

#### Scenario: Saved party loses access
- **WHEN** a saved party is no longer visible to the user
- **THEN** it SHALL no longer contribute theme or host matches to other parties
