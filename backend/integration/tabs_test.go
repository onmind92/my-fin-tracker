//go:build integration

package integration

import (
	"encoding/json"
	"testing"
)

func TestTabsShareSessionWithoutRotatingCSRF(t *testing.T) {
	h := testRouter(t, webOrigin)
	owner := register(t, h, "tabs@example.com")
	other := register(t, h, "other@example.com")
	read := func() string {
		w := send(t, h, owner, "GET", "/auth/me", "", 200)
		var r struct {
			Token string `json:"csrf_token"`
		}
		if json.Unmarshal(w.Body.Bytes(), &r) != nil || r.Token == "" || r.Token == owner.cookie.Value {
			t.Fatal("missing or invalid token")
		}
		return r.Token
	}
	tab := httpSession{cookie: owner.cookie, csrf: read()}
	if read() != tab.csrf || owner.csrf != tab.csrf {
		t.Fatal("reading the profile rotated the session token")
	}
	const body = `{"name":"Card","type":"card","currency":"RUB"}`
	send(t, h, owner, "POST", "/accounts", body, 201)
	send(t, h, tab, "POST", "/accounts", body, 201)
	wrong := httpSession{cookie: other.cookie, csrf: tab.csrf}
	send(t, h, wrong, "POST", "/accounts", body, 403)
	send(t, h, wrong, "GET", "/dashboard", "", 401)
	send(t, h, tab, "POST", "/auth/logout", "", 204)
	send(t, h, owner, "GET", "/dashboard", "", 401)
	send(t, h, other, "GET", "/dashboard", "", 200)
}
