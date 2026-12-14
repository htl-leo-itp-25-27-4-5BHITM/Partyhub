CREATE TABLE account_deletion (
    digest varchar(64) PRIMARY KEY,
    subject varchar(255),
    issuer varchar(1024),
    files text,
    next_attempt timestamp with time zone
);
CREATE INDEX account_deletion_due ON account_deletion(next_attempt);
