-- Custom suspension lengths (openspec change custom-suspension-duration), e.g. 5 MINUTES. No rows are changed.
-- The duration check is dropped and recreated with the additional value (PR note: DROP CONSTRAINT).
ALTER TABLE public.user_suspension ADD COLUMN custom_amount integer;
ALTER TABLE public.user_suspension ADD COLUMN custom_unit character varying(16);

ALTER TABLE public.user_suspension DROP CONSTRAINT user_suspension_duration_check;
ALTER TABLE public.user_suspension ADD CONSTRAINT user_suspension_duration_check
    CHECK (duration IN ('DAYS_7', 'MONTH_1', 'MONTHS_6', 'YEAR_1', 'PERMANENT', 'CUSTOM'));
ALTER TABLE public.user_suspension ADD CONSTRAINT user_suspension_custom_check CHECK (
    (duration = 'CUSTOM' AND custom_amount IS NOT NULL AND custom_amount >= 1
        AND custom_unit IS NOT NULL AND custom_unit IN ('MINUTES', 'HOURS', 'DAYS', 'MONTHS'))
    OR (duration <> 'CUSTOM' AND custom_amount IS NULL AND custom_unit IS NULL));
