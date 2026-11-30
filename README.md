# scrum-linx

![Ilustración del equipo agéntico de scrum-linx](public/images/scrum-linx-team.png)

*Ilustración del proyecto; no es una captura de pantalla.*

## Propósito

`scrum-linx` es una aplicación web **local-first** para organizar varios proyectos personales y profesionales a la vez alrededor de la vida real de una única persona ejecutora. Combina un tablero Scrum (épicas, historias, tareas, sprints), un calendario semanal con bloques protegidos, dailies con timebox y dos agentes locales: un **Product Owner** que entrevista y genera el backlog, y un **Scrum Master** que planifica y resume.

La persistencia es **SQLite local** mediante el módulo integrado `node:sqlite` (sin dependencias nativas de C++), y la inferencia se delega en un proveedor **local** (Ollama o LM Studio). La interfaz sigue una estética neo-brutalista con temas claro y oscuro.

## Qué hace hoy (respaldado por código)

| Área | Ruta | Qué hay implementado |
| :--- | :--- | :--- |
| Dashboard | `/` | KPIs de proyectos activos, tareas, WIP global y Story Points; tarjetas de proyecto y estado de conectores MCP (`src/app/page.tsx`). |
| Proyectos | `/projects/new`, `/api/projects` | Alta desde texto o documentos `.md`, `.txt` y `.pdf` (extracción con `unpdf`), contexto horario, prioridad y límite WIP; papelera y restauración (`/api/projects/[id]/trash`). |
| Agente PO (Grill-Me) | `/projects/[id]/grill` | Entrevista adaptativa con endpoints `start`, `answer`, `generate` y `commit`; el backlog se edita antes de volcarse al Kanban. |
| Kanban | `/kanban` | Tablero con arrastre (`@dnd-kit/core` y `@dnd-kit/sortable`), columnas canónicas y sub-columnas personalizables (`/api/kanban/columns`), límite WIP estricto que responde `409`. |
| Horarios | `/schedule` | Bloques protegidos y franjas por contexto, alta por lotes (`/api/schedule/batch`) y recorte de una franja (`/api/schedule/cut`). |
| Daily | `/daily` | Check-in con cronómetro de timebox y acciones propuestas que se aprueban o descartan (`/api/dailies/[id]/apply`). |
| Sprints | `/sprints` | Creación, activación, cierre con rollover, informe y mejoras (`/api/sprints/[id]/{activate,close,report,improvements}`). |
| Ajustes | `/settings` | Configuración del proveedor de IA, modelos grande y rápido, límite WIP por defecto y laboratorio de clasificadores rápidos (`/api/ai/fast-model`). |
| Integraciones | `/integrations` | Arquitectura MCP (`@modelcontextprotocol/sdk`) con conector `mock-local` e importación selectiva al Kanban. |
| Chatbot global | `/api/chat` | Panel colapsable con enrutado entre modelo rápido y modelo grande. |
| Identidad | `/about`, `not-found.tsx`, `robots.ts` | Página de equipo, 404 personalizado y `robots.txt`. |

Los clasificadores rápidos (`chat_intent`, `task_priority`, `task_effort_band`) viven en `src/lib/ai/fast-classifier.ts` y se ejecutan en proceso, sin llamada de red.

## Páginas y rutas

La aplicación usa el App Router de Next.js. Hay **10 páginas** (`page.tsx`), un 404 personalizado y `robots.txt`; el resto de rutas son endpoints REST bajo `/api`.

| Página | Archivo | Contenido | Captura |
| :--- | :--- | :--- | :--- |
| `/` | `src/app/page.tsx` | Dashboard con KPIs de proyectos, tareas, WIP global y Story Points, tarjetas de proyecto y estado de conectores MCP. | [`dashboard.png`](public/images/screenshots/dashboard.png) |
| `/projects/new` | `src/app/projects/new/page.tsx` | Alta de proyecto desde texto o documento (`.md`, `.txt`, `.pdf`), contexto horario, prioridad y límite WIP. | [`projects-new.png`](public/images/screenshots/projects-new.png) |
| `/projects/[id]/grill` | `src/app/projects/[id]/grill/page.tsx` | Entrevista del agente PO (Grill-Me) y edición del backlog antes de volcarlo al Kanban. | [`grill.png`](public/images/screenshots/grill.png) |
| `/kanban` | `src/app/kanban/page.tsx` | Tablero con arrastre, columnas canónicas y sub-columnas personalizables, filtros por proyecto, épica y prioridad. Acepta `?projectId=` para fijar el proyecto. | [`kanban.png`](public/images/screenshots/kanban.png) |
| `/schedule` | `src/app/schedule/page.tsx` | Calendario semanal con bloques protegidos, franjas por contexto, alta por lotes y recorte de franjas. | [`schedule.png`](public/images/screenshots/schedule.png) |
| `/daily` | `src/app/daily/page.tsx` | Daily con cronómetro de timebox y acciones propuestas que se aprueban o descartan. | [`daily.png`](public/images/screenshots/daily.png) |
| `/sprints` | `src/app/sprints/page.tsx` | Creación, activación, cierre con rollover, informe y mejoras de sprint. | [`sprints.png`](public/images/screenshots/sprints.png) |
| `/settings` | `src/app/settings/page.tsx` | Proveedor de IA, modelos grande y rápido, límite WIP por defecto y laboratorio de clasificadores rápidos. | [`settings.png`](public/images/screenshots/settings.png) |
| `/integrations` | `src/app/integrations/page.tsx` | Conectores MCP, prueba de conexión e importación selectiva al Kanban. | [`integrations.png`](public/images/screenshots/integrations.png) |
| `/about` | `src/app/about/page.tsx` | Página del equipo agéntico. | [`about.png`](public/images/screenshots/about.png) |

Fuera de `page.tsx`:

| Ruta | Archivo | Contenido |
| :--- | :--- | :--- |
| cualquier ruta no declarada | `src/app/not-found.tsx` | 404 personalizado con la estética del proyecto. |
| `/robots.txt` | `src/app/robots.ts` | Reglas de rastreo generadas por Next.js. |

Los **36 endpoints** de `src/app/api/**/route.ts` se agrupan por área: `projects` (incluye `documents`, `grill/*` y `trash`), `tasks` (incluye `restore`), `stories`, `epics`, `kanban/columns`, `schedule` (incluye `batch` y `cut`), `dailies` (incluye `apply`), `sprints` (incluye `activate`, `close`, `report` e `improvements`), `mcp/connectors` (incluye `test` e `import`), `settings`, `chat` y `ai` (`models` y `fast-model`).

El panel de chat PO/SM es un componente (`src/components/GlobalChatbotDrawer.tsx`) montado en el armazón común, no una página propia; consume `/api/chat`.

## Capturas de la aplicación

Las diez capturas siguientes se tomaron de la aplicación en ejecución con `pnpm dev`, a 1600×1000, y viven en `public/images/screenshots/`. Muestran datos reales de la base local `data/scrum-linx.db`, no maquetas.

### Dashboard — `/`

![Dashboard con KPIs y tarjetas de proyecto](public/images/screenshots/dashboard.png)

### Nuevo Proyecto — `/projects/new`

![Formulario de alta de proyecto con ingesta de documentos](public/images/screenshots/projects-new.png)

### PO Grill-Me — `/projects/[id]/grill`

![Entrevista del agente Product Owner con backlog guardado y papelera](public/images/screenshots/grill.png)

### Kanban WIP — `/kanban`

![Tablero Kanban con columnas, límite WIP y filtros](public/images/screenshots/kanban.png)

### Horarios y Vida — `/schedule`

![Calendario semanal con bloques protegidos y capacidad neta](public/images/screenshots/schedule.png)

### Daily SM — `/daily`

![Daily con cronómetro de timebox y check-in guiado](public/images/screenshots/daily.png)

### Sprints — `/sprints`

![Planificación de sprint global con creación en borrador](public/images/screenshots/sprints.png)

### Configuración IA — `/settings`

![Configuración del proveedor local, modelos y límites WIP](public/images/screenshots/settings.png)

### Conectores MCP — `/integrations`

![Conectores MCP con tools descubiertas e ítems importables](public/images/screenshots/integrations.png)

### Equipo Agéntico — `/about`

![Página del equipo agéntico con la ilustración de los cinco roles](public/images/screenshots/about.png)

## Requisitos

- **Node.js ≥ 22.13 recomendado.** La aplicación utiliza `node:sqlite`, disponible sin una bandera experimental a partir de Node.js 22.13. El `Containerfile` construye sobre `node:22-slim`.
- **pnpm ≥ 9.** `pnpm-lock.yaml` declara `lockfileVersion: '9.0'`, así que hace falta un pnpm que entienda ese formato. No hay campo `packageManager` en `package.json`, por lo que la versión no queda fijada por el repositorio.
- **Un proveedor de IA local** (opcional para navegar, necesario para las funciones de agente): Ollama o LM Studio escuchando en la máquina.

## Instalación

```bash
pnpm install --frozen-lockfile
```

`--frozen-lockfile` es el modo que usa el `Containerfile` en su etapa `deps`, de modo que la instalación respeta exactamente `pnpm-lock.yaml`. `pnpm-workspace.yaml` solo declara `allowBuilds` (`canvas: false`, `esbuild: true`) y no define paquetes del workspace.

## Arranque

Para desarrollo:

```bash
pnpm dev
```

Para compilar y servir en producción:

```bash
pnpm build
pnpm start
```

`next.config.ts` fija `output: 'standalone'`, declara `node:sqlite` y `unpdf` como paquetes externos al servidor y excluye `**/data/**` del trazado de salida. El servidor de desarrollo escucha por defecto en el puerto 3000.

## Base de datos

- **Ubicación por defecto:** `data/scrum-linx.db`, relativa al directorio de trabajo del proceso (`resolveDatabasePath` en `src/lib/db/index.ts`).
- **Sobrescritura:** la variable de entorno `DATABASE_PATH`, o el argumento explícito de `resolveDatabasePath`. El valor `:memory:` abre una base efímera, que es lo que usan las pruebas.
- **Creación:** el directorio padre se crea si no existe y el esquema se aplica al abrir (`ensureSchema` en `src/lib/db/schema.ts`).
- **Modo:** `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000` y `PRAGMA foreign_keys = ON` en bases en disco.
- **Ignorada por git:** `data/`, `*.db`, `*.db-shm` y `*.db-wal` están en `.gitignore`; la base no se versiona.

## Configuración de IA

La configuración se guarda en la tabla `app_settings` y se expone en `/api/settings` (`GET` y `PUT`). Los campos aceptados por el esquema Zod de esa ruta son:

| Campo | Valores | Efecto |
| :--- | :--- | :--- |
| `provider` | `ollama` \| `lmstudio` | Proveedor local usado para las llamadas. |
| `baseUrl` | URL | Si está vacío se resuelve por proveedor (ver abajo). |
| `largeModel` | texto | Modelo para las tareas de razonamiento. |
| `fastModel` | texto | Modelo del nivel rápido. |
| `fastModelEnabled` | booleano | Habilita el uso de `fastModel`. |
| `defaultWipLimit` | entero 1–25 | Límite WIP por defecto de proyectos nuevos. |

Resolución de la URL base (`resolveBaseUrl` en `src/lib/ai/client.ts`):

- `ollama`: `baseUrl` configurado, si no `OLLAMA_BASE_URL`, si no `http://localhost:11434`.
- `lmstudio`: `baseUrl` configurado, si no `LMSTUDIO_BASE_URL`, si no `OLLAMA_BASE_URL`, si no `http://localhost:1234`.

Endpoints que consume el cliente:

- Ollama: `GET /api/tags` para listar modelos y `POST /api/chat` con `format: 'json'`.
- LM Studio: `GET /v1/models` y `POST /v1/chat/completions`.

Si el modelo configurado está vacío, el cliente consulta el proveedor y usa el primer modelo disponible. Los timeouts son de 45 s para el nivel rápido y 180 s para el grande, y hay un reintento de autocorrección cuando la respuesta no valida contra el esquema Zod.

### Variables de entorno realmente leídas

| Variable | Dónde se lee | Uso |
| :--- | :--- | :--- |
| `DATABASE_PATH` | `src/lib/db/index.ts` | Ruta del archivo SQLite. |
| `OLLAMA_BASE_URL` | `src/lib/db/schema.ts`, `src/lib/ai/client.ts` | URL base por defecto de Ollama y respaldo de LM Studio. |
| `LMSTUDIO_BASE_URL` | `src/lib/ai/client.ts` | URL base por defecto de LM Studio. |

El cliente de IA actual no ofrece configuración de claves de API ni de tokens para el proveedor.

## Scripts disponibles

Todos provienen de `package.json`:

| Comando | Ejecuta | Para qué |
| :--- | :--- | :--- |
| `pnpm dev` | `next dev` | Servidor de desarrollo. |
| `pnpm build` | `next build` | Compilación de producción con salida standalone. |
| `pnpm start` | `next start` | Sirve la compilación previa. |
| `pnpm typecheck` | `tsc --noEmit` | Comprobación de tipos. |
| `pnpm test` | `vitest run` | Suite de pruebas. |
| `pnpm lint` | `eslint .` | Análisis estático con `eslint.config.mjs`. |
| `pnpm podman:build` | `bash scripts/podman-portable.sh build` | Construye la imagen rootless. |
| `pnpm podman:up` | `bash scripts/podman-portable.sh up` | Levanta el compose en segundo plano. |
| `pnpm podman:down` | `bash scripts/podman-portable.sh down` | Detiene los contenedores del compose. |
| `pnpm podman:export` | `bash scripts/podman-portable.sh export` | Exporta la imagen a un `.tar`. |

`vitest.config.ts` usa entorno `node`, alias `@` hacia `./src` e incluye `tests/**/*.test.ts` y `src/**/*.test.ts`. `tsconfig.json` tiene `incremental: true`, así que `pnpm typecheck` escribe `tsconfig.tsbuildinfo` en la raíz; conviene tenerlo en cuenta antes de revisar el estado de git.

## Estructura del repositorio

```
src/app/            rutas y páginas de Next.js (App Router) y API REST
src/components/     componentes de interfaz
src/lib/ai/         cliente de proveedor local, agentes PO y SM, clasificadores
src/lib/db/         apertura de SQLite, esquema, repositorios y sprints
src/lib/mcp/        registro y adaptador MCP
src/types/          contratos TypeScript compartidos
tests/              suite Vitest
agile/              artefactos Scrum del proyecto
public/images/      ilustración del equipo
scripts/            utilidades de Podman
data/               base SQLite local (ignorada por git)
```

## Portabilidad con Podman

`compose.yaml` define dos servicios: `scrum-linx` (puerto 3000, volumen `./data:/app/data:Z`, `userns_mode: keep-id`, `DATABASE_PATH=/app/data/scrum-linx.db`) y `ollama`, este último bajo el perfil `bundled-ollama`. `Containerfile` construye en tres etapas sobre `node:22-slim`, instala con `pnpm install --frozen-lockfile`, compila y ejecuta `node server.js` como usuario sin privilegios. `scripts/podman-portable.sh` añade los comandos `build`, `up [--bundled-ollama]`, `down`, `export` e `import`.

La ejecución real de Podman en un host no está verificada en este repositorio: el backlog registra `US-01b` como `PARTIAL` precisamente por eso. Los comandos anteriores están tomados del script y del compose, no de una ejecución observada.

## Documentación agile

Los artefactos viven en `agile/`:

- `PRODUCT_BACKLOG.md`: visión, épicas E0–E7 y catálogo de historias por sprint.
- `SPRINT_01.md`, `SPRINT_02.md`, `SPRINT_03.md`, `SPRINT_04.md`: objetivo, historias comprometidas, tablero de tareas, avance y Definition of Done de cada sprint.
- `DEV_LOG.md`: bitácora técnica con etiquetas `[HECHO]`, `[VALIDADO]`, `[FUNCIONA]`, `[NO FUNCIONA]` y `[PENDIENTE]`.
- `AGENT_CHAT.md`: registro de coordinación entre los roles agénticos.

El estado declarado en esos documentos es la fuente de verdad sobre qué está terminado. En el momento de redactar este README, el Sprint 4 figura como `IN_PROGRESS` y su Definition of Done como no completa.

## Limitaciones conocidas (Sprint 4)

Lo que sigue está tomado de `agile/SPRINT_04.md` y `agile/DEV_LOG.md`; no son deducciones de este README.

- **Sprint abierto.** El Sprint 4 sigue `IN_PROGRESS` y su Definition of Done no está completa. No hay aceptación del cliente ni cierre simulado.
- **Sin revisión visual ni móvil.** La interfaz no se ha validado visualmente ni en móvil, y la interacción de historias sin tareas tampoco.
- **Build y standalone pendientes.** `pnpm build` y el arranque del servidor standalone figuran como pendientes de validación en el registro del sprint.
- **Capacidad real y equilibrio vida/trabajo sin validar.** Los agregados de métricas existen, pero no se acreditaron contra datos reales.
- **Reentrenamiento de clasificadores sin validar.** El reentrenamiento seguro con histórico real está pendiente.
- **Asociación de dailies heredadas aproximada.** Las dailies nuevas guardan el sprint activo al registrarse; las antiguas usan una asociación por fecha aproximada.
- **Error de profundidad del Kanban.** El fallo `Maximum update depth exceeded` no se reprodujo ni en un arnés con datos simulados ni en el runtime real de Next con más de 100 arrastres automatizados. Se aplicó una corrección preventiva en `src/components/KanbanBoardClient.tsx`: `handleDragOver` solo escribe estado cuando cambia la columna destino (guarda en `dragOverColumnRef`), deja de reasignar `position` durante el arrastre y `persistTaskMove` omite `loadBoard()` si hay otro arrastre en curso. Tras el cambio, 40 arrastres encadenados en el navegador no produjeron errores de consola ni de página. La causa raíz sigue sin confirmarse por reproducción.
- **Recorte por franja.** Cortar un segmento por tipo puede afectar a otros bloques del mismo tipo en esa franja; el riesgo sigue abierto. La acción «Quitar solo este día» sí envía el identificador del bloque seleccionado.
- **Hipótesis de sprint global multiproyecto.** Se mantiene como hipótesis a validar con el cliente, no como requisito cerrado.
- **`US-23` no implementada.** El proveedor privado con harness, tokens, rate limits, caché, evals y guardrails está reservado a un sprint posterior sin fecha ni Story Points.

No se incluyen datos sintéticos ni cifras de rendimiento inventadas. Las cifras de pruebas que aparecen en `agile/` son informes de QA con su fecha y su contexto, y este README no las reproduce como si fueran una ejecución propia.

