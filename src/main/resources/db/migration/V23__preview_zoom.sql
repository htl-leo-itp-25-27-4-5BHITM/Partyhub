ALTER TABLE public.media ADD COLUMN focus_zoom double precision;
ALTER TABLE public.party_cover_photo ADD COLUMN focus_zoom double precision;
UPDATE public.media SET focus_zoom = 1 WHERE focus_x IS NOT NULL;
UPDATE public.party_cover_photo SET focus_zoom = 1 WHERE focus_x IS NOT NULL;
