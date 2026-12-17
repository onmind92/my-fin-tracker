package httpapi

import (
	"net/http"

	"finance-tracker/backend/internal/store"
	"github.com/go-chi/chi/v5"
)

func (s *Server) listRecurring(w http.ResponseWriter, r *http.Request) {
	items, err := s.store.ListRecurring(r.Context(), userID(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}

func (s *Server) createRecurring(w http.ResponseWriter, r *http.Request) {
	var in store.RecurringInput
	if !decode(w, r, &in) {
		return
	}
	item, err := s.store.CreateRecurring(r.Context(), userID(r), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 201, item)
}

func (s *Server) updateRecurring(w http.ResponseWriter, r *http.Request) {
	var in store.RecurringInput
	if !decode(w, r, &in) {
		return
	}
	item, err := s.store.UpdateRecurring(r.Context(), userID(r), chi.URLParam(r, "id"), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func (s *Server) disableRecurring(w http.ResponseWriter, r *http.Request) {
	if err := s.store.DisableRecurring(r.Context(), userID(r), chi.URLParam(r, "id")); err != nil {
		s.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) listRecurringExecutions(w http.ResponseWriter, r *http.Request) {
	limit, err := intQuery(r, "limit", 20, 100)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	items, err := s.store.ListRecurringExecutions(r.Context(), userID(r), chi.URLParam(r, "id"), limit)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, items)
}
