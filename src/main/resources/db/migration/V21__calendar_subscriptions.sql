CREATE TABLE calendar_subscription (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE
);

ALTER TABLE party ADD COLUMN updated_at TIMESTAMP WITH TIME ZONE;

DROP TABLE google_calendar_delivery;
DROP TABLE google_calendar_connection;
