//go:build integration && browser

package integration

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

// Use one loopback origin for the compiled SPA and the API. No existing app
// server or database schema is reused, even if a developer has one running.
func TestBrowserLedger(t *testing.T) {
	mux := http.NewServeMux()
	srv := httptest.NewUnstartedServer(mux)
	origin := "http://" + srv.Listener.Addr().String()
	mux.Handle("/api/", testRouter(t, origin))
	frontend := filepath.Join("..", "..", "frontend")
	dist := t.TempDir()
	mux.Handle("/", http.FileServer(http.Dir(dist)))
	srv.Start()
	t.Cleanup(srv.Close)

	for _, script := range []string{"build", "test:browser"} {
		args := []string{"run", script}
		if script == "build" {
			args = append(args, "--", "--outDir", dist)
		}
		cmd := exec.Command("npm", args...)
		cmd.Dir = frontend
		cmd.Env = append(os.Environ(), "DATABASE_URL=", "TEST_DATABASE_URL=", "VITE_API_URL="+srv.URL, "E2E_BASE_URL="+srv.URL)
		cmd.Stdout = os.Stdout
		cmd.Stderr = os.Stderr
		if err := cmd.Run(); err != nil {
			t.Fatalf("npm run %s: %v", script, err)
		}
		if script == "build" {
			checkPWA(t, dist)
		}
	}
}

func checkPWA(t *testing.T, dist string) {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(dist, "manifest.webmanifest"))
	if err != nil {
		t.Fatal(err)
	}
	var manifest struct {
		Display  string
		StartURL string `json:"start_url"`
		Icons    []struct{ Src string }
	}
	if err := json.Unmarshal(raw, &manifest); err != nil || manifest.Display != "standalone" || manifest.StartURL != "/" || len(manifest.Icons) == 0 {
		t.Fatalf("unexpected PWA manifest: %s", raw)
	}
	assets := []string{"sw.js", "index.html"}
	for _, icon := range manifest.Icons {
		assets = append(assets, icon.Src)
	}
	for _, asset := range assets {
		info, err := os.Stat(filepath.Join(dist, asset))
		if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
			t.Errorf("missing or empty PWA file %q", asset)
		}
	}
}
