import type { JSONContent } from "@tiptap/react";

export interface Note {
  id: string;
  title: string;
  /** The editor's document, or null for an empty note. */
  body: JSONContent | null;
  pinned: boolean;
  /** Changes with every save. Null until the note is first saved. */
  revision: string | null;
  created_at: string;
  updated_at: string;
}

export const NOTE_COLUMNS = "id, title, body, pinned, revision, created_at, updated_at";
export const NOTE_TITLE_MAX = 200;

const texts = new WeakMap<JSONContent, string>();

/** A note's words on one line, for searching and the list. Worked out once for each version of a note. */
export function noteText(body: JSONContent | null): string {
  if (!body) return "";
  const known = texts.get(body);
  if (known !== undefined) return known;
  const parts: string[] = [];
  const walk = (node: JSONContent) => {
    if (node.text) parts.push(node.text);
    node.content?.forEach(walk);
    if (node.type !== "text") parts.push(" ");
  };
  walk(body);
  const text = parts.join("").replace(/\s+/g, " ").trim();
  texts.set(body, text);
  return text;
}

/** Pinned notes first, then the most recently edited. */
export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.updated_at) - Date.parse(a.updated_at));
}

/** The same content, whatever order the database returned its keys in. */
export function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && sameContent(x[k], y[k]));
}
