-- Translatable notifications (openspec change add-internationalization, design D9).
-- New notifications store a message key plus parameters, which the app renders in the reader's
-- language. The English `message` column stays filled for the iOS app and older clients.
-- Adds nullable columns only; existing notifications keep their stored text and get no key.
ALTER TABLE public.notification ADD COLUMN message_key character varying(80);
-- JSON object of string parameters, written and read by the backend only (text keeps it independent
-- of the REST JSON settings).
ALTER TABLE public.notification ADD COLUMN message_params text;
