"use client";

import { Mail, Search } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { updateCommission } from "@/app/admin/actions";
import { COMMISSION_STATUSES } from "@/content/commissions";
import type { Commission } from "@/lib/types";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Every commission request, searchable by reference number, name or email. */
export function CommissionList({ commissions }: { commissions: Commission[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string>("open");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return commissions.filter((c) => {
      if (filter === "open" && (c.status === "done" || c.status === "declined")) return false;
      if (filter !== "open" && filter !== "all" && c.status !== filter) return false;
      if (!q) return true;
      return [c.ref, c.name, c.email, c.message].some((v) => v.toLowerCase().includes(q));
    });
  }, [commissions, query, filter]);

  if (!commissions.length) {
    return (
      <p className="font-display text-[1.35rem] italic text-umber">
        No commission requests yet. They&rsquo;ll appear here as soon as someone sends one from the Purchase page.
      </p>
    );
  }

  const count = (status: string) => commissions.filter((c) => c.status === status).length;

  return (
    <div>
      <div className="mb-7 flex flex-wrap items-center gap-4">
        <label className="relative min-w-[16rem] flex-1">
          <span className="sr-only">Search by reference, name or email</span>
          <Search size={16} strokeWidth={1.6} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-umber" aria-hidden />
          <input className="admin-input pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by reference (HH-…), name or email" />
        </label>
        <label className="flex items-center gap-2 text-[0.98rem] text-umber">
          Show
          <select className="admin-input w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="open">Open requests</option>
            <option value="all">All ({commissions.length})</option>
            {COMMISSION_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label} ({count(s.value)})
              </option>
            ))}
          </select>
        </label>
      </div>

      {shown.length ? (
        <ul className="grid gap-6">
          {shown.map((c) => (
            <CommissionCard key={c.id} commission={c} />
          ))}
        </ul>
      ) : (
        <p className="text-[1.02rem] text-umber">No requests match.</p>
      )}
    </div>
  );
}

function CommissionCard({ commission: c }: { commission: Commission }) {
  const [status, setStatus] = useState(c.status);
  const [notes, setNotes] = useState(c.notes ?? "");
  const [savedNotes, setSavedNotes] = useState(c.notes ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(change: { status?: string; notes?: string }, done: string) {
    setMessage(null);
    startTransition(async () => {
      const res = await updateCommission(c.id, change);
      setMessage(res.ok ? done : res.error);
      if (res.ok && change.notes !== undefined) setSavedNotes(change.notes);
    });
  }

  const reply = `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(`Your commission request ${c.ref}`)}`;

  return (
    <li className="commission-card" data-status={status}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-display text-[1.6rem] leading-none tracking-[0.05em] text-ink">{c.ref}</p>
          <p className="mt-2 text-[0.95rem] text-umber">{dateFormat.format(new Date(c.created_at))}</p>
        </div>
        <label className="flex items-center gap-2 text-[0.95rem] text-umber">
          Status
          <select
            className="admin-input w-auto"
            value={status}
            disabled={pending}
            onChange={(e) => {
              const next = e.target.value as Commission["status"];
              setStatus(next);
              save({ status: next }, "Status saved.");
            }}
          >
            {COMMISSION_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="mt-5 text-[1.08rem] text-ink">
        {c.name}{" "}
        <a href={reply} className="ml-1 inline-flex items-center gap-1.5 text-[0.98rem] text-umber underline decoration-gold/50 underline-offset-4 hover:text-ink">
          <Mail size={14} strokeWidth={1.6} aria-hidden />
          {c.email}
        </a>
      </p>
      <p className="mt-3 text-[1.02rem] leading-relaxed whitespace-pre-wrap text-ink/90">{c.message}</p>

      {c.photo_urls?.length ? (
        <div className="mt-5 flex flex-wrap gap-3">
          {c.photo_urls.map((url, i) => (
            <a key={url} href={url} target="_blank" rel="noreferrer" className="commission-photo" aria-label={`Open photo ${i + 1} full size`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" loading="lazy" />
            </a>
          ))}
        </div>
      ) : c.photo_paths.length ? (
        <p className="mt-4 text-[0.95rem] text-umber">{c.photo_paths.length} photo(s): see the email.</p>
      ) : null}

      <div className="mt-5">
        <label className="admin-label" htmlFor={`notes-${c.id}`}>
          Your notes <span className="font-normal text-umber">(only you see these)</span>
        </label>
        <textarea
          id={`notes-${c.id}`}
          className="admin-input mt-2 min-h-[4.5rem]"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Price quoted, size agreed, deadline…"
        />
        <div className="mt-2 flex flex-wrap items-center gap-4">
          {notes !== savedNotes ? (
            <button type="button" className="admin-button admin-button-secondary" disabled={pending} onClick={() => save({ notes }, "Notes saved.")}>
              {pending ? "Saving…" : "Save notes"}
            </button>
          ) : null}
          {message ? <span className="text-[0.95rem] text-umber">{message}</span> : null}
          {!c.email_sent ? <span className="text-[0.92rem] text-umber">This one wasn&rsquo;t emailed to you (email wasn&rsquo;t set up when it arrived).</span> : null}
        </div>
      </div>
    </li>
  );
}
