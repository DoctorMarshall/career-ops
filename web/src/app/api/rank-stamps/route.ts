import { readInbox, readScanHistoryLines } from "@/lib/career-ops";
import { parseRankStamp } from "@/lib/core/inbox-rank.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Startup boards: VC portfolio job boards (Getro) and Wellfound.
const STARTUP_SOURCES = new Set(["getro-api", "wellfound-api"]);

// Zero tokens, read-only. Two signals shared by Today, Explore and the Pipeline inbox:
// - ranks: the `rank:` stamps a triage pass already wrote on data/pipeline.md rows, by URL;
// - startups: companies seen on a startup board in data/scan-history.tsv (lower-cased),
//   so the same company's roles on its own ATS are marked too.
export async function GET() {
  try {
    const ranks: Record<string, { score: number; reason: string }> = {};
    for (const job of readInbox()) {
      const rank = job.rankStamp ? parseRankStamp(job.rankStamp) : null;
      if (rank) ranks[job.url] = rank;
    }
    const startups = new Set<string>();
    for (const line of readScanHistoryLines() ?? []) {
      const c = line.split("\t");
      if (STARTUP_SOURCES.has(c[2]) && c[4]?.trim()) startups.add(c[4].trim().toLowerCase());
    }
    return Response.json({ ranks, startups: [...startups] });
  } catch (err) {
    return Response.json({ ranks: {}, startups: [], error: (err as Error)?.message ?? "unknown error" }, { status: 500 });
  }
}
