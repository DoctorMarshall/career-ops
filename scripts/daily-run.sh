#!/bin/zsh
# Daily career-ops run: zero-token scan, feedback learning, then two-stage triage.
# Schedule with templates/launchd/io.career-ops.daily.plist.example (macOS) or cron.
# Never applies, submits or sends anything. See docs/DAILY_TRIAGE.md.
# Make sure `node` and `claude` are on PATH for the scheduler (set PATH below if needed).
cd "$(dirname "$0")/.." || exit 1
DATA="${CAREER_OPS_DATA_DIR:-${CAREER_OPS_ROOT:-.}}/data"
LOG="$DATA/daily-run.log"
STAMP="$DATA/.daily-last-run"
TODAY=$(date +%F)
# A scheduler catching up after sleep should not run twice in one day.
[[ -f $STAMP && $(cat $STAMP) == $TODAY ]] && exit 0
{
  echo "=== $(date '+%F %T') ==="
  node scan.mjs --quiet 2>&1 | grep -E 'New offers added|Errors|✗'
  node feedback-learn.mjs 2>&1
  OUT=$(node daily-triage.mjs --limit "${TRIAGE_LIMIT:-400}" 2>&1)
  echo "$OUT"
  N=$(echo "$OUT" | sed -n 's/^::summary:: //p')
  echo $TODAY > $STAMP
  # Sundays: employers that keep posting relevant roles on job boards but are not tracked yet.
  # Preview only: review data/discover-suggestions.json, then add with discover-ats.mjs --write.
  if [[ $(date +%u) == 7 ]]; then
    node discover-new-companies.mjs --min-rows 2 --out data/discover-candidates.yml >/dev/null 2>&1 && \
      node discover-ats.mjs --in data/discover-candidates.yml > data/discover-suggestions.json 2>/dev/null
  fi
  MSG="${N:-0} new roles to apply to this week. See data/shortlist.md"
  case $(date +%u) in 1|4) MSG="$MSG. Evaluation day: ask your agent to 'evaluate the top 5'.";; esac
  WAIT=$(grep -c ' why: *$' "$DATA/feedback.md" 2>/dev/null)
  [[ ${WAIT:-0} -gt 0 ]] && MSG="$MSG ($WAIT skips need a reason in data/feedback.md)"
  command -v osascript >/dev/null && osascript -e "display notification \"$MSG\" with title \"career-ops\"" 2>/dev/null
} >> "$LOG" 2>&1
