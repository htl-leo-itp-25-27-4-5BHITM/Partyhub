# Party recommendations

Signed-in users can choose **For you** in the party list. Soonest remains the default. Hosted and invited views switch back to regular browsing. The web list shows the first page, keeps language selections, and does not request the device's location.

## API

`GET /api/parties/recommended` returns the usual party array with a localized caption key in `recommendationReason`. The client translates it under `parties.list.reasons`. The response is private and must not be cached.

The server resolves the viewer from authentication. The endpoint accepts the same search, language, date, theme, age, price, location and pagination filters as `GET /api/parties`. It ignores sort and past-event overrides. An optional pair of coordinates enables proximity scoring. A distance filter requires both coordinates.

The query uses the existing visibility rules, including pending private invitations, blocks in either direction and host suspensions. It excludes ended parties and parties the viewer hosts or has joined. It selects up to 500 eligible parties by earliest start and then ID, including ongoing events. A party outside that window can still appear in ordinary browsing.

## Ranking rules

| Signal | Points | Rule |
| --- | ---: | --- |
| Friends attending | 0–30 | 10 per attending mutual accepted follow, up to three |
| Theme | 0 or 25 | Exact match after trimming and lowercasing a nonempty theme from a visible saved or joined party |
| Proximity | 0–20 | Falls linearly to zero at 50 km, zero without coordinates |
| Host | 0 or 10 | Accepted follow or host of a visible saved or joined party |
| Popularity | 0–10 | Half a point per attendee up to 20 |
| Discovery | 0 or 5 | Neither the host nor the theme matches the viewer's history or follows |

Ties favor earlier starts, then lower IDs. Each host gets one slot per round, so another host's first party comes before a repeat. Pagination happens after this step. The default page size is 50. Results can move between requests as parties and relationships change.

The caption picks the first applicable reason in order of friends, theme, nearby (within 20 km), host, popular (at least five attendees), then discovery. For a new user without coordinates or follows, attendance distinguishes parties before the tie breakers and host rotation apply.

These weights are initial product choices. Tests validate the rules and access boundaries. Measuring whether recommendations improve saves or joins would require a separate evaluation with real users.
