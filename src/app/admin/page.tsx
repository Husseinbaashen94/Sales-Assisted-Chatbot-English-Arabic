"use client";

import { useEffect, useState } from "react";
import type { Lead } from "@/lib/leads";

const TOKEN_KEY = "sales-admin-token";

export default function AdminLeads() {
  const [token, setToken] = useState("");
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(t: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/leads", { headers: { Authorization: `Bearer ${t}` }, cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setLeads(data.leads);
      try {
        sessionStorage.setItem(TOKEN_KEY, t);
      } catch {}
    } catch (e) {
      setLeads(null);
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let saved = "";
    try {
      saved = sessionStorage.getItem(TOKEN_KEY) ?? "";
    } catch {}
    if (saved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore token from browser storage once
      setToken(saved);
      load(saved);
    }
  }, []);

  return (
    <main dir="ltr" lang="en" className="mx-auto max-w-6xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold">Leads</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">Customers who left contact details or asked for a sales rep.</p>

      <form
        className="mt-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          load(token);
        }}
      >
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Admin token"
          className="w-72 max-w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2"
        />
        <button className="rounded-lg bg-[var(--ink)] px-4 py-2 font-medium text-[var(--on-ink)] disabled:opacity-40" disabled={!token || loading}>
          {leads ? "Refresh" : "Open"}
        </button>
      </form>
      {error && <p className="mt-3 text-sm text-[var(--bad)]">{error}</p>}

      {leads && (
        <div className="mt-6 overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]">
          <table className="w-full text-sm">
            <thead className="bg-[var(--sunken)] text-start">
              <tr>
                {["Updated", "Status", "Name", "Contact", "City", "Interested in", "Budget", "Notes"].map((h) => (
                  <th key={h} className="px-3 py-2 text-start font-semibold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {leads.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-[var(--muted)]">
                    No leads yet.
                  </td>
                </tr>
              )}
              {leads.map((l) => (
                <tr key={l.id} className="border-t border-[var(--line)] align-top">
                  <td className="px-3 py-2 whitespace-nowrap">{new Date(l.updatedAt).toLocaleString()}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        l.status === "handoff" ? "bg-[var(--noor-soft)] text-[var(--noor-text)]" : "bg-[var(--ok-soft)] text-[var(--ok)]"
                      }`}
                    >
                      {l.status === "handoff" ? "Wants a rep" : "New lead"}
                    </span>
                  </td>
                  <td className="px-3 py-2" dir="auto">{l.name}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {l.phone && <div>{l.phone}{l.preferredContact ? ` (${l.preferredContact})` : ""}</div>}
                    {l.email && <div>{l.email}</div>}
                  </td>
                  <td className="px-3 py-2" dir="auto">{l.city}</td>
                  <td className="px-3 py-2" dir="auto">{l.interestedIn.join(", ")}</td>
                  <td className="px-3 py-2" dir="auto">{l.budget}</td>
                  <td className="max-w-xs px-3 py-2" dir="auto">{l.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
