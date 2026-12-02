package reports

import (
	"context"
	"encoding/json"
	"os"
	"testing"
	"time"

	"github.com/soremo/city/api/internal/store"
)

func TestDemoEvidenceIsPublicMockAndDoesNotBecomeOwnerEvidence(t *testing.T) {
	svc, _, _ := setupReport(t, "ready")
	raw, err := os.ReadFile("../../../seed/demo_reports/skorokhod.json")
	if err != nil {
		t.Fatal(err)
	}
	var payload DemoPayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if err := svc.q.UpsertDemoReport(ctx, store.UpsertDemoReportParams{BuildingID: 1, AccuracyLevel: string(payload.AccuracyLevel), EngineVersion: "demo-test", Result: raw}); err != nil {
		t.Fatal(err)
	}
	v, err := NewDemo(svc.q, svc.buildings).Get(ctx, 1)
	if err != nil {
		t.Fatal(err)
	}
	if !v.MockData || len(v.Dossier) != 14 || v.InformationAsOf != "2026-12-02" {
		t.Fatalf("mock evidence lost: %+v", v)
	}
	for _, d := range v.Dossier {
		if !d.Demo || d.Own || d.ID != "" || len(d.Details.Facts) == 0 || d.Details.Reference == "" {
			t.Fatalf("mock document looks like an owner file: %+v", d)
		}
	}
	stats, err := svc.q.DocumentStatsForBuilding(ctx, 1)
	if err != nil || stats.Accepted != 0 || len(stats.AcceptedKinds) != 0 {
		t.Fatalf("mock data changed accepted evidence: %+v %v", stats, err)
	}
}

func TestLegacyDemoAlwaysHasInformationDate(t *testing.T) {
	svc, id, _ := setupReport(t, "ready")
	ctx := context.Background()
	r, err := svc.q.GetReport(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.q.UpsertDemoReport(ctx, store.UpsertDemoReportParams{BuildingID: 1, AccuracyLevel: r.AccuracyLevel, EngineVersion: r.EngineVersion, Result: r.Result}); err != nil {
		t.Fatal(err)
	}
	v, err := NewDemo(svc.q, svc.buildings).Get(ctx, 1)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := time.Parse(time.DateOnly, v.InformationAsOf); err != nil {
		t.Fatalf("empty or invalid information date: %q", v.InformationAsOf)
	}
	if v.MockData || len(v.Dossier) != 0 {
		t.Fatal("legacy demo acquired mock evidence")
	}
}
