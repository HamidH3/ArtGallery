"use client";

import type { JSONContent } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Note, NOTE_COLUMNS, sameContent } from "@/lib/notes";
import { getBrowserClient } from "@/lib/supabase/client";

/** Saves this long after the last keystroke. */
const SAVE_MS = 700;
const RETRY_MS = 5000;
/** Look for edits made on another device at most this often. */
const REFRESH_MS = 20_000;
const DRAFTS_KEY = "hh-notes-unsaved-v1";

export type SaveState = { step: "saved" | "saving" } | { step: "error"; message: string; signedOut?: boolean };

/** What changed since the last save. The body is only turned into JSON when it's time to save it. */
interface Change {
  title?: string;
  pinned?: boolean;
  body?: () => JSONContent | null;
}

type Draft = Pick<Note, "id" | "title" | "body" | "revision">;

/**
 * The notebook. Every edit shows at once and is saved in the background, straight from the browser
 * to the database, one save at a time. Nothing typed is thrown away: failed saves are retried,
 * unsaved text is kept on this device if the page is closed, and if the same note was edited on
 * another device both versions are kept.
 */
export function useNotes(initial: Note[]) {
  const [notes, setNotes] = useState(initial);
  const [save, setSave] = useState<SaveState>({ step: "saved" });
  /** Goes up when a note's text was replaced from outside the editor, so the editor reloads it. */
  const [reloads, setReloads] = useState<Record<string, number>>({});

  // The current notes, readable from timers and saves without waiting for a render.
  const current = useRef(new Map(initial.map((n) => [n.id, n])));
  const pending = useRef(new Map<string, Change>());
  const inFlight = useRef<string | null>(null);
  /** Revisions this page has sent: lets us recognise our own save when its reply was lost. */
  const sent = useRef(new Set<string>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<number | undefined>(undefined);
  const lastRefresh = useRef(0);

  const put = useCallback((note: Note) => {
    current.current.set(note.id, note);
    setNotes([...current.current.values()]);
  }, []);

  const drop = useCallback((id: string) => {
    current.current.delete(id);
    pending.current.delete(id);
    setNotes([...current.current.values()]);
  }, []);

  /** Run one database job after another, so saves can never overtake each other. */
  const enqueue = useCallback((job: () => Promise<void>) => {
    queue.current = queue.current.then(job, job);
    return queue.current;
  }, []);

  const saveOne = useCallback(
    async (id: string): Promise<void> => {
      const table = getBrowserClient().from("notes");
      for (let attempt = 0; attempt < 3; attempt++) {
        const note = current.current.get(id);
        if (!note) return;
        const revision = crypto.randomUUID();
        sent.current.add(revision);
        const values = { title: note.title, body: note.body, pinned: note.pinned, revision, updated_at: note.updated_at };

        if (note.revision) {
          const { data, error } = await table.update(values).eq("id", id).eq("revision", note.revision).select("id");
          if (error) throw new Error(error.message);
          if (data?.length) return adopt(id, revision);
        } else {
          const { error } = await table.insert({ id, created_at: note.created_at, ...values });
          if (!error) return adopt(id, revision);
          if (error.code !== "23505") throw new Error(error.message);
        }

        // The stored note isn't the one we started from. Find out why.
        const { data: stored, error } = await table.select(NOTE_COLUMNS).eq("id", id).maybeSingle<Note>();
        if (error) throw new Error(error.message);
        if (!stored) {
          const { data } = await getBrowserClient().auth.getSession();
          if (!data.session) throw new SignedOut();
          // Deleted on another device while being edited here: keep it.
          adopt(id, null);
        } else if (sent.current.has(stored.revision!)) {
          // An earlier save did arrive, only its reply got lost.
          adopt(id, stored.revision);
        } else {
          // Edited on another device. Show that version, and keep ours beside it.
          const latest = current.current.get(id) ?? note;
          const waiting = pending.current.get(id);
          const copy: Note = {
            ...latest,
            body: waiting?.body ? waiting.body() : latest.body,
            id: crypto.randomUUID(),
            title: `${latest.title || "Untitled"} (from this device)`.slice(0, 200),
            revision: null,
          };
          pending.current.delete(id);
          put(stored);
          put(copy);
          pending.current.set(copy.id, {});
          setReloads((r) => ({ ...r, [id]: (r[id] ?? 0) + 1 }));
          return;
        }
      }
      throw new Error("The note kept changing while it was being saved.");

      function adopt(noteId: string, revision: string | null) {
        const n = current.current.get(noteId);
        // Not shown anywhere, so no need to redraw.
        if (n) current.current.set(noteId, { ...n, revision });
      }
    },
    [put],
  );

  const flush = useCallback((): Promise<void> => {
    window.clearTimeout(timer.current);
    // Take the text now: the editor it came from may be about to close.
    let changed = false;
    for (const [id, change] of pending.current) {
      const note = current.current.get(id);
      if (!note || !change.body) continue;
      current.current.set(id, { ...note, body: change.body() });
      delete change.body;
      changed = true;
    }
    if (changed) setNotes([...current.current.values()]);
    if (!pending.current.size) return queue.current;

    return enqueue(async () => {
      while (pending.current.size) {
        const [id, change] = pending.current.entries().next().value!;
        // Typed since: leave the newest text to its own save.
        if (change.body) {
          const note = current.current.get(id);
          if (note) current.current.set(id, { ...note, body: change.body() });
        }
        pending.current.delete(id);
        inFlight.current = id;
        setSave({ step: "saving" });
        try {
          await saveOne(id);
        } catch (e) {
          if (current.current.has(id)) pending.current.set(id, pending.current.get(id) ?? {});
          setSave(describe(e));
          timer.current = window.setTimeout(() => void flush(), RETRY_MS);
          return;
        } finally {
          inFlight.current = null;
        }
      }
      clearDrafts();
      setSave({ step: "saved" });
    });
  }, [enqueue, saveOne]);

  const schedule = useCallback(
    (id: string, change: Change) => {
      pending.current.set(id, { ...pending.current.get(id), ...change });
      setSave((s) => (s.step === "saved" ? { step: "saving" } : s));
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), SAVE_MS);
    },
    [flush],
  );

  const edit = useCallback(
    (id: string, change: { title?: string; pinned?: boolean }) => {
      const note = current.current.get(id);
      if (!note) return;
      // Pinning isn't an edit, so it keeps the note's date.
      put({ ...note, ...change, updated_at: change.title === undefined ? note.updated_at : new Date().toISOString() });
      schedule(id, change);
    },
    [put, schedule],
  );

  /** Called on every keystroke, so it does next to nothing. */
  const editBody = useCallback(
    (id: string, body: () => JSONContent | null) => {
      const note = current.current.get(id);
      if (!note) return;
      current.current.set(id, { ...note, updated_at: new Date().toISOString() });
      schedule(id, { body });
    },
    [schedule],
  );

  /** A blank note, on this device only until something is written in it. */
  const create = useCallback(() => {
    const now = new Date().toISOString();
    const note: Note = { id: crypto.randomUUID(), title: "", body: null, pinned: false, revision: null, created_at: now, updated_at: now };
    put(note);
    return note.id;
  }, [put]);

  const discardIfBlank = useCallback(
    (id: string) => {
      const n = current.current.get(id);
      if (n && !n.revision && !n.title && !n.body && !pending.current.has(id) && inFlight.current !== id) drop(id);
    },
    [drop],
  );

  const remove = useCallback(
    (id: string): Note | null => {
      void flush();
      const note = current.current.get(id) ?? null;
      drop(id);
      void enqueue(async () => {
        const { error } = await getBrowserClient().from("notes").delete().eq("id", id);
        if (!error || !note || current.current.has(id)) return;
        put(note);
        setSave({ step: "error", message: "That note couldn't be deleted, so it's been put back." });
      });
      return note;
    },
    [drop, enqueue, flush, put],
  );

  const restore = useCallback(
    (note: Note) => {
      put({ ...note, revision: null });
      pending.current.set(note.id, {});
      void flush();
    },
    [flush, put],
  );

  /** Pick up edits made on another device, without touching anything being edited here. */
  const refresh = useCallback(async () => {
    if (Date.now() - lastRefresh.current < REFRESH_MS) return;
    lastRefresh.current = Date.now();
    const table = getBrowserClient().from("notes");
    const before = new Map([...current.current].map(([id, n]) => [id, n.revision]));
    const { data: heads, error } = await table.select("id, revision").limit(2000);
    // Nothing at all usually means the sign-in has lapsed, not that every note was deleted.
    if (error || !heads?.length) return;
    const stored = new Map(heads.map((h) => [h.id as string, h.revision as string]));
    const changed = heads.filter((h) => before.get(h.id) !== h.revision).map((h) => h.id as string);
    const { data: fresh } = changed.length ? await table.select(NOTE_COLUMNS).in("id", changed.slice(0, 100)).returns<Note[]>() : { data: [] as Note[] };

    const quiet = (id: string) => !pending.current.has(id) && inFlight.current !== id && current.current.get(id)?.revision === before.get(id);
    const reloaded: string[] = [];
    for (const n of fresh ?? []) {
      if (!quiet(n.id) || sent.current.has(n.revision!)) continue;
      if (current.current.has(n.id)) reloaded.push(n.id);
      else if (before.has(n.id)) continue; // deleted here meanwhile
      current.current.set(n.id, n);
    }
    for (const [id, revision] of before) if (revision && !stored.has(id) && quiet(id)) current.current.delete(id);
    setNotes([...current.current.values()]);
    if (reloaded.length) setReloads((r) => ({ ...r, ...Object.fromEntries(reloaded.map((id) => [id, (r[id] ?? 0) + 1])) }));
  }, []);

  useEffect(() => {
    // Text left unsaved when this device last closed the page.
    for (const d of readDrafts()) {
      const note = current.current.get(d.id);
      if (note && note.title === d.title && sameContent(note.body, d.body)) continue;
      const base = { title: d.title, body: d.body, updated_at: new Date().toISOString() };
      if (note && note.revision === d.revision) {
        put({ ...note, ...base });
        pending.current.set(d.id, {});
        setReloads((r) => ({ ...r, [d.id]: (r[d.id] ?? 0) + 1 }));
      } else {
        const id = note ? crypto.randomUUID() : d.id;
        put({ id, pinned: false, revision: null, created_at: base.updated_at, ...base, title: note ? `${d.title || "Untitled"} (recovered)`.slice(0, 200) : d.title });
        pending.current.set(id, {});
      }
    }
    if (pending.current.size) void flush();
    else clearDrafts();

    const leaving = () => {
      if (!pending.current.size && !inFlight.current) return;
      void flush();
      const ids = new Set([...pending.current.keys(), ...(inFlight.current ? [inFlight.current] : [])]);
      writeDrafts([...ids].flatMap((id) => current.current.get(id) ?? []).map(({ id, title, body, revision }) => ({ id, title, body, revision })));
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") leaving();
      else if (pending.current.size) void flush();
      else void refresh();
    };
    const onOnline = () => void flush();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", leaving);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", leaving);
      window.removeEventListener("online", onOnline);
      // Leaving for another part of the dashboard.
      leaving();
    };
  }, [flush, put, refresh]);

  return { notes, save, reloads, edit, editBody, create, discardIfBlank, remove, restore, flush };
}

class SignedOut extends Error {}

function describe(e: unknown): SaveState {
  if (e instanceof SignedOut) return { step: "error", signedOut: true, message: "You've been signed out. Your text is safe on this device." };
  const message = e instanceof Error ? e.message : String(e);
  if (/notes_body_check/.test(message)) return { step: "error", message: "This note is too long to save. Move some of it into a new note." };
  if (/row-level security|JWT|permission denied/i.test(message)) return { step: "error", signedOut: true, message: "You've been signed out. Your text is safe on this device." };
  return { step: "error", message: navigator.onLine ? "Not saved yet. Trying again…" : "You're offline. It will save when you're back." };
}

function readDrafts(): Draft[] {
  try {
    const list = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((d) => typeof d?.id === "string" && typeof d.title === "string") : [];
  } catch {
    return [];
  }
}

function writeDrafts(drafts: Draft[]) {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    /* storage full or blocked: the save itself is still on its way */
  }
}

function clearDrafts() {
  try {
    localStorage.removeItem(DRAFTS_KEY);
  } catch {
    /* nothing to clear */
  }
}
