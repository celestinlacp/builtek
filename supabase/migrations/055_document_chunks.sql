-- 055_document_chunks.sql
-- Kota RAG Capa 3: tabla de chunks vectorizados para búsqueda semántica por proyecto
-- Requiere extensión pgvector (disponible en Supabase por defecto)

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS document_chunks (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  UUID        NOT NULL REFERENCES workspaces(id)   ON DELETE CASCADE,
  project_id    UUID        NOT NULL REFERENCES projects(id)      ON DELETE CASCADE,
  extraction_id UUID        REFERENCES extractions(id)            ON DELETE CASCADE,

  chunk_index   INT         NOT NULL,
  content       TEXT        NOT NULL,
  -- Formato: "{tipo} | {cantidad} {unidad} | {especificacion} | Plano: {doc_key} | Especialidad: {nombre}"
  -- Para notas: "Material: {nota} | Plano: {doc_key}"

  metadata      JSONB       NOT NULL DEFAULT '{}',
  -- {
  --   tipo, cantidad, unidad, especificacion, especialidad,
  --   doc_key, source_type ('element' | 'material_note'),
  --   tipo_medicion
  -- }

  embedding     vector(768),
  -- Generado con Gemini text-embedding-004 (768 dimensiones)

  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índice vectorial coseno para búsqueda semántica (RAG query futura)
CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
  ON document_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

CREATE INDEX IF NOT EXISTS document_chunks_project_idx
  ON document_chunks (project_id);

CREATE INDEX IF NOT EXISTS document_chunks_extraction_idx
  ON document_chunks (extraction_id);

ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;

-- Miembros del workspace pueden leer chunks (para RAG query futura)
CREATE POLICY "workspace members can read chunks"
  ON document_chunks FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members
      WHERE workspace_members.workspace_id = document_chunks.workspace_id
        AND workspace_members.user_id = auth.uid()
    )
  );

-- Service role (backend) puede gestionar chunks sin restricción
CREATE POLICY "service role can manage chunks"
  ON document_chunks FOR ALL
  USING (true)
  WITH CHECK (true);
