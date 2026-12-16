import { cn } from "@/lib/cn";
import type { RankInfo } from "@/lib/use-rank-stamps";

// The triage score a rank stamp carries (0-5), one look on every surface.
// It is a first-pass triage score, not an evaluation: Evaluate gives the A-F.
export function RankBadge({ rank, showLabel = true, className }: { rank: RankInfo; showLabel?: boolean; className?: string }) {
  const head = rank.reason.split(":")[0].split("·")[0].trim();
  const label = showLabel && head.length > 0 && head.length <= 24 ? head : "";
  const tone = rank.score >= 4
    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-400"
    : rank.score >= 3
      ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
      : "border-border text-faint";
  return (
    <span
      title={`Triage score ${rank.score.toFixed(1)}/5 (not an evaluation): ${rank.reason}`}
      className={cn("inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium", tone, className)}
    >
      <span className="tabular-nums font-semibold">{rank.score.toFixed(1)}</span>
      {label && <span>{label}</span>}
    </span>
  );
}

// Orange tag for a company found on a startup board (VC portfolios, Wellfound).
export function StartupTag({ className }: { className?: string }) {
  return (
    <span
      title="Startup: this company appears on a VC-portfolio or Wellfound startup board"
      className={cn("inline-flex shrink-0 items-center rounded border border-orange-500/40 bg-orange-500/15 px-1.5 py-0.5 text-[11px] font-medium text-orange-700 dark:text-orange-300", className)}
    >
      Startup
    </span>
  );
}
