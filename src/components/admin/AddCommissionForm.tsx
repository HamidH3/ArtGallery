"use client";

import { ImagePlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { addCommission } from "@/app/admin/actions";
import {
  COMMISSION_PHOTO_LONG_EDGE,
  COMMISSION_SOURCES,
  COMMISSION_STATUSES,
  MAX_COMMISSION_PHOTO_BYTES,
  MAX_COMMISSION_PHOTOS,
} from "@/content/commissions";
import { prepareReferencePhoto } from "@/lib/upload";
import { Field, Notice, Select, TextArea, TextInput } from "./ui";

interface Photo {
  id: string;
  blob: Blob;
  url: string;
}

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** For commissions that came in on TikTok, in person or anywhere other than the website form. */
export function AddCommissionForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [source, setSource] = useState("tiktok");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [pending, startTransition] = useTransition();

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setPreparing(true);
    setErrors(({ photos: _gone, ...rest }) => rest);
    try {
      for (const file of [...files].slice(0, MAX_COMMISSION_PHOTOS - photos.length)) {
        const blob = await prepareReferencePhoto(file, COMMISSION_PHOTO_LONG_EDGE, MAX_COMMISSION_PHOTO_BYTES);
        setPhotos((ps) => [...ps, { id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) }]);
      }
    } catch (e) {
      setErrors((x) => ({ ...x, photos: e instanceof Error ? e.message : "That photo couldn't be read. Try a JPEG or PNG." }));
    } finally {
      setPreparing(false);
    }
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    data.delete("photo-picker");
    photos.forEach((p, i) => data.append("photos", p.blob, `photo-${i + 1}.${p.blob.type === "image/png" ? "png" : p.blob.type === "image/webp" ? "webp" : "jpg"}`));
    setMessage(null);
    startTransition(async () => {
      const res = await addCommission(data);
      if (res.ok) {
        router.push(`/admin/commissions?added=${encodeURIComponent(res.ref)}`);
        router.refresh();
        return;
      }
      setErrors(res.fieldErrors ?? {});
      setMessage(res.error);
      const first = res.fieldErrors && Object.keys(res.fieldErrors)[0];
      if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    });
  }

  const err = (k: string) => errors[k] ?? null;
  const contactHint =
    source === "tiktok" || source === "instagram" ? "Their @username, so you can find the conversation again." : "A phone number or anything else that helps you reach them.";

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      onInput={(e) => {
        const name = (e.target as HTMLInputElement).name;
        if (name && errors[name]) setErrors(({ [name]: _gone, ...rest }) => rest);
      }}
      noValidate
      className="grid max-w-[52rem] gap-8"
    >
      <section className="admin-panel">
        <h2 className="admin-panel-title">Who it&rsquo;s for</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Name" htmlFor="ac-name" error={err("name")}>
            <TextInput id="ac-name" name="name" autoComplete="off" aria-invalid={Boolean(err("name"))} />
          </Field>
          <Field label="Where they got in touch" htmlFor="ac-source" error={err("source")}>
            <Select id="ac-source" name="source" value={source} onChange={(e) => setSource(e.target.value)}>
              {COMMISSION_SOURCES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={source === "tiktok" ? "TikTok username" : source === "instagram" ? "Instagram username" : "How to reach them"}
            htmlFor="ac-contact"
            optional
            hint={contactHint}
          >
            <TextInput id="ac-contact" name="contact" autoComplete="off" placeholder={source === "tiktok" || source === "instagram" ? "@username" : ""} />
          </Field>
          <Field label="Email" htmlFor="ac-email" optional error={err("email")}>
            <TextInput id="ac-email" name="email" type="email" autoComplete="off" aria-invalid={Boolean(err("email"))} />
          </Field>
        </div>
      </section>

      <section className="admin-panel">
        <h2 className="admin-panel-title">The commission</h2>
        <div className="grid gap-5">
          <Field label="What they'd like painted" htmlFor="ac-message" error={err("message")}>
            <TextArea id="ac-message" name="message" rows={5} aria-invalid={Boolean(err("message"))} placeholder="Subject, size, colours, deadline…" />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Date they got in touch" htmlFor="ac-date" error={err("date")}>
              <TextInput id="ac-date" name="date" type="date" defaultValue={today()} aria-invalid={Boolean(err("date"))} />
            </Field>
            <Field label="Status" htmlFor="ac-status" error={err("status")}>
              <Select id="ac-status" name="status" defaultValue="new">
                {COMMISSION_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div>
            <p className="admin-label">
              Reference photos <span className="font-normal text-umber">(optional, up to {MAX_COMMISSION_PHOTOS})</span>
            </p>
            <p className="admin-hint mt-1">Screenshots or photos they sent you.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {photos.map((p, i) => (
                <div key={p.id} className="commission-photo relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Reference photo ${i + 1}`} />
                  <button
                    type="button"
                    className="absolute top-1 right-1 rounded-full bg-ink/75 p-1 text-linen"
                    onClick={() => setPhotos((ps) => ps.filter((x) => x.id !== p.id))}
                    aria-label={`Remove photo ${i + 1}`}
                  >
                    <X size={14} strokeWidth={1.8} aria-hidden />
                  </button>
                </div>
              ))}
              {photos.length < MAX_COMMISSION_PHOTOS ? (
                <label className="admin-button admin-button-secondary inline-flex cursor-pointer items-center gap-2 self-center">
                  <ImagePlus size={16} strokeWidth={1.6} aria-hidden />
                  {preparing ? "Adding…" : "Add photos"}
                  <input
                    type="file"
                    name="photo-picker"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      void addPhotos(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              ) : null}
            </div>
            {err("photos") ? (
              <p className="admin-error mt-2" role="alert">
                {err("photos")}
              </p>
            ) : null}
          </div>

          <Field label="Your notes" htmlFor="ac-notes" optional hint="Price quoted, size agreed, deadline… Only you see these.">
            <TextArea id="ac-notes" name="notes" rows={3} />
          </Field>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="admin-button admin-button-primary" disabled={pending || preparing}>
          {pending ? "Saving…" : "Add commission"}
        </button>
        {message ? <Notice tone="error">{message}</Notice> : null}
      </div>
    </form>
  );
}
