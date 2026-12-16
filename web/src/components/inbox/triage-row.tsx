"use client";

import { RankBadge, StartupTag } from "@/components/rank-badge";
import { isStartup, useTriageSignals, type RankInfo } from "@/lib/use-rank-stamps";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bookmark, BookmarkCheck, Loader2, X, CirclePause } from "lucide-react";
import type { AwaitingAge, InboxJob } from "@/lib/career-ops";
import type { AtsSource } from "@/lib/explore";
import { ATS_LABEL } from "@/lib/explore";
import { unscoredInboxHref } from "@/lib/posting-url.mjs";
import { Badge } from "@/components/ui/badge";
import { CompanyLogo } from "@/components/company-logo";
import { cn } from "@/lib/cn";
import { ageLabels } from "@/lib/home/awaiting-age.mjs";
import { inboxScoreTarget } from "@/lib/inbox-score-target.mjs";

// Local patch: quick picks for the skip reason. Free text always wins.
const QUICK_REASONS = ["Location / on-site", "Agency or body leasing", "Stack I don't want", "Too junior", "Not my kind of role", "Company"];

// Opens under the row, right below the X: "Why skip?" → saved to data/feedback.md,
// which data/feedback-learn.mjs turns into scoring rules.
function SkipReasonPanel({ company, onConfirm, onCancel }: { company: string; onConfirm: (why: string) => void; onCancel: () => void }) {
  const [why, setWhy] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const pick = (r: string) => {
    setWhy((w) => (w.trim() ? `${w.trim()}; ${r}` : r));
    ref.current?.focus();
  };
  return (
    <div
      role="dialog"
      aria-label={`Why skip ${company}?`}
      className="mx-3 mb-3 mt-0.5 rounded-xl border-2 border-brand/60 bg-brand-soft/60 p-3 shadow-md dark:border-brand dark:shadow-black/40 sm:ml-auto sm:mr-4 sm:max-w-xl"
    >
      <form
        onSubmit={(e) => { e.preventDefault(); onConfirm(why.trim()); }}
        className="flex flex-col gap-2"
      >
        <label className="text-sm font-semibold text-foreground" htmlFor={`skip-why-${company}`}>
          Why skip {company}? <span className="font-normal text-muted">It teaches the scoring.</span>
        </label>
        <input
          id={`skip-why-${company}`}
          ref={ref}
          type="text"
          value={why}
          maxLength={400}
          onChange={(e) => setWhy(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onCancel(); } }}
          placeholder="e.g. body-leasing agency, I want product companies"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-faint focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        />
        <div className="flex flex-wrap gap-1.5">
          {QUICK_REASONS.map((r) => (
            <button key={r} type="button" onClick={() => pick(r)} className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs text-muted hover:border-brand/50 hover:text-brand-text">
              {r}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} className="rounded-md px-2.5 py-1 text-xs text-muted hover:text-foreground max-sm:min-h-[44px]">
            Cancel
          </button>
          <button type="button" onClick={() => onConfirm("")} className="rounded-md border border-border px-2.5 py-1 text-xs text-muted hover:text-foreground max-sm:min-h-[44px]">
            Skip without reason
          </button>
          <button type="submit" disabled={!why.trim()} className="rounded-md bg-brand px-3 py-1 text-xs font-semibold text-white disabled:opacity-40 max-sm:min-h-[44px]">
            Skip + save reason
          </button>
        </div>
      </form>
    </div>
  );
}

export type RowScore = { score: number | null; tone: "good" | "warn" | "bad" | "muted"; jobId: string; running: boolean; reportN?: number | null; needsReview?: boolean };

function agoLabel(age: number | null): string | null {
  if (age == null) return null;
  if (age <= 0) return "today";
  if (age === 1) return "yesterday";
  if (age < 7) return `${age}d ago`;
  if (age < 30) return `${Math.floor(age / 7)}w ago`;
  return `${Math.floor(age / 30)}mo ago`;
}

// One raw posting in the triage list. Shows ONLY cheap, free signals + an honest
// "not scored" (CRUDA) — never a fake match%. Once its shortlist eval finishes it
// flips to EVALUADA (a real A–F badge). Save→shortlist / Skip→hidden are free + undoable.
export function TriageRow({
  index,
  cursor,
  job,
  source,
  age,
  reason,
  rank,
  scored,
  postingAge,
  selected,
  shortlisted,
  onToggleSelect,
  onSave,
  onSkip,
  asking = false,
  onConfirmSkip,
  onCancelSkip,
}: {
  index: number;
  cursor: boolean;
  job: InboxJob;
  source: AtsSource | null;
  age: number | null;
  reason?: string;
  /** parsed `rank:` stamp: shown as the triage score */
  rank?: RankInfo | null;
  scored?: RowScore;
  /** Days since found, days since posted, and the last open or closed check. */
  postingAge?: AwaitingAge;
  selected: boolean;
  shortlisted: boolean;
  onToggleSelect: () => void;
  onSave: () => void;
  onSkip: () => void;
  /** the "Why skip?" panel is open for this row */
  asking?: boolean;
  onConfirmSkip?: (why: string) => void;
  onCancelSkip?: () => void;
}) {
  const ago = agoLabel(age);
  const labels = postingAge ? ageLabels(postingAge) : null;
  const startup = isStartup(useTriageSignals(), job.company);
  const target = inboxScoreTarget(scored);
  const evaluated = target.evaluated;
  const postingHref = unscoredInboxHref(job.url, evaluated);
  const title = (
    <>
      <span className="font-medium text-foreground">{job.company}</span>
      <span className="text-muted"> · {job.role}</span>
    </>
  );

  return (
    <li
      data-triage-index={index}
      className={cn(
        "transition-colors",
        selected ? "bg-brand-soft/50" : asking ? "bg-surface-hover" : "hover:bg-surface-hover",
        (cursor || asking) && "ring-2 ring-inset ring-brand",
        evaluated && "opacity-95",
      )}
    >
     <div className="flex items-center gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-4">
      {/* multi-select — power-user batch to shortlist */}
      <input
        type="checkbox"
        checked={selected}
        onChange={onToggleSelect}
        aria-label={`Select ${job.company} ${job.role}`}
        className="size-4 shrink-0 accent-brand max-sm:min-h-[44px] max-sm:min-w-[24px]"
      />

      <CompanyLogo name={job.company} size={20} />
      {rank ? <RankBadge rank={rank} showLabel={false} className="w-10 justify-center" /> : <span aria-hidden="true" className="w-10 shrink-0" />}

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">
          {postingHref ? (
            <a href={postingHref} target="_blank" rel="noreferrer" className="hover:text-brand-text">
              {title}
            </a>
          ) : (
            title
          )}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-faint">
          {startup && <StartupTag className="px-1 py-px" />}
          {job.compensation && (
            <span title="Salary range from the listing" className="rounded bg-emerald-500/10 px-1 py-px font-medium tabular-nums text-emerald-800 dark:text-emerald-400">
              {job.compensation}
            </span>
          )}
          {job.location && <span className="truncate">{job.location}</span>}
          {source && <span className="rounded bg-surface-hover px-1 py-px font-medium text-muted">{ATS_LABEL[source]}</span>}
          {ago && <span>{ago}</span>}
          {labels && (
            <span data-testid="row-age" className="flex flex-wrap gap-x-2 tabular-nums">
              <span>{labels.found}</span>
              <span>{labels.posted}</span>
              <span className={cn("font-medium", postingAge?.open.state === "closed" ? "text-red-700 dark:text-red-400" : postingAge?.open.state === "open" ? "text-emerald-800 dark:text-emerald-400" : undefined)}>{labels.open}</span>
            </span>
          )}
          {reason ? <span className="text-muted">{reason}</span> : null}
          {!evaluated && <span className="italic text-muted">not scored</span>}
        </p>
      </div>

      {/* EVALUADA state (right-aligned, visually distinct from raw rows) */}
      {scored?.needsReview ? (
        <div className="flex shrink-0 items-center gap-1">
          <Link href={`/jobs/${scored.jobId}`} className="flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-400">
            <CirclePause className="size-3.5" /> Needs review
          </Link>
          <button
            type="button"
            onClick={onSkip}
            title="Skip (asks why)"
            aria-expanded={asking}
            aria-label={`Skip ${job.company} ${job.role}`}
            className={cn("inline-flex items-center justify-center rounded-md p-1 transition-colors hover:bg-surface-hover hover:text-foreground max-sm:min-h-[44px] max-sm:min-w-[44px]", asking ? "bg-brand text-white hover:bg-brand hover:text-white" : "text-faint")}
          >
            <X className="size-4" />
          </button>
        </div>
      ) : evaluated && target.href ? (
        <Link href={target.href} className="flex shrink-0 items-center gap-1.5 text-xs">
          {scored!.running ? (
            <>
              <Loader2 className="size-3.5 animate-spin text-brand-text" />
              <span className="text-brand-text max-sm:hidden">Scoring…</span>
            </>
          ) : target.showScore ? (
            <Badge tone={scored!.tone}>{scored!.score}/5</Badge>
          ) : (
            <span className="text-brand-text">Report</span>
          )}
        </Link>
      ) : (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onSave}
            title={shortlisted ? "In your shortlist" : "Save to shortlist"}
            aria-pressed={shortlisted}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors max-sm:min-h-[44px] max-sm:min-w-[44px]",
              shortlisted ? "text-brand-text" : "text-muted hover:bg-surface-hover hover:text-brand-text",
            )}
          >
            {shortlisted ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
            <span className="max-sm:hidden">{shortlisted ? "Saved" : "Save"}</span>
          </button>
          <button
            type="button"
            onClick={onSkip}
            title="Skip (asks why)"
            aria-expanded={asking}
            className={cn("inline-flex items-center justify-center rounded-md p-1 transition-colors hover:bg-surface-hover hover:text-foreground max-sm:min-h-[44px] max-sm:min-w-[44px]", asking ? "bg-brand text-white hover:bg-brand hover:text-white" : "text-faint")}
          >
            <X className="size-4" />
          </button>
        </div>
      )}
     </div>
      {asking && onConfirmSkip && onCancelSkip && (
        <SkipReasonPanel company={job.company} onConfirm={onConfirmSkip} onCancel={onCancelSkip} />
      )}
    </li>
  );
}
