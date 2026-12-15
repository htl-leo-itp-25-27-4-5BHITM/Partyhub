-- Gives notifications created before V27 a translation key, so the inbox shows them in the
-- reader's language. Only rows without a key whose English text matches a historical template
-- exactly are touched; the English message stays as the fallback. Params use the same flat JSON
-- object that MessageParamsConverter writes. Admin cancellations with a reason stay English.

UPDATE notification SET message_key = 'notifications.invitation.received',
    message_params = json_build_object('actor', (regexp_match(message, '^(.+) invited you to the party "(.*)"$'))[1],
                                       'party', (regexp_match(message, '^(.+) invited you to the party "(.*)"$'))[2])::text
WHERE message_key IS NULL AND message ~ '^(.+) invited you to the party "(.*)"$';

UPDATE notification SET message_key = 'notifications.invitation.accepted',
    message_params = json_build_object('actor', (regexp_match(message, '^(.+) accepted your invitation to the party "(.*)"\.?$'))[1],
                                       'party', (regexp_match(message, '^(.+) accepted your invitation to the party "(.*)"\.?$'))[2])::text
WHERE message_key IS NULL AND message ~ '^(.+) accepted your invitation to the party "(.*)"\.?$';

UPDATE notification SET message_key = 'notifications.invitation.declined',
    message_params = json_build_object('actor', (regexp_match(message, '^(.+) declined your invitation to the party "(.*)"$'))[1],
                                       'party', (regexp_match(message, '^(.+) declined your invitation to the party "(.*)"$'))[2])::text
WHERE message_key IS NULL AND message ~ '^(.+) declined your invitation to the party "(.*)"$';

UPDATE notification SET message_key = 'notifications.party.updated',
    message_params = json_build_object('party', (regexp_match(message, '^"(.*)" was updated\. Check the new details in PartyHub\.$'))[1])::text
WHERE message_key IS NULL AND message ~ '^"(.*)" was updated\. Check the new details in PartyHub\.$';

UPDATE notification SET message_key = 'notifications.party.canceled',
    message_params = json_build_object('party', (regexp_match(message, '^The party "(.*)" was canceled\.$'))[1])::text
WHERE message_key IS NULL AND message ~ '^The party "(.*)" was canceled\.$';

UPDATE notification SET message_key = 'notifications.party.guestLeft',
    message_params = json_build_object('actor', (regexp_match(message, '^(.+) left the party "(.*)"\.$'))[1],
                                       'party', (regexp_match(message, '^(.+) left the party "(.*)"\.$'))[2])::text
WHERE message_key IS NULL AND message ~ '^(.+) left the party "(.*)"\.$';

UPDATE notification SET message_key = 'notifications.follow.requestAccepted',
    message_params = json_build_object('actor', (regexp_match(message, '^(.+) accepted your follow request\.$'))[1])::text
WHERE message_key IS NULL AND message ~ '^(.+) accepted your follow request\.$';

UPDATE notification SET message_key = 'notifications.follow.followsYou',
    message_params = json_build_object('actor', (regexp_match(message, '^(.+) (follows you now\.|just followed you)$'))[1])::text
WHERE message_key IS NULL AND message ~ '^(.+) (follows you now\.|just followed you)$';

UPDATE notification SET message_key = 'notifications.follow.unfollowed',
    message_params = json_build_object('actor', (regexp_match(message, '^(.+) unfollowed you\.$'))[1])::text
WHERE message_key IS NULL AND message ~ '^(.+) unfollowed you\.$';

UPDATE notification SET message_key = 'notifications.bringAlong.withdrawn',
    message_params = json_build_object('actor', (regexp_match(message, '^(.+) will no longer bring (.+)\.$'))[1],
                                       'item', (regexp_match(message, '^(.+) will no longer bring (.+)\.$'))[2])::text
WHERE message_key IS NULL AND message ~ '^(.+) will no longer bring (.+)\.$';

UPDATE notification SET message_key = 'notifications.bringAlong.pledged',
    message_params = json_build_object('actor', (regexp_match(message, '^(.+) will bring ([0-9]+) of (.+)\.$'))[1],
                                       'item', (regexp_match(message, '^(.+) will bring ([0-9]+) of (.+)\.$'))[3],
                                       'count', (regexp_match(message, '^(.+) will bring ([0-9]+) of (.+)\.$'))[2])::text
WHERE message_key IS NULL AND message ~ '^(.+) will bring ([0-9]+) of (.+)\.$';

UPDATE notification SET message_key = 'notifications.bringAlong.pledgedWithUnit',
    message_params = json_build_object('actor', (regexp_match(message, '^(.+) will bring ([0-9]+) (.+?) of (.+)\.$'))[1],
                                       'item', (regexp_match(message, '^(.+) will bring ([0-9]+) (.+?) of (.+)\.$'))[4],
                                       'count', (regexp_match(message, '^(.+) will bring ([0-9]+) (.+?) of (.+)\.$'))[2],
                                       'unit', (regexp_match(message, '^(.+) will bring ([0-9]+) (.+?) of (.+)\.$'))[3])::text
WHERE message_key IS NULL AND message ~ '^(.+) will bring ([0-9]+) (.+?) of (.+)\.$';
