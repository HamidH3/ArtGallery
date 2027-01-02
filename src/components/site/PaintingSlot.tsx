"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { framedAspect } from "@/lib/hang";
import { slotPictures } from "@/lib/slot";
import type { Artwork } from "@/lib/types";
import { Frame } from "./Frame";

/** How long each picture hangs before the next one fades in. */
const TURN_MS = 6000;
/** After a visitor picks a picture themselves, it stays a little longer. */
const CHOSEN_MS = 10_000;
const SWIPE_PX = 40;

interface PaintingSlotProps {
  art: Artwork;
  /** `sizes` attribute for responsive image selection. */
  sizes: string;
  /** Widest the framed picture may be, and the tallest it may stand (CSS lengths). */
  maxWidth: string;
  maxHeight: string;
  preload?: boolean;
  /** Position on the wall: neighbouring slots change at slightly different moments. */
  index?: number;
  /** Stop changing by itself (while the viewing room is open). */
  paused?: boolean;
  /** Makes the painting a button. Receives the picture on show, as a position in `slotPictures().all`. */
  onOpen?: (trigger: HTMLElement, picture: number) => void;
  /** Local files to show instead of stored ones, by picture id (dashboard preview). */
  overrides?: Record<string, string>;
  /** The caption, written between the painting and the controls. */
  children?: ReactNode;
}

/**
 * One place on the wall. With a single picture it is simply a framed painting. With more, they
 * take turns with a slow cross-fade, and visitors can move between them with the arrows, the
 * dots or a swipe. A "show when hovered" picture appears while the mouse is over the painting;
 * when the mouse leaves, the slot returns to where it was and carries on.
 *
 * Every picture is hung in the same spot at its own proportions and the slot keeps the height of
 * the tallest, so nothing is cropped and the page never jumps when the picture changes.
 */
export function PaintingSlot({ art, sizes, maxWidth, maxHeight, preload, index = 0, paused, onOpen, overrides, children }: PaintingSlotProps) {
  const { rotation, hover, all } = useMemo(() => slotPictures(art), [art]);
  const many = rotation.length > 1;

  const root = useRef<HTMLDivElement>(null);
  const [turn, setTurn] = useState(0);
  const [pace, setPace] = useState<"slow" | "quick">("slow");
  const [chosen, setChosen] = useState(false);
  const [overPainting, setOverPainting] = useState(false);
  const [overControls, setOverControls] = useState(false);
  const [inView, setInView] = useState(false);
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  // A picture may have been taken out of the slot since (dashboard preview).
  const current = Math.min(turn, rotation.length - 1);
  // The hover picture waits until it has arrived, so the frame never goes blank.
  const hovering = Boolean(hover && overPainting && loaded.has(hover.id));
  const shown = hovering ? all.length - 1 : current;

  useEffect(() => {
    const el = root.current;
    if (!many || !el) return;
    const io = new IntersectionObserver((entries) => setInView(entries[entries.length - 1]!.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [many]);

  // Take turns. Waits while the mouse is on the painting or its controls, and skips any picture
  // that hasn't loaded yet.
  const running = many && inView && !paused && !overPainting && !overControls;
  useEffect(() => {
    if (!running || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setTimeout(
      () => {
        for (let step = 1; step < rotation.length; step++) {
          const next = (current + step) % rotation.length;
          if (!loaded.has(rotation[next]!.id)) continue;
          setPace("slow");
          setChosen(false);
          setTurn(next);
          return;
        }
      },
      chosen ? CHOSEN_MS : TURN_MS + (index % 4) * 700,
    );
    return () => window.clearTimeout(t);
  }, [running, current, chosen, loaded, rotation, index]);

  function choose(i: number) {
    setPace("quick");
    setChosen(true);
    setTurn((i + rotation.length) % rotation.length);
  }

  const aspects = all.map(framedAspect);
  const fit = (fa: number) => `min(100%, ${maxWidth}, calc(${maxHeight} * ${fa.toFixed(4)}))`;
  const Stage = onOpen ? "button" : "div";

  return (
    <div ref={root} className="painting-slot">
      <Stage
        {...(onOpen
          ? { type: "button" as const, "aria-label": art.placeholder ? "Empty frame" : `View ${art.title} larger` }
          : {})}
        className={`slot-stage ${onOpen ? "work-button cursor-zoom-in" : ""}`}
        // The stage is as wide as its widest picture, so changing picture never moves the edge
        // out from under the mouse.
        style={{ maxWidth: fit(Math.max(...aspects)) }}
        data-pace={pace}
        data-many={many || undefined}
        onClick={(e: React.MouseEvent<HTMLElement>) => {
          if (swiped.current) swiped.current = false;
          else onOpen?.(e.currentTarget, shown);
        }}
        onPointerEnter={(e: React.PointerEvent) => {
          if (e.pointerType === "touch") return;
          if (hover) setPace("quick");
          setOverPainting(true);
        }}
        onPointerLeave={() => setOverPainting(false)}
        onPointerDown={(e: React.PointerEvent) => {
          swiped.current = false;
          swipe.current = many && e.pointerType === "touch" ? { x: e.clientX, y: e.clientY } : null;
        }}
        onPointerUp={(e: React.PointerEvent) => {
          const from = swipe.current;
          swipe.current = null;
          if (!from) return;
          const dx = e.clientX - from.x;
          if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(e.clientY - from.y) * 1.5) return;
          swiped.current = true;
          choose(current + (dx < 0 ? 1 : -1));
        }}
        onPointerCancel={() => (swipe.current = null)}
      >
        {all.map((picture, i) => (
          <span
            key={picture.id}
            className="slot-layer"
            data-shown={i === shown || undefined}
            // Same shape as the one arriving: stay put until covered, so the frame itself never flickers.
            data-same-shape={Math.abs(aspects[i]! / aspects[shown]! - 1) < 0.01 || undefined}
            aria-hidden={i !== shown || undefined}
            style={{ maxWidth: fit(aspects[i]!) } as CSSProperties}
          >
            <Frame
              art={picture}
              sizes={sizes}
              preload={preload && i === 0}
              srcOverride={overrides?.[picture.id]}
              onLoad={all.length > 1 ? () => setLoaded((was) => (was.has(picture.id) ? was : new Set(was).add(picture.id))) : undefined}
            />
          </span>
        ))}
      </Stage>

      {children}

      {many ? (
        <div
          className="slot-controls"
          role="group"
          aria-label={`Pictures of ${art.title}`}
          onPointerEnter={(e) => e.pointerType !== "touch" && setOverControls(true)}
          onPointerLeave={() => setOverControls(false)}
        >
          <button type="button" className="slot-arrow" onClick={() => choose(current - 1)} aria-label="Previous picture">
            <ChevronLeft size={18} strokeWidth={1.3} aria-hidden />
          </button>
          {rotation.map((picture, i) => (
            <button
              key={picture.id}
              type="button"
              className="slot-dot"
              onClick={() => choose(i)}
              aria-label={`Picture ${i + 1} of ${rotation.length}`}
              aria-current={i === current || undefined}
            />
          ))}
          <button type="button" className="slot-arrow" onClick={() => choose(current + 1)} aria-label="Next picture">
            <ChevronRight size={18} strokeWidth={1.3} aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
