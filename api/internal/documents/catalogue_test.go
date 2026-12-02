package documents

import (
	"github.com/soremo/city/api/internal/store"
	"testing"
	"time"
)

func TestDocumentCatalogueAndDetails(t *testing.T) {
	for _, kind := range []string{"urban_plan", "cadastral_plan", "technical_passport", "engineering_survey", "network_tu", "network_contract"} {
		if !ValidKind(kind) {
			t.Fatal(kind)
		}
	}
	if ValidKind("invalid") {
		t.Fatal("unknown kind")
	}
	issued := time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)
	old := store.DocumentDetails{Resource: "gas", Issuer: "Сетевая организация", ProviderRole: "owner", ValidUntil: "2021-01-01", Capacity: "150 м³/ч"}
	if len(ValidateDetails(old, "network_tu", issued)) != 0 {
		t.Fatal("valid expired document should remain uploadable as historical evidence")
	}
	for _, d := range []store.DocumentDetails{{Resource: "bad"}, {Resource: "gas", ValidUntil: "2019-01-01"}, {Resource: "gas", ProviderRole: "stranger"}} {
		if len(ValidateDetails(d, "network_tu", issued)) == 0 {
			t.Fatal("invalid details accepted")
		}
	}
}

func TestPaperOriginalAllowsUnknownDateButRejectsUnknownMedium(t *testing.T) {
	d := store.DocumentDetails{SourceForm: "handwritten", ProviderRole: "owner"}
	if fields := ValidateDetails(d, "urban_plan", time.Time{}); len(fields) != 0 {
		t.Fatalf("paper original with unknown date rejected: %v", fields)
	}
	d.SourceForm = "guess"
	if ValidateDetails(d, "urban_plan", time.Time{})["source_form"] == "" {
		t.Fatal("unknown source form accepted")
	}
}
