CREATE TABLE public.party_cover_photo (
    party_id bigint PRIMARY KEY REFERENCES public.party(id) ON DELETE CASCADE,
    content_type varchar(32) NOT NULL,
    image_bytes bytea NOT NULL
);
