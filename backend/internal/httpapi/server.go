package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"finance-tracker/backend/internal/auth"
	"finance-tracker/backend/internal/observability"
	"finance-tracker/backend/internal/store"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

type Server struct {
	store          *store.Store
	auth           *auth.Service
	log            *slog.Logger
	origin         string
	cookieSecure   bool
	cookieSameSite http.SameSite
	authLimiter    *rateLimiter
	imports        *importSessions
	metrics        *observability.Registry
}

func New(st *store.Store, authService *auth.Service, log *slog.Logger, origin string, cookieSecure bool, cookieSameSite, metricsToken string, metrics *observability.Registry) http.Handler {
	s := &Server{store: st, auth: authService, log: log, origin: strings.TrimRight(origin, "/"), cookieSecure: cookieSecure, cookieSameSite: parseSameSite(cookieSameSite, cookieSecure), authLimiter: newRateLimiter(10, time.Minute), imports: newImportSessions(), metrics: metrics}
	r := chi.NewRouter()
	r.Use(s.requestID, middleware.Recoverer, s.observe, s.securityHeaders, s.cors)
	r.Get("/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	r.Get("/ready", s.ready)
	r.Handle("/metrics", metricsAuth(metrics.Handler(func() int64 { return st.CountActiveSessions(context.Background(), time.Now().UTC()) }), metricsToken))
	r.Route("/api/v1", func(r chi.Router) {
		r.With(s.requireKnownOrigin, s.limitAuth).Post("/auth/register", s.register)
		r.With(s.requireKnownOrigin, s.limitAuth).Post("/auth/login", s.login)
		r.Group(func(r chi.Router) {
			r.Use(s.authenticate, s.csrfProtection)
			r.Get("/auth/me", s.me)
			r.Patch("/auth/me", s.updateMe)
			r.Post("/auth/logout", s.logout)
			r.Get("/accounts", s.listAccounts)
			r.Post("/accounts", s.createAccount)
			r.Get("/accounts/{id}", s.getAccount)
			r.Get("/accounts/{id}/history", s.accountHistory)
			r.Patch("/accounts/{id}", s.updateAccount)
			r.Get("/transactions", s.listTransactions)
			r.Post("/transactions", s.createTransaction)
			r.Get("/transactions/{id}", s.getTransaction)
			r.Patch("/transactions/{id}", s.updateTransaction)
			r.Delete("/transactions/{id}", s.deleteTransaction)
			r.Get("/transfers", s.listTransfers)
			r.Post("/transfers", s.createTransfer)
			r.Get("/transfers/{id}", s.getTransfer)
			r.Patch("/transfers/{id}", s.updateTransfer)
			r.Delete("/transfers/{id}", s.deleteTransfer)
			r.Get("/budgets", s.listBudgets)
			r.Post("/budgets", s.createBudget)
			r.Get("/budgets/{id}", s.getBudget)
			r.Patch("/budgets/{id}", s.updateBudget)
			r.Delete("/budgets/{id}", s.deleteBudget)
			r.Get("/categories", s.listCategories)
			r.Post("/categories", s.saveCategory)
			r.Put("/categories/{id}", s.saveCategory)
			r.Get("/assets", s.listAssets)
			r.Post("/assets", s.saveAsset)
			r.Put("/assets/{id}", s.saveAsset)
			r.Get("/dashboard", s.dashboard)
			r.Get("/goals", s.listGoals)
			r.Post("/goals", s.createGoal)
			r.Get("/goals/{id}", s.getGoal)
			r.Patch("/goals/{id}", s.updateGoal)
			r.Delete("/goals/{id}", s.archiveGoal)
			r.Get("/analytics/net-worth", s.netWorthHistory)
			r.Get("/analytics/capital", s.capital)
			r.Get("/analytics/cash-flow", s.cashFlow)
			r.Get("/analytics/expenses-by-category", s.expensesByCategory)
			r.Get("/analytics/forecast", s.forecast)
			r.Get("/analytics/anomalies", s.anomalies)
			r.Patch("/analytics/anomalies/{id}", s.reviewAnomaly)
			r.Get("/transaction-templates", s.listTemplates)
			r.Post("/transaction-templates", s.createTemplate)
			r.Patch("/transaction-templates/{id}", s.updateTemplate)
			r.Delete("/transaction-templates/{id}", s.deleteTemplate)
			r.Post("/quick-entry/parse", s.parseQuickEntry)
			r.Get("/recurring-transactions", s.listRecurring)
			r.Post("/recurring-transactions", s.createRecurring)
			r.Patch("/recurring-transactions/{id}", s.updateRecurring)
			r.Delete("/recurring-transactions/{id}", s.disableRecurring)
			r.Get("/recurring-transactions/{id}/executions", s.listRecurringExecutions)
			r.Get("/export/json", s.exportJSON)
			r.Get("/export/transactions.csv", s.exportCSV)
			r.Post("/import/csv/preview", s.csvPreview)
			r.Post("/import/csv/confirm", s.csvConfirm)
			r.Post("/restore/json/preview", s.restorePreview)
			r.Post("/restore/json/confirm", s.restoreConfirm)
		})
	})
	return r
}

func (s *Server) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if origin := r.Header.Get("Origin"); origin != "" && strings.EqualFold(strings.TrimRight(origin, "/"), s.origin) {
			w.Header().Set("Access-Control-Allow-Origin", s.origin)
		}
		w.Header().Add("Vary", "Origin")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-CSRF-Token")
		w.Header().Set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		w.Header().Set("Access-Control-Expose-Headers", "X-Request-ID, Content-Disposition")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil {
		writeJSON(w, 400, map[string]string{"error": "invalid JSON: " + err.Error()})
		return false
	}
	return true
}
func (s *Server) fail(w http.ResponseWriter, r *http.Request, err error) {
	var validation store.ValidationError
	switch {
	case errors.As(err, &validation):
		writeJSON(w, 422, map[string]string{"error": validation.Error()})
	case errors.Is(err, store.ErrNotFound):
		writeJSON(w, 404, map[string]string{"error": "not found"})
	case errors.Is(err, store.ErrConflict):
		writeJSON(w, http.StatusConflict, map[string]string{"error": "resource already exists"})
	default:
		s.log.Error("request failed", "error", err, "path", r.URL.Path, "request_id", requestID(r))
		writeJSON(w, 500, map[string]string{"error": "internal server error"})
	}
}

func intQuery(r *http.Request, key string, def, max int) (int, error) {
	raw := r.URL.Query().Get(key)
	if raw == "" {
		return def, nil
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v < 0 {
		return 0, store.ValidationError{Message: key + " must be a non-negative integer"}
	}
	if v > max {
		v = max
	}
	return v, nil
}
