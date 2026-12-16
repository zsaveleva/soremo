package reports

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/soremo/city/api/internal/access"
	"github.com/soremo/city/api/internal/auth"
	"github.com/soremo/city/api/internal/engine"
)

func TestOneOffOrders(t *testing.T) {
	s, legacy, user := setupReport(t, "ready")
	s.engine = engine.MockEngine{Delay: func(engine.EngineInput) time.Duration { return 0 }}
	ctx := context.Background()
	pkgs, err := s.q.ListPackages(ctx)
	if err != nil || len(pkgs) != 3 {
		t.Fatalf("catalog: %v %v", pkgs, err)
	}
	for i, want := range []struct {
		name  string
		price int64
		count int32
	}{{"standard", 150000, 1}, {"extended", 250000, 1}, {"portfolio", 500000, 5}} {
		p := pkgs[i]
		if p.Product != want.name || p.PriceRub != want.price || p.ObjectsLimit.Int32 != want.count || p.Months != 0 {
			t.Errorf("unexpected product: %+v", p)
		}
	}
	valid := OrderItem{BuildingID: 1, Condition: "emergency", RentableM2: 4500.5}
	for _, items := range [][]OrderItem{nil, {valid, valid}, {{1, "", 200}}, {{1, "unknown", 250}}, {{1, "good", 0}}, {{1, "good", -5}}, {{1, "good", 6001}}, {{999, "good", 50}}} {
		if _, _, err := s.Checkout(ctx, user, pkgs[0].ID, items); !errors.Is(err, access.ErrOrderInput) {
			t.Errorf("accepted invalid order: %v, %v", items, err)
		}
	}
	card := access.Card{Number: "4242424242424242"}
	for i, p := range pkgs[:2] {
		payment, _, err := s.Checkout(ctx, user, p.ID, []OrderItem{valid})
		if err != nil || payment.AmountRub != p.PriceRub {
			t.Fatalf("checkout: %v, %d", err, payment.AmountRub)
		}
		if _, err := s.Confirm(ctx, uuid.New(), payment.ID, card); !errors.Is(err, access.ErrPaymentNotFound) {
			t.Fatalf("other user: %v", err)
		}
		if _, err := s.Confirm(ctx, user, payment.ID, access.Card{Number: access.DeclinedCard}); !errors.Is(err, access.ErrCardDeclined) {
			t.Fatalf("decline: %v", err)
		}
		got, err := s.Mine(ctx, user)
		if err != nil || len(got) != 1+i {
			t.Fatalf("unexpected reports after decline: %v %v", got, err)
		}
		ids, err := s.Confirm(ctx, user, payment.ID, card)
		if err != nil || len(ids) != 1 {
			t.Fatalf("confirm: %v %v", ids, err)
		}
		if _, err := s.Confirm(ctx, user, payment.ID, card); !errors.Is(err, access.ErrPaymentDone) {
			t.Fatalf("duplicate payment: %v", err)
		}
		payload, _ := json.Marshal(map[string]string{"report_id": ids[0].String()})
		if err := s.RunJob(ctx, payload); err != nil {
			t.Fatal(err)
		}
		v, err := s.Get(ctx, ids[0], auth.Principal{UserID: user})
		if err != nil || v.Order == nil || v.Order.Product != p.Product || len(v.Result.Scenarios) != (i+1)*2 {
			t.Fatalf("report: %v %+v", err, v.Order)
		}
		for _, sc := range v.Result.Scenarios {
			if sc.TEP.Before.AreaRentableM2 != valid.RentableM2 || sc.Feasibility.Status != engine.Restricted {
				t.Fatal("client inputs not reflected in report")
			}
		}
		if _, err := s.PreviewVariant(ctx, ids[0], user, VariantInput{}); !errors.Is(err, ErrForbidden) {
			t.Fatal("post-MVP editor accessible")
		}
		if err := s.Retry(ctx, user, ids[0]); !errors.Is(err, ErrNotReady) {
			t.Fatal("retried a ready report")
		}
	}
	if _, err := s.Get(ctx, legacy, auth.Principal{UserID: user}); err != nil {
		t.Fatalf("lost legacy report: %v", err)
	}
}

func TestPortfolioPayment(t *testing.T) {
	s, _, user := setupReport(t, "ready")
	ctx := context.Background()
	pkgs, err := s.q.ListPackages(ctx)
	if err != nil || len(pkgs) != 3 {
		t.Fatal(err)
	}
	pkg := pkgs[2]
	mustExec(t, s.pool, `INSERT INTO buildings (city_id,address,geom,centroid,year_built,original_function,floors,area_total_m2,area_site_m2,area_footprint_m2,vri,pzz_zone,legal_status,year_source)
 SELECT city_id,address||n,geom,centroid,year_built,original_function,floors,area_total_m2,area_site_m2,area_footprint_m2,vri,pzz_zone,legal_status,year_source FROM buildings CROSS JOIN generate_series(2,5) AS n WHERE id=1`)
	mustExec(t, s.pool, `INSERT INTO context_metrics (building_id,metro_name,metro_dist_m,transit_index,social_500m,commercial_density,business_activity)
 SELECT n,'Нарвская',2500,20,2,10,5 FROM generate_series(2,5) AS n`)
	var items []OrderItem
	for i := 1; i <= 5; i++ {
		items = append(items, OrderItem{int64(i), "serviceable", float64(i * 100)})
	}
	for _, bad := range [][]OrderItem{items[:4], append(append([]OrderItem{}, items[:4]...), items[0])} {
		if _, _, err := s.Checkout(ctx, user, pkg.ID, bad); !errors.Is(err, access.ErrOrderInput) {
			t.Errorf("bad portfolio: %v %v", bad, err)
		}
	}
	pay, _, err := s.Checkout(ctx, user, pkg.ID, items)
	if err != nil {
		t.Fatal(err)
	}
	ids, err := s.Confirm(ctx, user, pay.ID, access.Card{Number: "4242424242424242"})
	if err != nil || len(ids) != 5 {
		t.Fatalf("portfolio: %v %v", ids, err)
	}
	rows, err := s.Mine(ctx, user)
	if err != nil || len(rows) != 6 {
		t.Fatalf("order history: %d %v", len(rows), err)
	}
	for _, r := range rows[:5] {
		if r.Product != "portfolio" || r.OrderID != pay.ID.String() {
			t.Fatalf("wrong order: %+v", r)
		}
	}
	if err := s.q.FailReport(ctx, ids[0]); err != nil {
		t.Fatal(err)
	}
	if err := s.Retry(ctx, uuid.New(), ids[0]); !errors.Is(err, ErrNotReady) {
		t.Fatal("other user retried")
	}
	if err := s.Retry(ctx, user, ids[0]); err != nil {
		t.Fatal(err)
	}
	if err := s.Retry(ctx, user, ids[0]); !errors.Is(err, ErrNotReady) {
		t.Fatal("duplicate retry")
	}
}
