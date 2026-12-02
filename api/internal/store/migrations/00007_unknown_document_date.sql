-- +goose Up
ALTER TABLE documents ALTER COLUMN issued_on DROP NOT NULL;

-- +goose Down
ALTER TABLE documents ALTER COLUMN issued_on SET NOT NULL;
