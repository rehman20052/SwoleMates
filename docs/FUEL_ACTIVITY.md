# Logged activity and Fuel

Fuel derives activity-adjusted goals from the existing account-scoped macro profile and completed activity logs. Adjustments are not written back as new macro plans. Reopening, offline replay and another device refreshing the same inputs therefore produce the same result without compounding the adjustment. Existing workout and nutrition sync paths, ownership checks and deletion handling remain in use; no migration is required.

## Weekly calculation

- Use Monday–Sunday local calendar dates, matching Train's activity recap. Ignore future logs and ordinary lifting logs.
- Reuse the macro calculator's predicted cardio sessions and calories per session, including its existing interpretation of 5+ sessions as six.
- Each logged activity with usable calories replaces one predicted session. Prefer its stored calories (including explicit zero); otherwise estimate from duration and the existing activity MET calculator. Logs without usable calories or duration leave the prediction intact.
- Weekly projected cardio = logged calories + calories for any remaining predicted sessions. Unlogged sessions aren't treated as missed sessions.
- Daily adjustment = (weekly projected cardio − originally predicted weekly cardio) / 7. Reuse the macro calculator for rounding, minimum calories and macro allocation. The displayed difference reflects the final rounded calorie target.
- All days in the selected week share that adjustment. Adding, correcting or deleting a log can therefore revise that week's displayed targets. Old dates use the currently saved profile, consistent with existing Fuel behavior; this does not store historical plan snapshots.
- Manual goals remain fixed. Applying a calculator-generated plan explicitly enables estimated goals again. The manual goal editor always starts from base goals, so it cannot accidentally save an activity adjustment into the baseline.

Calories from devices, manual entry and MET formulas are estimates. The feature compares them with the app's existing gross cardio allowance; it does not claim to measure exact expenditure. Existing step and strength assumptions are unchanged.

## Verification

`npm run typecheck` and `npm test` cover replacement versus double counting, same-day sessions, zero/missing data, extra activity, week boundaries, future dates, floors, manual goals, edits and deletions. Account sync fixtures exercise two-device convergence, offline retry and isolation without real account writes.

For the 390px mocked browser scenario, export the web app, set `SMOKE_BUILD_DIR` to the export directory relative to `tests`, set `SMOKE_FUEL_ACTIVITY=1`, then run `node tests/nutrition-smoke.cjs`. It checks Home → Fuel, Plan, reopen, remote log additions/edits/deletions and manual targets. Physical-device and live Supabase verification remain separate checks.
