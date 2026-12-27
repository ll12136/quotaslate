---
name: quotaslate
description: Summarize an explicitly requested local Codex CLI usage spike from selected rollout files or the last 1–168 hours. Identify the busiest five minutes and draft a redacted support note. Not for checking a live account balance or API bill.
---

Use Node.js 22+ and the packaged `scripts/report.mjs` relative to this skill. No install step, authentication, browser, or network is needed. Do not paste raw logs into the conversation. The script returns a single bounded JSON summary with no prompts, arguments, paths, identifiers, or timestamps by default.

- To demonstrate the workflow, run `node scripts/report.mjs --sample`. Expect `demo: true`, 508375 total tokens, and a 207545-token peak; never present the sample as user data.
- If the user explicitly asks about a recent period on this machine, run `node scripts/report.mjs --hours 5` with the requested integer hours (1–168). This looks only in the relevant local session date folders and one adjoining UTC day on each side under CODEX_HOME (default ~/.codex). A session opened earlier, archived work, other devices and shared meters can be missed. Use this mode only for a single-account history.
- For specific files or multiple accounts, use `--file "<one local rollout file>"` once per authorized file from the same account, instead of `--hours`. Never broaden a file-only request into a history scan. Limit: 200 files, 512 MiB total. Do not read auth files.
- Use `--include-times` only if the user asks for the actual interval or peak time. For an explicitly requested local export, add `--out review.json` in the destination folder. It refuses to overwrite. The JSON can also be opened as a report in Casebook. Never send or upload it automatically.

Report the coverage and any invalid entries, counter resets, missing cache values, ID conflicts or uncertain first snapshots. Response IDs are deduplicated; legacy-only threads use cumulative deltas. A format change can omit older usage. Cached input is already in input, so total is input plus output. Tool repeats and cache drops are signals to investigate, not proof of waste.

If a support note is requested, use the user's language and quote only selected totals, scope, peak and caveats. Ask support to reconcile server-side activity and the applicable limit window; don't infer billing, blame or a refund. If dates were withheld, leave them withheld. Avoid including identifiers and raw arguments even in error reports.
