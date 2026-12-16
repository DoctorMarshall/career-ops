"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Coins, RefreshCw } from "lucide-react";
import { useJobs } from "@/components/jobs/job-store";
import { useEvaluationOptions } from "@/components/evaluation-options";
import { estimateRunCost, formatRunCostEstimate } from "@/lib/run-cost-estimate.mjs";

// Local patch: re-run the evaluation of an already evaluated role, e.g. after
// match notes updated cv.md / modes/_profile.md. Same "evaluate" run as the shortlist;
// cost shown first and confirmed. Opens the live run page.
export function RescoreButton({ n, url, company, role }: { n: string; url?: string; company: string; role?: string }) {
  const router = useRouter();
  const { jobs, startJob } = useJobs();
  const { sections } = useEvaluationOptions();
  const [confirming, setConfirming] = useState(false);
  const estimate = useMemo(() => estimateRunCost(jobs, "evaluate", 1, sections), [jobs, sections]);
  const running = jobs.some((j) => j.kind === "evaluate" && j.input === url && j.status === "running");
  if (!url || !/^https?:\/\//.test(url)) return null;
  const cost = formatRunCostEstimate(estimate, "estimate after your first run");

  if (running) {
    const j = jobs.find((x) => x.kind === "evaluate" && x.input === url && x.status === "running");
    return (
      <button type="button" onClick={() => j && router.push(`/jobs/${j.id}`)} className="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft px-3 py-1 text-xs font-medium text-brand-text max-sm:min-h-[44px]">
        <RefreshCw className="size-3.5 animate-spin" /> Re-scoring… open
      </button>
    );
  }
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} title={`Run the evaluation again with your current CV and profile · ${cost}`} className="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft px-3 py-1 text-xs font-medium text-brand-text transition-colors hover:border-brand max-sm:min-h-[44px]">
        <RefreshCw className="size-3.5" /> Re-score
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2 rounded-full border border-brand/40 bg-brand-soft/60 px-3 py-1">
      <span className="inline-flex items-center gap-1 text-[11px] text-muted"><Coins className="size-3.5 text-brand-text" /> {cost}</span>
      <button
        type="button"
        onClick={() => {
          setConfirming(false);
          const id = startJob({ title: `Re-score · ${company}`, subtitle: role, kind: "evaluate", input: url, page: `/pipeline/${n}`, evaluationSections: sections });
          if (id) router.push(`/jobs/${id}`);
        }}
        className="rounded-full bg-brand px-3 py-0.5 text-xs font-semibold text-brand-foreground hover:bg-brand-200 max-sm:min-h-[44px]"
      >
        Re-score now
      </button>
      <button type="button" onClick={() => setConfirming(false)} className="text-xs text-muted hover:text-foreground max-sm:min-h-[44px]">Cancel</button>
    </span>
  );
}
