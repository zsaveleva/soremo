package reports

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/soremo/city/api/internal/engine"
	"github.com/soremo/city/api/internal/store"
)

var ErrVariantLimit = errors.New("maximum 20 saved variants per report")

const variantEngine = "what-if-mock-1.1"

type VariantInput struct {
	Name         string              `json:"name"`
	FunctionCode string              `json:"function_code"`
	Assumptions  *engine.Assumptions `json:"assumptions"`
	ZoningShares []float64           `json:"zoning_shares"`
}

type Variant struct {
	ID            uuid.UUID       `json:"id"`
	Name          string          `json:"name"`
	Scenario      engine.Scenario `json:"scenario"`
	EngineVersion string          `json:"engine_version"`
	CreatedAt     time.Time       `json:"created_at"`
}

func (s *Service) PreviewVariant(ctx context.Context, id, user uuid.UUID, input VariantInput) (engine.Scenario, error) {
	r, err := s.owned(ctx, id, user)
	if err != nil {
		return engine.Scenario{}, err
	}
	if r.PaymentID.Valid {
		return engine.Scenario{}, ErrForbidden
	}
	if r.Status != "ready" {
		return engine.Scenario{}, ErrNotReady
	}
	var in engine.EngineInput
	if err := json.Unmarshal(r.InputSnapshot, &in); err != nil {
		return engine.Scenario{}, err
	}
	return engine.PreviewVariant(in, input.FunctionCode, input.Assumptions, input.ZoningShares)
}

func (s *Service) SaveVariant(ctx context.Context, id, user uuid.UUID, input VariantInput) (Variant, error) {
	input.Name = strings.TrimSpace(input.Name)
	if utf8.RuneCountInString(input.Name) < 1 || utf8.RuneCountInString(input.Name) > 80 || strings.IndexFunc(input.Name, unicode.IsControl) >= 0 {
		return Variant{}, engine.ErrVariantInput
	}
	sc, err := s.PreviewVariant(ctx, id, user, input)
	if err != nil {
		return Variant{}, err
	}
	raw, err := json.Marshal(sc)
	if err != nil {
		return Variant{}, err
	}
	var saved store.ScenarioVariantRecord
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.LockReportForVariants(ctx, id); err != nil {
			return err
		}
		all, err := q.ListScenarioVariants(ctx, id)
		if err != nil {
			return err
		}
		if len(all) >= 20 {
			return ErrVariantLimit
		}
		saved, err = q.SaveScenarioVariant(ctx, store.ScenarioVariantRecord{ReportID: id, Name: input.Name, Scenario: raw, EngineVersion: variantEngine})
		return err
	})
	return Variant{ID: saved.ID, Name: saved.Name, Scenario: sc, EngineVersion: saved.EngineVersion, CreatedAt: saved.CreatedAt}, err
}

func (s *Service) DeleteVariant(ctx context.Context, report, id, user uuid.UUID) error {
	if _, err := s.owned(ctx, report, user); err != nil {
		return err
	}
	found, err := s.q.DeleteScenarioVariant(ctx, report, id)
	if err != nil {
		return err
	}
	if !found {
		return ErrNotFound
	}
	return nil
}

func (s *Service) variants(ctx context.Context, report uuid.UUID) ([]Variant, error) {
	rows, err := s.q.ListScenarioVariants(ctx, report)
	if err != nil {
		return nil, err
	}
	out := make([]Variant, 0, len(rows))
	for _, row := range rows {
		var sc engine.Scenario
		if err := json.Unmarshal(row.Scenario, &sc); err != nil {
			return nil, err
		}
		out = append(out, Variant{ID: row.ID, Name: row.Name, Scenario: sc, EngineVersion: row.EngineVersion, CreatedAt: row.CreatedAt})
	}
	return out, nil
}
