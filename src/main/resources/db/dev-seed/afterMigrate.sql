-- Flyway seeds a fresh local database. Explicit reseeding sets partyhub.force_reseed.
DO $partyhub_seed$
BEGIN
    IF current_setting('partyhub.force_reseed', true) IS DISTINCT FROM 'on'
        AND (EXISTS (SELECT 1 FROM users) OR EXISTS (SELECT 1 FROM party)
             OR EXISTS (SELECT 1 FROM media)) THEN
        RETURN;
    END IF;

TRUNCATE TABLE
    user_block,
    user_settings,
    email_change_request,
    email_change_attempt,
    follow_event,
    attendance_event,
    bring_along_pledge,
    bring_along_item,
    notification,
    invitation,
    media,
    party_user,
    party,
    qr_login,
    user_location,
    profile_picture,
    follow,
    follow_status,
    location,
    users
RESTART IDENTITY CASCADE;

-- =========================
-- FOLLOW STATUS
-- =========================
INSERT INTO follow_status (id, name) VALUES
    (1, 'pending'),
    (2, 'accepted'),
    (3, 'blocked');

-- =========================
-- USERS
-- =========================
INSERT INTO users (id, username, keycloak_id, display_name, distinct_name, email, phone_number, biography, device_token) VALUES
    (1, 'viki_vej', NULL, 'Victoria Vejmelek', 'viki_vejmelek', 'v.vejmelek@students.htl-leonding.ac.at', '+4367762662103', 'Enjoys afterwork events, concerts and rooftop evenings in Linz.', 'MANUAL_TEST_TOKEN_ANNA'),
    (4, 'michael_wagner', NULL, 'Michael Wagner', 'michael_wagner', 'michael.wagner@partyhub.at', '+436641234002', 'Techno, startups and spontaneous weekend plans.', NULL),
    (3, 'katrin_bauer', NULL, 'Katrin Bauer', 'katrin_bauer', 'katrin.bauer@partyhub.at', '+436641234003', 'Loves dance floors, summer festivals and great cocktails.', NULL),
    (2, 'carla_dimmler', NULL, 'Carla Dimmler', 'carla_dimmler', 'c.dimmler@students.htl-leonding.ac.at', '+436602045422', 'Enjoys organizing events in Linz and Urfahr.', NULL),
    (5, 'sabine_weber', NULL, 'Sabine Weber', 'sabine_weber', 'sabine.weber@partyhub.at', '+436641234005', 'Between culture, networking and long nights out.', NULL),
    (6, 'lukas_gruber', NULL, 'Lukas Gruber', 'lukas_gruber', 'lukas.gruber@partyhub.at', '+436641234006', 'Outdoor by day, club by night.', NULL),
    (7, 'mia_steiner', NULL, 'Mia Steiner', 'mia_steiner', 'mia.steiner@partyhub.at', '+436641234007', 'Food, art and relaxed bars on the Danube.', NULL),
    (8, 'david_koenig', NULL, 'David Koenig', 'david_koenig', 'david.koenig@partyhub.at', '+436641234008', 'Meetups, DJs and everything around Tabakfabrik.', NULL),
    (9, 'nina_fischer', NULL, 'Nina Fischer', 'nina_fischer', 'nina.fischer@partyhub.at', '+436641234009', 'Enjoys smaller private gatherings and stylish lounges.', NULL),
    (10, 'elias_berger', NULL, 'Elias Berger', 'elias_berger', 'elias.berger@partyhub.at', '+436641234010', 'Photographs events and often hangs out in the port district.', NULL);

-- =========================
-- PROFILE PICTURE
-- =========================
INSERT INTO profile_picture (id, picture_name, user_id) VALUES
    (1, 'profile_1.jpg', 1),
    (2, 'profile_2.jpg', 2),
    (3, 'profile_3.jpg', 3),
    (4, 'profile_4.png', 4),
    (5, 'profile_5.jpg', 5),
    (6, 'profile_6.jpg', 6),
    (7, 'profile_7.png', 7),
    (8, 'profile_8.jpg', 8),
    (9, 'profile_9.jpg', 9),
    (10, 'profile_10.jpg', 10);

-- =========================
-- USER LOCATION
-- =========================
INSERT INTO user_location (id, user_id, longitude, latitude) VALUES
    (1, 1, 14.251920, 48.268335),
    (2, 2, 14.3014, 48.3141),
    (3, 3, 14.2849, 48.3008),
    (4, 4, 14.2708, 48.3060),
    (5, 5, 14.2529, 48.2797),
    (6, 6, 14.2131, 48.2440),
    (7, 7, 14.3373, 48.2850),
    (8, 8, 14.3108, 48.2988),
    (9, 9, 14.2852, 48.3201),
    (10, 10, 14.2476, 48.3009);

-- =========================
-- =========================
INSERT INTO location (id, longitude, latitude, address) VALUES
    (1, 14.2850, 48.3065, 'Hauptplatz Linz'),
    (2, 14.2897, 48.3012, 'Landstrasse Linz'),
    (3, 14.2875, 48.3137, 'Urfahrmarktgelaende, Linz'),
    (4, 14.2938, 48.3053, 'Tabakfabrik Linz'),
    (5, 14.2712, 48.3049, 'Promenade Linz'),
    (6, 14.2651, 48.3212, 'Poestlingberg Linz'),
    (7, 14.2528, 48.2796, 'Leonding Zentrum'),
    (8, 14.2133, 48.2439, 'PlusCity Pasching'),
    (9, 14.2346, 48.2217, 'Traun Schlosspark'),
    (10, 14.3371, 48.2851, 'Steyregg Ortszentrum'),
    (11, 14.3107, 48.2989, 'Lentos / Donaulaende Linz'),
    (12, 14.2804, 48.2991, 'Musiktheater Linz'),
    (13, 14.3058, 48.3205, 'JKU Campus Linz'),
    (14, 14.2478, 48.3007, 'Leonding Rooftop'),
    (15, 14.2974, 48.2874, 'Hafenviertel Linz'),
    (16, 14.251920, 48.268335, 'HTL Leonding'),
    (17, 14.022591, 48.123066, 'Hubingerstrasse 3'),
    (18, 14.2852, 48.3201, 'PlusCity Pasching'),
    (19, 14.2346, 48.2217, 'Traun Schlosspark'),
    (20, 14.3371, 48.2851, 'Steyregg Ortszentrum'),
    (21, 14.3107, 48.2989, 'Lentos / Donaulaende Linz - duplicate'),
    (22, 14.29669, 48.31185, 'Untere Donaulände 24–28, 4020 Linz, Austria');

-- =========================
-- PARTIES
-- =========================
-- Party dates are relative to the seed day and spread over the next four weeks (1-28 days),
-- so a fresh database always shows upcoming parties. Party 4 ended a day ago (gallery tests);
-- parties 13 and 14 stay within two weeks for the date filter.
INSERT INTO party (
    id,
    host_user_id,
    location_id,
    title,
    theme,
    time_start,
    time_end,
    max_people,
    min_age,
    max_age,
    website,
    description,
    fee,
    created_at,
    visibility
) VALUES
    (1, 1, 1, 'Afterwork at Main Square', 'Afterwork', CURRENT_DATE + INTERVAL '1 days 18:30', CURRENT_DATE + INTERVAL '1 days 23:30', 80, 18, 45, 'https://partyhub.local/afterwork-hauptplatz', 'Start casual, meet people and continue together afterwards.', 0.00, '2026-04-25 16:00:00', 'PUBLIC'),
    (2, 2, 2, 'Tabakfabrik Techno Session', 'Techno', CURRENT_DATE + INTERVAL '11 days 22:00', CURRENT_DATE + INTERVAL '12 days 04:30', 180, 18, 40, 'https://partyhub.local/tabakfabrik-techno', 'Night with fast sound, fog and warehouse vibes.', 14.00, '2026-04-26 11:20:00', 'PUBLIC'),
    (3, 3, 3, 'Sunset Beats at Danube Waterfront', 'Open-Air', CURRENT_DATE + INTERVAL '6 days 17:00', CURRENT_DATE + INTERVAL '6 days 23:00', 150, 18, 38, 'https://partyhub.local/donau-sunset', 'Open-air set right at the Danube with drinks and street food.', 6.00, '2026-04-26 18:40:00', 'PUBLIC'),
    -- Gallery upload tests use this recently ended party.
    (4, 4, 4, 'Private Birthday in Leonding', 'Birthday', LOCALTIMESTAMP - INTERVAL '30 hours', LOCALTIMESTAMP - INTERVAL '24 hours', 35, 18, 40, NULL, 'Birthday celebration in a small circle with playlist and BBQ.', 0.00, '2026-04-27 09:00:00', 'PRIVATE'),
    (5, 5, 5, 'Cocktail Night at the Theater', 'Cocktails', CURRENT_DATE + INTERVAL '5 days 20:00', CURRENT_DATE + INTERVAL '6 days 01:30', 70, 21, 50, 'https://partyhub.local/musiktheater-cocktails', 'Dress up, great drinks and relaxed lounge music.', 12.00, '2026-04-27 14:15:00', 'PUBLIC'),
    (6, 6, 6, 'Student Night PlusCity', 'Student', CURRENT_DATE + INTERVAL '18 days 20:30', CURRENT_DATE + INTERVAL '19 days 02:00', 120, 18, 30, 'https://partyhub.local/student-pluscity', 'Cheap drinks, lots of movement and a young crowd.', 5.00, '2026-04-27 19:30:00', 'PUBLIC'),
    (7, 7, 7, 'Postlingberg Sundowner', 'Chill', CURRENT_DATE + INTERVAL '8 days 18:00', CURRENT_DATE + INTERVAL '8 days 23:00', 60, 18, 45, NULL, 'Sunset, picnic blankets and calm house sound.', 0.00, '2026-04-28 08:10:00', 'PUBLIC'),
    (8, 8, 8, 'Port District Indie Night', 'Indie', CURRENT_DATE + INTERVAL '15 days 21:00', CURRENT_DATE + INTERVAL '16 days 02:30', 90, 18, 39, 'https://partyhub.local/hafen-indie', 'Small stage, live acts and DJ set afterwards until late.', 9.00, '2026-04-28 09:45:00', 'PUBLIC'),
    (9, 9, 9, 'Private Dinner Party in Steyregg', 'Dinner', CURRENT_DATE + INTERVAL '24 days 18:30', CURRENT_DATE + INTERVAL '24 days 23:30', 20, 20, 45, NULL, 'Invitation only, good food and living room dance floor afterwards.', 0.00, '2026-04-28 10:10:00', 'PRIVATE'),
    (10, 10, 10, 'JKU Semester Kickoff', 'Campus', CURRENT_DATE + INTERVAL '22 days 19:00', CURRENT_DATE + INTERVAL '23 days 01:00', 200, 18, 32, 'https://partyhub.local/jku-kickoff', 'Semester start with DJ, photo booth and lots of new faces.', 4.00, '2026-04-28 11:00:00', 'PUBLIC'),
    (11, 1, 16, 'Graduation Gala', 'School Party', CURRENT_DATE + INTERVAL '2 days 18:00', CURRENT_DATE + INTERVAL '2 days 23:30', 120, 16, 28, 'https://www.htl-leonding.at', 'From classroom to red carpet. We celebrate our graduation with style, glamour and glory. Dress to impress!', 7.50, '2026-04-28 19:59:00', 'PUBLIC'),
    (12, 2, 12, 'Carla''s 18th Birthday', 'Birthday Party',CURRENT_DATE + INTERVAL '26 days 18:00', CURRENT_DATE + INTERVAL '26 days 23:30', 18, 17,20,'https://partyhub.local/carlaparty','Carla''s Birthday Party', 0.00,'2026-04-25 16:00:00', 'PUBLIC'),
    -- Filter test data: within 2 weeks
    (13, 1, 13, 'Jazz Night Next Week', 'Jazz', CURRENT_DATE + INTERVAL '7 days 20:00', CURRENT_DATE + INTERVAL '7 days 23:00', 100, NULL, NULL, 'https://partyhub.local/jazz', 'Smooth jazz evening with local artists.', 0.00, '2026-04-28 10:00:00', 'PUBLIC'),
    (14, 3, 14, 'Spring Party May Weekend', 'Festival', CURRENT_DATE + INTERVAL '13 days 15:00', CURRENT_DATE + INTERVAL '13 days 23:00', 300, 16, 40, 'https://partyhub.local/spring', 'All-day festival at the Danube with music, food and fun.', 0.00, '2026-04-27 10:00:00', 'PUBLIC'),
    -- Filter test data: Free parties
    (15, 5, 15, 'Free House Music Session', 'House', CURRENT_DATE + INTERVAL '9 days 22:00', CURRENT_DATE + INTERVAL '10 days 04:00', 200, 18, 50, 'https://partyhub.local/free-house', 'Free entry, fun beats and great people.', 0.00, '2026-04-27 10:00:00', 'PUBLIC'),
    -- Filter test data: Age restricted parties
    (16, 6, 22, 'Over 30s Cocktail Lounge', 'Cocktails', CURRENT_DATE + INTERVAL '28 days 20:00', CURRENT_DATE + INTERVAL '29 days 01:00', 80, 30, NULL, 'https://partyhub.local/over30', 'Sophisticated cocktails for the mature crowd.', 15.00, '2026-04-28 10:00:00', 'PUBLIC'),
    (17, 7, 17, 'Teen Movie Night', 'Movie', CURRENT_DATE + INTERVAL '10 days 19:00', CURRENT_DATE + INTERVAL '10 days 21:30', 50, 13, 19, 'https://partyhub.local/teen', 'Movie screening for teenagers with snacks.', 0.00, '2026-04-28 10:00:00', 'PUBLIC'),
    -- Filter test data: Distance filtering (various locations)
    (18, 8, 18, 'Hauptplatz Techno Rave', 'Techno', CURRENT_DATE + INTERVAL '16 days 23:00', CURRENT_DATE + INTERVAL '17 days 05:00', 250, 18, 40, 'https://partyhub.local/rave', 'Electric beats at the main square.', 12.00, '2026-04-28 10:00:00', 'PUBLIC'),
    (19, 9, 19, 'PlusCity Spring Shopping Party', 'Shopping', CURRENT_DATE + INTERVAL '4 days 14:00', CURRENT_DATE + INTERVAL '4 days 20:00', 150, 16, 45, 'https://partyhub.local/pluscity', 'Shop, eat, party at the mall.', 0.00, '2026-04-28 10:00:00', 'PUBLIC'),
    -- Filter test data: Text search matches
    (20, 10, 20, 'Electronic Music Festival Weekend', 'Electronic', CURRENT_DATE + INTERVAL '20 days 16:00', CURRENT_DATE + INTERVAL '21 days 04:00', 400, 16, 60, 'https://partyhub.local/festival', 'Two-day electronic music festival with world-class DJs. Search for electronic or festival!', 25.00, '2026-04-28 10:00:00', 'PUBLIC'),
    (21, 2, 21, 'Wellness & Yoga Party', 'Wellness', CURRENT_DATE + INTERVAL '3 days 09:00', CURRENT_DATE + INTERVAL '3 days 13:00', 60, 18, NULL, 'https://partyhub.local/yoga', 'Morning yoga session followed by healthy breakfast and smoothies. Search for wellness or yoga!', 8.00, '2026-04-28 10:00:00', 'PUBLIC');

-- =========================
-- PARTY ATTENDEES
-- =========================
INSERT INTO party_user (party_id, user_id) VALUES
    (1, 2), (1, 3), (1, 7),
    (2, 1), (2, 5), (2, 8),
    (3, 2), (3, 6), (3, 10),
    (4, 1), (4, 5),
    (5, 3), (5, 7), (5, 9),
    (6, 2), (6, 4), (6, 10),
    (7, 1), (7, 8),
    (8, 3), (8, 6), (8, 10),
    (9, 5), (9, 7),
    (10, 1), (10, 2), (10, 4), (10, 6),
    (11, 2), (11, 3), (11, 4), (11, 5), (11, 6),
    (12, 1), (12, 3),
    -- Test data attendees
    (13, 1), (13, 4),
    (14, 2), (14, 5), (14, 8),
    (15, 3), (15, 6),
    (16, 7), (16, 9),
    (17, 1), (17, 10),
    (18, 2), (18, 4), (18, 8),
    (19, 3), (19, 5), (19, 7),
    (20, 1), (20, 6), (20, 9),
    (21, 2), (21, 10);

-- =========================
-- MEDIA
-- =========================
-- Item 6 has no uploaded_at on purpose: it shows how photos from before the column existed look.
INSERT INTO media (id, party_id, user_id, file, uploaded_at) VALUES
    (1, 1, 1, 'party1/demo.webp', '2026-04-29 21:15:00'),
    (2, 2, 2, 'party2/demo.webp', '2026-04-30 01:40:00'),
    (3, 3, 3, 'party3/demo.webp', '2026-04-30 19:05:00'),
    (4, 5, 5, 'party5/demo.webp', '2026-05-01 22:30:00'),
    (5, 8, 8, 'party8/demo.webp', '2026-05-02 23:50:00'),
    (6, 10, 10, 'party10/demo.webp', NULL);

-- =========================
-- INVITATIONS
-- =========================
INSERT INTO invitation (id, sender_id, recipient_id, party_id, status) VALUES
    (1, 4, 2, 4, 'PENDING'),
    (2, 4, 8, 4, 'PENDING'),
    (3, 9, 1, 9, 'PENDING'),
    (4, 9, 3, 9, 'PENDING'),
    (5, 1, 2, 11, 'ACCEPTED'),
    (6, 1, 3, 11, 'ACCEPTED'),
    (7, 1, 4, 11, 'ACCEPTED'),
    (8, 1, 5, 11, 'ACCEPTED'),
    (9, 1, 6, 11, 'ACCEPTED');

-- =========================
-- NOTIFICATIONS
-- =========================
INSERT INTO notification (id, recipient_id, sender_id, party_id, status, created_at, message) VALUES
    (1, 2, 4, 4, 'UNREAD', '2026-04-27 09:05:00', 'Michael Wagner invited you to the party "Private Birthday in Leonding"'),
    (2, 8, 4, 4, 'READ', '2026-04-27 09:06:00', 'Michael Wagner invited you to the party "Private Birthday in Leonding"'),
    (3, 1, 9, 9, 'UNREAD', '2026-04-28 10:15:00', 'Nina Fischer invited you to the party "Private Dinner Party in Steyregg"'),
    (4, 3, 9, 9, 'UNREAD', '2026-04-28 10:16:00', 'Nina Fischer invited you to the party "Private Dinner Party in Steyregg"'),
    (5, 7, 5, 5, 'READ', '2026-04-28 12:00:00', '"Cocktail Night at the Theater" was updated: Dress up, great drinks and relaxed lounge music.'),
    (6, 4, 1, 11, 'READ', '2026-04-28 19:59:00', 'Victoria Vejmelek invited you to the party "Graduation Gala"'),
    (7, 5, 1, 11, 'READ', '2026-04-28 19:59:00', 'Victoria Vejmelek invited you to the party "Graduation Gala"'),
    (8, 6, 1, 11, 'READ', '2026-04-28 19:59:00', 'Victoria Vejmelek invited you to the party "Graduation Gala"');

-- =========================
-- FOLLOWS
-- =========================
INSERT INTO follow (user1_id, user2_id, status_id) VALUES
    (1, 2, 2),
    (2, 1, 2),
    (1, 3, 2),
    (3, 1, 2),
    (2, 4, 1),
    (3, 5, 2),
    (4, 8, 2),
    (5, 9, 2),
    (6, 10, 1),
    (7, 1, 2),
    (8, 2, 3),
    (10, 6, 2);

-- =========================
-- QR LOGIN
-- =========================
INSERT INTO qr_login (id, token, userId, expiresAt, used, mobileToken, mobileTokenExpiresAt) VALUES
    (1, 'qr-login-anna-20260501', 1, '2026-05-01 18:00:00+00', false, 'mobile-anna-20260501', '2026-05-01 18:10:00+00'),
    (2, 'qr-login-michael-20260501', 2, '2026-05-01 18:05:00+00', true, 'mobile-michael-20260501', '2026-05-01 18:15:00+00'),
    (3, 'qr-login-nina-20260502', 9, '2026-05-02 19:00:00+00', false, NULL, NULL);

-- =========================
-- SEQUENCES RESET
-- =========================
PERFORM setval('users_id_seq', COALESCE((SELECT MAX(id) FROM users), 1), true);
PERFORM setval('profile_picture_id_seq', COALESCE((SELECT MAX(id) FROM profile_picture), 1), true);
PERFORM setval('user_location_id_seq', COALESCE((SELECT MAX(id) FROM user_location), 1), true);
PERFORM setval('location_id_seq', COALESCE((SELECT MAX(id) FROM location), 1), true);
-- =========================
-- BRING-ALONG LIST (Graduation Gala: host 1, attendees 2-6)
-- =========================
INSERT INTO bring_along_item (party_id, name, unit, quantity, created_at) VALUES
    (11, 'Chips', 'Packung', 3, '2026-10-20 10:00:00'),
    (11, 'Cola', 'Flaschen', 4, '2026-10-20 10:01:00'),
    (11, 'Pappbecher', 'Stk.', 50, '2026-10-20 10:02:00');

INSERT INTO bring_along_pledge (item_id, user_id, quantity) VALUES
    ((SELECT id FROM bring_along_item WHERE party_id = 11 AND name = 'Chips'), 2, 1),
    ((SELECT id FROM bring_along_item WHERE party_id = 11 AND name = 'Chips'), 3, 2),
    ((SELECT id FROM bring_along_item WHERE party_id = 11 AND name = 'Cola'), 4, 2);

PERFORM setval('party_id_seq', COALESCE((SELECT MAX(id) FROM party), 1), true);
PERFORM setval('media_id_seq', COALESCE((SELECT MAX(id) FROM media), 1), true);
PERFORM setval('invitation_id_seq', COALESCE((SELECT MAX(id) FROM invitation), 1), true);
PERFORM setval('notification_id_seq', COALESCE((SELECT MAX(id) FROM notification), 1), true);
PERFORM setval('qr_login_id_seq', COALESCE((SELECT MAX(id) FROM qr_login), 1), true);

-- =========================
-- HOST DASHBOARD (relative to now, so the time ranges always have data)
-- =========================
UPDATE users SET gender = v.gender, birth_date = v.birth_date::date
FROM (VALUES
    (1, 'FEMALE', '2007-03-14'),
    (2, 'FEMALE', '2008-01-22'),
    (3, 'FEMALE', '2001-06-05'),
    (4, 'MALE', '1996-09-30'),
    (5, 'FEMALE', '1990-12-01'),
    (6, 'MALE', '2004-04-18'),
    (7, 'DIVERSE', '1999-07-27'),
    (8, 'MALE', NULL),
    (9, 'NOT_SPECIFIED', '2003-02-11'),
    (10, NULL, NULL)
) AS v(id, gender, birth_date)
WHERE users.id = v.id;

-- Victoria's parties were created within the last months, so every dashboard range has parties.
UPDATE party SET created_at = LOCALTIMESTAMP - v.age
FROM (VALUES
    (11, INTERVAL '130 days'),
    (1, INTERVAL '95 days'),
    (13, INTERVAL '20 days')
) AS v(id, age)
WHERE party.id = v.id;

-- Victoria's private party: almost full, with accepted, declined and pending invitations.
INSERT INTO party (id, host_user_id, location_id, title, theme, time_start, time_end, max_people, min_age, max_age,
                   website, description, fee, created_at, visibility) VALUES
    (22, 1, 2, 'Rooftop Birthday Dinner', 'Birthday', LOCALTIMESTAMP + INTERVAL '10 days',
     LOCALTIMESTAMP + INTERVAL '10 days 5 hours', 8, 18, NULL, NULL,
     'Small birthday dinner on the rooftop, invitation only.', 0.00, LOCALTIMESTAMP - INTERVAL '12 days', 'PRIVATE');

INSERT INTO party_user (party_id, user_id) VALUES
    (22, 2), (22, 3), (22, 5), (22, 6), (22, 9), (22, 10);

INSERT INTO invitation (id, sender_id, recipient_id, party_id, status) VALUES
    (10, 1, 2, 22, 'ACCEPTED'),
    (11, 1, 3, 22, 'ACCEPTED'),
    (12, 1, 5, 22, 'ACCEPTED'),
    (13, 1, 6, 22, 'ACCEPTED'),
    (14, 1, 9, 22, 'ACCEPTED'),
    (15, 1, 10, 22, 'ACCEPTED'),
    (16, 1, 4, 22, 'DECLINED'),
    (17, 1, 8, 22, 'DECLINED'),
    (18, 1, 7, 22, 'PENDING');

-- Favorites decide the top party when two parties have the same number of guests.
INSERT INTO favorite (user_id, party_id) VALUES
    (2, 11), (3, 11), (7, 11),
    (2, 22), (5, 22), (9, 22), (10, 22),
    (4, 1);

PERFORM setval('party_id_seq', COALESCE((SELECT MAX(id) FROM party), 1), true);
PERFORM setval('invitation_id_seq', COALESCE((SELECT MAX(id) FROM invitation), 1), true);

-- Pending follow requests (Carla -> Michael, Lukas -> Elias) with the time they were sent.
UPDATE follow SET requested_at = LOCALTIMESTAMP - INTERVAL '3 hours' WHERE user1_id = 2 AND user2_id = 4;
UPDATE follow SET requested_at = LOCALTIMESTAMP - INTERVAL '2 days' WHERE user1_id = 6 AND user2_id = 10;

-- Followers of Victoria (user 1): 2, 3 and 7 are current; 9 and 10 followed and left again.
INSERT INTO follow_event (follower_id, followed_id, type, occurred_at) VALUES
    (2, 1, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '150 days'),
    (3, 1, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '62 days'),
    (9, 1, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '40 days'),
    (9, 1, 'UNFOLLOWED', LOCALTIMESTAMP - INTERVAL '21 days'),
    (7, 1, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '10 days'),
    (10, 1, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '4 days'),
    (10, 1, 'UNFOLLOWED', LOCALTIMESTAMP - INTERVAL '1 day'),
    (1, 2, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '149 days'),
    (1, 3, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '60 days'),
    -- More short-lived followers, so gains and losses show up in every range
    (4, 1, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '100 days'),
    (4, 1, 'UNFOLLOWED', LOCALTIMESTAMP - INTERVAL '70 days'),
    (6, 1, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '45 days'),
    (6, 1, 'UNFOLLOWED', LOCALTIMESTAMP - INTERVAL '8 days'),
    (8, 1, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '27 days'),
    (8, 1, 'UNFOLLOWED', LOCALTIMESTAMP - INTERVAL '14 days'),
    (5, 1, 'FOLLOWED', LOCALTIMESTAMP - INTERVAL '3 days'),
    (5, 1, 'UNFOLLOWED', LOCALTIMESTAMP - INTERVAL '2 days');

-- Joins to Victoria's parties 1, 11 and 13; user 8 joined party 1 and left again.
INSERT INTO attendance_event (party_id, user_id, type, occurred_at) VALUES
    (11, 2, 'JOINED', LOCALTIMESTAMP - INTERVAL '120 days'),
    (11, 3, 'JOINED', LOCALTIMESTAMP - INTERVAL '75 days'),
    (11, 4, 'JOINED', LOCALTIMESTAMP - INTERVAL '33 days'),
    (11, 5, 'JOINED', LOCALTIMESTAMP - INTERVAL '25 days'),
    (11, 6, 'JOINED', LOCALTIMESTAMP - INTERVAL '12 days'),
    (1, 2, 'JOINED', LOCALTIMESTAMP - INTERVAL '90 days'),
    (1, 3, 'JOINED', LOCALTIMESTAMP - INTERVAL '18 days'),
    (1, 8, 'JOINED', LOCALTIMESTAMP - INTERVAL '9 days'),
    (1, 8, 'LEFT', LOCALTIMESTAMP - INTERVAL '6 days'),
    (1, 7, 'JOINED', LOCALTIMESTAMP - INTERVAL '5 days'),
    (13, 4, 'JOINED', LOCALTIMESTAMP - INTERVAL '2 days'),
    -- Private Rooftop Birthday Dinner (party 22); user 4 joined first and then declined
    (22, 2, 'JOINED', LOCALTIMESTAMP - INTERVAL '11 days'),
    (22, 3, 'JOINED', LOCALTIMESTAMP - INTERVAL '11 days'),
    (22, 4, 'JOINED', LOCALTIMESTAMP - INTERVAL '10 days'),
    (22, 4, 'LEFT', LOCALTIMESTAMP - INTERVAL '7 days'),
    (22, 5, 'JOINED', LOCALTIMESTAMP - INTERVAL '9 days'),
    (22, 6, 'JOINED', LOCALTIMESTAMP - INTERVAL '6 days'),
    (22, 9, 'JOINED', LOCALTIMESTAMP - INTERVAL '4 days'),
    (22, 10, 'JOINED', LOCALTIMESTAMP - INTERVAL '1 day');

-- =========================
-- PRIVACY AND BLOCKS (settings page)
-- =========================
-- Accounts that existed before the settings page are private (see V12); mia_steiner shows a
-- public account that anyone can follow directly. Open requests: carla -> michael, lukas -> elias.
UPDATE users SET is_private = (id <> 7);

-- nina_fischer blocked elias_berger
INSERT INTO user_block (blocker_id, blocked_id, created_at) VALUES
    (9, 10, NOW() - INTERVAL '3 days');
END;
$partyhub_seed$;
