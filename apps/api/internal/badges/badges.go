// Package badges owns its database schema, public definitions and award processing.
package badges

import (
	"context"
	_ "embed"
	"net/http"
	"time"

	"campuscharts/api/internal/httpapi"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed process.sql
var processSQL string

// Process runs one bounded batch. The scheduler controls how frequently it runs.
func Process(ctx context.Context, db *pgxpool.Pool) error {
	_, err := db.Exec(ctx, processSQL)
	return err
}

// Definition describes one public badge rule in the catalogue.
type Definition struct {
	Number     int    `json:"number"`
	Repeatable bool   `json:"repeatable"`
	Code       string `json:"code"`
	Title      string `json:"title"`
	Subject    string `json:"subject"`
	Cadence    string `json:"cadence"`
	Rule       string `json:"rule"`
}

// Catalogue reads definitions in stable code order within the request deadline.
func Catalogue(db *pgxpool.Pool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		rows, err := db.Query(ctx, "SELECT number,repeatable,code,title,subject,cadence,rule FROM badges.definition ORDER BY code")
		if err != nil {
			httpapi.Error(w, r, http.StatusServiceUnavailable)
			return
		}
		definitions, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Definition])
		if err != nil {
			httpapi.Error(w, r, http.StatusServiceUnavailable)
			return
		}

		httpapi.JSON(w, r, http.StatusOK, definitions)
	}
}
