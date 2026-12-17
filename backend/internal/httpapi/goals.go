package httpapi

import (
	"net/http"

	"finance-tracker/backend/internal/store"
	"github.com/go-chi/chi/v5"
)

func (s *Server) listGoals(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	if status != "" && status != "active" && status != "completed" && status != "archived" {
		s.fail(w, r, store.ValidationError{Message: "invalid goal status"})
		return
	}
	items, err := s.store.ListGoals(r.Context(), userID(r), status, userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}

func (s *Server) getGoal(w http.ResponseWriter, r *http.Request) {
	item, err := s.store.GetGoal(r.Context(), userID(r), chi.URLParam(r, "id"), userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func (s *Server) createGoal(w http.ResponseWriter, r *http.Request) {
	var in store.CreateGoalInput
	if !decode(w, r, &in) {
		return
	}
	item, err := s.store.CreateGoal(r.Context(), userID(r), in, userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 201, item)
}

func (s *Server) updateGoal(w http.ResponseWriter, r *http.Request) {
	var in store.UpdateGoalInput
	if !decode(w, r, &in) {
		return
	}
	item, err := s.store.UpdateGoal(r.Context(), userID(r), chi.URLParam(r, "id"), in, userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func (s *Server) archiveGoal(w http.ResponseWriter, r *http.Request) {
	if err := s.store.ArchiveGoal(r.Context(), userID(r), chi.URLParam(r, "id")); err != nil {
		s.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
