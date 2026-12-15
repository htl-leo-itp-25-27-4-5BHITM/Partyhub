# Design

## Context

See proposal.md for the motivation. Reports are stored per reporter and grouped by target when the queue is read. A target with only resolved reports leaves the queue; a later report starts a new entry.

## Goals / Non-Goals

**Goals:**
- Existing reports get a priority without a data migration.
- A manual priority can never hide a more severe report that arrives later.

**Non-Goals:**
- Notifying admins about high-priority reports.
- Letting reporters choose or see a priority.
- Configurable priorities per reason.

## Decisions

**1. The automatic priority is computed from the reason, not stored.**
`ReportCategory` knows its priority. Changing the mapping later applies to all pending reports at once.

**2. A manual priority is stored on the pending reports of the target (`content_report.priority_override`).**
The priority of an entry is the highest of `override, otherwise reason` over its pending reports. A report that arrives after an admin lowered an entry has no override, so a severe one raises the entry again. Resolved reports keep their value but no longer count, so a new entry starts automatic.
*Alternative:* a table with one row per target. It needs cleanup on resolution and would keep a lowered priority when a severe report arrives.

**3. The database sorts.**
The queue query groups all pending reports of a target and computes the priority rank there, so paging stays correct. The status filter selects entries and counts, but the priority always considers all pending reports and therefore matches the detail view.

**4. Endpoint `POST /api/admin/reports/{targetType}/{targetId}/priority` with `{"priority": "HIGH" | "NORMAL" | "LOW" | "AUTOMATIC"}`.**
Answers 409 `nothing_pending` like the review endpoints. The audit entry `SET_REPORT_PRIORITY` stores the old and new priority and whether the new one is manual.

**5. Migration `V30__report_priorities.sql`** builds on V29 (`custom-suspension-duration`). It adds the nullable column with a check and replaces `admin_action_action_check` with the same list plus `SET_REPORT_PRIORITY`.

## Risks / Trade-offs

- [False reports with a severe reason jump the queue] → Admins can lower the entry; the daily limit per reporter stays.
- [Low entries may wait long] → They stay in the queue and can be filtered.

## Migration Plan

Normal deployment. Rollback: the previous version ignores the new column, but its audit log cannot read `SET_REPORT_PRIORITY` entries; without such entries a rollback needs no action.
