package documents

import (
	"github.com/soremo/city/api/internal/store"
	"strings"
	"time"
	"unicode/utf8"
)

func ValidKind(kind string) bool {
	switch kind {
	case "survey", "expertise", "other", "urban_plan", "cadastral_plan", "technical_passport", "engineering_survey", "network_tu", "network_contract":
		return true
	}
	return false
}

func ValidateDetails(d store.DocumentDetails, kind string, issued time.Time) map[string]string {
	fields := map[string]string{}
	if d.SourceForm != "" && d.SourceForm != "digital" && d.SourceForm != "scan" && d.SourceForm != "handwritten" {
		fields["source_form"] = "Выберите вид оригинала"
	}
	for key, value := range map[string]string{"issuer": d.Issuer, "capacity": d.Capacity} {
		if utf8.RuneCountInString(value) > 200 {
			fields[key] = "Не больше 200 символов"
		}
	}
	if d.ValidUntil != "" {
		until, err := time.Parse("2006-01-02", d.ValidUntil)
		if err != nil || until.Before(issued) {
			fields["valid_until"] = "Срок действия не может быть раньше даты документа"
		}
	}
	if d.ProviderRole != "" && d.ProviderRole != "owner" && d.ProviderRole != "representative" {
		fields["provider_role"] = "Укажите собственника или представителя"
	}
	if kind != "survey" && kind != "expertise" && kind != "other" && d.ProviderRole == "" {
		fields["provider_role"] = "Укажите собственника или представителя"
	}
	if kind == "network_tu" || kind == "network_contract" {
		if !strings.Contains("|electricity|gas|water|heat|", "|"+d.Resource+"|") || d.Resource == "" {
			fields["resource"] = "Выберите инженерную сеть"
		}
	} else if d.Resource != "" || d.Capacity != "" {
		fields["resource"] = "Сеть и мощность указываются только для сетевых документов"
	}
	return fields
}
