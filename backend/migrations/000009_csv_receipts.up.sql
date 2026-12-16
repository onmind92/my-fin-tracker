CREATE TABLE csv_receipts (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    upload_id UUID NOT NULL,
    selection_hash BYTEA NOT NULL,
    imported INTEGER NOT NULL CHECK (imported > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, upload_id)
);
