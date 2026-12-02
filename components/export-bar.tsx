"use client";

import { useState } from "react";

export function ExportBar({ defaultFrom, defaultTo }: { defaultFrom: string; defaultTo: string }) {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [status, setStatus] = useState<string | null>(null);

  const valid = Boolean(from && to && from <= to);
  const query = new URLSearchParams({ from, to }).toString();

  async function copyForClaude() {
    setStatus("Copying…");
    try {
      const res = await fetch(`/api/export?${query}&format=md`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      await navigator.clipboard.writeText(await res.text());
      setStatus("Copied! Paste it into a Claude chat.");
    } catch {
      setStatus("Couldn't copy. Try the CSV download instead.");
    }
  }

  return (
    <div className="card p-4">
      <h2 className="mb-3 text-sm font-semibold">Export for Claude</h2>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="export-from">From</label>
          <input id="export-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="export-to">To</label>
          <input id="export-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="input" />
        </div>
        <a
          href={valid ? `/api/export?${query}&format=csv` : undefined}
          aria-disabled={!valid}
          className={`btn-secondary ${valid ? "" : "pointer-events-none opacity-50"}`}
        >
          Download CSV
        </a>
        <button type="button" onClick={copyForClaude} disabled={!valid} className="btn-primary">
          Copy for Claude
        </button>
      </div>
      {status && <p className="mt-2 text-xs text-neutral-500" role="status">{status}</p>}
    </div>
  );
}
