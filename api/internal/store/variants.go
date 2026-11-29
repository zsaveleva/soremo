package store

import (
	"context"
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// ScenarioVariant is an immutable saved hypothesis for one report's input snapshot.
type ScenarioVariantRecord struct {
	ID            uuid.UUID
	ReportID      uuid.UUID
	Name          string
	Scenario      json.RawMessage
	EngineVersion string
	CreatedAt     time.Time
}

func (q *Queries) ListScenarioVariants(ctx context.Context, report uuid.UUID) ([]ScenarioVariantRecord, error) {
	rows, err := q.db.Query(ctx, `SELECT id, report_id, name, scenario, engine_version, created_at
 FROM scenario_variants WHERE report_id=$1 ORDER BY created_at, id`, report)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ScenarioVariantRecord{}
	for rows.Next() {
		var v ScenarioVariantRecord
		if err := rows.Scan(&v.ID, &v.ReportID, &v.Name, &v.Scenario, &v.EngineVersion, &v.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func (q *Queries) LockReportForVariants(ctx context.Context, report uuid.UUID) error {
	var id uuid.UUID
	return q.db.QueryRow(ctx, `SELECT id FROM reports WHERE id=$1 FOR UPDATE`, report).Scan(&id)
}

func (q *Queries) SaveScenarioVariant(ctx context.Context, v ScenarioVariantRecord) (ScenarioVariantRecord, error) {
	err := q.db.QueryRow(ctx, `INSERT INTO scenario_variants(report_id,name,scenario,engine_version)
 VALUES($1,$2,$3,$4) RETURNING id, created_at`, v.ReportID, v.Name, v.Scenario, v.EngineVersion).Scan(&v.ID, &v.CreatedAt)
	return v, err
}

func (q *Queries) DeleteScenarioVariant(ctx context.Context, report, id uuid.UUID) (bool, error) {
	tag, err := q.db.Exec(ctx, `DELETE FROM scenario_variants WHERE report_id=$1 AND id=$2`, report, id)
	return tag.RowsAffected() > 0, err
}
