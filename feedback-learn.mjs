#!/usr/bin/env node
// feedback-learn.mjs: turn UI skips + typed reasons into scoring rules (see docs/DAILY_TRIAGE.md)
//
// 1. Every job skipped in the UI (pipeline row flipped to `- [x]`) is copied into
//    data/feedback.md under "Waiting for your reason" with an empty `why:`.
// 2. Every entry whose `why:` the user filled in, plus anything typed under
//    "Notes for the pipeline", is turned into short scoring rules by one headless
//    `claude -p` call (all tools disabled; this script does the writes).
// 3. Rules go to data/learned-rules.md, which daily-triage.mjs reads on every run.
//    Processed entries move to "Done" with the rule they produced.
//
// Usage: node feedback-learn.mjs [--dry-run]

import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { tmpdir } from 'os';
import { spawnSync } from 'child_process';
import { getCareerOpsRoot } from './path-resolver.mjs';

const ROOT = getCareerOpsRoot();
const PIPELINE = join(ROOT, 'data', 'pipeline.md');
const FEEDBACK = join(ROOT, 'data', 'feedback.md');
const LEARNED = join(ROOT, 'data', 'learned-rules.md');
const SEEN = join(ROOT, 'data', 'triaged-urls.tsv');
const BRIEF = join(ROOT, 'modes', '_brief.md');
const DRY = process.argv.includes('--dry-run');
const TODAY = new Date().toISOString().slice(0, 10);
const clean = s => String(s ?? '').replace(/[|\t\n]/g, ' ').replace(/\s+/g, ' ').trim();

const TEMPLATE = `# Feedback for the job pipeline

How to use: type after \`why:\` on any job you skipped (or anything under "Notes for the pipeline")
and save. The 09:30 run (or the next time you talk to Claude in career-ops) turns it into scoring
rules in data/learned-rules.md, which every later scoring run follows. Leave \`why:\` empty to ignore a skip.

## Notes for the pipeline
<!-- Free text, one bullet per idea, e.g. "- more fintech in Warsaw", "- body-leasing agencies: lower" -->

## Waiting for your reason

## Done
`;

// ── parse feedback.md ─────────────────────────────────────────────────────────
const text = existsSync(FEEDBACK) ? readFileSync(FEEDBACK, 'utf-8') : TEMPLATE;
const section = name => {
  const m = text.match(new RegExp(`## ${name}\\n([\\s\\S]*?)(?=\\n## |$)`));
  return m ? m[1] : '';
};
let notes = section('Notes for the pipeline').replace(/<!--[\s\S]*?-->/g, '');
let waiting = section('Waiting for your reason');
let done = section('Done');

// Waiting entries: "- Company — Title (fit X) why: <text>\n  <url>"
const entryRe = /^- (.*?) why:(.*)\n\s+(https?:\/\/\S+)/gm;
const entries = [...waiting.matchAll(entryRe)].map(m => ({ label: m[1].trim(), why: m[2].trim(), url: m[3] }));
const known = new Set([...text.matchAll(/https?:\/\/\S+/g)].map(m => m[0]));

// ── 1. new skips from the pipeline ────────────────────────────────────────────
const scores = new Map();
if (existsSync(SEEN)) for (const l of readFileSync(SEEN, 'utf-8').split('\n')) {
  const c = l.split('\t'); if (c[0]) scores.set(c[0], c[2]);
}
let added = 0;
let inPending = false;
for (const line of readFileSync(PIPELINE, 'utf-8').split('\n')) {
  if (/^## /.test(line)) inPending = /^## Pending/.test(line);
  if (!inPending || !line.startsWith('- [x] ')) continue;
  const cells = line.slice(6).split(' | ').map(s => s.trim());
  if (!/^https?:\/\//.test(cells[0]) || known.has(cells[0])) continue;
  const fit = scores.get(cells[0]);
  entries.push({ label: `${clean(cells[1])} — ${clean(cells[2])}${fit ? ` (fit ${Number(fit).toFixed(1)})` : ''}`, why: '', url: cells[0] });
  known.add(cells[0]);
  added++;
}

// ── 2. learn from filled-in reasons and notes ─────────────────────────────────
const filled = entries.filter(e => e.why);
const noteLines = notes.split('\n').filter(l => /^- \S/.test(l)).map(l => l.slice(2).trim());
let learned = [];
if ((filled.length || noteLines.length) && !DRY) {
  const existing = existsSync(LEARNED) ? readFileSync(LEARNED, 'utf-8') : '';
  const prompt = [
    'You maintain scoring rules for ONE job seeker\'s automated job triage.',
    'Below: the candidate\'s brief, the rules already learned, and NEW feedback (their own words about jobs they skipped, plus free notes).',
    'Turn the new feedback into short, general, reusable scoring rules (one line each, imperative, max 160 chars),',
    'e.g. "Hard DQ: roles centred on X" or "-0.5: Y" or "+0.3: Z". Do not repeat rules already in the brief or learned list.',
    'If a reason is one-off (about that company only), write a company-specific rule ("Skip <Company> roles: <why>").',
    'Never invent facts about the candidate; only restate what they said.',
    '', '=== BRIEF ===', readFileSync(BRIEF, 'utf-8'), '=== LEARNED SO FAR ===', existing || '(none)', '',
    '=== NEW FEEDBACK ===',
    ...filled.map((e, i) => `S${i}. skipped "${e.label}" because: ${e.why}`),
    ...noteLines.map((n, i) => `N${i}. note: ${n}`),
    '', 'Return ONLY JSON, no prose, no fence: {"rules":[{"from":["S0","N1"],"rule":"..."}]}',
  ].join('\n');
  const dir = mkdtempSync(join(tmpdir(), 'co-learn-'));
  try {
    const r = spawnSync('claude', ['-p', prompt, '--tools', '', '--disallowedTools', '*', '--model', 'sonnet'],
      { cwd: dir, encoding: 'utf-8', timeout: 300_000, maxBuffer: 5 * 1024 * 1024 });
    const m = (r.stdout || '').match(/\{[\s\S]*\}/);
    if (r.status !== 0 || !m) throw new Error(`claude failed: ${(r.stderr || r.stdout || '').slice(0, 200)}`);
    learned = (JSON.parse(m[0]).rules || []).filter(x => x && x.rule).map(x => ({ rule: clean(x.rule).slice(0, 200), from: x.from || [] }));
  } catch (e) {
    console.error(`feedback-learn: ${e.message}; feedback kept for the next run`);
    learned = null;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// ── 3. write files ────────────────────────────────────────────────────────────
if (learned && learned.length && !DRY) {
  const head = existsSync(LEARNED) ? readFileSync(LEARNED, 'utf-8')
    : '# Learned rules (from your skip reasons and notes)\n\nRead by daily-triage.mjs on every scoring run, after modes/_brief.md. Delete or edit any line you disagree with.\nSay "review learned rules" to promote the good ones into the brief/profile/portals.\n\n';
  writeFileSync(LEARNED, head.trimEnd() + '\n' + learned.map(l => `- ${l.rule}  _(${TODAY})_`).join('\n') + '\n');
}
const processed = learned ? new Set(filled.map(e => e.url)) : new Set();
const ruleFor = i => (learned || []).filter(l => l.from.includes(`S${i}`)).map(l => l.rule).join('; ');
const doneAdd = filled.map((e, i) => `- ${e.label} why: ${e.why}\n  ${e.url}\n  → ${ruleFor(i) || 'covered by existing rules'} (${TODAY})`);
const noteDone = learned ? noteLines.map((n, i) => `- note: ${n}\n  → ${(learned || []).filter(l => l.from.includes(`N${i}`)).map(l => l.rule).join('; ') || 'covered by existing rules'} (${TODAY})`) : [];
const stillWaiting = entries.filter(e => !processed.has(e.url));
const out = TEMPLATE
  .replace('## Notes for the pipeline\n', '## Notes for the pipeline\n' + (learned ? notes.split('\n').filter(l => !/^- \S/.test(l)).join('\n').replace(/^\n+|\n+$/g, '') : notes.trim()) + '\n')
  .replace('## Waiting for your reason\n', '## Waiting for your reason\n\n' + stillWaiting.map(e => `- ${e.label} why: ${e.why}\n  ${e.url}`).join('\n') + '\n')
  .replace('## Done\n', '## Done\n\n' + [...doneAdd, ...noteDone, done.trim()].filter(Boolean).join('\n') + '\n');
if (!DRY) writeFileSync(FEEDBACK, out);
console.log(`feedback-learn: ${added} new skips waiting for a reason; ${filled.length} reasons + ${noteLines.length} notes → ${learned ? learned.length : 0} rules`);
