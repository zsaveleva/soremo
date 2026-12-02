package reports

import (
	"context"
	"errors"
	"github.com/google/uuid"
	"github.com/soremo/city/api/internal/auth"
	"github.com/soremo/city/api/internal/blob"
	"github.com/soremo/city/api/internal/documents"
	"github.com/soremo/city/api/internal/store"
	"testing"
	"time"
)

func TestInformationRequestOwnerOnlyAndPersisted(t *testing.T) {
	svc, id, owner := setupReport(t, "ready")
	ctx := context.Background()
	for _, items := range [][]string{nil, {"unknown"}, {"urban_plan", "urban_plan"}} {
		if _, err := svc.RequestInformation(ctx, id, owner, items); !errors.Is(err, ErrInformationInput) {
			t.Fatalf("invalid items: %v", err)
		}
	}
	if _, err := svc.RequestInformation(ctx, id, uuid.New(), []string{"urban_plan"}); !errors.Is(err, ErrForbidden) {
		t.Fatal("another user can request")
	}
	result, err := svc.RequestInformation(ctx, id, owner, []string{"urban_plan", "network_tu:gas"})
	if err != nil || len(result.Items) != 2 {
		t.Fatalf("request: %+v %v", result, err)
	}
	view, err := svc.Get(ctx, id, auth.Principal{UserID: owner})
	if err != nil || view.InformationRequest == nil || len(view.InformationRequest.Items) != 2 {
		t.Fatalf("request not persisted: %v", err)
	}
	sh, err := svc.Share(ctx, id, owner)
	if err != nil {
		t.Fatal(err)
	}
	shared, err := svc.GetShared(ctx, sh.Token)
	if err != nil || shared.InformationRequest != nil {
		t.Fatal("private request exposed in shared view")
	}
	if err := svc.CancelInformationRequest(ctx, id, uuid.New()); !errors.Is(err, ErrForbidden) {
		t.Fatal("another user can cancel request")
	}
	if err := svc.CancelInformationRequest(ctx, id, owner); err != nil {
		t.Fatal(err)
	}
	view, err = svc.Get(ctx, id, auth.Principal{UserID: owner})
	if err != nil || view.InformationRequest != nil {
		t.Fatal("request not cancelled")
	}
}

func TestUnknownPaperDateIsPreservedAndDoesNotIncreaseAccuracy(t *testing.T) {
	svc, _, owner := setupReport(t, "ready")
	ctx := context.Background()
	dsvc := documents.NewService(svc.pool, blob.FS{Dir: t.TempDir()})
	d, err := dsvc.Upload(ctx, documents.Upload{BuildingID: 1, UserID: owner, Kind: "survey", Data: []byte("%PDF-1.4\n%%EOF"), FileName: "Архив.pdf", Details: store.DocumentDetails{SourceForm: "handwritten", ProviderRole: "owner"}})
	if err != nil || d.IssuedOn.Valid {
		t.Fatalf("unknown date not preserved: %+v %v", d.IssuedOn, err)
	}
	mustExec(t, svc.pool, `UPDATE documents SET status='accepted' WHERE id=$1`, d.ID)
	dossier, err := svc.q.ReportDossier(ctx, 1, owner)
	if err != nil || len(dossier) != 1 || dossier[0].IssuedOn != "" || dossier[0].Details.SourceForm != "handwritten" {
		t.Fatalf("unknown paper date lost: %+v %v", dossier, err)
	}
	stats, err := svc.q.DocumentStatsForBuilding(ctx, 1)
	if err != nil || stats.Accepted != 1 || len(stats.AcceptedKinds) != 0 {
		t.Fatalf("undated survey increased accuracy: %+v %v", stats, err)
	}
}

func TestDossierPreservesOldEvidenceWithoutIncreasingAccuracy(t *testing.T) {
	svc, id, owner := setupReport(t, "ready")
	ctx := context.Background()
	var doc uuid.UUID
	err := svc.pool.QueryRow(ctx, `INSERT INTO documents(building_id,user_id,kind,issued_on,file_key,file_name,mime,size,status)
 VALUES(1,$1,'survey','2000-01-01','private','private.pdf','application/pdf',100,'accepted') RETURNING id`, owner).Scan(&doc)
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.q.SaveDocumentDetails(ctx, doc, store.DocumentDetails{Issuer: "Архив", ProviderRole: "owner"}); err != nil {
		t.Fatal(err)
	}
	stats, err := svc.q.DocumentStatsForBuilding(ctx, 1)
	if err != nil || len(stats.AcceptedKinds) != 0 || stats.Accepted != 1 {
		t.Fatalf("old survey affects accuracy: %+v %v", stats, err)
	}
	view, err := svc.Get(ctx, id, auth.Principal{UserID: owner})
	if err != nil || len(view.Dossier) != 1 || view.Dossier[0].IssuedOn != "2000-01-01" || view.Dossier[0].Details.Issuer != "Архив" {
		t.Fatalf("dossier: %+v %v", view.Dossier, err)
	}
	// An expired recent survey must not increase accuracy either.
	mustExec(t, svc.pool, `UPDATE documents SET issued_on=CURRENT_DATE WHERE id=$1`, doc)
	mustExec(t, svc.pool, `UPDATE document_details SET details=jsonb_set(details,'{valid_until}',to_jsonb((CURRENT_DATE-1)::text)) WHERE document_id=$1`, doc)
	stats, err = svc.q.DocumentStatsForBuilding(ctx, 1)
	if err != nil || len(stats.AcceptedKinds) != 0 {
		t.Fatal("expired survey affects accuracy")
	}
	// Other users get the existence/date only, without confidential source fields.
	publicFacts, err := svc.q.ReportDossier(ctx, 1, uuid.New())
	if err != nil || len(publicFacts) != 1 || publicFacts[0].Details.Issuer != "" || publicFacts[0].Own {
		t.Fatal("private source details exposed")
	}
	if publicFacts[0].ID != "" || publicFacts[0].FileName != "" {
		t.Fatal("private file reference exposed")
	}
	share, err := svc.Share(ctx, id, owner)
	if err != nil {
		t.Fatal(err)
	}
	shared, err := svc.GetShared(ctx, share.Token)
	if err != nil || shared.Dossier[0].ID != "" || shared.Dossier[0].FileName != "" {
		t.Fatal("file reference exposed in public report")
	}
	if _, err := time.Parse("2006-01-02", view.InformationAsOf); err != nil {
		t.Fatal("missing information date")
	}
}
