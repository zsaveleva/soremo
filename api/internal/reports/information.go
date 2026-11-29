package reports

import (
	"context"
	"errors"
	"github.com/google/uuid"
	"github.com/soremo/city/api/internal/store"
)

var ErrInformationInput = errors.New("invalid information request")

func (s *Service) CancelInformationRequest(ctx context.Context, id, user uuid.UUID) error {
	if _, err := s.owned(ctx, id, user); err != nil {
		return err
	}
	return s.q.DeleteInformationRequest(ctx, id)
}

func (s *Service) RequestInformation(ctx context.Context, id, user uuid.UUID, items []string) (store.InformationRequest, error) {
	r, err := s.owned(ctx, id, user)
	if err != nil {
		return store.InformationRequest{}, err
	}
	if r.Status != "ready" {
		return store.InformationRequest{}, ErrNotReady
	}
	allowed := map[string]bool{"urban_plan": true, "cadastral_plan": true, "technical_passport": true, "engineering_survey": true, "survey": true, "expertise": true}
	for _, resource := range []string{"electricity", "gas", "water", "heat"} {
		allowed["network_tu:"+resource] = true
		allowed["network_contract:"+resource] = true
	}
	if len(items) == 0 || len(items) > len(allowed) {
		return store.InformationRequest{}, ErrInformationInput
	}
	seen := map[string]bool{}
	for _, item := range items {
		if !allowed[item] || seen[item] {
			return store.InformationRequest{}, ErrInformationInput
		}
		seen[item] = true
	}
	return s.q.SaveInformationRequest(ctx, id, user, items)
}
