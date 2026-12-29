"use client";

import { useEffect } from "react";

/**
 * Turns off the browser's "Save image" menu and dragging a painting out of the page, anywhere a
 * painting is shown (elements marked `protected-picture`). It only slows down casual copying:
 * the watermark on the close-up is the real protection.
 */
export function PictureGuard() {
  useEffect(() => {
    const block = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(".protected-picture, .closer-view")) e.preventDefault();
    };
    document.addEventListener("contextmenu", block);
    document.addEventListener("dragstart", block);
    return () => {
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("dragstart", block);
    };
  }, []);
  return null;
}
