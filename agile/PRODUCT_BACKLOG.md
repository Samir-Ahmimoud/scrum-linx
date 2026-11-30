# Product Backlog Maestro — `scrum-linx`

## 1. Visión del Producto
Aplicación web personal **local-first** con estética **Neo-Brutalista ergonómica** (paleta Claro cálida y Oscuro pizarra sin contrastes agresivos, bordes estructurales, sombras duras y micro-interacciones físicas), portable entre dispositivos mediante **Podman**, donde un **Agente Product Owner (PO)** y un **Agente Scrum Master (SM)** impulsados por **Ollama / LM Studio** + **Modelos de Decisión Rápida locales (`<5ms`)** organizan todos los proyectos simultáneos del usuario alrededor de su vida real.

- **Rol del usuario en la app:** Ejecutor único de las tareas en sus distintos contextos (*Empresa*, *Personal*, *Fin de semana*, *Flexible*).
- **Agentes dentro del producto:** Únicamente **PO** y **SM** (incluyendo un **Chatbot Global omnipresente** colapsable).
- **Persistencia:** SQLite local (`node:sqlite`, cero dependencias nativas C++).
- **Integraciones:** Arquitectura MCP modular (`@modelcontextprotocol/sdk`) lista desde Sprint 1.

---

## 2. Épicas del Producto

| ID | Épica | Valor que entrega |
| :---: | :--- | :--- |
| **E0** | **Feedback & Mejora Continua** | Slot prioritario (`P0`) al inicio de cada sprint para corregir lo que al usuario no le guste de la Sprint Review anterior. |
| **E1** | **Núcleo Neo-Brutalista, IA Local Dual-Tier y Portabilidad Podman** | Identidad visual ergonómica, menú único colapsable, Toasts/Restore, persistencia SQLite, IA local y empaquetado portable con Podman. |
| **E2** | **Ingesta de Ideas y Agente PO (Grill-Me)** | Pasar de una idea o documento (`.md`, `.txt`, `.pdf`) a un Backlog estructurado tras una entrevista adaptativa (*Rápido* o *Exhaustivo*), con borrado y restauración. |
| **E3** | **Kanban Visual Full-Width, Sub-Columnas Agrupadas y Control WIP Estricto** | Gestión táctil drag-and-drop con columnas customizables multi-nivel agrupadas por categoría canónica y bloqueo estricto de límite WIP. |
| **E4** | **Perfil Global de Vida, Calendario Interactivo 7 Días, Planificador SM y Fast Decision ML** | Proteger sueño, comidas y ocio; seleccionar múltiples días o recortar franjas en rejilla semanal (horas) y combinar clasificadores `<5ms` con LLM grande. |
| **E5** | **Dailies, Chatbot Global, Ceremonias y Cierre de Sprint** | Check-ins con timebox, acciones aprobables sobre el Kanban, Chatbot omnipresente, Sprint Planning, Resumen automático de Dailies y Retrospectiva. |
| **E6** | **Ecosistema MCP (Azure, Outlook, Gmail)** | Conectar el flujo real de correos, calendarios y Azure DevOps mediante protocolo MCP estándar. |
| **E7** | **Public Landing, SEO y Lanzamiento Público** | Landing pública completa, Case Studies, FAQs, Privacy Policy, Thank You, Google Analytics opt-in, OpenGraph, Local Schema y Maps. |

---

## 3. Catálogo de Historias de Usuario y Roadmap

### Sprint 1 — MVP Vertical, Portabilidad Podman y Base Dual-Tier (23 SP)
| ID | Épica | Prioridad | SP | Estado | Historia de Usuario |
| :---: | :---: | :---: | :---: | :---: | :--- |
| `US-01` | E1 | Must | 3 | `DONE` | App web neo-brutalista (`scrum-linx`) con tema Claro/Oscuro y SQLite local persistente (`node:sqlite`). |
| `US-01b` | E1 | Must | 2 | `PARTIAL` | Empaquetado portable Podman rootless (`Containerfile`, `compose.yaml`, `.containerignore`, `scripts/podman-portable.sh`); pendiente ejecución en host con `podman`. |
| `US-02` | E1 | Must | 3 | `DONE` | Configuración proveedor local (Ollama / LM Studio) con Modelo Grande + Modelo Rápido opcional. |
| `US-03` | E2 | Must | 3 | `DONE` | Creación de proyecto desde texto o documentos (`.md`, `.txt`, `.pdf`), contexto horario, prioridad y WIP. |
| `US-04` | E2 | Must | 5 | `DONE` | Agente PO Grill-Me interactivo (*Rápido*/*Exhaustivo*) + generador de Backlog editable antes de volcar al Kanban. |
| `US-05` | E3 | Must | 5 | `DONE` | Tablero Kanban Neo-Brutalista inicial con filtros, edición de tareas y alerta WIP. |
| `US-06` | E6 | Should | 2 | `DONE` | Arquitectura MCP modular (`@modelcontextprotocol/sdk`) con conector `mock-local` e importación al Kanban. |

### Sprint 2 — Fixes P0 Sprint 1 + Kanban Multi-Nivel + WIP Estricto + Horarios + Fast ML `<5ms` + Chatbot Global + Dailies (39 SP)
| ID | Épica | Prioridad | SP | Estado | Historia de Usuario |
| :---: | :---: | :---: | :---: | :---: | :--- |
| `US-00` | E0 | P0 | 13 | `DONE` | Fixes P0 de Sprint 1 Review: `neubrutalism.com`, rail iconos, Toasts + Restore, toggle chips Grill-Me, borrar/restaurar Épicas/US/Tasks, DnD Kanban + columnas multi-nivel, WIP estricto `409`, horas, `userns_mode: keep-id`. |
| `US-07` | E4 | Must | 5 | `DONE` | Perfil Global de Vida y Horarios (`/schedule`): bloques protegidos + franjas por contexto. |
| `US-08` | E4 | Must | 3 | `DONE` | Resumen de capacidad semanal en horas netas disponibles vs horas pendientes de proyectos. |
| `US-09` | E4 | Must | 3 | `DONE` | Agente SM en `/daily` respetando bloques vitales, horas y límite WIP estricto. |
| `US-09b` | E4 | Must | 5 | `DONE` | 3 clasificadores locales entrenables (`<5ms`): `chat_intent`, `task_priority`, `task_effort_band` + Laboratorio en `/settings`. |
| `US-CH` | E5 | Must | 5 | `DONE` | Chatbot Global colapsable en panel derecho con enrutado Dual-Tier (`Fast ML` + `Large LLM`). |
| `US-10` | E5 | Must | 3 | `DONE` | Daily Standup interactiva (`/daily`) con cronómetro timebox 15:00. |
| `US-11` | E5 | Must | 2 | `DONE` | Acciones propuestas aprobables («Aprobar y aplicar» / «Descartar») validando WIP estricto. |

### Sprint 3 — Fixes P0 Sprint 2 + Paleta Ergonómica + Calendario 7 Columnas Multi-Día + UX/Animación + Equipo + Skills + Podman Setup (34 SP)
| ID | Épica | Prioridad | SP | Estado | Historia de Usuario |
| :---: | :---: | :---: | :---: | :---: | :--- |
| `US-00b` | E0 | P0 | 13 | `IN_SPRINT` | **Fixes P0 de Sprint 2 Review:** (1) Eliminar botones duplicados del menú y chat (1 único botón colapsar sidebar + 1 botón Chat); (2) Reparar pérdida de foco letra a letra en `KanbanColumnCustomizer` (`tempUid` estable); (3) **Kanban a pantalla completa (`max-w-none`)** con scroll horizontal visible en el viewport; (4) **Agrupación canónica automática** (`Backlog → To Do → In Progress → Blocked → Done`) manteniendo orden solo intra-grupo; (5) Paleta Claro/Oscuro ergonómica y amigable (sin blanco/negro agresivo). |
| `US-15b` | E4 | Must | 8 | `IN_SPRINT` | **Calendario Semanal Interactivo de 7 Columnas (`L`–`D`):** selección multi-día + arrastrar en rejilla para añadir bloques (`POST /api/schedule/batch`) o **recortar/quitar solo una franja de un día concreto** dividiendo el bloque sin tocar los demás (`POST /api/schedule/cut`). |
| `US-UX` | E1 | Must | 8 | `IN_SPRINT` | **Animación Práctica & Principios UX:** `scale(0.97)` al pulsar, `BrutalTooltip` sin animación en el siguiente tooltip, `RollingNumber` (odómetro), `BlurIconSwap`, `BrutalSkeleton`, `ToastProvider` apilado (*toast stacking*), *change blindness highlight*, `44px` tap targets, `hover` solo en puntero fino, `Breadcrumbs`, Sticky mobile CTA y `outputFileTracingExcludes` para `data/**`. |
| `US-TEAM` | E7 | Should | 3 | `IN_SPRINT` | **Identidad & Pre-Lanzamiento esencial:** Custom `404` (`not-found.tsx`), `robots.ts`, `metadata` única (`title` + `description`) por ruta, *Response Time Promise*, y página **`/about`** con la **Foto del Equipo Agéntico** generada por IA (`public/images/scrum-linx-team.png`, `alt` accesible). |
| `US-DEV` | E1 | Should | 2 | `IN_SPRINT` | **Skills Globales + Podman Ubuntu Setup:** instalar 4 skills reutilizables en `~/.gemini/config/skills/` y crear `scripts/podman-setup-ubuntu.sh` para instalar/configurar Podman en Ubuntu 26.04. |

### Sprint 4 — Ceremonias de Sprint, Resumen de Dailies y Retroalimentación Automática (18 SP + P0)
| ID | Épica | Prioridad | SP | Estado | Historia de Usuario |
| :---: | :---: | :---: | :---: | :---: | :--- |
| `US-00c` | E0 | P0 | TBD | `IN_SPRINT` | **Fixes P0 de Sprint 3 Review:** edición de bloques de calendario existentes (día, franja y horas) sin alterar el resto, y ciclo de vida de proyecto (**editar, archivar, restaurar y eliminar**) con confirmación explícita de pérdida de datos; herramientas y DB de pruebas aisladas. |
| `US-12` | E5 | Must | 5 | `IN_SPRINT` | **Sprint Planning & Ciclo de Vida de Sprint** (crear sprint con Sprint Goal, comprometer SP/horas según capacidad real, activar/cerrar sprint con rollover); hipótesis inicial: sprint global que agrupa varios proyectos. |
| `US-13` | E5 | Must | 5 | `IN_SPRINT` | **Resumen Automático de Dailies & Sprint Review** generado por el SM al cerrar cada sprint (logros, bloqueos, decisiones y evolución diaria). |
| `US-14` | E5 | Must | 5 | `IN_SPRINT` | **Retrospectiva & Motor de Optimización**: detectar cuellos de botella, proponer mejoras en 1 clic y reentrenar automáticamente los clasificadores rápidos con el histórico real. |
| `US-15` | E5 | Should | 3 | `IN_SPRINT` | **Dashboard Neo-Brutalista de Métricas**: velocidad (SP/sprint), burndown, cumplimiento de timebox y equilibrio vida/trabajo. |

### Sprint 5 — Ecosistema MCP Real y Pulido E2E (18 SP + P0)
| ID | Épica | Prioridad | SP | Estado | Historia de Usuario |
| :---: | :---: | :---: | :---: | :---: | :--- |
| `US-00d` | E0 | P0 | TBD | `BACKLOG` | Absorber el feedback de la Sprint 4 Review. |
| `US-16` | E6 | Must | 5 | `BACKLOG` | Cliente **MCP real (STDIO / HTTP-SSE)** con gestor de servidores, descubrimiento de herramientas y consola de prueba. |
| `US-17` | E6 | Must | 5 | `BACKLOG` | Conector MCP para **Azure DevOps** (importar/sincronizar Work Items, Boards y Sprints). |
| `US-18` | E6 | Must | 5 | `BACKLOG` | Conectores MCP para **Outlook / M365 y/o Gmail + Calendario** (extraer tareas de correos, leer huecos ocupados para el Calendario y enviar resúmenes de Sprint). |
| `US-19` | E1 | Should | 3 | `BACKLOG` | Exportación/backup completo (Markdown/JSON) y suite E2E con Playwright. |

### Sprint 6 — Public Landing & Lanzamiento Público Completo (18 SP + P0)
| ID | Épica | Prioridad | SP | Estado | Historia de Usuario |
| :---: | :---: | :---: | :---: | :---: | :--- |
| `US-20` | E7 | Should | 8 | `BACKLOG` | **Landing Page Pública completa**: Hero CTA above the fold, Case Studies (`/case-studies`), FAQs (`/faq`), Real Reviews y Thank You page (`/thank-you`). |
| `US-21` | E7 | Should | 5 | `BACKLOG` | **SEO, Social & Legal**: OpenGraph / Social Share image, Local Schema JSON-LD, Maps + Directions y Privacy Policy (`/privacy`). |
| `US-22` | E7 | Could | 5 | `BACKLOG` | **Analítica Opt-In**: integración de Google Analytics (`NEXT_PUBLIC_GA_MEASUREMENT_ID`) con consentimiento explícito desde `/privacy`. |

### Sprint posterior dedicado — Proveedor Privado, Harness y Gobernanza de Agentes (sin fecha ni SP estimados)
| ID | Épica | Prioridad | SP | Estado | Historia de Usuario |
| :---: | :---: | :---: | :---: | :---: | :--- |
| `US-23` | E1 | Could | TBD | `BACKLOG` | **Solicitud reservada, no implementada:** proveedor privado + harness, token y URL, rate limits TPM/RPM, caché, agente económico, tools, evals, guardrails, trazabilidad y documentación. Se planificará en un sprint posterior dedicado, sin fecha ni SP estimados; el roadmap anterior no se modifica. |
