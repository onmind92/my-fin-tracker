CREATE TABLE anomaly_feedback (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    transaction_id UUID REFERENCES transactions(id) ON DELETE CASCADE,
    version TEXT NOT NULL,
    verdict TEXT NOT NULL CHECK (verdict IN ('expected', 'unusual', 'pending')),
    PRIMARY KEY (user_id, item_id),
    CHECK ((transaction_id IS NULL AND item_id LIKE 'demo-%') OR
           (transaction_id IS NOT NULL AND item_id = transaction_id::text))
);
