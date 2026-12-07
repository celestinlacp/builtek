-- Workspace-level share links (acceso público de solo lectura a todos los proyectos)
CREATE TABLE IF NOT EXISTS workspace_shares (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  token       TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_by  UUID REFERENCES auth.users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Solo un share activo por workspace (upsert por workspace_id)
CREATE UNIQUE INDEX IF NOT EXISTS workspace_shares_workspace_id_idx ON workspace_shares (workspace_id);

-- Lectura pública via service role (no RLS necesario — validamos el token en la API)
