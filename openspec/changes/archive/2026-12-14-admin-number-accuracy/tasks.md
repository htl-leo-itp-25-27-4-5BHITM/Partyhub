# Tasks

- [x] 1. Add the dashboard endpoint with one moment and one snapshot; verify on PostgreSQL that a change during the request is not visible
- [x] 2. Add guests and sign-ups of parties that are not over; verify repeated guests, past, running and open-ended parties
- [x] 3. List parties without a host; verify with a test
- [x] 4. End ranges at the end of the day and test empty data, midnight, month and year change, leap day, daylight saving and ties
- [x] 5. Reject page numbers that would overflow; verify 400 instead of 500
- [x] 6. Show the new tile, the time, the note and "–" for missing figures; verify in the browser
- [x] 7. Update the API contract matrix, `docs/admin-dashboard.md` and `api/admin.http`; run all tests
