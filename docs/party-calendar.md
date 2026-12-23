# Party calendar

In the web app, go to **Settings → Party calendar → Create link**. Copy the private URL into your calendar app's subscription settings. In Google Calendar on a computer, use **Other calendars → From URL**. In Apple Calendar, use **New Calendar Subscription**. In Outlook on the web, use **Add calendar → Subscribe from web**.

The calendar includes parties you host or have already joined, including private parties. When your calendar app refreshes the subscription, it receives the latest details. Parties disappear from the feed after you leave them or the host deletes them. Refresh timing depends on the calendar app. Importing the URL's contents as an .ics file makes a one-time copy.

Each event includes a direct PartyHub link in both the URL field and the description. If your calendar hides the URL field, look in the event notes. Existing subscriptions receive the link on refresh. If you open a private party while signed out, PartyHub takes you to sign-in and returns you to the same party afterward. Access still depends on the signed-in account.

Anyone with the subscription URL can view the feed. Copy it when it is created. PartyHub stores only a hash of the token, so you can **Replace link** if you lose it or **Disable link** to stop future fetches. Other calendars may retain previously fetched data.

## Deployment

The feed uses the existing `partyhub.web.url` setting. Use the public HTTPS origin for deployed instances so external calendars can reach it. The Kubernetes ingress disables access logs for the calendar feed. Exclude `/api/calendar/feed/` requests from URL logging at any additional proxy or monitoring layer. The URL path contains the secret. Set `PARTYHUB_CALENDAR_TIME_ZONE` if party times use a zone other than the default `Europe/Vienna`.

The migration removes the old Google Calendar refresh tokens and pending deliveries from PartyHub. Existing Google Calendar events can be removed in Google Calendar. Users who granted access can remove PartyHub's old Calendar grant in their Google account. Operators can retire the old `PARTYHUB_GOOGLE_CALENDAR_*` settings and Calendar OAuth client if it was dedicated to this feature. Google sign-in uses a separate integration.

## Release verification

CI runs `ICalendarTest` and `CalendarResourceTest` through Maven. The Playwright check in `scripts/browser/input-validation.cjs` uses the local feed and Keycloak to verify the link as the host, a signed-out host returning from login, and an unrelated user.

Before release, verify a remote subscription in two real calendar clients, for example Apple Calendar and Google Calendar. Use disposable accounts and fictional party details. Never paste the subscription URL into a report.

1. Subscribe to the same staging feed in each client. Include a hosted party and a joined private party. Verify that the event link uses the public HTTPS origin and contains only the party ID.
2. In each client, record the client version, where the link appears (URL, description or both), and whether it is clickable. Confirm each link opens the correct party. Check login in a signed-out browser and verify that an unrelated account cannot view the private party.
3. Rename and reschedule a party. Wait for a subscription refresh and verify that the same event updates once with its link intact. Leave the private party and confirm it disappears on the next refresh.
4. Disable the subscription and remove it from both clients.
