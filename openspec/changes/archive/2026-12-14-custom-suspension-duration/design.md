# Design

## Context

See proposal.md for the motivation. Today `SuspensionDuration` is an enum that provides both the label and the end time. `user_suspension.duration` stores its name, guarded by two check constraints: the allowed values, and "permanent exactly when `ends_at` is null". Whether a suspension is active depends only on `lifted_at` and `ends_at`, so any end time already works for access checks, hidden parties and expiry. The pod runs with `TZ=Europe/Vienna`, so short end times are shown correctly in the browser.

## Goals / Non-Goals

**Goals:**
- Existing API clients and stored suspensions keep working unchanged.
- One place validates lengths and builds labels for presets and custom lengths.

**Non-Goals:**
- Choosing an exact end date and time.
- Combined lengths such as "1 day 6 hours" (enter 30 hours).
- Changing which parties are canceled or who is notified.

## Decisions

**1. Add `CUSTOM` plus amount and unit instead of replacing the presets.**
Requests send `{"duration": "CUSTOM", "customAmount": 5, "customUnit": "MINUTES"}`; presets stay `{"duration": "DAYS_7"}`. The preview takes the same names as query parameters. Units are `MINUTES`, `HOURS`, `DAYS`, `MONTHS`. Amount and unit are required with `CUSTOM` and rejected with any other duration.
*Alternatives:* an ISO-8601 string such as `PT5M` (harder to validate with clear messages); storing only `ends_at` (the label "5 minutes" would be lost, and months cannot be derived from two dates).

**2. A value type `SuspensionLength` (duration, amount, unit).**
It owns validation and `endsAt(start)`, plus an English `label()` for clients without their own translation. The app translates amount and unit with `enum.suspensionCustom.<UNIT>` (i18next plurals), e-mails with the server texts of the same name (`.one`/`.other`). The audit entry stores amount and unit, so the log is translated too. The enum keeps the preset rules.

**3. Limits: 1 minute to 5 years.**
Checked as `endsAt <= start + 5 years`, so the rule is the same for every unit. Amounts are JSON integers (32 bit), which cannot overflow the date arithmetic. Anything longer is practically permanent, which exists as its own option and also disables the Keycloak account.

**4. Migration `V29__custom_suspension_duration.sql`.**
Adds nullable `custom_amount integer` and `custom_unit varchar(16)`, replaces `user_suspension_duration_check` to allow `CUSTOM`, and adds a check that amount and unit are set exactly when the duration is `CUSTOM`. No row is changed. If another branch takes V29 first, use the next free number. Dropping the constraint needs a note in the pull request.

**5. Reject changes that would end in the past.**
Because changes count from the original start, "5 minutes" on a suspension that started 2 hours ago would end it without a lift entry in the audit log. The service answers 400 with a hint to use "Lift suspension". The check is the same for presets.

**6. Admin form.**
The length dropdown gets "Custom length …". Selecting it reveals a number input (`min=1`, `step=1`) and a unit dropdown with labels. The browser blocks empty or invalid input before loading the preview; the server stays authoritative. When changing an active custom suspension, its current values are filled in.

**7. Suspension page.**
The response of `/api/account/suspension` gains `remainingSeconds`, so the device's clock and time zone do not matter. When they have passed, the page requests the endpoint again and renders the answer. Timers longer than the browser maximum of about 24.8 days are split, and the page also checks when it becomes visible again, since browsers pause timers of sleeping devices. If a check fails, the page retries after 30 seconds.

## Risks / Trade-offs

- [A 5-minute suspension still cancels the host's running and imminent parties for good] → The existing rule is kept. The confirmation already lists the number of canceled parties and notified people before the admin confirms.
- [A short suspension may be over before the e-mail is read] → The e-mail contains the end time, so it stays correct.
- [Very short suspensions are hard to test without waiting] → Java tests pass the current time as a parameter; the browser test uses 1 minute once.

## Migration Plan

Deploy through the normal pipeline; Flyway adds the columns at startup. Rollback: the previous version cannot read rows with `CUSTOM`. Before rolling back, those suspensions must be lifted or expired, and their rows still need to be converted to a preset by hand, because the history reads them too. Without custom suspensions, a rollback needs no action.
