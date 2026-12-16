package reports

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/soremo/city/api/internal/access"
	"github.com/soremo/city/api/internal/buildings"
	"github.com/soremo/city/api/internal/engine"
	"github.com/soremo/city/api/internal/jobs"
	"github.com/soremo/city/api/internal/store"
)

type OrderItem struct {
	BuildingID int64   `json:"building_id"`
	Condition  string  `json:"condition"`
	RentableM2 float64 `json:"rentable_m2"`
}

// Checkout freezes the building and client inputs before the customer pays.
func (s *Service) Checkout(ctx context.Context, user uuid.UUID, packageID int32, items []OrderItem) (store.Payment, access.Package, error) {
	var pay store.Payment
	var product access.Package
	pkg, err := s.q.GetPackage(ctx, packageID)
	if errors.Is(err, pgx.ErrNoRows) {
		return pay, product, access.ErrPackageNotFound
	}
	if err != nil {
		return pay, product, err
	}
	product = access.ToPackage(pkg)
	if len(items) != int(pkg.ObjectsLimit.Int32) {
		return pay, product, access.ErrOrderInput
	}
	seen := map[int64]bool{}
	inputs := make([]engine.EngineInput, 0, len(items))
	for _, item := range items {
		switch item.Condition {
		case "good", "serviceable", "limited", "emergency":
		default:
			return pay, product, access.ErrOrderInput
		}
		if seen[item.BuildingID] || item.RentableM2 <= 0 || math.IsNaN(item.RentableM2) || math.IsInf(item.RentableM2, 0) {
			return pay, product, access.ErrOrderInput
		}
		seen[item.BuildingID] = true
		card, err := s.buildings.Get(ctx, item.BuildingID)
		if errors.Is(err, buildings.ErrNotFound) {
			return pay, product, access.ErrOrderInput
		}
		if err != nil {
			return pay, product, err
		}
		if item.RentableM2 > card.AreaTotalM2 {
			return pay, product, access.ErrOrderInput
		}
		docs, err := s.q.AcceptedDocuments(ctx, item.BuildingID)
		if err != nil {
			return pay, product, err
		}
		var kinds []string
		var engineDocs []engine.Document
		for _, d := range docs {
			kinds = append(kinds, d.Kind)
			engineDocs = append(engineDocs, engine.Document{Kind: d.Kind, IssuedOn: d.IssuedOn.Time})
		}
		in := InputFor(card, engineDocs, engine.AccuracyFor(kinds))
		in.Order = &engine.OrderData{Product: pkg.Product, Condition: item.Condition, RentableM2: item.RentableM2}
		inputs = append(inputs, in)
	}
	raw, err := json.Marshal(inputs)
	if err != nil {
		return pay, product, err
	}
	pay, err = s.q.CreatePayment(ctx, store.CreatePaymentParams{UserID: user, PackageID: pkg.ID, AmountRub: pkg.PriceRub, OrderItems: raw})
	return pay, product, err
}

// Confirm queues the entire order and records payment in the same transaction.
func (s *Service) Confirm(ctx context.Context, user, id uuid.UUID, card access.Card) ([]uuid.UUID, error) {
	var ids []uuid.UUID
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		pay, err := q.GetPaymentForUpdate(ctx, store.GetPaymentForUpdateParams{ID: id, UserID: user})
		if errors.Is(err, pgx.ErrNoRows) {
			return access.ErrPaymentNotFound
		}
		if err != nil {
			return err
		}
		if pay.Status != "pending" {
			return access.ErrPaymentDone
		}
		if strings.ReplaceAll(card.Number, " ", "") == access.DeclinedCard {
			return access.ErrCardDeclined
		}
		pkg, err := q.GetPackage(ctx, pay.PackageID)
		if errors.Is(err, pgx.ErrNoRows) {
			return access.ErrOrderInput
		}
		if err != nil {
			return err
		}
		var inputs []engine.EngineInput
		if pkg.PriceRub != pay.AmountRub || json.Unmarshal(pay.OrderItems, &inputs) != nil || len(inputs) != int(pkg.ObjectsLimit.Int32) {
			return access.ErrOrderInput
		}
		for _, in := range inputs {
			if in.Order == nil || in.Order.Product != pkg.Product {
				return access.ErrOrderInput
			}
			raw, err := json.Marshal(in)
			if err != nil {
				return err
			}
			r, err := q.CreateReport(ctx, store.CreateReportParams{BuildingID: in.Building.ID, UserID: user, PaymentID: uuid.NullUUID{UUID: id, Valid: true}, AccuracyLevel: string(in.AccuracyLevel), EngineVersion: s.engine.Version(), InputSnapshot: raw})
			if err != nil {
				return err
			}
			if err := jobs.Enqueue(ctx, q, JobRun, map[string]string{"report_id": r.ID.String()}); err != nil {
				return err
			}
			ids = append(ids, r.ID)
		}
		return q.CompletePayment(ctx, store.CompletePaymentParams{ID: id})
	})
	if err != nil {
		return nil, err
	}
	return ids, nil
}

// Retry only reuses the original paid snapshot after a failed job.
func (s *Service) Retry(ctx context.Context, user, id uuid.UUID) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		result, err := tx.Exec(ctx, "UPDATE reports SET status='queued', finished_at=NULL WHERE id=$1 AND user_id=$2 AND payment_id IS NOT NULL AND status='failed'", id, user)
		if err != nil {
			return err
		}
		if result.RowsAffected() != 1 {
			return ErrNotReady
		}
		return jobs.Enqueue(ctx, s.q.WithTx(tx), JobRun, map[string]string{"report_id": id.String()})
	})
}
