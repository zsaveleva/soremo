package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type DocumentDetails struct {
	Issuer       string         `json:"issuer,omitempty"`
	ValidUntil   string         `json:"valid_until,omitempty"`
	ProviderRole string         `json:"provider_role,omitempty"`
	Resource     string         `json:"resource,omitempty"`
	Capacity     string         `json:"capacity,omitempty"`
	Reference    string         `json:"reference,omitempty"`
	Facts        []DocumentFact `json:"facts,omitempty"`
	SourceForm   string         `json:"source_form,omitempty"`
}

type DocumentFact struct {
	Label string `json:"label"`
	Value string `json:"value"`
}

type DossierDocument struct {
	ID       string `json:"id,omitempty"`
	FileName string `json:"file_name,omitempty"`
	Mime     string `json:"mime,omitempty"`
	Kind     string `json:"kind"`
	IssuedOn string `json:"issued_on"`
	// Private metadata is included only for documents uploaded by the report owner.
	Details    DocumentDetails `json:"details"`
	Own        bool            `json:"own"`
	Demo       bool            `json:"demo,omitempty"`
	PreviewURL string          `json:"preview_url,omitempty"`
}

func (q *Queries) SaveDocumentDetails(ctx context.Context, id uuid.UUID, d DocumentDetails) error {
	raw, err := json.Marshal(d)
	if err != nil {
		return err
	}
	_, err = q.db.Exec(ctx, `INSERT INTO document_details(document_id,details) VALUES($1,$2)`, id, raw)
	return err
}

func (q *Queries) DocumentDetails(ctx context.Context, id uuid.UUID) (DocumentDetails, error) {
	var raw []byte
	err := q.db.QueryRow(ctx, `SELECT details FROM document_details WHERE document_id=$1`, id).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return DocumentDetails{}, nil
	}
	if err != nil {
		return DocumentDetails{}, err
	}
	var d DocumentDetails
	err = json.Unmarshal(raw, &d)
	return d, err
}

func (q *Queries) ReportDossier(ctx context.Context, building int64, owner uuid.UUID) ([]DossierDocument, error) {
	rows, err := q.db.Query(ctx, `SELECT d.id,d.file_name,d.mime,d.kind,coalesce(d.issued_on::text,''),d.user_id=$2,
 CASE WHEN d.user_id=$2 THEN coalesce(x.details,'{}'::jsonb) ELSE '{}'::jsonb END
 FROM documents d LEFT JOIN document_details x ON x.document_id=d.id
 WHERE d.building_id=$1 AND d.status='accepted' ORDER BY d.issued_on DESC NULLS LAST,d.created_at DESC,d.id`, building, owner)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []DossierDocument{}
	for rows.Next() {
		var d DossierDocument
		var id uuid.UUID
		var name, mime string
		var raw []byte
		if err := rows.Scan(&id, &name, &mime, &d.Kind, &d.IssuedOn, &d.Own, &raw); err != nil {
			return nil, err
		}
		if d.Own {
			d.ID = id.String()
			d.FileName = name
			d.Mime = mime
		}
		if err := json.Unmarshal(raw, &d.Details); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

type InformationRequest struct {
	Items     []string  `json:"items"`
	CreatedAt time.Time `json:"created_at"`
}

func (q *Queries) SaveInformationRequest(ctx context.Context, report, user uuid.UUID, items []string) (InformationRequest, error) {
	raw, err := json.Marshal(items)
	if err != nil {
		return InformationRequest{}, err
	}
	var created time.Time
	err = q.db.QueryRow(ctx, `INSERT INTO information_requests(report_id,user_id,items) VALUES($1,$2,$3)
 ON CONFLICT(report_id) DO UPDATE SET items=excluded.items,created_at=now() RETURNING created_at`, report, user, raw).Scan(&created)
	return InformationRequest{Items: items, CreatedAt: created}, err
}

func (q *Queries) InformationRequest(ctx context.Context, report uuid.UUID) (*InformationRequest, error) {
	var raw []byte
	var r InformationRequest
	err := q.db.QueryRow(ctx, `SELECT items,created_at FROM information_requests WHERE report_id=$1`, report).Scan(&raw, &r.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	err = json.Unmarshal(raw, &r.Items)
	return &r, err
}

func (q *Queries) DeleteInformationRequest(ctx context.Context, report uuid.UUID) error {
	_, err := q.db.Exec(ctx, `DELETE FROM information_requests WHERE report_id=$1`, report)
	return err
}
