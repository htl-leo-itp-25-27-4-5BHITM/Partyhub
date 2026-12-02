-- The event can be rescheduled. Register the photo if the earlier migration skipped it.
WITH new_photo AS (
    INSERT INTO public.media (party_id, file)
    SELECT p.id, 'party14/spring-party-photo.jpg'
    FROM public.party p
    JOIN public.users u ON u.id = p.host_user_id
    WHERE p.id = 14
      AND p.title = 'Spring Party May Weekend'
      AND p.visibility = 'PUBLIC'
      AND u.distinct_name = 'katrin_bauer'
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
