-- +goose Up
ALTER TABLE documents DROP CONSTRAINT documents_kind_check;
ALTER TABLE documents ADD CONSTRAINT documents_kind_check CHECK (kind IN (
 'survey','expertise','other','urban_plan','cadastral_plan','technical_passport',
 'engineering_survey','network_tu','network_contract'
));
CREATE TABLE document_details (
 document_id uuid PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
 details jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE information_requests (
 report_id uuid PRIMARY KEY REFERENCES reports(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users(id),
 items jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE information_requests;
DROP TABLE document_details;
UPDATE documents SET kind='other' WHERE kind NOT IN ('survey','expertise','other');
ALTER TABLE documents DROP CONSTRAINT documents_kind_check;
ALTER TABLE documents ADD CONSTRAINT documents_kind_check CHECK (kind IN ('survey','expertise','other'));
