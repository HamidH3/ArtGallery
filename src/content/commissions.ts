/** Where commission requests go. Visitors never see this address; the form sends for them. */
export const COMMISSIONS_EMAIL = "hhartgall3ry@gmail.com";

export const COMMISSION_INTRO =
  "I take on commissions: portraits, pets, places, or your own take on a painting you love. Tell me what you have in mind and send a few photos, and I'll get back to you by email.";

/** Reference photos: how many, and how big each may be once shrunk in the browser. */
export const MAX_COMMISSION_PHOTOS = 5;
export const MAX_COMMISSION_PHOTO_BYTES = 800_000;
export const COMMISSION_PHOTO_LONG_EDGE = 1600;

/** Where a commission came from. The website form sets "website"; the others are for ones you add. */
export const COMMISSION_SOURCES = [
  { value: "tiktok", label: "TikTok" },
  { value: "instagram", label: "Instagram" },
  { value: "in-person", label: "In person" },
  { value: "email", label: "Email" },
  { value: "other", label: "Somewhere else" },
] as const;

export const COMMISSION_STATUSES = [
  { value: "new", label: "New" },
  { value: "replied", label: "Replied" },
  { value: "in-progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "declined", label: "Declined" },
] as const;

export type CommissionStatus = (typeof COMMISSION_STATUSES)[number]["value"];
