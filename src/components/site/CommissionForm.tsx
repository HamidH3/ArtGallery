"use client";

import { ImagePlus, X } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { submitCommission } from "@/app/(site)/purchase/commission-actions";
import { COMMISSION_PHOTO_LONG_EDGE, MAX_COMMISSION_PHOTO_BYTES, MAX_COMMISSION_PHOTOS } from "@/content/commissions";
import { prepareReferencePhoto } from "@/lib/upload";

interface Photo {
  id: string;
  blob: Blob;
  url: string;
}

type Sent = { ref: string; name: string; email: string; copied: boolean };

/** The commission request: a short form that emails HH, with photos, from inside the site. */
export function CommissionForm() {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const photosRef = useRef(photos);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  // Free the photo previews when the visitor leaves the page.
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  async function addPhotos(list: FileList | null) {
    if (!list?.length) return;
    setError(null);
    const room = MAX_COMMISSION_PHOTOS - photos.length;
    const files = Array.from(list).slice(0, room);
    if (list.length > room) setError(`You can send up to ${MAX_COMMISSION_PHOTOS} photos.`);
    setPreparing((n) => n + files.length);
    for (const file of files) {
      try {
        if (!file.type.startsWith("image/")) throw new Error("Only photos can be attached.");
        const blob = await prepareReferencePhoto(file, COMMISSION_PHOTO_LONG_EDGE, MAX_COMMISSION_PHOTO_BYTES);
        setPhotos((ps) => [...ps, { id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) }]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "That photo couldn't be read. Try a JPEG or PNG.");
      } finally {
        setPreparing((n) => n - 1);
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  function removePhoto(id: string) {
    setPhotos((ps) => {
      const gone = ps.find((p) => p.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return ps.filter((p) => p.id !== id);
    });
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (preparing) return;
    setError(null);
    const data = new FormData();
    data.set("name", name);
    data.set("email", email);
    data.set("message", message);
    data.set("company", (formRef.current?.elements.namedItem("company") as HTMLInputElement | null)?.value ?? "");
    photos.forEach((p, i) => data.append("photos", new File([p.blob], `photo-${i + 1}.jpg`, { type: "image/jpeg" })));
    startTransition(async () => {
      try {
        const res = await submitCommission(data);
        if (!res.ok) return setError(res.error);
        setSent({ ref: res.ref, name: name.trim(), email: email.trim(), copied: res.copied });
        photos.forEach((p) => URL.revokeObjectURL(p.url));
        setPhotos([]);
      } catch {
        setError("Your request couldn't be sent. Please check your connection and try again.");
      }
    });
  }

  if (sent) {
    return (
      <div className="commission-sent mx-auto mt-10 max-w-[34rem] text-center" role="status">
        <p className="font-display text-[1.9rem] leading-tight font-light text-ivory">Thank you, {sent.name.split(" ")[0]}</p>
        <p className="mt-4 text-[1.08rem] leading-[1.7] text-wall-text/85">
          Your request has been sent. I&rsquo;ll reply to <span className="text-gold-pale">{sent.email}</span> as soon as I can.
        </p>
        <p className="mt-6 text-[0.98rem] text-wall-muted">Your reference number</p>
        <p className="commission-ref mt-1 font-display text-[2rem] tracking-[0.08em] text-gold-pale">{sent.ref}</p>
        <p className="mt-3 text-[0.98rem] text-wall-muted">
          {sent.copied ? "A copy is on its way to your inbox." : "Keep this number in case you need to ask about your request."}
        </p>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="mt-9 flex justify-center">
        <button type="button" className="closing-door font-display text-[1.25rem] italic" onClick={() => setOpen(true)} aria-expanded="false" aria-controls={`${uid}-form`}>
          Request a commission
        </button>
      </div>
    );
  }

  const busy = pending || preparing > 0;

  return (
    <form ref={formRef} id={`${uid}-form`} onSubmit={submit} className="commission-form mx-auto mt-10 grid max-w-[38rem] gap-6 text-left" noValidate>
      <div className="grid gap-6 sm:grid-cols-2">
        <label className="grid gap-2">
          <span className="cf-label">Your name</span>
          <input className="cf-input" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
        </label>
        <label className="grid gap-2">
          <span className="cf-label">Your email</span>
          <input className="cf-input" name="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} required />
        </label>
      </div>

      <label className="grid gap-2">
        <span className="cf-label">What would you like painted?</span>
        <textarea
          className="cf-input min-h-[9rem] resize-y"
          name="message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={4000}
          required
          placeholder="The subject, the size you'd like, and when you need it by."
        />
      </label>

      {/* Hidden from people; bots fill it in. */}
      <label className="commission-trap" aria-hidden>
        Company
        <input name="company" tabIndex={-1} autoComplete="off" />
      </label>

      <div className="grid gap-3">
        <span className="cf-label">
          Photos <span className="text-wall-muted">(optional, up to {MAX_COMMISSION_PHOTOS})</span>
        </span>
        <div className="flex flex-wrap gap-3">
          {photos.map((p, i) => (
            <div key={p.id} className="commission-thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Photo ${i + 1}`} />
              <button type="button" onClick={() => removePhoto(p.id)} aria-label={`Remove photo ${i + 1}`}>
                <X size={14} strokeWidth={1.6} />
              </button>
            </div>
          ))}
          {Array.from({ length: preparing }, (_, i) => (
            <div key={`p${i}`} className="commission-thumb is-loading" aria-label="Preparing photo" />
          ))}
          {photos.length + preparing < MAX_COMMISSION_PHOTOS ? (
            <button type="button" className="commission-add" onClick={() => fileRef.current?.click()}>
              <ImagePlus size={22} strokeWidth={1.2} aria-hidden />
              <span>Add photos</span>
            </button>
          ) : null}
        </div>
        <input ref={fileRef} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} onChange={(e) => addPhotos(e.target.files)} />
      </div>

      {error ? (
        <p className="commission-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 pt-2">
        <button type="submit" className="closing-door font-display text-[1.25rem] italic disabled:opacity-60" disabled={busy}>
          {pending ? "Sending…" : preparing ? "Preparing photos…" : "Send request"}
        </button>
        <button type="button" className="text-[1rem] text-wall-muted underline decoration-gold/40 underline-offset-4 hover:text-gold-pale" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
