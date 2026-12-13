-- Language & Region preferences (openspec change add-internationalization, design D7).
-- Adds nullable columns only; NULL means "Automatic". No rows are deleted and no existing
-- values change.

-- App language as a registry code (e.g. de, pt-PT, zh-Hans). Validated against the locale
-- registry by the API, so the database does not repeat the language list.
ALTER TABLE public.user_settings ADD COLUMN locale character varying(16);

-- Formatting region and number-format region as ISO 3166-1 alpha-2 codes.
ALTER TABLE public.user_settings ADD COLUMN format_region character varying(2);
ALTER TABLE public.user_settings ADD COLUMN number_region character varying(2);

ALTER TABLE public.user_settings ADD COLUMN date_format character varying(8);
ALTER TABLE public.user_settings ADD COLUMN time_format character varying(8);
ALTER TABLE public.user_settings ADD COLUMN week_start character varying(8);

ALTER TABLE public.user_settings ADD CONSTRAINT user_settings_date_format_check
    CHECK (date_format IS NULL OR date_format IN ('DMY', 'MDY', 'ISO'));
ALTER TABLE public.user_settings ADD CONSTRAINT user_settings_time_format_check
    CHECK (time_format IS NULL OR time_format IN ('H12', 'H24'));
ALTER TABLE public.user_settings ADD CONSTRAINT user_settings_week_start_check
    CHECK (week_start IS NULL OR week_start IN ('MON', 'SAT', 'SUN'));
ALTER TABLE public.user_settings ADD CONSTRAINT user_settings_regions_check
    CHECK ((format_region IS NULL OR format_region ~ '^[A-Z]{2}$')
       AND (number_region IS NULL OR number_region ~ '^[A-Z]{2}$'));
