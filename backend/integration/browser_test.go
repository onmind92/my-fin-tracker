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
	frontend := filepath.Join("..", "..", "frontend")
	dist := t.TempDir()
	// Each spec has its own server, session limiter and database schema.
	specs, err := filepath.Glob(filepath.Join(frontend, "e2e", "*.spec.ts"))
	if err != nil || len(specs) == 0 {
		t.Fatal("missing browser specs", err)
	}
	// A relative API URL lets each server reuse the same production build.
	runBrowserScript(t, frontend, "", "build", "--outDir", dist)
	checkPWA(t, dist)
	for _, spec := range specs {
		if filepath.Base(spec) == "demo.spec.ts" {
			// cmd/demo runs this spec against its own seeded API.
			continue
		}
		t.Run(filepath.Base(spec), func(t *testing.T) {
			mux := http.NewServeMux()
			srv := httptest.NewUnstartedServer(mux)
			origin := "http://" + srv.Listener.Addr().String()
			mux.Handle("/api/", testRouter(t, origin))
			mux.Handle("/", http.FileServer(http.Dir(dist)))
			srv.Start()
			t.Cleanup(srv.Close)
			runBrowserScript(t, frontend, srv.URL, "test:browser", filepath.Base(spec))
		})
	}
}

func runBrowserScript(t *testing.T, frontend, origin, script string, args ...string) {
	t.Helper()
	cmd := exec.Command("npm", append([]string{"run", script, "--"}, args...)...)
	cmd.Dir = frontend
	cmd.Env = append(os.Environ(), "DATABASE_URL=", "TEST_DATABASE_URL=", "VITE_API_URL=/", "E2E_BASE_URL="+origin)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		t.Fatalf("npm run %s: %v", script, err)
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
