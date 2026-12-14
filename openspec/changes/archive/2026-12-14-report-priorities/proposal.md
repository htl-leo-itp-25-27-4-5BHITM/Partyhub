# Proposal

## Why

The report queue is ordered by the number of reports only. A single report about violence can end up below five spam reports, so admins may see the urgent cases last.

## What Changes

- Every entry in the report queue has a priority: high, normal or low. It follows from the report reasons; the most severe pending report counts.
- The queue lists high before normal before low; within a priority the existing order (number of reports, then oldest) stays.
- Admins can filter by priority and can set the priority of an entry by hand or return it to automatic. The change is recorded in the audit log.
- Reporters and reported people never see a priority.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `content-reports`: the queue gets priorities, a new order and a priority filter; admins can override a priority.
- `admin-moderation`: changing a report priority is an audited admin action.

## Impact

- **Backend**: `at.htl.report` (category, report, queue, admin endpoints), `AdminAction.Type`.
- **Database**: new migration with one nullable column on `content_report` and a widened check constraint on `admin_action`. No rows change.
- **API**: `GET /api/admin/reports` gains the `priority` filter and field; the detail gains priority fields; new `POST /api/admin/reports/{targetType}/{targetId}/priority`.
- **Browser**: report tab and audit log filter in the admin area, translation catalogs.
