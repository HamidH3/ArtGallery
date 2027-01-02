"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { framedAspect } from "@/lib/hang";
import { closeUpImageUrl, displaySize, publicImageUrl } from "@/lib/images";
import { slotPictures } from "@/lib/slot";
import type { Artwork } from "@/lib/types";
import { Frame } from "./Frame";

interface ViewingRoomProps {
  works: Artwork[];
  index: number;
  /** Which of the painting's pictures to open on. */
  initialPicture?: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

const CLOSE_MS = 450;

/**
 * One painting at a time, large, on a dark wall, with nothing else to read.
 * A painting with several pictures has a small row of them underneath (or press ↑ ↓).
 * Click the painting to look closer (then drag to move around it). Escape closes, ← → move.
 */
export function ViewingRoom({ works, index, initialPicture = 0, onIndexChange, onClose }: ViewingRoomProps) {
  const work = works[index]!;
  const pictures = useMemo(() => slotPictures(work).all, [work]);
  // Kept with its painting, so moving to another painting starts at its main picture.
  const [selected, setSelected] = useState({ index, picture: initialPicture });
  const picture = selected.index === index && selected.picture < pictures.length ? selected.picture : 0;
  const art = pictures[picture]!;
  const [open, setOpen] = useState(false);
  const [closer, setCloser] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closingRef = useRef(false);

  useLayoutEffect(() => {
    const { body, documentElement } = document;
    const gap = window.innerWidth - documentElement.clientWidth;
    const prev = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
    body.style.overflow = "hidden";
    if (gap > 0) body.style.paddingRight = `${gap}px`;
    documentElement.style.setProperty("--scrollbar-gap", `${gap}px`);
    const raf = requestAnimationFrame(() => setOpen(true));
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      cancelAnimationFrame(raf);
      body.style.overflow = prev.overflow;
      body.style.paddingRight = prev.paddingRight;
      documentElement.style.removeProperty("--scrollbar-gap");
    };
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setOpen(false);
    window.setTimeout(onClose, CLOSE_MS);
  }, [onClose]);

  const go = useCallback(
    (delta: number) => {
      if (works.length < 2) return;
      setCloser(false);
      onIndexChange((index + delta + works.length) % works.length);
    },
    [index, onIndexChange, works.length],
  );

  const show = useCallback(
    (next: number) => {
      if (pictures.length < 2) return;
      setCloser(false);
      setSelected({ index, picture: (next + pictures.length) % pictures.length });
    },
    [index, pictures.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (closer) setCloser(false);
        else requestClose();
      } else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (!closer && pictures.length > 1 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        show(picture + (e.key === "ArrowDown" ? 1 : -1));
      }
      else if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex]:not([tabindex="-1"])');
        if (!focusables.length) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, show, picture, pictures.length, requestClose, closer]);

  // Warm the neighbours so moving between paintings feels immediate.
  useEffect(() => {
    for (const d of [1, -1]) {
      const n = works[(index + d + works.length) % works.length];
      if (n && !n.placeholder && n.image_path) {
        const img = new window.Image();
        img.src = closeUpImageUrl(n);
      }
    }
  }, [index, works]);

  const fa = framedAspect(art);
  const many = works.length > 1;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={art.placeholder ? "Empty frame" : art.title}
      data-open={open || undefined}
      className="viewing-room fixed inset-0 z-[60]"
    >
      <div className="viewing-room-backdrop" aria-hidden onClick={requestClose} />

      <div className="viewing-stage pointer-events-none relative flex h-full items-center justify-center px-4 py-16 sm:px-24 sm:py-14">
        <div aria-hidden className="viewing-light" />
        <div
          key={art.id}
          className="viewing-picture pointer-events-auto relative"
          style={{ width: `min(100%, calc((100svh - 8rem) * ${fa.toFixed(4)}))` }}
        >
          <button
            type="button"
            className="block w-full cursor-zoom-in"
            onClick={() => !art.placeholder && setCloser(true)}
            aria-label="Look closer"
            disabled={art.placeholder}
          >
            <Frame art={art} imageUrl={closeUpImageUrl(art)} sizes="(min-width: 640px) 80vw, 96vw" preload />
          </button>
        </div>
        {closer && !art.placeholder ? <CloserView art={art} onExit={() => setCloser(false)} /> : null}
      </div>

      {many && !closer ? (
        <>
          <button type="button" onClick={() => go(-1)} className="viewing-arrow left-2 sm:left-6" aria-label="Previous painting">
            <ChevronLeft size={30} strokeWidth={1} />
          </button>
          <button type="button" onClick={() => go(1)} className="viewing-arrow right-2 sm:right-6" aria-label="Next painting">
            <ChevronRight size={30} strokeWidth={1} />
          </button>
        </>
      ) : null}

      {pictures.length > 1 && !closer ? (
        <div className="viewing-strip" role="group" aria-label={`Pictures of ${work.title}`}>
          {pictures.map((p, i) => (
            <button key={p.id} type="button" onClick={() => show(i)} aria-label={`Picture ${i + 1} of ${pictures.length}`} aria-current={i === picture || undefined}>
              <Image src={publicImageUrl(p.thumbnail_path || p.image_path)} alt="" fill sizes="96px" className="protected-picture object-cover" draggable={false} />
            </button>
          ))}
        </div>
      ) : null}

      <button ref={closeRef} type="button" onClick={closer ? () => setCloser(false) : requestClose} className="viewing-close" aria-label={closer ? "Step back" : "Close"}>
        <X size={20} strokeWidth={1.2} />
      </button>
    </div>
  );
}

/**
 * Most pixels a close-up may ask the screen to draw. Phones paint about 3 device pixels per CSS
 * pixel in each direction, so an unbounded close-up of a large painting used to need ~300 MB and
 * made mobile browsers crash and reload. 12 million pixels (~48 MB) still shows the full detail
 * of the stored image on a phone.
 */
const CLOSE_UP_PIXEL_BUDGET = 12_000_000;

/** Width (in CSS pixels) of the close-up: big enough to look closer, small enough to stay in memory. */
function closeUpWidth(natural: { width: number; height: number }) {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const ratio = natural.height / natural.width;
  const vmax = Math.max(window.innerWidth, window.innerHeight);
  const wanted = Math.max(natural.width / dpr, vmax * 1.4);
  const ceiling = Math.sqrt(CLOSE_UP_PIXEL_BUDGET / (dpr * dpr * ratio));
  return Math.round(Math.min(wanted, ceiling));
}

/** Full-resolution inspection: drag (or scroll) to move around the painting, click to step back. */
function CloserView({ art, onExit }: { art: Artwork; onExit: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const natural = displaySize(art);
  // Only ever rendered after a click, so the window is there to measure.
  const [width] = useState(() => closeUpWidth(natural));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
    el.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={ref}
      tabIndex={-1}
      aria-label="Close-up. Drag to move around the painting; tap or click to step back."
      className="closer-view pointer-events-auto absolute inset-0 z-10 cursor-grab overflow-auto active:cursor-grabbing"
      onPointerDown={(e) => {
        if (!ref.current) return;
        drag.current = { x: e.clientX, y: e.clientY, left: ref.current.scrollLeft, top: ref.current.scrollTop, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || !ref.current) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
        // Fingers scroll the close-up natively; only a mouse needs moving by hand.
        if (e.pointerType === "mouse") {
          ref.current.scrollLeft = d.left - dx;
          ref.current.scrollTop = d.top - dy;
        }
      }}
      onPointerUp={() => {
        dragged.current = drag.current?.moved ?? false;
        drag.current = null;
      }}
      onPointerCancel={() => (drag.current = null)}
      // Step back on the click itself (not on pointer-up), or the same tap reopens the close-up.
      onClick={() => {
        if (dragged.current) dragged.current = false;
        else onExit();
      }}
      onPointerLeave={() => (drag.current = null)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="grid min-h-full min-w-full place-items-center p-[6vmin]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={closeUpImageUrl(art)}
          alt={art.alt_text || art.title}
          width={natural.width}
          height={natural.height}
          draggable={false}
          decoding="async"
          className="protected-picture max-w-none select-none"
          style={{ width: `${width}px`, height: "auto" }}
        />
      </div>
    </div>
  );
}
