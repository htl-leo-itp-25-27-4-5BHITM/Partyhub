# Party calendar

In the web app, go to **Settings → Party calendar → Create link**. Copy the private URL into your calendar app's subscription settings. In Google Calendar on a computer, use **Other calendars → From URL**. In Apple Calendar, use **New Calendar Subscription**. In Outlook on the web, use **Add calendar → Subscribe from web**.

The calendar includes parties you host or have already joined, including private parties. When your calendar app refreshes the subscription, it receives the latest details. Parties disappear from the feed after you leave them or the host deletes them. Refresh timing depends on the calendar app. Importing the URL's contents as an .ics file makes a one-time copy.

Anyone with the URL can view the feed. Copy it when it is created. PartyHub stores only a hash of the token, so you can **Replace link** if you lose it or **Disable link** to stop future fetches. Other calendars may retain previously fetched data.

## Deployment

The feed uses the existing `partyhub.web.url` setting. Use the public HTTPS origin for deployed instances so external calendars can reach it. The Kubernetes ingress disables access logs for the calendar feed. Exclude `/api/calendar/feed/` requests from URL logging at any additional proxy or monitoring layer. The URL path contains the secret. Set `PARTYHUB_CALENDAR_TIME_ZONE` if party times use a zone other than the default `Europe/Vienna`.

The migration removes the old Google Calendar refresh tokens and pending deliveries from PartyHub. Existing Google Calendar events can be removed in Google Calendar. Users who granted access can remove PartyHub's old Calendar grant in their Google account. Operators can retire the old `PARTYHUB_GOOGLE_CALENDAR_*` settings and Calendar OAuth client if it was dedicated to this feature. Google sign-in uses a separate integration.
