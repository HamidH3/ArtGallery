"use client";

import { useSyncExternalStore } from "react";
import { MAX_QUANTITY, sizeById, type PrintSize } from "@/content/prints";
import { tidyBasket, type BasketLine } from "./rules";

/**
 * The basket lives in the visitor's browser (localStorage), so it survives a refresh and is
 * shared between tabs. It only remembers what they picked; prices are always worked out again
 * on the server at checkout.
 */
export interface BasketItem extends BasketLine {
  /** For showing the basket only. */
  title: string;
  image: string | null;
}

const KEY = "hh-basket-v1";
const EMPTY: BasketItem[] = [];
let cache: BasketItem[] | null = null;
const listeners = new Set<() => void>();

function read(): BasketItem[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as unknown;
    const lines = tidyBasket(raw);
    const extra = new Map(
      (Array.isArray(raw) ? raw : []).map((r: Partial<BasketItem>) => [`${r?.slug}|${r?.sizeId}`, r]),
    );
    cache = lines.map((l) => {
      const e = extra.get(`${l.slug}|${l.sizeId}`) ?? {};
      return { ...l, title: typeof e.title === "string" ? e.title.slice(0, 200) : l.slug, image: typeof e.image === "string" ? e.image : null };
    });
  } catch {
    cache = [];
  }
  return cache;
}

function write(items: BasketItem[]) {
  cache = items;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Private browsing or storage full: the basket still works until the page is closed.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The basket, kept in step across components and tabs. Empty on the server and on first paint. */
export function useBasket() {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function basketCount(items: BasketItem[]) {
  return items.reduce((n, i) => n + i.quantity, 0);
}

const clamp = (q: number) => Math.max(1, Math.min(MAX_QUANTITY, Math.floor(q)));

export function addToBasket(item: Omit<BasketItem, "quantity">, quantity: number) {
  const items = [...read()];
  const i = items.findIndex((x) => x.slug === item.slug && x.sizeId === item.sizeId);
  if (i >= 0) items[i] = { ...items[i]!, title: item.title, image: item.image, quantity: clamp(items[i]!.quantity + quantity) };
  else items.push({ ...item, quantity: clamp(quantity) });
  write(items);
}

export function setQuantity(slug: string, sizeId: string, quantity: number) {
  write(read().map((x) => (x.slug === slug && x.sizeId === sizeId ? { ...x, quantity: clamp(quantity) } : x)));
}

/** Changing size joins the line onto one already in that size, if there is one. */
export function setSize(slug: string, fromSize: string, toSize: PrintSize["id"]) {
  if (!sizeById(toSize) || fromSize === toSize) return;
  const items = read();
  const moving = items.find((x) => x.slug === slug && x.sizeId === fromSize);
  if (!moving) return;
  const rest = items.filter((x) => x !== moving);
  const target = rest.find((x) => x.slug === slug && x.sizeId === toSize);
  if (target) write(rest.map((x) => (x === target ? { ...x, quantity: clamp(x.quantity + moving.quantity) } : x)));
  else write(items.map((x) => (x === moving ? { ...x, sizeId: toSize } : x)));
}

export function removeFromBasket(slug: string, sizeId: string) {
  write(read().filter((x) => !(x.slug === slug && x.sizeId === sizeId)));
}

export function removeSlugs(slugs: string[]) {
  write(read().filter((x) => !slugs.includes(x.slug)));
}

export function clearBasket() {
  write([]);
}
