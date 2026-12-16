"use client";

import { useEffect, useRef, useState } from "react";
import { NotebookPen, Pencil } from "lucide-react";
import { ReportMarkdown } from "@/components/report-markdown";
import { colIndex, parsePipeTable } from "@/lib/report-tables.mjs";
import { cn } from "@/lib/cn";

// Local patch: the report's "CV Match" table drawn as one item per requirement,
// each with its own "What I did" note (saved to data/match-notes.md via /api/match-notes).
// Claude turns the notes into CV/profile proposals on request ("improve my profile from match notes").

type Note = { text: string; status: string; updated: string | null };
type Ctx = { id: string; company: string; role: string; score?: string | null };

async function keyFor(label: string): Promise<string> {
  if (!label) return "general";
  const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(label.replace(/[\r\n|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 240).toLowerCase()));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 10);
}

/** Split section markdown into text before the first table, the table, and the rest. */
function splitTable(content: string) {
  const lines = content.split("\n");
  const start = lines.findIndex((l) => l.trim().startsWith("|"));
  if (start < 0) return null;
  let end = start;
  while (end < lines.length && lines[end].trim().startsWith("|")) end++;
  return { before: lines.slice(0, start).join("\n"), table: lines.slice(start, end).join("\n"), after: lines.slice(end).join("\n") };
}

function matchTone(m: string) {
  if (/✅|strong|full/i.test(m)) return "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-400";
  if (/❌|missing|none/i.test(m)) return "border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-400";
  return "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-400";
}

function NoteEditor({ ctx, label, match, note, onSaved, compact = true }: {
  ctx: Ctx; label: string; match?: string; note?: Note; onSaved: (n: Note | null) => void; compact?: boolean;
}) {
  const [open, setOpen] = useState(!compact);
  const [text, setText] = useState(note?.text ?? "");
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { setText(note?.text ?? ""); }, [note?.text]);
  useEffect(() => { if (open && compact) ref.current?.focus(); }, [open, compact]);
  const dirty = text.trim() !== (note?.text ?? "").trim();

  const save = async () => {
    setState("saving");
    try {
      const res = await fetch("/api/match-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ctx.id, company: ctx.company, role: ctx.role, score: ctx.score, label, match, text }),
      });
      if (!res.ok) throw new Error();
      const d = await res.json();
      onSaved(d.saved ? { text: text.trim(), status: d.status, updated: d.updated } : null);
      setState("idle");
      if (compact) setOpen(false);
    } catch {
      setState("error");
    }
  };

  if (!open) {
    return note?.text ? (
      <button type="button" onClick={() => setOpen(true)} className="group mt-2 flex w-full items-start gap-2 rounded-lg border border-brand/40 bg-brand-soft/50 px-3 py-2 text-left text-sm text-foreground hover:border-brand">
        <NotebookPen className="mt-0.5 size-3.5 shrink-0 text-brand-text" />
        <span className="min-w-0 flex-1 whitespace-pre-wrap">{note.text}</span>
        <span className="shrink-0 text-[11px] text-muted">{note.status === "new" ? "waiting for Claude" : note.status}</span>
        <Pencil className="size-3.5 shrink-0 text-faint group-hover:text-brand-text" />
      </button>
    ) : (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-brand/50 bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-text hover:border-brand max-sm:min-h-[44px]">
        <NotebookPen className="size-3.5" /> What I did
      </button>
    );
  }
  return (
    <div className={cn("mt-2 w-full basis-full rounded-lg border-2 border-brand/50 bg-brand-soft/40 p-2.5 dark:border-brand/60", !compact && "mt-0")}>
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => { setText(e.target.value); if (state === "error") setState("idle"); }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && dirty) { e.preventDefault(); void save(); }
          if (e.key === "Escape" && compact) { e.preventDefault(); setText(note?.text ?? ""); setOpen(false); }
        }}
        rows={compact ? 2 : 3}
        maxLength={4000}
        aria-label={label ? `What I did: ${label}` : "Anything else the report missed"}
        placeholder={label ? "What you have done for this that the report missed, or what you are doing to close it" : "Anything else the report missed about you or this role"}
        className="w-full resize-y rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm text-foreground placeholder:text-faint focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      />
      <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-[11px] text-muted" role="status">
          {state === "error" ? <span className="text-red-700 dark:text-red-400">Not saved, try again</span> : dirty ? "⌘+Enter saves" : note?.status === "new" ? "Saved · waiting for Claude" : note?.status ? `Saved · ${note.status}` : null}
        </span>
        {compact && (
          <button type="button" onClick={() => { setText(note?.text ?? ""); setOpen(false); }} className="text-xs text-muted hover:text-foreground max-sm:min-h-[44px]">Cancel</button>
        )}
        <button type="button" onClick={() => void save()} disabled={!dirty || state === "saving"} className="rounded-full bg-brand px-3 py-1 text-xs font-semibold text-brand-foreground hover:bg-brand-200 disabled:opacity-40 max-sm:min-h-[44px]">
          {state === "saving" ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

export function CvMatchNotes({ content, ...ctx }: Ctx & { content: string }) {
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const [keys, setKeys] = useState<Record<string, string>>({});
  const split = splitTable(content);
  const table = split ? parsePipeTable(split.table) : null;
  const iReq = table ? colIndex(table.header, ["requirement", "skill", "criterion"]) : -1;
  const iImp = table ? colIndex(table.header, ["importance", "weight"]) : -1;
  const iMatch = table ? colIndex(table.header, ["match", "fit"]) : -1;
  const iEv = table ? colIndex(table.header, ["evidence", "gap"]) : -1;
  const rows = table && iReq >= 0 ? table.rows : [];
  const labels = rows.map((r) => r[iReq] ?? "");

  useEffect(() => {
    let live = true;
    Promise.all(labels.map(async (l) => [l, await keyFor(l)] as const)).then((pairs) => live && setKeys(Object.fromEntries(pairs)));
    fetch(`/api/match-notes?id=${encodeURIComponent(ctx.id)}`).then((r) => r.json()).then((d) => live && setNotes(d.items ?? {})).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.id, labels.join("\n")]);

  const setNote = (key: string, n: Note | null) =>
    setNotes((cur) => { const next = { ...cur }; if (n) next[key] = n; else delete next[key]; return next; });

  if (!split || rows.length === 0) {
    return (
      <>
        <ReportMarkdown>{content}</ReportMarkdown>
        <div className="not-prose mt-4"><NoteEditor ctx={ctx} label="" note={notes.general} onSaved={(n) => setNote("general", n)} compact={false} /></div>
      </>
    );
  }

  return (
    <>
      {split.before.trim() && <ReportMarkdown>{split.before}</ReportMarkdown>}
      <ul className="not-prose !m-0 !mt-3 !list-none space-y-2 !p-0">
        {rows.map((r, i) => {
          const label = r[iReq] ?? "";
          const match = iMatch >= 0 ? r[iMatch] ?? "" : "";
          const key = keys[label];
          return (
            <li key={i} className="!m-0 !list-none rounded-xl border border-border bg-surface/40 !px-3.5 !py-3 marker:content-none before:hidden">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
                {match && <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", matchTone(match))}>{match}</span>}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium leading-snug text-foreground">{label}</div>
                  {iImp >= 0 && r[iImp] && <div className="mt-0.5 text-[11px] text-faint">{r[iImp]}</div>}
                </div>
                {key && !notes[key]?.text && (
                  <NoteEditor ctx={ctx} label={label} match={match} onSaved={(n) => setNote(key, n)} />
                )}
              </div>
              {iEv >= 0 && r[iEv] && <div className="mt-1.5 text-[13px] leading-relaxed text-muted">{r[iEv]}</div>}
              {key && notes[key]?.text && (
                <NoteEditor ctx={ctx} label={label} match={match} note={notes[key]} onSaved={(n) => setNote(key, n)} />
              )}
            </li>
          );
        })}
      </ul>
      <div className="not-prose mt-3">
        <div className="mb-1.5 text-xs font-medium text-muted">Anything else the report missed</div>
        <NoteEditor ctx={ctx} label="" note={notes.general} onSaved={(n) => setNote("general", n)} compact={false} />
      </div>
      {split.after.trim() && <ReportMarkdown>{split.after}</ReportMarkdown>}
    </>
  );
}
