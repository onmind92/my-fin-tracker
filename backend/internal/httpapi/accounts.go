package httpapi

import (
	"net/http"

	"finance-tracker/backend/internal/store"
	"github.com/go-chi/chi/v5"
)

func (s *Server) listAccounts(w http.ResponseWriter, r *http.Request) {
	items, err := s.store.ListAccounts(r.Context(), userID(r), false)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}

func (s *Server) getAccount(w http.ResponseWriter, r *http.Request) {
	item, err := s.store.GetAccount(r.Context(), userID(r), chi.URLParam(r, "id"))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func (s *Server) createAccount(w http.ResponseWriter, r *http.Request) {
	var in store.CreateAccountInput
	if !decode(w, r, &in) {
		return
	}
	item, err := s.store.CreateAccount(r.Context(), userID(r), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 201, item)
}

func (s *Server) updateAccount(w http.ResponseWriter, r *http.Request) {
	var in store.UpdateAccountInput
	if !decode(w, r, &in) {
		return
	}
	item, err := s.store.UpdateAccount(r.Context(), userID(r), chi.URLParam(r, "id"), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func (s *Server) listCategories(w http.ResponseWriter, r *http.Request) {
	items, err := s.store.ListCategories(r.Context(), userID(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}
