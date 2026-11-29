# Sprint 2 — `scrum-linx` (Fixes P0 + `neubrutalism.com` + Kanban Multi-Nivel + WIP Estricto + Horarios + Fast ML `<5ms` + Chatbot Global + Daily SM)

- **Sprint Goal:** Corregir el 100% de los problemas detectados en la Sprint 1 Review aplicando las normativas estrictas de **`neubrutalism.com`** (0 gradientes, `0px` esquinas, snap mecánico), menú 3 líneas + sidebar colapsable a barra fina de iconos, Toasts con `RESTAURAR`, deselección en PO Grill-Me, borrado/restore de Épicas/US/Tasks, Drag & Drop Kanban reparado con **columnas customizables multi-nivel**, **WIP estricto (`409`)** y **duración en horas**; y entregar el núcleo de **Horarios/Vida (`/schedule`)**, **Modelos de Decisión Rápida entrenables `<5ms` (`US-09b`)**, **Chatbot Global colapsable a todos los niveles** y **Daily Standup SM (`/daily`)**.
- **Story Points comprometidos:** `39 SP` (`US-00`, `US-07`, `US-08`, `US-09`, `US-09b`, `US-CH`, `US-10`, `US-11`)
- **Estado del Sprint:** `READY_FOR_USER_REVIEW`

---

## Historias Comprometidas en Sprint 2

| Historia | SP | Estado | Criterio clave de aceptación |
| :--- | :---: | :---: | :--- |
| `US-00` | 13 | `DONE` | Normativas `neubrutalism.com` estrictas; botón 3 líneas + rail de iconos; Toasts + Restore; toggle chips Grill-Me; borrar/restaurar Épicas/US/Tasks; DnD Kanban reparado + columnas multi-nivel; WIP estricto `HTTP 409`; duración en **horas**; `userns_mode: keep-id` en `compose.yaml` (validado estáticamente). |
| `US-07` | 5 | `DONE` | `/schedule` + `/api/schedule`: bloques protegidos (*Sueño*, *Comidas*, *Tiempo Libre*) + franjas (*Empresa*, *Personal*, *Fin de semana*, *Flexible*). |
| `US-08` | 3 | `DONE` | Resumen de capacidad semanal en horas netas disponibles vs horas pendientes de proyectos. |
| `US-09` | 3 | `DONE` | Agente SM en `/daily` respetando bloques vitales, horas y límite WIP estricto. |
| `US-09b` | 5 | `DONE` | 3 clasificadores locales `<5ms` (`chat_intent`, `task_priority`, `task_effort_band`) con métricas Accuracy/F1, reentrenamiento y Laboratorio en `/settings`. |
| `US-CH` | 5 | `DONE` | `GlobalChatbotDrawer` colapsable en panel derecho para consultar tareas activas (y sub-columna), To-Dos, WIP y horarios vía Fast ML + SQLite y Modelo Grande local. |
| `US-10` | 3 | `DONE` | `/daily`: check-in guiado, energía y cronómetro timebox 15:00. |
| `US-11` | 2 | `DONE` | Acciones propuestas aprobables («Aprobar y aplicar» / «Descartar») validando WIP estricto. |

---

## Tablero de Tasks del Sprint 2

| Task | Historia | Owner | Estado | Descripción |
| :--- | :---: | :---: | :---: | :--- |
| `T2.1` | `US-00`,`US-07`–`US-11` | `dev-core` | `DONE` | Actualizar `src/types/scrum.ts` con `estimatedHours`, `deletedAt`, `KanbanColumnNode`, `LifeScheduleBlock`, `DailyCheckin`, `FastModelMetrics`, `GlobalChatResponse`. |
| `T2.2` | `US-00`,`US-07`,`US-10` | `dev-core` | `DONE` | Migraciones SQLite idempotentes (`PRAGMA table_info`), tablas `kanban_columns`, `life_schedule_blocks`, `daily_checkins`, `fast_model_*`, `chat_messages`, Soft-Delete/Restore y Hard WIP `409` (`WipLimitExceededError`). |
| `T2.3` | `US-00` | `dev-ui` | `DONE` | CSS estricto `neubrutalism.com` (0 gradientes, `0px` esquinas, snap-to-shadow, responsive móvil), `ToastProvider.tsx`, `AppShell.tsx` (botón 3 líneas + rail iconos + panel derecho chatbot). |
| `T2.4` | `US-00` | `dev-core` | `DONE` | Migrar `po-agent.ts` y `mock-adapter.ts` a estimaciones en **horas** (`estimatedHours`). |
| `T2.5` | `US-00` | `dev-ui` | `DONE` | `GrillWorkspace.tsx`: deselección de chips, eliminar/restaurar Épicas/US/Tasks (borrador y backlog persistido + Papelera + Toasts) e inputs en **horas**. |
| `T2.6` | `US-09b` | `dev-core` | `DONE` | Implementar `src/lib/ai/fast-classifier.ts` (3 clasificadores Naive Bayes `<5ms`, dataset curado, split 80/20, Accuracy/Macro-F1 y re-entrenamiento continuo). |
| `T2.7` | `US-00` | `dev-ui` | `DONE` | Reparar `@dnd-kit` en `KanbanBoardClient.tsx` (`id` estable, sync sin desmontar, `pointerWithin`), crear `KanbanColumnCustomizer.tsx` multi-nivel, bloqueo WIP estricto en UI, duración en **horas** y Toast `RESTAURAR`. |
| `T2.8` | `US-CH` | `dev-core` | `DONE` | Motor `src/lib/ai/chatbot.ts` (Fast ML `<5ms` + SQLite para tareas activas/To-Dos/WIP/horarios + escalado a Modelo Grande Ollama/LM Studio). |
| `T2.9` | `US-07`,`US-08` | `dev-ui` | `DONE` | Vista `/schedule`: Perfil Global de Vida, bloques protegidos, franjas por contexto y resumen de horas netas vs horas pendientes (preparado para Calendarios Sprint 3/4). |
| `T2.10` | Todas | `dev-core` | `DONE` | Nuevos y actualizados endpoints REST (`/api/kanban/columns`, `/api/epics/[id]/*`, `/api/stories/[id]/*`, `/api/tasks/[id]/restore`, `/api/projects/[id]/trash`, `/api/schedule/*`, `/api/dailies/*`, `/api/ai/fast-model`, `/api/chat`, Hard WIP 409). |
| `T2.11` | `US-09`,`US-10`,`US-11` | `dev-ui` | `DONE` | Vista `/daily`: check-in guiado, cronómetro timebox 15:00, resumen SM y tarjetas de Acciones Propuestas aprobables. |
| `T2.12` | `US-09`–`US-11` | `dev-core` | `DONE` | Lógica del Agente SM en `/api/dailies` y `/api/dailies/[id]/apply` (respeta bloques vitales y Hard WIP 409). |
| `T2.13` | `US-CH`,`US-09b`,`US-00` | `dev-ui` | `DONE` | `GlobalChatbotDrawer.tsx` colapsable, Laboratorio Fast Decision ML en `/settings` y ajustes `0px`/horas/Toasts en Dashboard, `/projects/new`, `/integrations`. |
| `T2.14` | Todas | `qa-verifier` | `DONE` | Ampliar suite Vitest (WIP 409, multi-nivel, soft-delete/restore, horas, `.pdf` real con `unpdf`, `fast-classifier`, `chatbot`), `typecheck`, `lint`, `build` y smoke test standalone limpio. |
| `T2.15` | `US-00` (`US-01b`) | `dev-core` | `DONE` | Añadir `userns_mode: keep-id` en `compose.yaml` para evitar `EACCES` en Podman rootless. |
| `T2.16` | Todas | `scrum-master` | `DONE` | Auditoría final de roles, DoD, higiene de `./data/` y Retrospectiva Interna del Sprint 2. |

---

## Definition of Done (DoD)
- [x] `pnpm typecheck` (`tsc --noEmit`) sin errores.
- [x] `pnpm lint` (`eslint .`) sin errores ni advertencias.
- [x] `pnpm test` (`vitest run`) 100% en verde (incluyendo tests de WIP estricto 409, multi-nivel, restore, horas, PDF real con `unpdf`, Fast ML `<5ms` y Chatbot).
- [x] `pnpm build` (`output: 'standalone'`) limpio con `.next/standalone/server.js` generado tras la última edición de `src/`.
- [x] Smoke test HTTP en vivo en puerto aislado (`3100`) y DB temporal (`/tmp/scrum-linx-s2-smoke.db`), dejando `:3100` libre, `/tmp/scrum-linx-s2-*` borrado y `./data/` sin residuos de smoke tests de Sprint 2.
- [x] Estética estricta `neubrutalism.com` verificada en código/CSS (0 gradientes, esquinas `0px`, snap mecánico, móvil responsive).
- [x] `agile/SPRINT_02.md`, `agile/AGENT_CHAT.md` y `agile/DEV_LOG.md` actualizados y auditados por `@scrum-master`.

---

## Auditoría del Scrum Master y Retrospectiva Interna (Sprint 2)

### 1. Auditoría de Roles, Entregables y Proceso
- **Cumplimiento estricto de roles:**
  - `@product-owner`: definió alcance Sprint 2 (`39 SP`), diagnosticó causas raíz de Sprint 1 Review y aprobó checkpoints por fase sin modificar código ni tests.
  - `@dev-core`: entregó contratos (`src/types/scrum.ts`), migraciones SQLite + Hard WIP `409` + Soft-Delete/Restore (`src/lib/db/*`, `src/lib/api/http.ts`), motores IA (`po-agent.ts`, `fast-classifier.ts`, `chatbot.ts`, `sm-agent.ts`), rutas REST en `src/app/api/**` y `userns_mode: keep-id` en `compose.yaml`.
  - `@dev-ui`: entregó Design System `neubrutalism.com` (`src/app/globals.css`), `ToastProvider.tsx`, `AppShell.tsx` (botón 3 líneas + rail de iconos + panel chatbot), `GrillWorkspace.tsx`, `KanbanBoardClient.tsx` + `KanbanColumnCustomizer.tsx`, `GlobalChatbotDrawer.tsx`, `/schedule`, `/daily` y Fast ML Lab en `/settings`, sin invadir backend ni contratos.
  - `@qa-verifier`: amplió la suite Vitest a 6 archivos / 30 tests (incluyendo PDF real con `unpdf`, Hard WIP `409`, multi-nivel, restore, Fast ML y Chatbot), corrigió honestamente la baja precisión inicial de `src/lib/ai/fast-classifier.ts` (`[DESHECHO]`), recompiló `.next/standalone/server.js` tras su último cambio y ejecutó el smoke test HTTP en `:3100` con `/tmp/scrum-linx-s2-smoke.db`.
  - `@scrum-master`: auditoría ejecutada en modo solo-lectura fuera de `agile/` y escritura restringida a `agile/SPRINT_02.md`, `agile/AGENT_CHAT.md` y `agile/DEV_LOG.md`.
- **Verificación independiente de auditoría (`2026-11-28 10:13`):**
  - `pnpm typecheck` (`tsc --noEmit`): **0 errores**.
  - `pnpm test` (`vitest run`): **6/6 archivos, 30/30 tests en verde** (`ai-client` 8, `docs-parser` 6, `chatbot` 1, `fast-classifier` 3, `db` 10, `mcp` 2).
  - `pnpm lint` (`eslint .`): **0 errores ni advertencias**.
  - `.next/standalone/server.js` (`10:10:09`) es posterior al último cambio en `src/` (`src/lib/ai/fast-classifier.ts` a las `10:09:30`) y `tests/` (`tests/chatbot.test.ts` a las `10:08:12`), con `.next/standalone/.next/static` y `public` presentes.
  - `src/app/globals.css` y `src/`: `grep -rnE "rounded|radial-gradient|linear-gradient|conic-gradient|bg-gradient" src/` solo coincide con `const rounded = Math.round(...)` en `src/lib/ui/labels.ts:137-138` (0 clases `rounded-*` y 0 gradientes CSS/Tailwind); snap-to-shadow (`translate(4px, 4px)` + `box-shadow: 0`) y responsive móvil verificados.
  - `compose.yaml`: `userns_mode: keep-id` presente; `scripts/podman-portable.sh` con `+x` y `bash -n` OK.
  - Higiene: puerto `:3100` libre, cero archivos `/tmp/scrum-linx-s2*` restantes, y `data/` no contiene ningún artefacto generado durante Sprint 2 (solo `scrum-linx.db*` preexistentes de `08:15`–`09:49`, previos al kickoff/ejecución de desarrollo Sprint 2).
  - **Honestidad documental:** `agile/DEV_LOG.md` mantiene explícitamente `[NO FUNCIONA]` la ausencia de `podman` CLI en el host y la ausencia de pruebas E2E interactivas con puntero real en navegador.

### 2. Retrospectiva Interna del Sprint 2 -> Acciones para Sprint 3
1. **Qué funcionó bien:**
   - La separación por checkpoints (`dev-core` -> PO -> `dev-ui` -> PO -> `qa-verifier` -> `scrum-master`) evitó conflictos de contratos y redujo retrabajo.
   - El uso estricto de `DATABASE_PATH=/tmp/...` en `dev-ui` y `qa-verifier` eliminó la contaminación de `./data/` que había ocurrido en Sprint 1.
   - La validación cuantitativa en `tests/fast-classifier.test.ts` (`accuracy >= 0.70`) detectó a tiempo una debilidad real en `fast-classifier.ts` antes de pasar a Review.
2. **Qué debe mejorar en Sprint 3 (Acciones concretas):**
   - **Automatizar E2E visual/interactivo con Playwright (`US-19` / antes si es posible):** Seguimos validando SSR + APIs + lógica Vitest, pero sin probar con puntero real `@dnd-kit`, toggle Claro/Oscuro, colapso del sidebar/chatbot y contraste renderizado en viewport móvil/desktop. **Acción:** añadir al menos 1 smoke E2E headless (Playwright/Chromium) en Sprint 3 para Kanban DnD, sidebar/chatbot collapse y capturas Claro/Oscuro.
   - **Evitar arrastrar `data/` hacia `.next/standalone/data` durante `next build`:** Se observó `.next/standalone/data/scrum-linx.db` (`4096 B`) generado/trazado durante el build standalone. **Acción:** revisar `outputFileTracingExcludes` en `next.config.ts` en Sprint 3 para que `data/**` nunca entre al bundle standalone.
   - **Validación en vivo de Podman:** `US-01b` lleva dos sprints validada solo estáticamente por falta de `podman` en este host (`userns_mode: keep-id` añadido en Sprint 2 aún sin prueba real). **Acción:** mantener explícita la etiqueta `PARTIAL` en el backlog hasta ejecutar `scripts/podman-portable.sh build && up` en un host con Podman y verificar la escritura en `./data` sin `EACCES`.
   - **Actualizar `PRODUCT_BACKLOG.md` tras Sprint 2 Review:** Si el usuario acepta las 8 historias (`39 SP`) en la Review, el PO deberá pasar `US-00`, `US-07`–`US-11`, `US-09b` y `US-CH` de `IN_SPRINT` a `DONE` al arrancar Sprint 3.

**Veredicto final del Scrum Master:** **`APPROVED_WITH_OBSERVATIONS` -> `READY_FOR_USER_REVIEW`** (`39/39 SP` listos para Sprint 2 Review; con las limitaciones honestas de entorno: sin `podman` CLI en host y sin E2E visual con navegador real).
