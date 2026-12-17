package httpapi

import (
	"net/http"

	"finance-tracker/backend/internal/quickentry"
	"finance-tracker/backend/internal/store"
	"github.com/go-chi/chi/v5"
)

func (s *Server) listTemplates(w http.ResponseWriter, r *http.Request) {
	items, err := s.store.ListTemplates(r.Context(), userID(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}

func (s *Server) createTemplate(w http.ResponseWriter, r *http.Request) {
	var in store.TemplateInput
	if !decode(w, r, &in) {
		return
	}
	item, err := s.store.CreateTemplate(r.Context(), userID(r), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 201, item)
}

func (s *Server) updateTemplate(w http.ResponseWriter, r *http.Request) {
	var in store.TemplateInput
	if !decode(w, r, &in) {
		return
	}
	item, err := s.store.UpdateTemplate(r.Context(), userID(r), chi.URLParam(r, "id"), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func (s *Server) deleteTemplate(w http.ResponseWriter, r *http.Request) {
	if err := s.store.DeleteTemplate(r.Context(), userID(r), chi.URLParam(r, "id")); err != nil {
		s.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) parseQuickEntry(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Text string `json:"text"`
	}
	if !decode(w, r, &input) {
		return
	}
	categories, err := s.store.ListCategories(r.Context(), userID(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	accounts, err := s.store.ListAccounts(r.Context(), userID(r), false)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	catalog := quickentry.Catalog{Categories: make([]quickentry.Category, 0, len(categories)), Accounts: make([]quickentry.Account, 0, len(accounts))}
	for _, item := range categories {
		catalog.Categories = append(catalog.Categories, quickentry.Category{ID: item.ID, Name: item.Name, Type: item.Type})
	}
	for _, item := range accounts {
		catalog.Accounts = append(catalog.Accounts, quickentry.Account{ID: item.ID, Name: item.Name, Type: item.Type, Active: item.IsActive})
	}
	writeJSON(w, 200, quickentry.Parse(input.Text, catalog, userNow(r)))
}
