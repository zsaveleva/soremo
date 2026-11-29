-- +goose Up
CREATE TABLE scenario_variants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id uuid NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    scenario jsonb NOT NULL,
    engine_version text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX scenario_variants_report_idx ON scenario_variants(report_id, created_at, id);

-- +goose Down
DROP TABLE scenario_variants;
