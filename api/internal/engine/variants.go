package engine

import (
	"errors"
	"math"
)

var ErrVariantInput = errors.New("invalid scenario parameters")

// ScenarioFunction is a supported renovation function, including options not
// present in a report's top recommendations.
type ScenarioFunction struct {
	Code  string `json:"code"`
	Title string `json:"title"`
}

func Functions() []ScenarioFunction {
	out := make([]ScenarioFunction, 0, len(catalogue))
	for _, p := range catalogue {
		out = append(out, ScenarioFunction{Code: p.code, Title: p.title})
	}
	return out
}

// PreviewVariant evaluates an owner's hypothesis using the existing mock model.
// Zoning changes the usable area, keeping the envelope, accuracy and restrictions.
// Shares follow the function's catalogue order; the last zone is common space.
func PreviewVariant(in EngineInput, code string, overrides *Assumptions, zoningShares []float64) (Scenario, error) {
	p, ok := profileOf(code)
	if !ok {
		return Scenario{}, ErrVariantInput
	}
	sc := build(in, p)
	if zoningShares != nil {
		if len(zoningShares) != len(p.zoning) {
			return Scenario{}, ErrVariantInput
		}
		total := 0.0
		for _, share := range zoningShares {
			if math.IsNaN(share) || math.IsInf(share, 0) || share < 0.01 || share > 1 {
				return Scenario{}, ErrVariantInput
			}
			total += share
		}
		last := len(zoningShares) - 1
		common := zoningShares[last]
		if math.Abs(total-1) > 1e-6 || common < 0.05 || common > 0.60 {
			return Scenario{}, ErrVariantInput
		}
		sc.Zoning = append([]ZoneShare(nil), p.zoning...)
		for i, share := range zoningShares {
			sc.Zoning[i].Share = share
		}
		// Preserve the model's efficiency within functional zones. A change in
		// their mix alone doesn't invent different rental rates per function.
		rentable := math.Min(1, p.rentable*(1-common)/(1-p.zoning[last].Share))
		sc.TEP.After.AreaRentableM2 = round10(sc.TEP.After.AreaTotalM2 * rentable)
		sc.TEP.After.Parking = int(math.Round(sc.TEP.After.AreaRentableM2 / 1000 * p.parkingPer1k))
	}
	a := *sc.Assumptions
	if overrides != nil {
		a = *overrides
	}
	{
		finite := func(v, lo, hi float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) && v >= lo && v <= hi }
		if !finite(a.CapexPerM2Rub, 1000, 10000000) || !finite(a.RentRubM2Month, 1, 1000000) || !finite(a.Occupancy, 0.01, 1) || !finite(a.NOIShare, 0.01, 1) {
			return Scenario{}, ErrVariantInput
		}
		sc.Assumptions = &a
		capex := sc.TEP.After.AreaTotalM2 * a.CapexPerM2Rub
		revenue := sc.TEP.After.AreaRentableM2 * a.RentRubM2Month * 12 * a.Occupancy
		sc.Economics.CapexRub = spread(capex, in.AccuracyLevel, roundRub)
		sc.Economics.RevenueYearRub = spread(revenue, in.AccuracyLevel, roundRub)
		sc.Economics.PaybackYears = spread(capex/(revenue*a.NOIShare), in.AccuracyLevel, round01)
	}
	out := EngineOutput{Scenarios: []Scenario{sc}}
	Annotate(in, &out)
	return out.Scenarios[0], nil
}
