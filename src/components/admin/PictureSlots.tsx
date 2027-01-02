"use client";

import { ChevronLeft, ChevronRight, ImagePlus, X } from "lucide-react";
import { useRef, useState } from "react";
import { publicImageUrl } from "@/lib/images";
import { MAX_EXTRA_PICTURES } from "@/lib/slot";
import type { ArtworkPicture } from "@/lib/types";
import { ACCEPTED_TYPES, readDimensions, validateImage } from "@/lib/upload";

/** A picture in the editor: already saved (`stored`), or chosen and not uploaded yet (`file`). */
export interface SlotPicture {
  id: string;
  width: number;
  height: number;
  stored?: ArtworkPicture;
  file?: File;
  url?: string;
}

export const storedPicture = (p: ArtworkPicture): SlotPicture => ({ id: p.id, width: p.width, height: p.height, stored: p });

async function readPicture(file: File): Promise<SlotPicture> {
  const problem = validateImage(file);
  if (problem) throw new Error(problem);
  const { width, height } = await readDimensions(file);
  return { id: crypto.randomUUID(), width, height, file, url: URL.createObjectURL(file) };
}

const thumb = (p: SlotPicture) => p.url ?? publicImageUrl(p.stored?.thumbnail_path || p.stored?.image_path);

/** The pictures that take turns with the main one, and the one shown while hovering. */
export function PictureSlots({
  extras,
  hover,
  onExtras,
  onHover,
  disabled,
}: {
  extras: SlotPicture[];
  hover: SlotPicture | null;
  onExtras: (update: (was: SlotPicture[]) => SlotPicture[]) => void;
  onHover: (p: SlotPicture | null) => void;
  disabled?: boolean;
}) {
  const [extraError, setExtraError] = useState<string | null>(null);
  const [hoverError, setHoverError] = useState<string | null>(null);
  const room = MAX_EXTRA_PICTURES - extras.length;

  async function addExtras(files: File[]) {
    const problems: string[] = [];
    const added: SlotPicture[] = [];
    for (const file of files.slice(0, room)) {
      try {
        added.push(await readPicture(file));
      } catch (e) {
        problems.push(`${file.name}: ${e instanceof Error ? e.message : "couldn't be read."}`);
      }
    }
    if (files.length > room) problems.push(`One frame holds up to ${MAX_EXTRA_PICTURES + 1} pictures, so the rest were left out.`);
    setExtraError(problems.join(" ") || null);
    if (added.length) onExtras((was) => [...was, ...added].slice(0, MAX_EXTRA_PICTURES));
  }

  async function chooseHover(files: File[]) {
    if (!files[0]) return;
    try {
      onHover(await readPicture(files[0]));
      setHoverError(null);
    } catch (e) {
      setHoverError(e instanceof Error ? e.message : "That image couldn't be read.");
    }
  }

  const move = (from: number, to: number) =>
    onExtras((was) => {
      const next = [...was];
      const [p] = next.splice(from, 1);
      next.splice(to, 0, p!);
      return next;
    });

  return (
    <>
      <div>
        <p className="admin-label">
          More pictures in this frame<span className="admin-optional">optional</span>
        </p>
        <p className="admin-hint mb-3">They take turns with the main photograph, fading from one to the next. Visitors can also switch between them.</p>
        <ul className="admin-pictures">
          {extras.map((p, i) => (
            <li key={p.id} className="admin-picture">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb(p)} alt={`Picture ${i + 2}`} />
              <div className="admin-picture-tools">
                <button type="button" onClick={() => move(i, i - 1)} disabled={disabled || i === 0} aria-label={`Move picture ${i + 2} earlier`}>
                  <ChevronLeft size={16} strokeWidth={1.5} />
                </button>
                <button type="button" onClick={() => move(i, i + 1)} disabled={disabled || i === extras.length - 1} aria-label={`Move picture ${i + 2} later`}>
                  <ChevronRight size={16} strokeWidth={1.5} />
                </button>
                <button type="button" onClick={() => onExtras((was) => was.filter((x) => x.id !== p.id))} disabled={disabled} aria-label={`Remove picture ${i + 2}`}>
                  <X size={16} strokeWidth={1.5} />
                </button>
              </div>
            </li>
          ))}
          {room > 0 ? (
            <li>
              <PictureDrop label="Add pictures" multiple disabled={disabled} onFiles={addExtras} />
            </li>
          ) : null}
        </ul>
        {extraError ? (
          <p className="admin-error mt-2" role="alert">
            {extraError}
          </p>
        ) : null}
      </div>

      <div>
        <p className="admin-label">
          Show when hovered<span className="admin-optional">optional</span>
        </p>
        <p className="admin-hint mb-3">
          Appears while a visitor&rsquo;s mouse is over the painting. Phones have no mouse, so there visitors can pick it after tapping the painting.
        </p>
        <ul className="admin-pictures">
          {hover ? (
            <li className="admin-picture">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb(hover)} alt="Show when hovered" />
              <div className="admin-picture-tools">
                <button type="button" onClick={() => onHover(null)} disabled={disabled} aria-label="Remove the hover picture">
                  <X size={16} strokeWidth={1.5} />
                </button>
              </div>
            </li>
          ) : null}
          <li>
            <PictureDrop label={hover ? "Replace" : "Add a picture"} disabled={disabled} onFiles={chooseHover} />
          </li>
        </ul>
        {hoverError ? (
          <p className="admin-error mt-2" role="alert">
            {hoverError}
          </p>
        ) : null}
      </div>
    </>
  );
}

/** A small tile to click or drop photographs on. */
function PictureDrop({ label, multiple, disabled, onFiles }: { label: string; multiple?: boolean; disabled?: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <>
      <button
        type="button"
        className="admin-picture-add"
        data-over={over || undefined}
        disabled={disabled}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!disabled) onFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <ImagePlus size={22} strokeWidth={1.2} className="text-gold" aria-hidden />
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED_TYPES.join(",")}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </>
  );
}
