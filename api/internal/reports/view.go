// Package reports queues modelling runs, serves reports and renders PDFs.
package reports

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/soremo/city/api/internal/buildings"
	"github.com/soremo/city/api/internal/engine"
	"github.com/soremo/city/api/internal/store"
)

var ErrNotFound = errors.New("report not found")

// View is the report as the frontend and the PDF template see it.
type View struct {
	Order         *engine.OrderData    `json:"order,omitempty"`
	ID            string               `json:"id"`
	Kind          string               `json:"kind"` // demo | user | shared
	Status        string               `json:"status"`
	AccuracyLevel engine.AccuracyLevel `json:"accuracy_level"`
	EngineVersion string               `json:"engine_version"`
	CreatedAt     time.Time            `json:"created_at"`
	FinishedAt    *time.Time           `json:"finished_at"`
	// Refined is retained for legacy reports with accepted documents.
	Refined  bool                 `json:"refined"`
	Building buildings.Card       `json:"building"`
	Result   *engine.EngineOutput `json:"result"`
	// Share — открытая ссылка на отчёт; видит только владелец.
	Share              *Share                    `json:"share,omitempty"`
	CanShare           bool                      `json:"can_share,omitempty"`
	Variants           []Variant                 `json:"variants,omitempty"`
	Dossier            []store.DossierDocument   `json:"dossier"`
	InformationAsOf    string                    `json:"information_as_of"`
	InformationRequest *store.InformationRequest `json:"information_request,omitempty"`
	MockData           bool                      `json:"mock_data,omitempty"`
}

// DemoPayload keeps the illustrative evidence with its hand-written scenario.
// It never creates accepted owner documents or changes a building's accuracy.
type DemoPayload struct {
	engine.EngineOutput
	Dossier         []store.DossierDocument `json:"dossier,omitempty"`
	InformationAsOf string                  `json:"information_as_of,omitempty"`
	MockData        bool                    `json:"mock_data,omitempty"`
}

type Demo struct {
	q         *store.Queries
	buildings *buildings.Service
}

func NewDemo(q *store.Queries, b *buildings.Service) *Demo { return &Demo{q: q, buildings: b} }

func (d *Demo) Get(ctx context.Context, buildingID int64) (View, error) {
	r, err := d.q.GetDemoReport(ctx, buildingID)
	if errors.Is(err, pgx.ErrNoRows) {
		return View{}, ErrNotFound
	}
	if err != nil {
		return View{}, err
	}
	card, err := d.buildings.Get(ctx, buildingID)
	if err != nil {
		return View{}, err
	}
	var payload DemoPayload
	if err := json.Unmarshal(r.Result, &payload); err != nil {
		return View{}, err
	}
	out := payload.EngineOutput
	// Демо-отчёт показывает свой уровень точности, а не уровень по документам базы.
	card.Accuracy.Level = out.AccuracyLevel
	// Демо написаны вручную: пояснения к сценариям считает тот же движок.
	engine.Annotate(InputFor(card, nil, out.AccuracyLevel), &out)
	t := r.UpdatedAt.Time
	asOf := payload.InformationAsOf
	if asOf == "" {
		asOf = t.Format(time.DateOnly)
	}
	return View{
		ID: fmt.Sprintf("demo-%d", buildingID), Kind: "demo", Status: "ready",
		AccuracyLevel: out.AccuracyLevel, EngineVersion: r.EngineVersion,
		CreatedAt: t, FinishedAt: &t, Refined: out.AccuracyLevel != engine.AccuracyLow,
		Building: card, Result: &out,
		Dossier: payload.Dossier, InformationAsOf: asOf, MockData: payload.MockData,
	}, nil
}
