package httpapi

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/soremo/city/api/internal/engine"
	"github.com/soremo/city/api/internal/reports"
)

func (h *reportsHandler) previewVariant(w http.ResponseWriter, r *http.Request) {
	id, ok := variantReportID(w, r)
	if !ok {
		return
	}
	var input reports.VariantInput
	if !decode(w, r, &input) {
		return
	}
	p, _ := principal(r)
	sc, err := h.svc.PreviewVariant(r.Context(), id, p.UserID, input)
	if variantError(w, r, err) {
		writeJSON(w, http.StatusOK, sc)
	}
}

func (h *reportsHandler) saveVariant(w http.ResponseWriter, r *http.Request) {
	id, ok := variantReportID(w, r)
	if !ok {
		return
	}
	var input reports.VariantInput
	if !decode(w, r, &input) {
		return
	}
	p, _ := principal(r)
	v, err := h.svc.SaveVariant(r.Context(), id, p.UserID, input)
	if variantError(w, r, err) {
		writeJSON(w, http.StatusCreated, v)
	}
}

func (h *reportsHandler) deleteVariant(w http.ResponseWriter, r *http.Request) {
	id, ok := variantReportID(w, r)
	if !ok {
		return
	}
	vid, err := uuid.Parse(chi.URLParam(r, "variantID"))
	if err != nil {
		writeError(w, http.StatusNotFound, CodeNotFound, "Вариант не найден.", nil)
		return
	}
	p, _ := principal(r)
	if variantError(w, r, h.svc.DeleteVariant(r.Context(), id, vid, p.UserID)) {
		w.WriteHeader(http.StatusNoContent)
	}
}

func variantReportID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusNotFound, CodeNotFound, "Отчёт не найден.", nil)
		return uuid.Nil, false
	}
	return id, true
}

func variantError(w http.ResponseWriter, r *http.Request, err error) bool {
	switch {
	case errors.Is(err, engine.ErrVariantInput):
		writeError(w, http.StatusUnprocessableEntity, CodeValidation, "Проверьте функцию, название и параметры: капвложения 1 000–10 000 000 ₽/м², аренда 1–1 000 000 ₽/м² в месяц, заполняемость и доля чистого дохода 1–100%. Доли зон — от 1%, в сумме 100%; общие зоны — от 5 до 60%.", nil)
	case errors.Is(err, reports.ErrVariantLimit):
		writeError(w, http.StatusConflict, CodeConflict, "У отчёта уже 20 вариантов. Удалите ненужный, чтобы сохранить новый.", nil)
	case errors.Is(err, reports.ErrNotFound):
		writeError(w, http.StatusNotFound, CodeNotFound, "Отчёт или вариант не найден.", nil)
	case errors.Is(err, reports.ErrForbidden):
		writeError(w, http.StatusForbidden, CodeForbidden, "Изменять варианты может только владелец отчёта.", nil)
	case errors.Is(err, reports.ErrNotReady):
		writeError(w, http.StatusConflict, CodeConflict, "Дождитесь готовности отчёта.", nil)
	case err != nil:
		writeInternal(w, r, err)
	default:
		return true
	}
	return false
}
