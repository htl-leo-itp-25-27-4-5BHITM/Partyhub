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

A saved party stays eligible, but its own save provides no theme or host points for that party. A different saved or joined party can still establish a match. Following the host also counts independently.

Within each host's parties, order by score and subtract three points for each higher-ranked party from that host. The first keeps its score, the second loses three points, and the third loses six. Sort all parties by adjusted score before pagination. Both sorts break ties by earlier start and then lower ID. The default page size is 50. Results can move between requests as parties and relationships change.

The caption explains the highest-scoring eligible signal. Nearby requires a distance of at most 20 km, and popular requires at least five attendees. Ties favor friends, theme, nearby, host, then popular. Discovery is the fallback caption when no specific reason qualifies. For a new user without coordinates or follows, attendance and the repeat-host deduction determine the order before tie breakers.

These weights are initial product choices. Tests validate the rules and access boundaries. Measuring whether recommendations improve saves or joins would require a separate evaluation with real users.

## Weekly recommendation email

**Settings → Notifications → Recommended parties** opts a user into a Thursday email at 10:00 Europe/Vienna. The preference defaults off, including for existing users. Both the master and email switches must be on. Party updates stay independent. The global `partyhub.notifications.email.enabled` switch and account suspensions also gate delivery.

The job ranks up to 500 visible public parties starting within the next 14 days. It excludes hosted, joined and previously emailed parties before ranking. No device coordinates are used. Up to five picks with a specific reason (friends, theme, host or popularity) are sent. An empty selection produces no email. The database tracks the last successful send date and party IDs for each recipient. Removing the party or settings row clears corresponding history.

Set `partyhub.web.url` to the public HTTPS origin for party links and one-click unsubscribe headers. The email link opens a confirmation page so mail scanners cannot unsubscribe a user by fetching it. A POST with `List-Unsubscribe=One-Click` and the opaque link token disables only this subscription. Disabling it or changing email addresses invalidates the link. Keep these URLs out of access logs.
