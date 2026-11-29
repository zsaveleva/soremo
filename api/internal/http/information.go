package httpapi

import (
	"errors"
	"github.com/soremo/city/api/internal/reports"
	"net/http"
)

func (h *reportsHandler) requestInformation(w http.ResponseWriter, r *http.Request) {
	id, ok := variantReportID(w, r)
	if !ok {
		return
	}
	if r.Method == http.MethodDelete {
		p, _ := principal(r)
		if variantError(w, r, h.svc.CancelInformationRequest(r.Context(), id, p.UserID)) {
			w.WriteHeader(http.StatusNoContent)
		}
		return
	}
	var input struct {
		Items []string `json:"items"`
	}
	if !decode(w, r, &input) {
		return
	}
	p, _ := principal(r)
	result, err := h.svc.RequestInformation(r.Context(), id, p.UserID, input.Items)
	if errors.Is(err, reports.ErrInformationInput) {
		writeError(w, http.StatusUnprocessableEntity, CodeValidation, "Выберите сведения из каталога без повторов.", nil)
		return
	}
	if variantError(w, r, err) {
		writeJSON(w, http.StatusCreated, result)
	}
}
