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
| `T3.0` | `US-TEAM`,`US-DEV` | `product-owner` | `PARTIAL` | Las 4 skills y la imagen están presentes; no consta evidencia de generación de la imagen. |
| `T3.1` | `US-00b` | `dev-core` | `DONE` | Orden canónico e intra-grupo implementado; pruebas y orden en API registrados por QA. |
| `T3.2` | `US-15b` | `dev-core` | `DONE` | Alta y recorte implementados; QA registró pruebas de repositorio y smoke HTTP con aislamiento y protección. |
| `T3.3` | `US-UX` | `dev-core` | `DONE` | Exclusión `**/data/**` en `next.config.ts`; build autónomo probado sin empaquetar bases de datos. |
| `T3.4` | `US-DEV` | `dev-core` | `PARTIAL` | Script ejecutable y sintaxis `bash -n` comprobadas; instalación y socket rootless no probados en Ubuntu. |
| `T3.5` | `US-00b`,`US-UX` | `dev-ui` | `PARTIAL` | Paleta y primitivas presentes; apariencia y movimiento no comprobados visualmente. |
| `T3.6` | `US-00b`,`US-UX` | `dev-ui` | `PARTIAL` | Shell, breadcrumbs y notificaciones implementados; controles y CTA móviles sin comprobación interactiva. |
| `T3.7` | `US-00b`,`US-UX` | `dev-ui` | `PARTIAL` | Identificadores estables y agrupación cubiertos estáticamente; foco, scroll y arrastre sin prueba interactiva. |
| `T3.8` | `US-15b` | `dev-ui` | `PARTIAL` | Rejilla y modos táctiles implementados; geometría y API probadas, gestos sin prueba interactiva. |
| `T3.9` | `US-UX` | `dev-ui` | `PARTIAL` | Primitivas integradas; feedback, validación y animaciones sin revisión interactiva completa. |
| `T3.10` | `US-TEAM` | `dev-ui` | `PARTIAL` | `/about`, imagen con `alt`, 404, robots y metadata probados por HTTP; falta acreditar origen de la imagen y revisión visual. |
| `T3.11` | Todas | `qa-verifier` | `PARTIAL` | QA registró 58 pruebas, checks, build y smoke aislado; falta prueba interactiva y repetir el smoke final con el puerto y ruta exactos de la DoD. |
| `T3.12` | Todas | `scrum-master` | `PARTIAL` | Auditoría documental coordinada registrada; revisión independiente del Scrum Master interrumpida y comprobaciones pendientes. |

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


## Seguimiento del Sprint 3 — 2026-11-30 05:16 CET

**Estado:** `IN_PROGRESS`; pendiente la Sprint Review del cliente. Los estados `PARTIAL` no cuentan como historias aceptadas.

### Contraste de la Definition of Done

1. **Typecheck:** aprobado según el informe final de QA del 29/11.
2. **Lint:** aprobado sin advertencias según el informe final de QA del 29/11.
3. **Tests:** 58 pruebas aprobadas en 8 archivos según el informe final de QA del 29/11.
4. **Build:** QA informó build standalone y arranque autónomo sin base de datos empaquetada; en esta auditoría documental se comprobó que existe `server.js` y no existe `.next/standalone/data`.
5. **Smoke HTTP:** QA informó cobertura de rutas y API con DB temporal en el puerto `42131`. No acredita el requisito literal de puerto `3100` y ruta `/tmp/scrum-linx-s3-smoke.db` después de la última edición.
6. **Foto y `alt`:** QA informó imagen y `alt` en la respuesta HTTP; el origen de generación de la imagen no quedó acreditado.
7. **Skills y script:** las cuatro skills están presentes; `bash -n` y permiso ejecutable del script comprobados. No se ejecutó la instalación ni el socket de Podman.
8. **Documentación y auditoría:** registros actualizados; la auditoría independiente del Scrum Master se interrumpió antes de completarse. Esta revisión documental la realizó el coordinador y no sustituye esa auditoría.

### Revisión y retrospectiva pendientes

- Validar en navegador o dispositivo móvil el menú y chat únicos, contraste y aspecto, foco del editor Kanban, scroll y selección táctil del calendario. Los tests estáticos y HTTP no prueban estos gestos.
- Verificar Podman rootless en un entorno apropiado y acreditar el origen de la imagen.
- La primera exclusión de datos afectó accidentalmente a módulos `metadata` de Next; mantener la prueba de arranque autónomo junto a la comprobación de que no se empaqueta la base de datos.
- Los registros deben distinguir verificaciones ejecutadas de las pruebas pendientes y anotar el puerto y la base usados. La auditoría independiente se interrumpió; retomarla sin atribuir resultados no observados.
- La limpieza de una carpeta temporal fue rechazada por el gate; no se volvió a intentar. El cliente indicó no ejecutar comandos de borrado o irreversibles.
