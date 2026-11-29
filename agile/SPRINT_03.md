# Sprint 3 — `scrum-linx` (Fixes P0 + Paleta Ergonómica + Calendario 7 Columnas + UX/Animación + Foto Equipo + Skills + Podman Setup)

- **Sprint Goal:** Resolver el 100% de los problemas reportados en la Sprint 2 Review (menú con botón único sin duplicados, foco estable al editar columnas Kanban, Kanban a pantalla completa con scroll horizontal accesible, agrupación canónica automática por categoría Scrum y paleta Claro/Oscuro ergonómica), transformar `/schedule` en un **Calendario Semanal Interactivo de 7 Columnas** con selección multi-día y recorte parcial por día, incorporar las **18 reglas prácticas de animación + principios UX**, añadir las piezas esenciales de lanzamiento (`/about` con foto generada del equipo agéntico, `404` custom, `robots.txt`, `Breadcrumbs`, `metadata` única, sticky mobile CTA), instalar **4 skills globales** en `~/.gemini/config/skills/` y preparar `scripts/podman-setup-ubuntu.sh`.
- **Story Points comprometidos:** `34 SP` (`US-00b`, `US-15b`, `US-UX`, `US-TEAM`, `US-DEV`)
- **Estado del Sprint:** `IN_PROGRESS`

---

## Historias Comprometidas en Sprint 3

| Historia | SP | Estado | Criterio clave de aceptación |
| :--- | :---: | :---: | :--- |
| `US-00b` | 13 | `IN_SPRINT` | 1 botón colapsar menú + 1 botón Chat PO/SM; foco intacto al escribir nombres de columnas (`tempUid`); Kanban ancho completo (`max-w-none`) con scroll en viewport; agrupación canónica `Backlog → To Do → In Progress → Blocked → Done` y orden solo intra-grupo; paleta Claro/Oscuro amigable. |
| `US-15b` | 8 | `IN_SPRINT` | Rejilla semanal de 7 columnas (`L`–`D`), selección multi-día + arrastre directo, alta en lote (`POST /api/schedule/batch`) y recorte parcial de franjas en días seleccionados sin afectar al resto (`POST /api/schedule/cut`). |
| `US-UX` | 8 | `IN_SPRINT` | Primitivas `RollingNumber`, `BrutalTooltip` (`0ms` siguiente), `BlurIconSwap`, `BrutalSkeleton`, `ToastProvider` apilado, `scale(0.97)`, `Breadcrumbs`, sticky mobile CTA y `outputFileTracingExcludes` en `next.config.ts`. |
| `US-TEAM` | 3 | `IN_SPRINT` | Foto generada de los 5 agentes en `/about` (`public/images/scrum-linx-team.png` con `alt`), `not-found.tsx` (404), `robots.ts`, *Response Time Promise* y títulos/descripciones únicos por ruta. |
| `US-DEV` | 2 | `IN_SPRINT` | 4 skills globales creadas en `~/.gemini/config/skills/` y `scripts/podman-setup-ubuntu.sh` listo para Ubuntu 26.04. |

---

## Tablero de Tasks del Sprint 3

| Task | Historia | Owner | Estado | Descripción |
| :--- | :---: | :---: | :---: | :--- |
| `T3.0` | `US-TEAM`,`US-DEV` | `product-owner` | `IN_PROGRESS` | Instalar 4 skills globales en `~/.gemini/config/skills/` y generar foto del equipo agéntico (`image-generator`) -> `public/images/scrum-linx-team.png`. |
| `T3.1` | `US-00b` | `dev-core` | `TODO` | Agrupación canónica obligatoria (`backlog → todo → in_progress → blocked → done`) y orden intra-grupo en `saveKanbanColumns` y `getKanbanColumnTree`. |
| `T3.2` | `US-15b` | `dev-core` | `TODO` | `batchCreateScheduleBlocks` y `cutScheduleRange` en `repositories.ts` + rutas `POST /api/schedule/batch` y `POST /api/schedule/cut`. |
| `T3.3` | `US-UX` | `dev-core` | `TODO` | Añadir `outputFileTracingExcludes: { '*': ['./data/**'] }` en `next.config.ts`. |
| `T3.4` | `US-DEV` | `dev-core` | `TODO` | Crear `scripts/podman-setup-ubuntu.sh` ejecutable (`apt-get install podman podman-compose`, rootless socket check, `bash -n` OK). |
| `T3.5` | `US-00b`,`US-UX` | `dev-ui` | `TODO` | Nueva paleta ergonómica Claro/Oscuro y tokens/animaciones en `globals.css` + `RollingNumber.tsx`, `BrutalTooltip.tsx`, `BlurIconSwap.tsx`, `BrutalSkeleton.tsx`. |
| `T3.6` | `US-00b`,`US-UX` | `dev-ui` | `TODO` | `AppShell.tsx` (eliminar botones duplicados, modo full-width en `/kanban` y `/schedule`, Sticky Mobile CTA), `Breadcrumbs.tsx`, `ToastProvider.tsx` apilado y `layout.tsx`. |
| `T3.7` | `US-00b`,`US-UX` | `dev-ui` | `TODO` | Reparar foco en `KanbanColumnCustomizer.tsx` (`tempUid` inmutable + agrupación canónica), ancho completo/scroll viewport y highlight/drag elevation en `KanbanBoardClient.tsx`. |
| `T3.8` | `US-15b` | `dev-ui` | `TODO` | Reescribir `/schedule` como Calendario Semanal Interactivo de 7 columnas con selección multi-día, arrastre directo, añadir en lote y recorte parcial por día. |
| `T3.9` | `US-UX` | `dev-ui` | `TODO` | Aplicar `RollingNumber`, `BrutalSkeleton`, `BlurIconSwap`, feedback in-place y validación inline en `DashboardClient.tsx`, `/daily`, `/settings` y `GrillWorkspace.tsx`. |
| `T3.10` | `US-TEAM` | `dev-ui` | `TODO` | Crear `/about` (Team Photo + fichas 5 agentes + Response Time Promise), `not-found.tsx` (404), `robots.ts` y metadata única (`title` + `description`) por ruta. |
| `T3.11` | Todas | `qa-verifier` | `TODO` | Ampliar tests Vitest (orden canónico columnas, batch + split/cut de horarios por día, `alt` en imágenes + existencia team photo), `typecheck`, `lint`, `build` y smoke test en vivo. |
| `T3.12` | Todas | `scrum-master` | `TODO` | Auditoría final de roles, DoD, higiene de `./data/` y Retrospectiva Interna del Sprint 3. |

---

## Definition of Done (DoD)
1. `pnpm typecheck` (`tsc --noEmit`) sin errores.
2. `pnpm lint` (`eslint .`) sin errores ni advertencias.
3. `pnpm test` (`vitest run`) 100% en verde.
4. `pnpm build` (`output: 'standalone'`) limpio con `.next/standalone/server.js` generado y sin `./data/` trazado dentro de `.next/standalone/data/`.
5. Smoke test HTTP en vivo (`:3100`, DB temporal `/tmp/scrum-linx-s3-smoke.db`) cubriendo 404 custom, `/about`, `/robots.txt`, `/api/schedule/batch`, `/api/schedule/cut` y `/api/kanban/columns`.
6. Foto del equipo presente en `public/images/scrum-linx-team.png` con atributo `alt` accesible.
7. 4 skills globales creadas en `~/.gemini/config/skills/` y `scripts/podman-setup-ubuntu.sh` validado con `bash -n`.
8. `agile/SPRINT_03.md`, `agile/AGENT_CHAT.md` y `agile/DEV_LOG.md` actualizados y auditados por `@scrum-master`.


## Reanudación y coordinación — 2026-11-29 19:22 CET

- **Reinicio:** el Scrum Master retoma la coordinación a partir de este plan y los registros existentes; no se declara trabajo de desarrollo realizado en esta reanudación.
- **Checkpoint de producto documental:** primero `US-00b` (P0: botones, foco, ancho/scroll, agrupación canónica y paleta); después `US-15b` (calendario semanal de siete columnas, selección y recorte por día) y `US-UX` (primitivas, accesibilidad y feedback). Siguen pendientes los esenciales de `US-TEAM`, las skills y el setup de `US-DEV`, además de la verificación integral. Este contraste refleja el alcance registrado, no una aprobación nueva del Product Owner; su validación de cada fase queda pendiente.
- **Secuencia asignada:** `dev-core` (`T3.1` primero; después `T3.2`–`T3.4`) → checkpoint PO de core → `dev-ui` (`T3.5`–`T3.7` para P0 antes de `T3.8`–`T3.10`) → checkpoint PO de UI → `qa-verifier` (`T3.11`) → checkpoint PO de QA → `scrum-master` (auditoría `T3.12`). `T3.0` permanece bajo `product-owner`; coordinarlo sin solapar escrituras en `agile/`.
- **Estado y pruebas:** se conservan los estados del tablero, incluido `T3.0` como `IN_PROGRESS` según el plan, sin cerrar tareas por existencia de archivos. No se han ejecutado pruebas en esta reanudación; los resultados históricos de Sprint 2 no acreditan el DoD de Sprint 3.
