# SDD ledger — plan: docs/superpowers/plans/2026-11-26-kota-rag-capa3-vectorizacion.md

## Pre-flight
- Task 1→Task 2: T1 crea tabla `document_chunks`, T2 la consume via admin client — OK, misma tabla.
- Task 2→Task 3: T2 produce `embedTexts(texts[])`, T3 consume — mismo signature.
- Task 3→Task 4: T3 produce `vectorizeExtraction(id, wsId)`, T4 consume — mismo signature.
- Task 4→Task 5: T4 devuelve `chunks_created` en JSON, T5 lo lee — OK.
- Ruling: TDD adaptado a Next.js sin test runner — gate = `npx tsc --noEmit` + `npm run build`. Ninguna sesión previa tiene test suite. Riesgo: errores runtime no capturados por tipos. Mitigado por verificación E2E manual en Task 7.
- Ruling: Task 1 (migración SQL) y Task 6 (Railway API key) son pasos manuales del usuario — se crean los archivos y se documentan las instrucciones, pero no se ejecutan automáticamente.

Task 1: complete (commit 4e3f33d, supabase/migrations/055_document_chunks.sql creado — pendiente ejecutar manual en Supabase)
Task 2: complete (commit 4e3f33d, src/lib/ai/gemini.ts, tsc --noEmit → 0 errores)
  Ruling: taskType usa enum TaskType del SDK, no string literal — corregido
Task 3: complete (commit 4e3f33d, src/lib/ai/vectorize.ts, tsc --noEmit → 0 errores)
Task 4: complete (commit 4e3f33d, route.ts PATCH trigger, tsc --noEmit → 0 errores)
Task 5: complete (commit 4e3f33d, AiAgentPanel.tsx approveExtraction+saveCorrection, npm run build → ✓ compiled)
Task 6: pendiente manual (usuario debe agregar GEMINI_API_KEY en Railway)
Task 7: pendiente — verificación E2E en producción tras deploy
