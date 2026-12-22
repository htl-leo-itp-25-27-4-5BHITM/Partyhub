-- A previous party update preference is not consent to receive recommendations.
ALTER TABLE public.user_notification_settings
    ADD COLUMN recommended_parties boolean NOT NULL DEFAULT false,
    ADD COLUMN recommendation_token uuid UNIQUE,
    ADD COLUMN last_recommendation_date date;
