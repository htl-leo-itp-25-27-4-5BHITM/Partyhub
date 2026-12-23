-- Removes the deferred QR-login prototype: its endpoints, entity and page are gone, so its table is unused.
-- PR note: DROP TABLE. Deletes the stored QR login tokens; no other table references qr_login.
DROP TABLE IF EXISTS public.qr_login;
