package reports

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/google/uuid"
	"github.com/soremo/city/api/internal/auth"
	"github.com/soremo/city/api/internal/engine"
)

func TestVariantsPersistWithoutChangingOriginalAndAreShared(t *testing.T) {
	svc, id, owner := setupReport(t, "ready")
	ctx := context.Background()
	before, err := svc.Get(ctx, id, auth.Principal{UserID: owner})
	if err != nil {
		t.Fatal(err)
	}
	input := VariantInput{Name: "Осторожный прогноз", FunctionCode: "business_center", Assumptions: &engine.Assumptions{CapexPerM2Rub: 100000, RentRubM2Month: 1500, Occupancy: .7, NOIShare: .65}}
	input.ZoningShares = []float64{0.52, 0.10, 0.06, 0.32}
	preview, err := svc.PreviewVariant(ctx, id, owner, input)
	if err != nil {
		t.Fatal(err)
	}
	saved, err := svc.SaveVariant(ctx, id, owner, input)
	if err != nil || !reflect.DeepEqual(preview, saved.Scenario) {
		t.Fatalf("preview/save mismatch: %v", err)
	}
	after, err := svc.Get(ctx, id, auth.Principal{UserID: owner})
	if err != nil || len(after.Variants) != 1 {
		t.Fatalf("saved variant missing: %v %+v", err, after.Variants)
	}
	if !reflect.DeepEqual(after.Variants[0].Scenario, preview) {
		t.Fatal("saved zoning or economics changed on read")
	}
	if !reflect.DeepEqual(before.Result, after.Result) {
		t.Fatal("saving variant changed original report")
	}
	if _, err := svc.SaveVariant(ctx, id, uuid.New(), input); !errors.Is(err, ErrForbidden) {
		t.Fatalf("another owner can save: %v", err)
	}
	if err := svc.DeleteVariant(ctx, id, saved.ID, uuid.New()); !errors.Is(err, ErrForbidden) {
		t.Fatalf("another owner can delete: %v", err)
	}
	sh, err := svc.Share(ctx, id, owner)
	if err != nil {
		t.Fatal(err)
	}
	shared, err := svc.GetShared(ctx, sh.Token)
	if err != nil || len(shared.Variants) != 1 || shared.Variants[0].ID != saved.ID {
		t.Fatalf("shared variant missing: %v", err)
	}
	if err := svc.DeleteVariant(ctx, id, saved.ID, owner); err != nil {
		t.Fatal(err)
	}
	shared, err = svc.GetShared(ctx, sh.Token)
	if err != nil || len(shared.Variants) != 0 {
		t.Fatalf("deleted variant remains in report: %v", err)
	}
}

func TestVariantValidationAndLimit(t *testing.T) {
	svc, id, owner := setupReport(t, "ready")
	ctx := context.Background()
	for _, input := range []VariantInput{{Name: "", FunctionCode: "campus"}, {Name: "x", FunctionCode: "invalid"}, {Name: "x", FunctionCode: "campus", Assumptions: &engine.Assumptions{}}} {
		if _, err := svc.SaveVariant(ctx, id, owner, input); !errors.Is(err, engine.ErrVariantInput) {
			t.Fatalf("invalid variant accepted: %v", err)
		}
	}
	for i := 0; i < 20; i++ {
		if _, err := svc.SaveVariant(ctx, id, owner, VariantInput{Name: "Вариант", FunctionCode: "campus"}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := svc.SaveVariant(ctx, id, owner, VariantInput{Name: "Сверх лимита", FunctionCode: "campus"}); !errors.Is(err, ErrVariantLimit) {
		t.Fatalf("limit not enforced: %v", err)
	}
	svc, id, owner = setupReport(t, "queued")
	if _, err := svc.PreviewVariant(ctx, id, owner, VariantInput{FunctionCode: "campus"}); !errors.Is(err, ErrNotReady) {
		t.Fatalf("unfinished report editable: %v", err)
	}
}
