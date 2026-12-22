-- Existing parties have no reliable language metadata. Never infer it from the host.
ALTER TABLE public.party ADD COLUMN content_language varchar(35) NOT NULL DEFAULT 'und';
