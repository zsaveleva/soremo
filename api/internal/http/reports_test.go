package httpapi

import (
	"github.com/google/uuid"
	"github.com/soremo/city/api/internal/reports"
	"github.com/soremo/city/api/internal/store"
	"net/http/httptest"
	"testing"
)

func TestSharedPDFPreservesNoStore(t *testing.T) {
	w := httptest.NewRecorder()
	w.Header().Set("Cache-Control", "no-store")
	writePDF(w, []byte("%PDF-test"), "Тестовая ул., 1")
	if got := w.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("shared PDF cached: %s", got)
	}
	if got := w.Header().Get("Content-Type"); got != "application/pdf" {
		t.Fatalf("content type: %s", got)
	}
}

func TestPDFCacheChangesWithSavedVariants(t *testing.T) {
	v := reports.View{ID: "report"}
	before := reportPDFKey(v)
	v.Variants = []reports.Variant{{ID: uuid.New()}}
	after := reportPDFKey(v)
	if before == after {
		t.Fatal("saved variants do not invalidate PDF cache")
	}
	v.Variants = nil
	if before != reportPDFKey(v) {
		t.Fatal("original PDF key is not stable")
	}
}

func TestPDFCacheChangesWithInformation(t *testing.T) {
	v := reports.View{ID: "report", InformationAsOf: "2026-11-27"}
	before := reportPDFKey(v)
	v.InformationAsOf = "2026-11-28"
	if before == reportPDFKey(v) {
		t.Fatal("freshness date does not invalidate PDF")
	}
	v.InformationAsOf = "2026-11-27"
	v.Dossier = []store.DossierDocument{{Kind: "urban_plan", IssuedOn: "2026-10-01"}}
	if before == reportPDFKey(v) {
		t.Fatal("new document does not invalidate PDF")
	}
}

func TestDocumentWithoutDateDoesNotInventOne(t *testing.T) {
	if got := docOf(store.Document{}, "").IssuedOn; got != "" {
		t.Fatalf("invented date: %q", got)
	}
}
