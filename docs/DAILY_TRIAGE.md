# Daily triage: scan, score from the job description, learn from skips

An opt-in automation layer on top of `scan.mjs`. Every day it finds new postings, scores
them against your `modes/_brief.md` (first from the title, then from the full job
description), ranks them by **fit** and **chance of an interview**, and learns new rules
from the reasons you give for skipping roles. It never applies, submits or sends anything.

## Pieces

| File | What it does | Tokens |
|---|---|---|
| `scan.mjs` (core) | Finds postings on job boards and company ATS boards | none |
| `feedback-learn.mjs` | Copies jobs you skipped in the UI into `data/feedback.md` with an empty `why:`; turns filled-in reasons and free notes into rules in `data/learned-rules.md` | one small call when there is feedback |
| `daily-triage.mjs` | **Title stage** (batches of 40) for every new pending row, then **JD stage** (batches of 8) for anything scoring 3.0+: the JD is fetched with `fetch-jd.mjs` and cleaned with `posting-guard.mjs`, then scored for fit and chance | small per batch |
| `scripts/daily-run.sh` | Runs the three in order once a day and sends a macOS notification. On Sundays it also previews new employer boards (`discover-new-companies.mjs` → `discover-ats.mjs`) into `data/discover-suggestions.json` | none for discovery |
| `templates/launchd/io.career-ops.daily.plist.example` | macOS schedule (09:30, catches up after sleep) | |

Every model call is `claude -p` with **all tools disabled** (`--tools "" --disallowedTools "*"`)
in an empty temp directory: the model only returns JSON and the scripts do every write.
Posting text is passed as untrusted data. Failed calls (rate limits) are retried with backoff.

## Output

- `data/pipeline.md`: each pending row gets `| rank: X/5 — <group> · fit F · chance C: <reason>`.
  The web UI's Inbox sorts on this stamp ("A parsed rank stamp wins outright"), so "Best fit"
  shows these scores.
- `data/shortlist.md`: numbered, grouped into **Apply this week** (fit 4.0+, chance 3.5+),
  **Long shot** (strong fit, lower odds) and **Worth a look** (3.0+).
  Chance also weighs pay against the brief's comp reference and repeated reposts (from `detect-reposts.mjs`).
  Priority = 0.6 × fit + 0.4 × chance, + 0.3 for postings under 3 days old, −0.2 past 21 days.
- `data/triaged-urls.tsv`: one line per score (latest wins), so a row is scored once.

## Why not `rank-pipeline.mjs`?

`rank-pipeline.mjs` sends the model company, title and URL plus the first 2,000 characters of
`cv.md`. It cannot see location rules, hard disqualifiers or the job description, so a
"Solution Architect" title that is really an SAP migration, or a US-only role, ranks high.
This layer scores against the whole `_brief.md` and the JD.

## Setup

1. Fill in `modes/_brief.md` (hard disqualifiers, location scoring, archetypes). It drives every score.
2. Dry run: `node daily-triage.mjs --limit 40 --dry-run`.
3. Schedule: copy the launchd template (or a cron line running `scripts/daily-run.sh`).
4. Optional backfill of older rows with the JD stage: `node daily-triage.mjs --rescore-jd --limit 400`.
   After you change the brief, add `--all` to re-score rows already scored from their JD.

## Training it

Skip a job in the UI. The next run lists it in `data/feedback.md`; type the reason after `why:`
(or add a bullet under "Notes for the pipeline"). The run after that writes a rule to
`data/learned-rules.md`, which every scoring call reads after the brief. Review those rules from
time to time and move the good ones into `_brief.md`, `_profile.md` or `portals.yml`.

## A suggested routine

- **Daily (5 min):** read "Apply this week", skip obvious no's, give reasons.
- **Twice a week:** ask your agent to "evaluate the top 5" (full A-G evaluation, report, tracker).
- **For each 4.0+ role you pick:** generate the tailored CV, apply yourself, then record it.
- **Weekly:** review learned rules and outcomes.

## Notes for the Polish market

- Enable `JustJoin.it`, `NoFluffJobs`, `Bulldogjob` and `SolidJobs IT` in `job_boards`.
  Set `language.modes_dir: modes/pl` for UoP/B2B, ZUS and netto/brutto vocabulary.
- Citi (Citi Solutions Center Poland) works through the Radancy provider:
  `careers_url: https://jobs.citi.com/en/search-jobs`, `provider: radancy`, `api:` the same URL, `max_pages: 40`.
- Many large Polish hubs (State Street, Mastercard, Motorola Solutions, Bayer, Roche, AstraZeneca,
  Aptiv, BBH, NN) run Workday, which may answer automated reads with a Cloudflare challenge (HTTP 429).
  Do not try to bypass it; use their job-alert emails (Gmail plugin) instead.
- HSBC and UBS use portals no provider reads; their roles often appear on the Polish boards above.
- VC portfolio boards (Speedinvest, Atomico, HV Capital, Point Nine, Cherry, Earlybird, b2venture)
  and Wellfound with `locations: [poland, krakow, warsaw]` plus `remote: true` add many EU startup roles.
- Title filters: the template's negatives include "Blockchain", "Web3" and "Crypto"; remove them if
  you target payments or digital-asset roles. A bare "Java" negative also drops "Java or Node" titles.
