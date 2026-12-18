package domain

import "time"

type Asset struct {
	ID      string      `json:"id"`
	UserID  string      `json:"user_id"`
	Name    string      `json:"name"`
	History []Valuation `json:"history"`
}

// Cumulative amounts in kopecks, not changes relative to the prior valuation.
type AssetAmounts struct {
	Invested int64 `json:"invested_minor"`
	Value    int64 `json:"value_minor"`
	Payouts  int64 `json:"payouts_minor"`
	Fees     int64 `json:"fees_minor"`
	Included bool  `json:"included"`
	Archived bool  `json:"archived"`
}
type Valuation struct {
	RecordedAt time.Time `json:"recorded_at"`
	AssetAmounts
}
