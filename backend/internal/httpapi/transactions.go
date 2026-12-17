package httpapi

import (
	"net/http"
	"strings"

	"finance-tracker/backend/internal/store"
	"github.com/go-chi/chi/v5"
)

func (s *Server) listTransactions(w http.ResponseWriter, r *http.Request) {
	limit, err := intQuery(r, "limit", 50, 100)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	offset, err := intQuery(r, "offset", 0, 1_000_000)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	typeFilter := r.URL.Query().Get("type")
	if typeFilter != "" && typeFilter != "income" && typeFilter != "expense" {
		s.fail(w, r, store.ValidationError{Message: "type must be income or expense"})
		return
	}
	items, err := s.store.ListTransactions(r.Context(), userID(r), store.TransactionFilter{Limit: limit, Offset: offset, AccountID: r.URL.Query().Get("account_id"), Type: typeFilter})
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}

func (s *Server) getTransaction(w http.ResponseWriter, r *http.Request) {
	item, err := s.store.GetTransaction(r.Context(), userID(r), chi.URLParam(r, "id"))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func (s *Server) createTransaction(w http.ResponseWriter, r *http.Request) {
	var in store.CreateTransactionInput
	if !decode(w, r, &in) {
		return
	}
	if in.Description != nil {
		v := strings.TrimSpace(*in.Description)
		in.Description = &v
	}
	item, err := s.store.CreateTransaction(r.Context(), userID(r), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 201, item)
}

func (s *Server) updateTransaction(w http.ResponseWriter, r *http.Request) {
	var in store.UpdateTransactionInput
	if !decode(w, r, &in) {
		return
	}
	item, err := s.store.UpdateTransaction(r.Context(), userID(r), chi.URLParam(r, "id"), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func (s *Server) deleteTransaction(w http.ResponseWriter, r *http.Request) {
	if err := s.store.DeleteTransaction(r.Context(), userID(r), chi.URLParam(r, "id")); err != nil {
		s.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
