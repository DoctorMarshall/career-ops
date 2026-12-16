"use client";

import { useEffect, useState } from "react";

export type RankInfo = { score: number; reason: string };
export type TriageSignals = { ranks: Record<string, RankInfo>; startups: Set<string> };

const EMPTY: TriageSignals = { ranks: {}, startups: new Set() };
// One request per page load, shared by every card and row that asks.
let pending: Promise<TriageSignals> | null = null;

export function useTriageSignals(): TriageSignals {
  const [signals, setSignals] = useState<TriageSignals>(EMPTY);
  useEffect(() => {
    if (!pending) {
      pending = fetch("/api/rank-stamps")
        .then((r) => (r.ok ? r.json() : {}))
        .then((d: { ranks?: Record<string, RankInfo>; startups?: unknown }) => ({
          ranks: d && d.ranks && typeof d.ranks === "object" ? d.ranks : {},
          startups: new Set<string>(Array.isArray(d?.startups) ? (d.startups as string[]) : []),
        }))
        .catch(() => EMPTY);
    }
    let live = true;
    void pending.then((s) => { if (live) setSignals(s); });
    const reset = () => { pending = null; };
    window.addEventListener("co-job-done", reset);
    return () => { live = false; window.removeEventListener("co-job-done", reset); };
  }, []);
  return signals;
}

export const isStartup = (signals: TriageSignals, company: string) =>
  signals.startups.has((company || "").trim().toLowerCase());
