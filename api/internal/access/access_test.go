package access

import (
	"testing"
	"time"
)

var goodCard = Card{Number: "4242 4242 4242 4242", Expiry: "12/29", CVC: "123", Holder: "ANNA K"}

func TestValidateCard(t *testing.T) {
	now := time.Date(2026, 10, 28, 0, 0, 0, 0, time.UTC)
	if f := ValidateCard(goodCard, now); len(f) != 0 {
		t.Fatalf("корректная карта отклонена: %v", f)
	}
	f := ValidateCard(Card{Number: "4242 4242 4242 4241", Expiry: "09/26", CVC: "12"}, now)
	for _, k := range []string{"number", "expiry", "cvc", "holder"} {
		if f[k] == "" {
			t.Errorf("нет ошибки для поля %s", k)
		}
	}
}
