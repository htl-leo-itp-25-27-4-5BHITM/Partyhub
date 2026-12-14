# Design

## Context

See proposal.md for the motivation. Duplicate guests, follows and favorites are already impossible through database keys.

## Goals / Non-Goals

**Goals:** every figure has one clear definition, and figures shown together agree.

**Non-Goals:** keeping statistics of deleted parties; new time ranges.

## Decisions

**1. One endpoint for the overview tab.** `GET /api/admin/stats/dashboard?range=&limit=` returns the overview and the three rankings with one `now`. The separate endpoints stay for existing clients.

**2. One snapshot.** The transaction starts with `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY` on PostgreSQL, whose default takes a new snapshot per statement. The statement is constant and applies to this transaction only. The H2 test database skips it.

**3. "Not over" is the rule of the moderation** (end in the future, or without an end at most 12 hours after the start), so both parts of the admin area agree.

**4. The range ends at the end of today, not at the current minute.** Times are stored as local wall-clock time. In the hour that repeats when daylight saving ends, entries from its first pass would otherwise lie "in the future" and be missing.

## Risks / Trade-offs

- [The guest figure drops after the deployment] → Intended; the label and the line below explain it.
- [A longer read transaction] → Read only and a few short queries.

## Migration Plan

Normal deployment without database changes; rollback needs no action.
