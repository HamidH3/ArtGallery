-- Carved museum frames and 19th-century gilt frames: allow the new frame styles.
-- Safe to run more than once.
alter table public.artworks drop constraint if exists artworks_frame_style_check;
alter table public.artworks
  add constraint artworks_frame_style_check
  check (frame_style in (
    'auto', 'gilt', 'walnut', 'paper', 'none',
    'carved-gold', 'black-gold', 'old-silver', 'venetian-red', 'florentine-green', 'carved-oak',
    'victorian-gilt', 'fluted-gilt', 'barbizon-gilt'
  ));
