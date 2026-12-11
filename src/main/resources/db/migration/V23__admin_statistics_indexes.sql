-- Admin statistics scan parties and joins of the whole platform by time range
-- (admin-foundation). The existing attendance index starts with party_id and does not serve these queries.
CREATE INDEX IF NOT EXISTS party_created_at_idx ON public.party (created_at);
CREATE INDEX IF NOT EXISTS attendance_event_type_time_idx ON public.attendance_event (type, occurred_at);
