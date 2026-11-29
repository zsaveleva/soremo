package engine

import (
	"errors"
	"math"
	"reflect"
	"testing"
)

func TestVariantEconomicsAndGeometry(t *testing.T) {
	in := plantOnOutskirts()
	in.AccuracyLevel = AccuracyHigh
	in.Zones = []Zone{}
	params := Assumptions{CapexPerM2Rub: 100000, RentRubM2Month: 2000, Occupancy: 0.9, NOIShare: 0.7}
	sc, err := PreviewVariant(in, "light_industrial", &params, nil)
	if err != nil {
		t.Fatal(err)
	}
	if sc.TEP.After.AreaRentableM2 != 9840 {
		t.Fatalf("rentable area: %v", sc.TEP.After)
	}
	if sc.Economics.CapexRub.Min != 1200000000 || sc.Economics.RevenueYearRub.Min != 213000000 || sc.Economics.PaybackYears.Min != 8.1 {
		t.Fatalf("expected 1.2bn capex, 213m revenue and 8.1 years: %+v", sc.Economics)
	}
	params.RentRubM2Month = 1000
	lower, err := PreviewVariant(in, "light_industrial", &params, nil)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(sc.TEP, lower.TEP) || sc.Feasibility.Status != lower.Feasibility.Status || sc.Economics.CapexRub != lower.Economics.CapexRub {
		t.Fatal("financial assumptions changed geometry, constraints or capex")
	}
	if lower.Economics.RevenueYearRub.Max >= sc.Economics.RevenueYearRub.Min || lower.Economics.PaybackYears.Min <= sc.Economics.PaybackYears.Max {
		t.Fatal("lower rent should lower revenue and extend payback")
	}
}

func TestVariantChecksFunctionOutsideRecommendations(t *testing.T) {
	in := plantOnOutskirts()
	in.Zones = []Zone{{Code: "szz", Title: "СЗЗ", Effect: "restriction"}}
	for _, sc := range Assess(in).Scenarios {
		if sc.FunctionCode == "campus" {
			t.Fatal("fixture unexpectedly recommends campus")
		}
	}
	sc, err := PreviewVariant(in, "campus", nil, nil)
	if err != nil || sc.FunctionCode != "campus" || sc.Feasibility.Status != Restricted {
		t.Fatalf("owner's idea must be checked with its restrictions: %+v %v", sc, err)
	}
	if len(Functions()) != 10 {
		t.Fatal("function catalogue incomplete")
	}
}

func TestVariantPreviewMatchesSavedParameters(t *testing.T) {
	for _, level := range []AccuracyLevel{AccuracyLow, AccuracyMid, AccuracyHigh} {
		in := dkNearMetro()
		in.AccuracyLevel = level
		for _, fn := range Functions() {
			preview, err := PreviewVariant(in, fn.Code, nil, nil)
			if err != nil {
				t.Fatal(err)
			}
			saved, err := PreviewVariant(in, fn.Code, preview.Assumptions, nil)
			if err != nil || !reflect.DeepEqual(preview, saved) {
				t.Fatalf("preview/save mismatch for %s %s: %v", level, fn.Code, err)
			}
		}
	}
}

func TestVariantRejectsInvalidValues(t *testing.T) {
	good := Assumptions{CapexPerM2Rub: 100000, RentRubM2Month: 2000, Occupancy: 0.9, NOIShare: 0.7}
	for _, change := range []func(*Assumptions){
		func(a *Assumptions) { a.Occupancy = 0 }, func(a *Assumptions) { a.NOIShare = 1.01 },
		func(a *Assumptions) { a.RentRubM2Month = -1 }, func(a *Assumptions) { a.CapexPerM2Rub = math.NaN() },
		func(a *Assumptions) { a.Occupancy = math.Inf(1) },
	} {
		a := good
		change(&a)
		if _, err := PreviewVariant(dkNearMetro(), "campus", &a, nil); !errors.Is(err, ErrVariantInput) {
			t.Fatalf("invalid assumptions accepted: %+v %v", a, err)
		}
	}
	if _, err := PreviewVariant(dkNearMetro(), "unknown", nil, nil); !errors.Is(err, ErrVariantInput) {
		t.Fatal("unknown function accepted")
	}
}

func TestVariantZoningRecalculatesAreaAndPreservesRestrictions(t *testing.T) {
	in := plantOnOutskirts()
	in.AccuracyLevel = AccuracyHigh
	in.Zones = []Zone{{Code: "szz", Title: "СЗЗ", Effect: "restriction"}}
	base, err := PreviewVariant(in, "business_center", nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	shares := []float64{0.52, 0.10, 0.06, 0.32}
	changed, err := PreviewVariant(in, "business_center", base.Assumptions, shares)
	if err != nil {
		t.Fatal(err)
	}
	wantArea := round10(base.TEP.After.AreaTotalM2 * 0.72 * 0.68 / 0.78)
	if changed.TEP.After.AreaRentableM2 != wantArea || changed.TEP.After.AreaTotalM2 != base.TEP.After.AreaTotalM2 || changed.TEP.After.Floors != base.TEP.After.Floors {
		t.Fatalf("unexpected geometry: %+v", changed.TEP)
	}
	if changed.Economics.RevenueYearRub.Max >= base.Economics.RevenueYearRub.Min || changed.Economics.PaybackYears.Min <= base.Economics.PaybackYears.Max || changed.Economics.CapexRub != base.Economics.CapexRub {
		t.Fatal("common space should lower revenue and extend payback with the same capex")
	}
	if !reflect.DeepEqual(changed.Feasibility, base.Feasibility) {
		t.Fatal("zoning removed a restriction")
	}
	if base.Zoning[0].Share != 0.62 {
		t.Fatal("catalogue was mutated")
	}
	saved, err := PreviewVariant(in, "business_center", changed.Assumptions, shares)
	if err != nil || !reflect.DeepEqual(changed, saved) {
		t.Fatal("custom zoning changed on save")
	}
	for _, f := range Functions() {
		base, err := PreviewVariant(in, f.Code, nil, nil)
		if err != nil {
			t.Fatal(err)
		}
		var same []float64
		for _, z := range base.Zoning {
			same = append(same, z.Share)
		}
		copy, err := PreviewVariant(in, f.Code, base.Assumptions, same)
		if err != nil || !reflect.DeepEqual(base, copy) {
			t.Fatalf("copy changed default %s: %v", f.Code, err)
		}
	}
}

func TestVariantRejectsInvalidZoning(t *testing.T) {
	for _, shares := range [][]float64{
		{}, {0.5}, {0.52, 0.10, 0.06, 0.30}, {0.9, 0.05, 0.04, 0.01},
		{0.10, 0.10, 0.10, 0.70}, {0, 0.52, 0.16, 0.32}, {math.NaN(), 0.1, 0.1, 0.2},
	} {
		if _, err := PreviewVariant(plantOnOutskirts(), "business_center", nil, shares); !errors.Is(err, ErrVariantInput) {
			t.Fatalf("invalid zoning accepted: %v, %v", shares, err)
		}
	}
}
