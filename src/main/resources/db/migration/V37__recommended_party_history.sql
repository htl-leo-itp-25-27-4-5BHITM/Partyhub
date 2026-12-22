CREATE TABLE public.recommended_party_sent (
    settings_id bigint NOT NULL REFERENCES public.user_notification_settings(id) ON DELETE CASCADE,
    party_id bigint NOT NULL REFERENCES public.party(id) ON DELETE CASCADE,
    PRIMARY KEY (settings_id, party_id)
);
CREATE INDEX recommended_party_sent_party_idx ON public.recommended_party_sent (party_id);
