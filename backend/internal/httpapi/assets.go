package httpapi

import (
	"net/http"

	"finance-tracker/backend/internal/store"
	"github.com/go-chi/chi/v5"
)

func (s *Server) listAssets(w http.ResponseWriter, r *http.Request) {
	assets, err := s.store.ListAssets(r.Context(), userID(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, assets)
}
func (s *Server) saveAsset(w http.ResponseWriter, r *http.Request) {
	var in store.AssetInput
	if !decode(w, r, &in) {
		return
	}
	id, err := s.store.SaveAsset(r.Context(), userID(r), chi.URLParam(r, "id"), in, userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]string{"id": id})
}
func (s *Server) saveCategory(w http.ResponseWriter, r *http.Request) {
	var in store.CategoryInput
	if !decode(w, r, &in) {
		return
	}
	id, err := s.store.SaveCategory(r.Context(), userID(r), chi.URLParam(r, "id"), in)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]string{"id": id})
}
