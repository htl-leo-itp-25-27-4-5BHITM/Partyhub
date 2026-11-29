ALTER TABLE public.party
    ADD COLUMN preview_media_id bigint REFERENCES public.media(id) ON DELETE SET NULL;

CREATE INDEX party_preview_media_idx ON public.party (preview_media_id)
    WHERE preview_media_id IS NOT NULL;
