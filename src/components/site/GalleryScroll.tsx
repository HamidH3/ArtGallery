"use client";

import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Artwork } from "@/lib/types";
import { PaintingSlot } from "./PaintingSlot";
import { useLightsUp } from "./useLightsUp";
import { ViewingRoom } from "./ViewingRoom";

/**
 * The collection as one continuous walk, two paintings to a row, in order, each with its title
 * written underneath. Selecting one opens it larger.
 */
export function GalleryScroll({ works }: { works: Artwork[] }) {
  const [active, setActive] = useState<number | null>(null);
  // Which of the painting's pictures was showing when it was opened.
  const [openedOn, setOpenedOn] = useState(0);
  const pushed = useRef(false);
  const opener = useRef<HTMLElement | null>(null);

  const open = useCallback(
    (index: number, trigger: HTMLElement, picture: number) => {
      opener.current = trigger;
      setOpenedOn(picture);
      setActive(index);
      const art = works[index];
      if (art && !art.placeholder) {
        window.history.pushState({ viewing: art.slug }, "", `/works/${art.slug}`);
        pushed.current = true;
      }
    },
    [works],
  );

  const changeIndex = useCallback(
    (i: number) => {
      setActive(i);
      const art = works[i];
      if (art && !art.placeholder && pushed.current) {
        window.history.replaceState({ viewing: art.slug }, "", `/works/${art.slug}`);
      }
    },
    [works],
  );

  const close = useCallback(() => {
    setActive(null);
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    }
    requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
  }, []);

  // Browser back / forward.
  useEffect(() => {
    const onPop = () => {
      const m = window.location.pathname.match(/^\/works\/([^/]+)/);
      if (!m) {
        pushed.current = false;
        setActive(null);
        return;
      }
      const i = works.findIndex((a) => a.slug === decodeURIComponent(m[1]!));
      if (i >= 0) {
        pushed.current = true;
        setActive(i);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [works]);

  return (
    <section id="collection" aria-label="Paintings" className="gallery-scroll relative px-4 pt-[clamp(5rem,14vh,9rem)] pb-[clamp(7rem,18vh,12rem)] sm:px-10">
      <ol className="gallery-pairs">
        {works.map((art, i) => (
          <HungPainting key={art.id} art={art} index={i} paused={active !== null} onOpen={(el, picture) => open(i, el, picture)} />
        ))}
      </ol>

      {active !== null && works[active] ? (
        <ViewingRoom works={works} index={active} initialPicture={openedOn} onIndexChange={changeIndex} onClose={close} />
      ) : null}
    </section>
  );
}

function HungPainting({
  art,
  index,
  paused,
  onOpen,
}: {
  art: Artwork;
  index: number;
  paused: boolean;
  onOpen: (el: HTMLElement, picture: number) => void;
}) {
  const ref = useLightsUp<HTMLLIElement>();

  return (
    <li ref={ref} className="gallery-pair-item hang-reveal picture-light">
      {/* Each painting fills its half of the row; tall portraits are kept within the height of the screen. */}
      <PaintingSlot
        art={art}
        index={index}
        paused={paused}
        sizes="(min-width: 1560px) 720px, 46vw"
        maxWidth="720px"
        maxHeight="60svh"
        preload={index < 2}
        onOpen={onOpen}
      >
        {art.placeholder ? null : (
          <div className="painting-caption">
            {art.title ? <p className="painting-name">{art.title}</p> : null}
            {art.print_available ? (
              <Link href={`/purchase/${art.slug}`} className="print-mark" aria-label={`Buy a print of ${art.title}`} title="Prints available">
                <ShoppingBag size={15} strokeWidth={1.4} aria-hidden />
              </Link>
            ) : null}
          </div>
        )}
      </PaintingSlot>
    </li>
  );
}
