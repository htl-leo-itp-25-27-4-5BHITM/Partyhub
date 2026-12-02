-- Reuse the packaged showcase photo for the uniquely matching party.
WITH matching_party AS (
    SELECT p.id
    FROM public.party p
    JOIN public.users u ON u.id = p.host_user_id
    WHERE p.title = 'Test Bring' AND u.distinct_name = 'katrin_bauer'
),
new_photo AS (
    INSERT INTO public.media (party_id, file)
    SELECT p.id, 'party14/spring-party-photo.jpg'
    FROM matching_party p
    WHERE (SELECT COUNT(*) FROM matching_party) = 1
      AND NOT EXISTS (
          SELECT 1 FROM public.media m
          WHERE m.party_id = p.id AND m.file = 'party14/spring-party-photo.jpg'
      )
    RETURNING id, party_id
)
UPDATE public.party p
SET preview_media_id = new_photo.id
FROM new_photo
WHERE p.id = new_photo.party_id AND p.preview_media_id IS NULL;
