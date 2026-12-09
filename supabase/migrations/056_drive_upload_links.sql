ALTER TABLE drive_shares ADD COLUMN IF NOT EXISTS allow_upload boolean NOT NULL DEFAULT false;
