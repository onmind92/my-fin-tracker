package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"

	"finance-tracker/backend/internal/exportdata"
	"finance-tracker/backend/internal/importdata"
	"finance-tracker/backend/internal/store"
	"github.com/google/uuid"
)

type importSession struct {
	UserID, Kind       string
	Expires            time.Time
	CSV                []byte
	UploadID, Timezone string
	Mapping            importdata.Mapping
	Rows               map[int]store.ImportTransaction
	Archive            *exportdata.Archive
}
type importSessions struct {
	mu     sync.Mutex
	values map[string]importSession
}

func newImportSessions() *importSessions { return &importSessions{values: map[string]importSession{}} }
func (m *importSessions) put(value importSession) string {
	m.mu.Lock()
	now := time.Now()
	for key, item := range m.values {
		if item.Expires.Before(now) {
			delete(m.values, key)
		}
	}
	token := uuid.NewString()
	value.Expires = now.Add(15 * time.Minute)
	m.values[token] = value
	m.mu.Unlock()
	time.AfterFunc(15*time.Minute, func() { m.remove(token) })
	return token
}
func (m *importSessions) get(token, userID, kind string) (importSession, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	value, ok := m.values[token]
	if !ok || value.UserID != userID || value.Kind != kind || value.Expires.Before(time.Now()) {
		return importSession{}, false
	}
	return value, true
}

// Each analysis consumes the previous token without extending its lifetime.
func (m *importSessions) revise(token string, value importSession) (string, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.values[token]; !ok || !time.Now().Before(value.Expires) {
		return "", false
	}
	delete(m.values, token)
	next := uuid.NewString()
	m.values[next] = value
	time.AfterFunc(time.Until(value.Expires), func() { m.remove(next) })
	return next, true
}
func (m *importSessions) remove(token string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.values, token)
}

type csvPreviewRequest struct {
	Token   string             `json:"token"`
	Mapping importdata.Mapping `json:"mapping"`
}
type csvRowPreview struct {
	Index       int       `json:"index"`
	Date        time.Time `json:"date"`
	Type        string    `json:"type"`
	AmountMinor int64     `json:"amount_minor"`
	Description string    `json:"description"`
	Category    string    `json:"category"`
	Status      string    `json:"status"`
}

func readLimited(w http.ResponseWriter, r *http.Request) ([]byte, error) {
	return io.ReadAll(http.MaxBytesReader(w, r.Body, 10<<20))
}
func (s *Server) csvPreview(w http.ResponseWriter, r *http.Request) {
	if strings.Contains(r.Header.Get("Content-Type"), "application/json") {
		var request csvPreviewRequest
		if !decode(w, r, &request) {
			return
		}
		session, ok := s.imports.get(request.Token, userID(r), "csv")
		if !ok {
			writeJSON(w, http.StatusGone, map[string]string{"error": "import preview expired"})
			return
		}
		headers, rows, err := importdata.Read(session.CSV)
		if err != nil {
			s.fail(w, r, store.ValidationError{Message: err.Error()})
			return
		}
		parsed, issues := importdata.Parse(headers, rows, request.Mapping, userNow(r).Location())
		preview := make([]csvRowPreview, 0, len(rows))
		session.Mapping = request.Mapping
		session.Timezone = currentAuth(r).User.Timezone
		session.Rows = make(map[int]store.ImportTransaction)
		seen := map[int]bool{}
		account, accountErr := s.store.GetAccount(r.Context(), userID(r), request.Mapping.AccountID)
		if accountErr != nil || !account.IsActive {
			issues = append(issues, "selected account is invalid or inactive")
		}
		for _, item := range parsed {
			seen[item.Index] = true
			description := item.Description
			categoryID, resolveErr := s.store.ResolveImportCategory(r.Context(), userID(r), item.Category, item.Type)
			status := "new"
			if accountErr != nil || !account.IsActive {
				status = "invalid"
			}
			if resolveErr != nil {
				status = "invalid"
				issues = append(issues, resolveErr.Error())
			}
			input := store.ImportTransaction{SourceIndex: item.Index, AccountID: request.Mapping.AccountID, CategoryID: categoryID, Type: item.Type, AmountMinor: item.AmountMinor, OccurredAt: item.Date}
			if description != "" {
				input.Description = &description
			}
			if status == "new" {
				duplicate, duplicateErr := s.store.IsPossibleDuplicate(r.Context(), userID(r), input)
				if duplicateErr != nil {
					s.fail(w, r, duplicateErr)
					return
				}
				if duplicate {
					status = "possible_duplicate"
				}
			}
			if status != "invalid" {
				session.Rows[item.Index] = input
			}
			preview = append(preview, csvRowPreview{Index: item.Index, Date: item.Date, Type: item.Type, AmountMinor: item.AmountMinor, Description: item.Description, Category: item.Category, Status: status})
		}
		for index := range rows {
			if !seen[index] {
				preview = append(preview, csvRowPreview{Index: index, Status: "invalid"})
			}
		}
		sort.Slice(preview, func(i, j int) bool { return preview[i].Index < preview[j].Index })
		token, ok := s.imports.revise(request.Token, session)
		if !ok {
			writeJSON(w, 410, map[string]string{"error": "import preview expired"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"token": token, "headers": headers, "rows": preview, "issues": issues})
		return
	}
	data, err := readLimited(w, r)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "CSV is too large or unreadable"})
		return
	}
	headers, rows, err := importdata.Read(data)
	if err != nil {
		s.fail(w, r, store.ValidationError{Message: err.Error()})
		return
	}
	token := s.imports.put(importSession{UserID: userID(r), Kind: "csv", UploadID: uuid.NewString(), CSV: data})
	writeJSON(w, http.StatusOK, map[string]any{"token": token, "headers": headers, "rows": importdata.PreviewRows(rows, 10), "expires_in_seconds": 900})
}
func (s *Server) csvConfirm(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Token      string             `json:"token"`
		Mapping    importdata.Mapping `json:"mapping"`
		RowIndexes []int              `json:"row_indexes"`
	}
	if !decode(w, r, &request) {
		return
	}
	session, ok := s.imports.get(request.Token, userID(r), "csv")
	if !ok {
		writeJSON(w, http.StatusGone, map[string]string{"error": "import preview expired"})
		return
	}
	if session.Rows == nil || session.Mapping != request.Mapping || session.Timezone != currentAuth(r).User.Timezone {
		s.fail(w, r, store.ValidationError{Message: "repeat preview after changing mapping or timezone"})
		return
	}
	sort.Ints(request.RowIndexes)
	items := make([]store.ImportTransaction, 0, len(request.RowIndexes))
	for i, index := range request.RowIndexes {
		item, valid := session.Rows[index]
		if !valid || i > 0 && request.RowIndexes[i-1] == index {
			s.fail(w, r, store.ValidationError{Message: "invalid or repeated row index"})
			return
		}
		items = append(items, item)
	}
	count, err := s.store.ConfirmCSV(r.Context(), userID(r), session.UploadID, session.Timezone, items)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int{"imported": count})
}
func (s *Server) restorePreview(w http.ResponseWriter, r *http.Request) {
	data, err := readLimited(w, r)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "backup is too large or unreadable"})
		return
	}
	var archive exportdata.Archive
	if err = json.Unmarshal(data, &archive); err != nil {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "invalid JSON backup"})
		return
	}
	if archive.ExportVersion != 1 || archive.ArchiveID == "" {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "unsupported or legacy export archive"})
		return
	}
	if _, err = uuid.Parse(archive.ArchiveID); err != nil {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "invalid archive_id"})
		return
	}
	if err = s.store.ValidateArchive(r.Context(), archive.Data); err != nil {
		s.fail(w, r, err)
		return
	}
	token := s.imports.put(importSession{UserID: userID(r), Kind: "restore", Archive: &archive})
	writeJSON(w, http.StatusOK, map[string]any{"token": token, "archive_id": archive.ArchiveID, "already_imported": s.store.RestoreImported(r.Context(), userID(r), archive.ArchiveID), "counts": map[string]int{"accounts": len(archive.Data.Accounts), "transactions": len(archive.Data.Transactions), "transfers": len(archive.Data.Transfers), "goals": len(archive.Data.Goals), "templates": len(archive.Data.TransactionTemplates), "recurring": len(archive.Data.RecurringTransactions), "budgets": len(archive.Data.Budgets)}})
}
func (s *Server) restoreConfirm(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Token string `json:"token"`
	}
	if !decode(w, r, &request) {
		return
	}
	session, ok := s.imports.get(request.Token, userID(r), "restore")
	if !ok || session.Archive == nil {
		writeJSON(w, http.StatusGone, map[string]string{"error": "restore preview expired"})
		return
	}
	result, err := s.store.RestoreArchive(r.Context(), userID(r), session.Archive.ArchiveID, session.Archive.Data)
	if err != nil {
		if errors.Is(err, store.ErrConflict) {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "this archive was already imported"})
			return
		}
		s.fail(w, r, err)
		return
	}
	s.imports.remove(request.Token)
	writeJSON(w, http.StatusCreated, result)
}
