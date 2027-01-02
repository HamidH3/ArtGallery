export type FrameStyle =
  | "auto"
  | "gilt"
  | "walnut"
  | "paper"
  | "none"
  | "carved-gold"
  | "black-gold"
  | "old-silver"
  | "venetian-red"
  | "florentine-green"
  | "carved-oak"
  | "victorian-gilt"
  | "fluted-gilt"
  | "barbizon-gilt";

/** Another picture hung in the same frame as a painting's main one. */
export interface ArtworkPicture {
  id: string;
  /** Clean gallery copy, watermarked close-up (or null), thumbnail and private original, as on Artwork. */
  image_path: string;
  closeup_path: string | null;
  thumbnail_path: string;
  original_path: string | null;
  width: number;
  height: number;
  blur_data_url: string | null;
  dominant_color: string | null;
}

export interface Artwork {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  year: number | null;
  medium: string | null;
  dimensions: string | null;
  alt_text: string | null;
  /** Clean gallery copy (long edge GALLERY_LONG_EDGE). */
  image_path: string;
  /** Watermarked close-up copy (long edge DISPLAY_LONG_EDGE). Missing until the painting is protected. */
  closeup_path?: string | null;
  thumbnail_path: string | null;
  original_path: string | null;
  width: number;
  height: number;
  blur_data_url: string | null;
  dominant_color: string | null;
  frame_style: FrameStyle;
  is_featured: boolean;
  is_published: boolean;
  /** Can be bought as a print (see the Purchase page). Missing before the prints migration is run. */
  print_available?: boolean;
  /** More pictures that take turns in this frame. Missing before the picture_slots migration is run. */
  extra_images?: ArtworkPicture[];
  /** Shown while a visitor's mouse is over the painting. */
  hover_image?: ArtworkPicture | null;
  display_order: number;
  created_at: string;
  updated_at: string;
  /** Preview-only empty frame (no image). */
  placeholder?: boolean;
}

export interface SiteSettings {
  artist_name: string;
  hero_kicker: string;
  hero_statement: string;
  intro_heading: string;
  intro_body: string;
  room_one_title: string;
  room_two_title: string;
  closing_heading: string;
  closing_body: string;
  contact_email: string | null;
  instagram_url: string | null;
  extra_link_label: string | null;
  extra_link_url: string | null;
  about_kicker: string;
  about_title: string;
  about_lede: string;
  about_portrait_path: string | null;
  about_portrait_caption: string | null;
  about_portrait_width: number | null;
  about_portrait_height: number | null;
  meta_description: string;
  updated_at?: string;
}

export type AboutSectionKind = "chapter" | "quote";

export interface AboutSection {
  id: string;
  kind: AboutSectionKind;
  heading: string | null;
  body: string;
  image_path: string | null;
  image_caption: string | null;
  image_width: number | null;
  image_height: number | null;
  display_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface Commission {
  id: string;
  ref: string;
  name: string;
  /** Empty for commissions you add yourself when they didn't give an email address. */
  email: string | null;
  message: string;
  photo_paths: string[];
  /** "website" for the Purchase page form, otherwise where you said it came from (TikTok, …). */
  source?: string;
  /** Their TikTok @handle, phone number or similar, for commissions you add yourself. */
  contact?: string | null;
  status: "new" | "replied" | "in-progress" | "done" | "declined";
  notes: string | null;
  email_sent: boolean;
  created_at: string;
  updated_at: string;
  /** Short-lived links to the reference photos, made for the dashboard. */
  photo_urls?: string[];
}
