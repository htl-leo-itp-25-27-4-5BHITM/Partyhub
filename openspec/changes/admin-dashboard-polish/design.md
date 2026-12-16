# Design

- **One meaning for "waiting".** In-progress tickets already have an admin; the badge introduced with ticket alerts counts open tickets. The tile now uses the same definition, and the alert check, which already asks the server every 30 seconds, also updates the tile. A ticket that is in progress therefore leaves both numbers.
- **Totals in the legend.** The series is the breakdown of the range figures; showing the totals next to the legend makes that visible without another text.
- **Empty states and paging** reuse existing texts; the status line under the tabs is left for loading and errors.
