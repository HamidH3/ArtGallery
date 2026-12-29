"use client";

/**
 * The watermark on every close-up copy of a painting: "HH Fine Art" in the gallery's handwriting
 * (Italianno) with the web address underneath, repeated diagonally across the whole picture so
 * it can't be cropped away. It is drawn into the pixels when the copy is made, so it can't be
 * removed by hiding something on the page.
 */

export const WATERMARK_TEXT = "HH Fine Art";
export const WATERMARK_SUBTEXT = "hhartgallery.website";

/** The fonts the site already loads (see src/app/fonts.ts), read from their CSS variables. */
function siteFont(variable: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return value || fallback;
}

/** Waits for the watermark fonts, so the first copy made isn't drawn in a fallback font. */
export async function loadWatermarkFonts() {
  const script = siteFont("--font-italianno", "cursive");
  const serif = siteFont("--font-cormorant", "serif");
  if (typeof document !== "undefined" && document.fonts) {
    await Promise.all([document.fonts.load(`100px ${script}`, WATERMARK_TEXT), document.fonts.load(`600 40px ${serif}`, WATERMARK_SUBTEXT)]).catch(() => undefined);
  }
  return { script, serif };
}

/** Draws the watermark over everything already on the canvas. */
export function drawWatermark(canvas: HTMLCanvasElement, fonts: { script: string; serif: string }) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width: w, height: h } = canvas;

  // Sized from the picture, so a small sketch and a large canvas carry the same mark.
  const size = Math.max(28, Math.round(Math.sqrt(w * h) * 0.085));
  const sub = Math.max(10, Math.round(size * 0.24));
  const scriptFont = `${size}px ${fonts.script}`;
  const subFont = `600 ${sub}px ${fonts.serif}`;

  ctx.save();
  ctx.font = scriptFont;
  const textWidth = ctx.measureText(WATERMARK_TEXT).width;
  ctx.font = subFont;
  const subWidth = ctx.measureText(WATERMARK_SUBTEXT.split("").join(" ")).width;
  const cell = Math.max(textWidth, subWidth);
  const stepX = cell * 1.55;
  const stepY = size * 1.9;

  // Rotate around the centre and cover the whole diagonal, so no corner is left unmarked.
  ctx.translate(w / 2, h / 2);
  ctx.rotate((-30 * Math.PI) / 180);
  const reach = Math.hypot(w, h) / 2 + cell;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";

  let row = 0;
  for (let y = -reach; y <= reach; y += stepY, row++) {
    const offset = row % 2 ? stepX / 2 : 0;
    for (let x = -reach - offset; x <= reach; x += stepX) {
      // A soft dark edge under a light fill reads on pale skies and dark backgrounds alike.
      ctx.font = scriptFont;
      ctx.lineWidth = size * 0.045;
      ctx.strokeStyle = "rgba(20, 14, 8, 0.2)";
      ctx.strokeText(WATERMARK_TEXT, x, y);
      ctx.fillStyle = "rgba(255, 250, 238, 0.34)";
      ctx.fillText(WATERMARK_TEXT, x, y);

      ctx.font = subFont;
      ctx.lineWidth = sub * 0.16;
      ctx.strokeText(WATERMARK_SUBTEXT.split("").join(" "), x, y + sub * 1.75);
      ctx.fillText(WATERMARK_SUBTEXT.split("").join(" "), x, y + sub * 1.75);
    }
  }
  ctx.restore();
}
