# Proposal

## Why

Some figures in the admin dashboard are misleading or can be wrong: "Current guests" counts sign-ups, also for parties long over; missing values appear as 0; tiles and rankings are loaded separately and can disagree; parties without a host are missing from the ranking.

## What Changes

- The guests tile shows different people with the number of sign-ups below, only for parties that are not over.
- Totals, series and rankings come from one request and one database snapshot. The overview shows the time of the figures.
- Missing figures are shown as "–".
- The party ranking includes parties without a host.
- The overview says that deleted and canceled parties are not included.
- Very large page numbers in admin lists are rejected instead of causing a server error.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `admin-dashboard`: definition of the guest figures, one moment for all figures, missing figures, parties without a host.

## Impact

- **Backend**: `at.htl.admin`, page limits in the report and audit lists.
- **API**: new `GET /api/admin/stats/dashboard`; `totals` gains `activeGuests` and `activeJoins`. Existing endpoints and fields stay.
- **Browser**: overview tab. **Database**: no schema change.
