# Sprint 1 — `scrum-linx` (MVP Vertical + Portabilidad Podman)

- **Sprint Goal:** Entregar la primera versión navegable de **scrum-linx** en diseño Neo-Brutalista (Claro clásico + toggle Oscuro), empaquetada de forma portable para Podman rootless, conectada a Ollama/LM Studio con arquitectura Dual-Tier (Modelo Grande + Modelo Rápido opcional), capaz de ingerir una idea o documento (`.md`/`.txt`/`.pdf`), ejecutar el **PO Grill-Me**, generar un Backlog completo editable y gestionarlo en un **Kanban interactivo con control de límite WIP** y base **MCP modular**.
- **Story Points comprometidos:** `23 SP` (`US-01`, `US-01b`, `US-02`, `US-03`, `US-04`, `US-05`, `US-06`)
- **Estado del Sprint:** `READY_FOR_USER_REVIEW` (`T1.1`–`T1.15` completadas; `21 SP` `DONE` + `2 SP` `US-01b` `PARTIAL` pendiente de `podman build` en host con Podman; auditoría `@scrum-master` completada)

---

## Historias Comprometidas en Sprint 1

| Historia | SP | Estado | Criterio clave de aceptación |
| :--- | :---: | :---: | :--- |
| `US-01` | 3 | `DONE` | App Next.js Neo-Brutalista Claro/Oscuro + SQLite local persistente (`node:sqlite`, 6/6 tests DB OK, SSR 200). |
| `US-01b` | 2 | `PARTIAL` | `Containerfile`, `compose.yaml`, `.containerignore` y `scripts/podman-portable.sh` validados estáticamente + binario `.next/standalone/server.js` probado en vivo; falta `podman build` en host con `podman` CLI. |
| `US-02` | 3 | `DONE` | `/settings` + `/api/ai/models` detectan modelos reales de Ollama (`gemma4:e4b-it-qat`, `gemma4:e4b`) y `chatStructured` Dual-Tier validado (8/8 tests). |
| `US-03` | 3 | `DONE` | `/projects/new` + `/api/projects` + `/api/projects/[id]/documents` probados con `.md`/`.txt` UTF-8 y validación límite 10 MB (5/5 tests parser + HTTP 201). |
| `US-04` | 5 | `DONE` | PO Grill-Me + Backlog editable + commit transaccional verificados en vivo con `gemma4:e4b-it-qat` y en modo fallback (`503 AI_OFFLINE` -> `useFallback: true`). |
| `US-05` | 5 | `DONE` | `/kanban` + `/api/tasks` + `/api/tasks/[id]` validados con reordenación transaccional y alerta `wipExceeded: true` (3/2 en `in_progress`). |
| `US-06` | 2 | `DONE` | Capa `@modelcontextprotocol/sdk` (`mock-local` 4 tools + 3 conectores Sprint 4 `isImplemented: false`) probada en Vitest (2/2 tests) e importación HTTP 201 al Kanban. |

---

## Tablero de Tasks del Sprint 1

| Task | Historia | Owner | Estado | Descripción |
| :--- | :---: | :---: | :---: | :--- |
| `T1.1` | `US-01` | `dev-core` | `DONE` | Inicializar proyecto Next.js App Router + TS + Tailwind v4 + ESLint + Vitest + `src/types/scrum.ts`. |
| `T1.2` | `US-01` | `dev-core` | `DONE` | Capa SQLite con `node:sqlite` (`process.getBuiltinModule`), esquema auto-migrante y repositorios con `toPlain`. |
| `T1.3` | `US-01` | `dev-ui` | `DONE` | Design System Neo-Brutalista (Claro `#FFFDF5` / Oscuro `#121212`), `ThemeProvider` y `AppShell`. |
| `T1.4` | `US-02` | `dev-core` | `DONE` | Cliente Dual-Tier Ollama / LM Studio (`listLocalModels`, `chatStructured` Zod + retry, `AiOfflineError`). |
| `T1.5` | `US-02` | `dev-ui` | `DONE` | Vista `/settings` de Configuración IA Local (Modelo Grande + Capa Decisión Rápida + WIP global). |
| `T1.6` | `US-03` | `dev-core` | `DONE` | API de proyectos e ingesta de archivos `.md`, `.txt`, `.pdf` (`unpdf`) con límite 10 MB. |
| `T1.7` | `US-03` | `dev-ui` | `DONE` | Vista `/projects/new` (formulario + drag-and-drop de docs + preview de texto extraído). |
| `T1.8` | `US-04` | `dev-core` | `DONE` | Motor PO Grill-Me (`/grill/start`, `/answer`, `/generate`, `/commit` transaccional + fallback offline explícito). |
| `T1.9` | `US-04` | `dev-ui` | `DONE` | Vista `/projects/[id]/grill` (rondas con chips + texto libre + editor de Backlog + envío al Kanban). |
| `T1.10` | `US-05` | `dev-core` | `DONE` | API `/api/tasks` y `/api/tasks/[id]` (CRUD, reordenación transaccional y métricas `wipSummary`/`wipExceeded`). |
| `T1.11` | `US-05` | `dev-ui` | `DONE` | Vista `/kanban` con `@dnd-kit`, tarjetas táctiles, modal de detalle/creación y alerta WIP. |
| `T1.12` | `US-06` | `dev-core` | `DONE` | Capa modular `@modelcontextprotocol/sdk` (`registry`, `mock-adapter`, endpoints `/api/mcp/connectors/*`). |
| `T1.13` | `US-06` | `dev-ui` | `DONE` | Vista `/integrations` con estado de conectores, listado de tools MCP e importación simulada al Kanban. |
| `T1.14` | Todas | `qa-verifier` | `DONE` | Suite Vitest (21/21 tests: `db`, `docs-parser`, `ai-client`, `mcp`), `typecheck`, `lint`, `build` standalone y smoke test HTTP en vivo con `gemma4:e4b-it-qat`. |
| `T1.15` | `US-01b` | `dev-core` | `DONE` | Portabilidad Podman (`Containerfile`, `compose.yaml`, `.containerignore`, `scripts/podman-portable.sh`). |

---

## Definition of Done (DoD)
1. [x] `pnpm typecheck` (`tsc --noEmit`) sin errores.
2. [x] `pnpm test` (`vitest run`) 100% en verde (`4/4` archivos, `21/21` tests).
3. [x] `pnpm build` (`output: 'standalone'`) limpio con `.next/standalone/server.js` generado (posterior al último fix en `src/lib/db/repositories.ts`).
4. [x] Smoke test HTTP en vivo sobre todas las rutas y flujo completo API + detección real de Ollama (`gemma4:e4b-it-qat`, `gemma4:e4b`).
5. [x] Estética Neo-Brutalista consistente en modo **Claro** (`#FFFDF5`) y **Oscuro** (`#121212`) verificada en código/CSS/SSR *(validación visual en navegador real pendiente para Sprint 2)*.
6. [x] `agile/AGENT_CHAT.md` y `agile/DEV_LOG.md` completos, honestos (`[HECHO]`/`[VALIDADO]`/`[DESHECHO]`/`[FUNCIONA]`/`[NO FUNCIONA]`) y auditados por `scrum-master`.
7. [x] Archivos de portabilidad Podman validados estáticamente (`Containerfile`, `compose.yaml`, `.containerignore`, `scripts/podman-portable.sh` `+x` y `bash -n`) y documentados *(con `US-01b` marcada honestamente como `PARTIAL` hasta ejecutar `podman build` / `compose up` / `export` en un host con `podman` CLI)*.

---

## Auditoría del Scrum Master y Retrospectiva Interna (Sprint 1)

### Veredicto de Auditoría (`@scrum-master`)
- **Cumplimiento de Roles:** **APROBADO.** `product-owner`, `dev-core`, `dev-ui` y `qa-verifier` respetaron estrictamente sus límites de archivos, checkpoints y responsabilidades.
- **Cumplimiento del Sprint:** **21 SP `DONE`** (`US-01`, `US-02`, `US-03`, `US-04`, `US-05`, `US-06`) + **2 SP `PARTIAL`** (`US-01b` por ausencia de `podman` CLI en el host).
- **Verificación independiente SM:** `tsc --noEmit --incremental false` (`0`), `vitest run` (`21/21`), `eslint .` (`0`), `.next/standalone/server.js` (`21:38:47`), `bash -n scripts/podman-portable.sh` (`0`) y Ollama `/api/tags` verificados en modo solo lectura.
- **Honestidad documental:** `agile/DEV_LOG.md` registra explícitamente lo que no funcionó o no pudo probarse (ausencia de `podman` CLI, latencia CPU de `gemma4`, ausencia de prueba `.pdf` real con `unpdf` y ausencia de E2E visual en navegador).

### Qué funcionó bien en Sprint 1
- El patrón **contratos primero (`src/types/scrum.ts`) + checkpoint PO** evitó conflictos entre `dev-core` y `dev-ui` (cero cambios backend durante toda la fase UI).
- Elegir `node:sqlite` (`process.getBuiltinModule('node:sqlite')`) con `toPlain()` eliminó compilaciones nativas C++ y simplificó la portabilidad.
- `qa-verifier` detectó un bug real de ordenación SQLite (`listUserStories` y `listProjectDocuments` con timestamps empatados) y revalidó todo el pipeline tras corregirlo.

### Qué mejorar — Acciones concretas para Sprint 2
1. **Prueba automatizada de `.pdf` con `unpdf`:** Añadir un fixture PDF mínimo en `tests/docs-parser.test.ts` (o prueba de integración) para validar `extractText(..., { mergePages: true })` de forma repetible sin depender de subida manual.
2. **Acelerar decisiones rápidas con `US-09b`:** Dado que `gemma4:e4b-it-qat` en 100% CPU tarda ~50s–168s por llamada (aun con `think: false`), priorizar los clasificadores locales `<5ms` de `US-09b` y delegar en el modelo rápido/ML tareas de clasificación/enrutado para reducir drásticamente la latencia percibida.
3. **Verificación real en host con Podman + fix de permisos rootless:** Probar `scripts/podman-portable.sh build`, `up`, `export` e `import` en una máquina con `podman` instalado y revisar el mapeo de UID `1001` (`USER scrumlinx`) frente al bind mount `./data:/app/data:Z` en `compose.yaml` (evaluando `userns_mode: keep-id` o ajuste explícito de permisos para evitar `EACCES`).
4. **Validación visual Claro/Oscuro e interacción en navegador real:** Incorporar verificación E2E en navegador (Playwright o revisión visual guiada) cubriendo toggle Claro `#FFFDF5` / Oscuro `#121212`, contraste de tarjetas/badges y drag-and-drop real con `@dnd-kit`.
5. **Higiene obligatoria de `DATABASE_PATH` en smoke tests:** Todo agente (`dev-core`, `dev-ui`, `qa-verifier`) que levante un servidor de prueba debe fijar `DATABASE_PATH=/tmp/<test>.db` y limpiar al salir, evitando dejar residuos en `./data/scrum-linx.db*` (como ocurrió en la prueba SSR previa de `dev-ui` a las `21:35`).
6. **Ampliar cobertura unitaria en `tests/`:** Cubrir `src/lib/ai/po-agent.ts` (validación Fibonacci y fallbacks), el adaptador `lmstudio` y el reintento automático sin `think` ante HTTP 400 en `src/lib/ai/client.ts`.
