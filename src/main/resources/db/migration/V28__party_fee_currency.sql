-- Host-selectable party currency (openspec change add-internationalization, design D13).
-- Adds one NOT NULL column with a default: every existing party gets EUR, the currency its fee
-- was always shown in. Fees and all other values stay unchanged; no rows are deleted.
ALTER TABLE public.party ADD COLUMN fee_currency character varying(3) NOT NULL DEFAULT 'EUR';
ALTER TABLE public.party ADD CONSTRAINT party_fee_currency_check CHECK (fee_currency ~ '^[A-Z]{3}$');
