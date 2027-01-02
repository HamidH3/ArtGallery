"use client";

import { ChevronLeft, Pin, Plus, Search, Trash2 } from "lucide-react";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Note, NOTE_TITLE_MAX, noteText, sortNotes } from "@/lib/notes";
import { NoteEditor, type NoteEditorHandle } from "./NoteEditor";
import { useNotes } from "./useNotes";

const UNDO_MS = 10_000;
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
const MOMENT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

const isNarrow = () => window.matchMedia("(max-width: 63.99rem)").matches;
const idInAddress = () => window.location.hash.slice(1) || null;

/**
 * The notebook: every note on the left, the open one on the right, each scrolling on its own. On
 * phones and small tablets the list and the note are separate screens, and Back returns to the list.
 */
export function Notebook({ initial }: { initial: Note[] }) {
  const { notes, save, reloads, edit, editBody, create, discardIfBlank, remove, restore, flush } = useNotes(initial);
  const [chosen, setChosen] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [deleted, setDeleted] = useState<Note | null>(null);
  const editor = useRef<NoteEditorHandle>(null);
  const titleField = useRef<HTMLTextAreaElement>(null);
  const focusTitle = useRef(false);
  const pushed = useRef(false);
  const listScroll = useRef(0);

  const sorted = useMemo(() => sortNotes(notes), [notes]);
  const search = useDeferredValue(query.trim().toLowerCase());
  const found = useMemo(
    () => (search ? sorted.filter((n) => `${n.title} ${noteText(n.body)}`.toLowerCase().includes(search)) : sorted),
    [sorted, search],
  );
  const picked = chosen ? notes.find((n) => n.id === chosen) : undefined;
  // On a wide screen there is always a note open; the CSS hides this one on narrow screens.
  const open = picked ?? sorted[0];

  // The open note is part of the address, so a refresh or the Back button returns to the right place.
  useEffect(() => {
    const follow = () => {
      if (!idInAddress()) pushed.current = false;
      setChosen(idInAddress());
    };
    follow();
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, []);

  // Phones: each screen starts where you'd expect.
  const showing = picked?.id;
  useLayoutEffect(() => {
    if (isNarrow()) window.scrollTo({ top: showing ? 0 : listScroll.current, behavior: "instant" });
    if (focusTitle.current) {
      focusTitle.current = false;
      titleField.current?.focus();
    }
  }, [showing]);

  function select(id: string | null) {
    if (open && open.id !== id) {
      void flush();
      discardIfBlank(open.id);
    }
    if (isNarrow() && id && !picked) {
      listScroll.current = window.scrollY;
      window.history.pushState(null, "", `#${id}`);
      pushed.current = true;
    } else if (!id && pushed.current) {
      return window.history.back();
    } else {
      window.history.replaceState(null, "", id ? `#${id}` : window.location.pathname);
    }
    setChosen(id);
  }

  function add() {
    setQuery("");
    // Already on a blank note: use that one.
    if (open && !open.title && !open.body && open.id === picked?.id) return titleField.current?.focus();
    focusTitle.current = true;
    select(create());
  }

  function bin(note: Note) {
    const next = sorted[sorted.findIndex((n) => n.id === note.id) + 1] ?? sorted[sorted.length - 2];
    const removed = remove(note.id);
    setDeleted(removed && (removed.title || removed.body) ? removed : null);
    select(isNarrow() ? null : (next?.id ?? null));
  }

  useEffect(() => {
    if (!deleted) return;
    const t = window.setTimeout(() => setDeleted(null), UNDO_MS);
    return () => window.clearTimeout(t);
  }, [deleted]);

  return (
    <div className="notebook" data-open={picked ? "" : undefined}>
      <section className="notebook-list" aria-label="All notes">
        <div className="notebook-list-head">
          <div className="flex items-center justify-between gap-4">
            <h1 className="font-display text-[2rem] leading-none font-light text-ink">Notes</h1>
            <button type="button" className="admin-button admin-button-primary notebook-new" onClick={add}>
              <Plus size={17} strokeWidth={1.6} aria-hidden /> New note
            </button>
          </div>
          {notes.length ? (
            <label className="notebook-search">
              <Search size={16} strokeWidth={1.6} aria-hidden />
              <input type="search" className="admin-input" placeholder="Search notes" aria-label="Search notes" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          ) : null}
        </div>
        <ul className="notebook-items">
          {found.map((n) => {
            const text = noteText(n.body);
            return (
              <li key={n.id}>
                <button type="button" className="notebook-item" aria-current={n.id === open?.id ? "true" : undefined} onClick={() => select(n.id)}>
                  <span className="notebook-item-title">
                    <span className="truncate">{n.title || "Untitled"}</span>
                    {n.pinned ? <Pin size={13} strokeWidth={1.8} aria-label="Pinned" /> : null}
                  </span>
                  <span className="notebook-item-text">
                    <time dateTime={n.updated_at}>{DAY.format(new Date(n.updated_at))}</time>
                    <span className="truncate">{text.slice(0, 120) || "Nothing written yet"}</span>
                  </span>
                </button>
              </li>
            );
          })}
          {!found.length ? <li className="notebook-none">{notes.length ? `No notes mention “${query.trim()}”.` : "Your notes will be listed here."}</li> : null}
        </ul>
        {deleted ? (
          <div className="notebook-undo" role="status">
            <span className="truncate">Deleted “{deleted.title || "Untitled"}”</span>
            <button
              type="button"
              onClick={() => {
                restore(deleted);
                setDeleted(null);
                if (!isNarrow()) select(deleted.id);
              }}
            >
              Undo
            </button>
          </div>
        ) : null}
      </section>

      <section className="notebook-page" aria-label="Open note">
        {open ? (
          <>
            <div className="notebook-bar">
              <button type="button" className="notebook-back" onClick={() => select(null)}>
                <ChevronLeft size={18} strokeWidth={1.6} aria-hidden /> Notes
              </button>
              <p className="notebook-status" data-error={save.step === "error" || undefined} role="status">
                {save.step === "error" ? (
                  <>
                    {save.message}{" "}
                    {save.signedOut ? (
                      <a href="/admin/login" target="_blank" rel="noreferrer" className="admin-link">
                        Sign in
                      </a>
                    ) : null}
                  </>
                ) : save.step === "saving" ? (
                  "Saving…"
                ) : open.revision || open.title || open.body ? (
                  <>
                    Saved<span className="hidden sm:inline">, {MOMENT.format(new Date(open.updated_at))}</span>
                  </>
                ) : (
                  "New note"
                )}
              </p>
              <button type="button" className="note-tool" aria-pressed={open.pinned} title={open.pinned ? "Unpin" : "Pin to the top"} aria-label="Pin to the top" onClick={() => edit(open.id, { pinned: !open.pinned })}>
                <Pin size={17} strokeWidth={1.6} aria-hidden />
              </button>
              <button type="button" className="note-tool" title="Delete note" aria-label="Delete note" onClick={() => bin(open)}>
                <Trash2 size={17} strokeWidth={1.6} aria-hidden />
              </button>
            </div>
            <NoteEditor
              key={`${open.id}:${reloads[open.id] ?? 0}`}
              ref={editor}
              body={open.body}
              onChange={(body) => editBody(open.id, body)}
              title={
                <textarea
                  ref={titleField}
                  className="note-title"
                  rows={1}
                  placeholder="Title"
                  aria-label="Title"
                  maxLength={NOTE_TITLE_MAX}
                  value={open.title}
                  onChange={(e) => edit(open.id, { title: e.target.value.replace(/\s*\n\s*/g, " ") })}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    editor.current?.focusStart();
                  }}
                />
              }
            />
          </>
        ) : (
          <div className="notebook-empty">
            <p className="font-display text-[1.8rem] font-light text-ink">A blank notebook</p>
            <p className="mt-2 max-w-[26rem] text-umber">Keep shopping lists, ideas and anything else about your art here. Only you can see it.</p>
            <button type="button" className="admin-button admin-button-primary mt-6" onClick={add}>
              Write the first note
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
