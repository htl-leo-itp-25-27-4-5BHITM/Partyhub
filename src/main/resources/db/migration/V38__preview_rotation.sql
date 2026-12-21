ALTER TABLE public.media ADD COLUMN focus_rotation integer;
ALTER TABLE public.party_cover_photo ADD COLUMN focus_rotation integer;
UPDATE public.media SET focus_rotation = 0 WHERE focus_x IS NOT NULL;
UPDATE public.party_cover_photo SET focus_rotation = 0 WHERE focus_x IS NOT NULL;
