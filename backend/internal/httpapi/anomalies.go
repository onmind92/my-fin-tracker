package httpapi

import (
	"net/http"

	"finance-tracker/backend/internal/store"
	"github.com/go-chi/chi/v5"
)

func (s *Server) anomalies(w http.ResponseWriter, r *http.Request) {
	source := r.URL.Query().Get("source")
	if source != "" && source != "ledger" && source != "demo" {
		s.fail(w, r, store.ValidationError{Message: "invalid source"})
		return
	}
	report, err := s.store.Anomalies(r.Context(), userID(r), userNow(r), source == "demo")
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, report)
}

func (s *Server) reviewAnomaly(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Source  string `json:"source"`
		Version string `json:"version"`
		Verdict string `json:"verdict"`
	}
	if !decode(w, r, &input) {
		return
	}
	if (input.Source != "ledger" && input.Source != "demo") || input.Version == "" {
		s.fail(w, r, store.ValidationError{Message: "source and version required"})
		return
	}
	err := s.store.ReviewAnomaly(r.Context(), userID(r), userNow(r), input.Source == "demo", chi.URLParam(r, "id"), input.Version, input.Verdict)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
