// Package access lists report formats and validates mock card payments.
package access

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/soremo/city/api/internal/store"
)

var (
	ErrPackageNotFound = errors.New("package not found")
	ErrPaymentNotFound = errors.New("payment not found")
	ErrPaymentDone     = errors.New("payment already processed")
	ErrCardDeclined    = errors.New("card declined")
	ErrOrderInput      = errors.New("invalid order input")
)

// DeclinedCard is the test card number that the mock provider always declines.
const DeclinedCard = "4000000000000002"

type Service struct {
	q *store.Queries
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{q: store.New(pool)}
}

type Package struct {
	ID           int32  `json:"id"`
	ObjectsLimit *int32 `json:"objects_limit"`
	Product      string `json:"product"`
	PriceRub     int64  `json:"price_rub"`
}

func (s *Service) Packages(ctx context.Context) ([]Package, error) {
	rows, err := s.q.ListPackages(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Package, 0, len(rows))
	for _, p := range rows {
		out = append(out, ToPackage(p))
	}
	return out, nil
}

func ToPackage(p store.Package) Package {
	pk := Package{ID: p.ID, Product: p.Product, PriceRub: p.PriceRub}
	if p.ObjectsLimit.Valid {
		v := p.ObjectsLimit.Int32
		pk.ObjectsLimit = &v
	}
	return pk
}

// Card is the mock card form; ValidateCard checks it field by field.
type Card struct {
	Number string `json:"number"`
	Expiry string `json:"expiry"`
	CVC    string `json:"cvc"`
	Holder string `json:"holder"`
}

var expiryRe = regexp.MustCompile(`^(0[1-9]|1[0-2])\s*/\s*(\d{2})$`)

// ValidateCard returns field → message for the mock card form.
func ValidateCard(c Card, now time.Time) map[string]string {
	f := map[string]string{}
	num := strings.ReplaceAll(c.Number, " ", "")
	if len(num) < 16 || len(num) > 19 || !luhn(num) {
		f["number"] = "Проверьте номер карты: 16 цифр без ошибок"
	}
	m := expiryRe.FindStringSubmatch(strings.TrimSpace(c.Expiry))
	if m == nil {
		f["expiry"] = "Укажите срок в формате ММ/ГГ"
	} else {
		mm, _ := strconv.Atoi(m[1])
		yy, _ := strconv.Atoi(m[2])
		end := time.Date(2000+yy, time.Month(mm)+1, 1, 0, 0, 0, 0, time.UTC)
		if !end.After(now) {
			f["expiry"] = "Срок действия карты истёк — укажите другую карту"
		}
	}
	if ok, _ := regexp.MatchString(`^\d{3}$`, c.CVC); !ok {
		f["cvc"] = "Три цифры с обратной стороны карты"
	}
	if h := strings.TrimSpace(c.Holder); h == "" || len(h) > 100 {
		f["holder"] = "Укажите имя латиницей, как на карте"
	}
	return f
}

func luhn(s string) bool {
	sum, alt := 0, false
	for i := len(s) - 1; i >= 0; i-- {
		d := int(s[i] - '0')
		if d < 0 || d > 9 {
			return false
		}
		if alt {
			if d *= 2; d > 9 {
				d -= 9
			}
		}
		sum += d
		alt = !alt
	}
	return sum%10 == 0
}

type Current struct {
	ID           uuid.UUID `json:"id"`
	ObjectsLimit *int32    `json:"objects_limit"`
	ObjectsUsed  int32     `json:"objects_used"`
	StartsAt     time.Time `json:"starts_at"`
	EndsAt       time.Time `json:"ends_at"`
	Status       string    `json:"status"`
	Months       int32     `json:"months"`
}

func (s *Service) Current(ctx context.Context, user uuid.UUID) (*Current, error) {
	a, err := s.q.GetCurrentAccess(ctx, user)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	c := &Current{ID: a.ID, ObjectsUsed: a.ObjectsUsed, StartsAt: a.StartsAt.Time, EndsAt: a.EndsAt.Time, Status: a.Status, Months: a.Months}
	if a.ObjectsLimit.Valid {
		v := a.ObjectsLimit.Int32
		c.ObjectsLimit = &v
	}
	return c, nil
}
