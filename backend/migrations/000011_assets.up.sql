CREATE TABLE assets (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80)
);
CREATE INDEX assets_owner ON assets(user_id);

CREATE TABLE asset_valuations (
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    recorded_at TIMESTAMPTZ NOT NULL,
    invested_minor BIGINT NOT NULL CHECK (invested_minor BETWEEN 0 AND 100000000000000),
    value_minor BIGINT NOT NULL CHECK (value_minor BETWEEN 0 AND 100000000000000),
    payouts_minor BIGINT NOT NULL CHECK (payouts_minor BETWEEN 0 AND 100000000000000),
    fees_minor BIGINT NOT NULL CHECK (fees_minor BETWEEN 0 AND 100000000000000),
    included BOOLEAN NOT NULL,
    archived BOOLEAN NOT NULL,
    PRIMARY KEY (asset_id, recorded_at),
    CHECK (NOT (included AND archived))
);
