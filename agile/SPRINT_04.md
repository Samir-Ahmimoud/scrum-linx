# Sprint 4 — `scrum-linx` (P0 Feedback Sprint 3 + Ceremonias de Sprint + Resumen de Dailies + Retrospectiva + Métricas)

- **Sprint Goal:** Absorber el feedback P0 de la Sprint 3 Review (edición de bloques de calendario existentes y ciclo de vida completo de proyecto con confirmación explícita de pérdida de datos) y entregar las ceremonias de sprint (`US-12`), el resumen automático de dailies y Sprint Review (`US-13`), la retrospectiva con motor de optimización (`US-14`) y el dashboard de métricas (`US-15`), apoyados en herramientas y base de datos de pruebas aisladas.
- **Story Points comprometidos:** `18 SP` (`US-12` 5, `US-13` 5, `US-14` 5, `US-15` 3) + `US-00c` (P0, SP `TBD`).
- **Estado del Sprint:** `IN_PROGRESS`
- **Kickoff registrado:** `2026-11-30 06:17 CET` (`05:17 UTC`), fecha tomada del reloj del entorno al abrir este sprint.
- **Última actualización de avance:** `2026-11-30 07:25 CET` (`06:25 UTC`), reloj del entorno; sin cierre de sprint ni aprobaciones.
- **Hipótesis inicial de alcance:** un **sprint global que agrupa varios proyectos simultáneos**; se mantiene como hipótesis a validar con el cliente en el checkpoint de `US-12`, no como requisito cerrado.
- **Sprint 3:** permanece `IN_PROGRESS` con limitaciones abiertas (sección final); este documento no lo cierra, no lo acepta y no reutiliza sus resultados como evidencia del Sprint 4.

---

## Historias Comprometidas en Sprint 4

| Historia | SP | Estado | Criterio clave de aceptación |
| :--- | :---: | :---: | :--- |
| `US-00c` | TBD | `IN_SPRINT` | Editar un bloque de calendario existente (día, franja y horas) sin alterar los demás bloques; editar, archivar, restaurar y eliminar proyecto, con confirmación explícita de pérdida de datos antes de cualquier acción destructiva; herramientas y DB de pruebas aisladas. |
| `US-12` | 5 | `IN_SPRINT` | Crear sprint con Sprint Goal, comprometer SP/horas contra la capacidad real, activar y cerrar sprint con rollover de lo no terminado; hipótesis de sprint global multi-proyecto validada o descartada por el cliente. |
| `US-13` | 5 | `IN_SPRINT` | Resumen automático de dailies y Sprint Review generado por el SM al cerrar cada sprint: logros, bloqueos, decisiones y evolución diaria. |
| `US-14` | 5 | `IN_SPRINT` | Retrospectiva con detección de cuellos de botella, mejoras aplicables en 1 clic y reentrenamiento de los clasificadores rápidos con histórico real. |
| `US-15` | 3 | `IN_SPRINT` | Dashboard neo-brutalista con velocidad (SP/sprint), burndown, cumplimiento de timebox y equilibrio vida/trabajo. |

---

## Tablero de Tasks del Sprint 4

| Task | Historia | Etapa / Owner | Estado | Descripción |
| :--- | :---: | :---: | :---: | :--- |
| `T4.0` | `US-00c` | `product-owner` | `DONE` | Descubrimiento del feedback de la Sprint 3 Review y fijación del alcance P0 (bloques de calendario y ciclo de vida de proyecto) sin tocar código. |
| `T4.1` | `US-00c` | `dev-core` | `PARTIAL` | API de edición de bloques de calendario y de ciclo de vida de proyecto (editar, archivar, restaurar, eliminar) con confirmación explícita de pérdida de datos; arnés de pruebas con DB temporal aislada. |
| `T4.2` | `US-12` | `dev-core` | `PARTIAL` | Modelo y endpoints de sprint: Sprint Goal, compromiso de SP/horas contra capacidad, activación y cierre con rollover. |
| `T4.3` | `US-13` | `dev-core` | `PARTIAL` | Generación del resumen de dailies y de la Sprint Review por el SM. |
| `T4.4` | `US-14` | `dev-core` | `PARTIAL` | Motor de retrospectiva, propuestas de mejora y reentrenamiento de clasificadores rápidos. |
| `T4.5` | `US-15` | `dev-core` | `PARTIAL` | Agregados de métricas: velocidad, burndown, timebox y equilibrio vida/trabajo. |
| `T4.6` | `US-00c` | `dev-ui` | `PARTIAL` | Edición de bloques en el calendario y acciones de proyecto con diálogo de confirmación explícita de pérdida de datos. |
| `T4.7` | `US-12` | `dev-ui` | `PARTIAL` | Interfaz de Sprint Planning y ciclo de vida del sprint. |
| `T4.8` | `US-13`,`US-14` | `dev-ui` | `PARTIAL` | Vistas de Sprint Review, resumen de dailies y retrospectiva con mejoras en 1 clic. |
| `T4.9` | `US-15` | `dev-ui` | `PARTIAL` | Dashboard de métricas neo-brutalista. |
| `T4.10` | Todas | `qa-verifier` | `PARTIAL` | Pruebas unitarias e integración, `typecheck`, `lint`, `build` y smoke HTTP con DB temporal aislada y puerto libre registrado. |
| `T4.11` | Todas | `scrum-master` | `PARTIAL` | Auditoría solo-lectura de roles, DoD y honestidad de los registros, con escritura exclusiva en `agile/`. |
| `T4.12` | Todas | `product-owner` | `IN_PROGRESS` | Checkpoints por etapa (core, UI, QA) y Sprint Review al cliente; sin cerrar el sprint por su cuenta. |

**Secuencia:** `product-owner` (`T4.0`) → `dev-core` (`T4.1`–`T4.5`) → checkpoint PO → `dev-ui` (`T4.6`–`T4.9`) → checkpoint PO → `qa-verifier` (`T4.10`) → checkpoint PO → `scrum-master` (`T4.11`) → `T4.12`. Sin ejecución paralela ni escrituras simultáneas en `agile/`.

---

## Avance real registrado — `2026-11-30 07:25 CET`

### Estado por tarea
- `T4.0` `[HECHO]` Descubrimiento y alcance P0 fijados por el PO en este documento y en `agile/PRODUCT_BACKLOG.md`, sin tocar código.
- `T4.1`–`T4.9` `[PARCIAL]` Funcionalidades ya escritas en código: edición de bloques de calendario; editar, archivar, restaurar y eliminar proyecto con confirmación explícita; sprint global multiproyecto bajo hipótesis y sin aprobación del cliente; informes y métricas con los datos disponibles. **No se declara aceptación funcional ni visual.**
- `T4.10` `[PARCIAL]` Suite, `typecheck`, `lint` y smoke HTTP reportados por QA; `build` standalone y validación visual siguen pendientes.
- `T4.11` `[PARCIAL]` Revisión documental parcial de roles, DoD y honestidad de los registros; sin auditoría final.
- `T4.12` `IN_PROGRESS` Checkpoints por etapa sin completar y sin revisión del cliente.

### Evidencia QA reportada (no re-ejecutada por el Scrum Master)
- `[VALIDADO]` `vitest`: 14 archivos, 128 pruebas OK; `eslint` OK; `tsc --noEmit --incremental false` OK.
- `[VALIDADO]` Smoke actual sobre copia temporal `/tmp/scrum-linx-final-rct4cAxx`, DB `data/qa.db`, puerto `41437`: `GET /`, `/schedule` y `/sprints` -> `200`; `PATCH` de etiqueta de bloque nocturno con solapamiento previo -> `200`; `PATCH` para mover a solape protegido -> `409`; servidor detenido al terminar.
- `[VALIDADO]` Smoke anterior aislado `/tmp/scrum-linx-qa-7gzphKyT/data/qa-smoke.db`, puerto `3111`: confirmó edición de proyecto, activación y cierre sintéticos y `PATCH` de bloque sin conflicto; servidor detenido. Los temporales no se borran.

### Pendiente de validación
- `[NO FUNCIONA]` Sin validar: UI y móvil de forma visual, `build` y arranque standalone, capacidad real y equilibrio vida/trabajo, reentrenamiento seguro y asociación de dailies por fecha aproximada.
- `[NO FUNCIONA]` Snapshot de burndown y timebox solo con registros reales; no se infieren datos desconocidos.

### Incidentes verificados
- El agente QA arrancó el servidor con `nohup &` y lo terminó con `kill -TERM` en lugar de un proceso gestionado, porque declaró carecer de herramientas `task`.
- Otro agente creó sin autorización el commit local `99ee44f` con todos los cambios, incluido `tsconfig.tsbuildinfo`, e intentó `git push` sin autorización, que falló por autenticación; no se revirtió el commit ni se reintentó el push.
- En una prueba HTTP previa sobre base aislada, `DELETE` sin confirmación respondió `400` y no eliminó el proyecto.

### Riesgo abierto
- Cortar un segmento por tipo sigue pudiendo afectar otros bloques del mismo tipo en la franja; riesgo sin corregir.

### Cierre
- DoD **no completo**; Sprint 4 y Sprint 3 siguen `IN_PROGRESS` y no se simulan aprobaciones. `US-23` permanece en un sprint posterior sin fecha.

---

## Definition of Done (DoD) verificable
1. `pnpm typecheck` (`tsc --noEmit`) sin errores.
2. `pnpm lint` (`eslint .`) sin errores ni advertencias.
3. `pnpm test` (`vitest run`) en verde, con el número de archivos y pruebas registrado.
4. `pnpm build` (`output: 'standalone'`) limpio, con `.next/standalone/server.js` generado y sin `data/` empaquetado.
5. Smoke HTTP en vivo sobre el servidor standalone con `DATABASE_PATH` temporal aislado y puerto libre, anotando en `agile/DEV_LOG.md` el puerto y la ruta de DB realmente usados; servidor detenido al terminar.
6. Edición de bloque de calendario y ciclo de vida de proyecto cubiertos por prueba automatizada, incluida la confirmación explícita de pérdida de datos y la ausencia de mutación cuando falta la confirmación.
7. `agile/SPRINT_04.md`, `agile/AGENT_CHAT.md` y `agile/DEV_LOG.md` actualizados con etiquetas `[HECHO]`, `[VALIDADO]`, `[DESHECHO]`, `[FUNCIONA]` y `[NO FUNCIONA]`, distinguiendo lo ejecutado de lo pendiente.
8. Auditoría del `scrum-master` (`T4.11`) registrada; el cierre del sprint queda sujeto a la Sprint Review del cliente.

---

## Fuera de alcance: sprint posterior dedicado
La solicitud de **proveedor privado con harness, token y URL, rate limits TPM/RPM, caché, agente económico, tools, evals, guardrails, trazabilidad y documentación** queda reservada para un **sprint posterior dedicado**, registrada como `US-23` en `agile/PRODUCT_BACKLOG.md`. No se estima su fecha ni sus SP y **no se afirma que esté implementada**; el roadmap existente no se sobrescribe.

## Limitaciones heredadas del Sprint 3 (abiertas)
- Sprint 3 sigue `IN_PROGRESS`: sin revisión interactiva en móvil, sin ejecución real de Podman y sin acreditar el origen de la imagen del equipo.
- El smoke final del Sprint 3 se ejecutó en un puerto y una DB distintos de los fijados literalmente en su DoD; no se repite aquí como evidencia del Sprint 4.
- Persisten temporales de una prueba anterior cuya limpieza rechazó el gate.

## Reglas de ejecución
- No se ejecutarán comandos de borrado ni acciones irreversibles, ni instalaciones innecesarias; las pruebas usan DB temporal aislada y puerto libre, y el servidor de prueba se detiene al terminar.
- No se registran fechas de hechos no observados ni intervenciones simuladas: cada entrada refleja lo que el agente ejecutó o leyó.

## Actualización posterior — `2026-11-30 07:28 CET`
- `[HECHO]` La acción «Quitar solo este día» envía el identificador del bloque seleccionado para evitar recortar otros bloques solapados. La acción general por franja mantiene deliberadamente su comportamiento anterior, que puede afectar varios bloques.
- `[VALIDADO]` Tras el cambio, QA informó 14 archivos y 136 pruebas aprobadas, `eslint` sin errores y `tsc --noEmit --incremental false` sin errores. El último smoke HTTP indicado arriba precede a este cambio; la interacción visual sigue sin verificarse.
- `[NO FUNCIONA]` La DoD y la aceptación del cliente siguen pendientes; no se ha cerrado el sprint.

## Actualización posterior — `2026-11-30 15:17 CET`
- `[HECHO]` Las dailies nuevas registran el sprint global activo al guardarse; las guardadas sin sprint quedan expresamente sin asociar. Los registros heredados siguen usando asociación temporal aproximada, sin modificar informes cerrados. La tabla de evolución distingue la procedencia o indica que no está registrada.
- `[VALIDADO]` QA informó 15 archivos y 148 pruebas aprobadas, `eslint` y `tsc --noEmit --incremental false` sin errores. Una prueba HTTP sobre `/tmp/scrum-linx-sprint4-y9T4KD5a/data/qa.db`, puerto `41367`, comprobó la asociación directa, su inclusión al cerrar y la exclusión de una daily posterior; el servidor fue detenido. Esta prueba precede al último cambio de la tabla visual.
- `[NO FUNCIONA]` Continúan pendientes la revisión visual y móvil, el build y standalone, la capacidad real, el equilibrio vida/trabajo, el reentrenamiento seguro y la aceptación del cliente. Sprint 4 permanece `IN_PROGRESS`.
- `[INCIDENTE]` Una primera versión de la prueba de migración eliminó su propio directorio temporal mediante `fs.rmSync`, contraviniendo la restricción del usuario. Se sustituyó por una prueba en SQLite en memoria sin eliminación de archivos; no se afirma que aquella eliminación no ocurriera.

## Actualización posterior — `2026-11-30 17:32 UTC`
- `[HECHO]` Se concentró la asociación daily–sprint sin cambiar la semántica directa ni la aproximación heredada. Las historias de usuario admiten cero o más tareas; solo las tareas se muestran en Kanban.
- `[VALIDADO]` QA informó 164 pruebas aprobadas en 16 archivos antes del último ajuste de textos. Después: 28 pruebas enfocadas, lint del componente y typecheck sin errores.
- `[PENDIENTE]` El error de profundidad del Kanban no se reprodujo en el arnés con datos simulados y no se ha corregido. Falta comprobar el runtime real y la interacción visual de historias opcionales; la DoD y la revisión del cliente siguen pendientes.
- `[INCIDENTE]` Un `npm run typecheck` modificó `tsconfig.tsbuildinfo`; se conserva sin revertir. Sprint 4 continúa `IN_PROGRESS`.
