import type {
  FastModelKey,
  FastModelMetrics,
  FastPredictionResult,
} from '@/types/scrum';
import {
  getFastModelArtifact,
  insertFastModelSample,
  listFastModelArtifacts,
  listFastModelSamples,
  listTasks,
  upsertFastModelArtifact,
} from '@/lib/db/repositories';

interface TrainingSample {
  text: string;
  label: string;
}

interface SerializedNbWeights {
  modelKey: FastModelKey;
  classes: string[];
  classDocCounts: Record<string, number>;
  classTokenTotals: Record<string, number>;
  tokenCounts: Record<string, Record<string, number>>;
  vocabSize: number;
  totalDocs: number;
  alpha: number;
}

const MODEL_LABELS: Record<FastModelKey, string> = {
  chat_intent: 'Intención de Chatbot Global',
  task_priority: 'Clasificador de Prioridad de Tarea',
  task_effort_band: 'Estimador de Banda de Esfuerzo (Horas)',
};

const SEED_DATASETS: Record<FastModelKey, TrainingSample[]> = {
  chat_intent: [
    // active_tasks (18)
    { text: 'que tareas estoy haciendo ahora', label: 'active_tasks' },
    { text: 'cuales son mis tareas activas', label: 'active_tasks' },
    { text: 'tareas en progreso ahora mismo', label: 'active_tasks' },
    { text: 'que tengo en curso en el kanban', label: 'active_tasks' },
    { text: 'dime que hay en in progress', label: 'active_tasks' },
    { text: 'what am i currently working on', label: 'active_tasks' },
    { text: 'show active tasks in progress', label: 'active_tasks' },
    { text: 'en que subcolumna esta mi tarea activa', label: 'active_tasks' },
    { text: 'que estoy ejecutando hoy en desarrollo', label: 'active_tasks' },
    { text: 'listado de tareas en desarrollo o qa', label: 'active_tasks' },
    { text: 'cuales estan ahora en marcha', label: 'active_tasks' },
    { text: 'muestrame las tarjetas en curso', label: 'active_tasks' },
    { text: 'tareas activas del sprint actual', label: 'active_tasks' },
    { text: 'que estoy haciendo en este momento', label: 'active_tasks' },
    { text: 'tarjetas trabajando en in development y in qa', label: 'active_tasks' },
    { text: 'ver tareas actualmente en progreso', label: 'active_tasks' },
    { text: 'que tareas tengo abiertas en desarrollo', label: 'active_tasks' },
    { text: 'mostrar tareas en curso de in progress', label: 'active_tasks' },

    // todos (18)
    { text: 'que tareas tengo pendientes por hacer', label: 'todos' },
    { text: 'cuales son mis todos para hoy', label: 'todos' },
    { text: 'muestrame la columna por hacer y backlog', label: 'todos' },
    { text: 'que me queda pendiente de hacer', label: 'todos' },
    { text: 'lista de tareas todo sin empezar', label: 'todos' },
    { text: 'what are my pending todo tasks', label: 'todos' },
    { text: 'siguiente tarea por empezar en todo', label: 'todos' },
    { text: 'pendientes en backlog y por hacer', label: 'todos' },
    { text: 'dime los todos pendientes del proyecto', label: 'todos' },
    { text: 'que cosas tengo en la cola por hacer', label: 'todos' },
    { text: 'cuantas horas pendientes tengo por hacer', label: 'todos' },
    { text: 'proximas tareas listas para arrancar en todo', label: 'todos' },
    { text: 'ver tareas pendientes en todo', label: 'todos' },
    { text: 'lista de pendientes sin iniciar en backlog', label: 'todos' },
    { text: 'mostrar todos los pendientes de por hacer', label: 'todos' },
    { text: 'que tareas siguen en backlog y todo', label: 'todos' },
    { text: 'revisar cola de todos pendientes', label: 'todos' },
    { text: 'tareas por hacer todavia sin empezar', label: 'todos' },

    // schedule (18)
    { text: 'cual es mi horario disponible hoy', label: 'schedule' },
    { text: 'a que hora tengo bloque empresa y personal', label: 'schedule' },
    { text: 'cuantas horas libres y protegidas tengo esta semana', label: 'schedule' },
    { text: 'cuando es mi tiempo libre y sueno protegido', label: 'schedule' },
    { text: 'horario semanal y disponibilidad de horas', label: 'schedule' },
    { text: 'show my weekly schedule and protected blocks', label: 'schedule' },
    { text: 'cuando puedo trabajar en proyectos personales', label: 'schedule' },
    { text: 'me alcanzan las horas de la semana para las tareas', label: 'schedule' },
    { text: 'franjas horarias de comida y descanso', label: 'schedule' },
    { text: 'que bloques vitales tengo hoy en schedule', label: 'schedule' },
    { text: 'disponibilidad semanal en horas netas', label: 'schedule' },
    { text: 'horario de fin de semana disponible', label: 'schedule' },
    { text: 'cuanto tiempo de empresa tengo programado', label: 'schedule' },
    { text: 'revisar mi perfil de vida y horarios', label: 'schedule' },
    { text: 'bloques de sueno comida y tiempo libre hoy', label: 'schedule' },
    { text: 'horas disponibles en mi agenda semanal', label: 'schedule' },
    { text: 'ver mi horario protegido y franjas de trabajo', label: 'schedule' },
    { text: 'capacidad horaria semanal empresa personal', label: 'schedule' },

    // wip_status (18)
    { text: 'como va el limite wip ahora mismo', label: 'wip_status' },
    { text: 'puedo meter otra tarea en progreso', label: 'wip_status' },
    { text: 'esta lleno el wip del proyecto', label: 'wip_status' },
    { text: 'estado del wip y capacidad del tablero', label: 'wip_status' },
    { text: 'cuantas tareas caben en in progress segun wip', label: 'wip_status' },
    { text: 'check current wip limit status', label: 'wip_status' },
    { text: 'tengo hueco libre en el limite wip', label: 'wip_status' },
    { text: 'por que me bloquea el wip al mover tarjeta', label: 'wip_status' },
    { text: 'resumen de limite wip por columna', label: 'wip_status' },
    { text: 'cuanto wip tengo ocupado y disponible', label: 'wip_status' },
    { text: 'supero el wip si inicio una mas', label: 'wip_status' },
    { text: 'capacidad wip actual del kanban', label: 'wip_status' },
    { text: 'indicador wip global y por proyecto', label: 'wip_status' },
    { text: 'cuantos slots wip quedan libres', label: 'wip_status' },
    { text: 'limite wip alcanzado 409 en columna', label: 'wip_status' },
    { text: 'cuanto espacio queda en el limite wip', label: 'wip_status' },
    { text: 'verificar limite wip del tablero', label: 'wip_status' },
    { text: 'esta ocupado todo el wip en progreso', label: 'wip_status' },

    // blocked_tasks (18)
    { text: 'que tareas estan bloqueadas ahora', label: 'blocked_tasks' },
    { text: 'tengo algun bloqueo en el tablero', label: 'blocked_tasks' },
    { text: 'muestrame las tareas en estado blocked', label: 'blocked_tasks' },
    { text: 'cuales son los impedimentos o bloqueos activos', label: 'blocked_tasks' },
    { text: 'hay algo parado o bloqueado hoy', label: 'blocked_tasks' },
    { text: 'show all blocked tasks and impediments', label: 'blocked_tasks' },
    { text: 'dime que tarjetas estan atascadas', label: 'blocked_tasks' },
    { text: 'listar tareas bloqueadas del sprint', label: 'blocked_tasks' },
    { text: 'tengo bloqueos que resolver en la daily', label: 'blocked_tasks' },
    { text: 'que tareas necesitan desbloqueo urgente', label: 'blocked_tasks' },
    { text: 'tareas en columna bloqueado', label: 'blocked_tasks' },
    { text: 'impedimentos abiertos en el proyecto', label: 'blocked_tasks' },
    { text: 'revisar tareas paradas por bloqueo', label: 'blocked_tasks' },
    { text: 'cuales estan en blocked', label: 'blocked_tasks' },
    { text: 'ver impedimentos y tareas bloqueadas', label: 'blocked_tasks' },
    { text: 'tarjetas atascadas con bloqueo activo', label: 'blocked_tasks' },
    { text: 'que esta bloqueado en este sprint', label: 'blocked_tasks' },
    { text: 'lista de bloqueos e impedimentos', label: 'blocked_tasks' },

    // project_overview (18)
    { text: 'dame un resumen general de mis proyectos', label: 'project_overview' },
    { text: 'como van los proyectos activos y sus story points', label: 'project_overview' },
    { text: 'estado global del workspace scrum linx', label: 'project_overview' },
    { text: 'cuantos proyectos tengo y cual es su sprint goal', label: 'project_overview' },
    { text: 'resumen de avance de todos los proyectos', label: 'project_overview' },
    { text: 'give me an overview of active projects', label: 'project_overview' },
    { text: 'progreso de story points completados', label: 'project_overview' },
    { text: 'que proyectos hay cargados actualmente', label: 'project_overview' },
    { text: 'vista general del sprint y entregables', label: 'project_overview' },
    { text: 'estadisticas globales de story points y proyectos', label: 'project_overview' },
    { text: 'como va el proyecto principal', label: 'project_overview' },
    { text: 'resumen ejecutivo del tablero y proyectos', label: 'project_overview' },
    { text: 'cuantas epicas y tareas tiene el proyecto', label: 'project_overview' },
    { text: 'balance general del sprint actual', label: 'project_overview' },
    { text: 'porcentaje de avance de mis proyectos', label: 'project_overview' },
    { text: 'estado general del sprint goal y epicas', label: 'project_overview' },
    { text: 'metricas generales de los proyectos activos', label: 'project_overview' },
    { text: 'vision global de todos los proyectos', label: 'project_overview' },

    // general_llm (18)
    { text: 'ayudame a redactar un correo para el cliente sobre el retraso', label: 'general_llm' },
    { text: 'como puedo dividir esta historia compleja en tareas mas pequenas', label: 'general_llm' },
    { text: 'sugiereme una estrategia para priorizar deuda tecnica', label: 'general_llm' },
    { text: 'explicame ventajas de kanban vs scrum para un equipo solo', label: 'general_llm' },
    { text: 'propuesta de criterios de aceptacion para login con oauth', label: 'general_llm' },
    { text: 'how should i architect the caching layer for this api', label: 'general_llm' },
    { text: 'analiza los riesgos de lanzar sin pruebas e2e', label: 'general_llm' },
    { text: 'dame ideas para mejorar el flujo de onboarding', label: 'general_llm' },
    { text: 'ayudame a preparar la retrospectiva del viernes', label: 'general_llm' },
    { text: 'recomiendame un plan de accion para reducir el burnout', label: 'general_llm' },
    { text: 'escribe una checklist de seguridad para contenedores podman', label: 'general_llm' },
    { text: 'como negociar alcance con stakeholders sin ampliar fechas', label: 'general_llm' },
    { text: 'que riesgos ves en el backlog segun mi energia actual', label: 'general_llm' },
    { text: 'haz una critica constructiva de mi sprint goal', label: 'general_llm' },
    { text: 'redacta una guia de arquitectura modular para microservicios', label: 'general_llm' },
    { text: 'como mejorar la calidad de los criterios de aceptacion', label: 'general_llm' },
    { text: 'sugiere dinamicas de retrospectiva agil para equipos remotos', label: 'general_llm' },
    { text: 'estrategia tecnica para refactorizar codigo legado paso a paso', label: 'general_llm' },
  ],

  task_priority: [
    // critical (20)
    { text: 'caida de produccion servidor database error 500 clientes bloqueados', label: 'critical' },
    { text: 'vulnerabilidad critica seguridad fuga de credenciales produccion', label: 'critical' },
    { text: 'hotfix urgente fallo critico en pasarela de pagos checkout caido', label: 'critical' },
    { text: 'bloqueo total produccion despliegue bloqueado error grave hoy', label: 'critical' },
    { text: 'corrupcion critica de datos en produccion fallo grave base de datos', label: 'critical' },
    { text: 'critical production outage api down error 500 for all users', label: 'critical' },
    { text: 'fallo critico de autenticacion nadie puede iniciar sesion en produccion', label: 'critical' },
    { text: 'incidencia p0 urgente bloqueo total produccion vence hoy', label: 'critical' },
    { text: 'crash critico continuo al abrir la aplicacion en produccion', label: 'critical' },
    { text: 'hotfix urgente certificado caducado servicio caido en produccion', label: 'critical' },
    { text: 'emergencia critica produccion cliente sin acceso bloqueo total', label: 'critical' },
    { text: 'memory leak critico tumbando servidor en produccion cada hora', label: 'critical' },
    { text: 'fix inmediato urgente bug critico en facturacion produccion', label: 'critical' },
    { text: 'error fatal critico en base de datos produccion caida', label: 'critical' },
    { text: 'parche urgente de seguridad cve critico en produccion', label: 'critical' },
    { text: 'hotfix critico webhook fallando perdida urgente de pedidos', label: 'critical' },
    { text: 'incidencia critica p0 servidor caido y base de datos bloqueada', label: 'critical' },
    { text: 'fuga de memoria critica provocando caida total del servicio', label: 'critical' },
    { text: 'fallo grave de seguridad acceso no autorizado urgente', label: 'critical' },
    { text: 'emergencia produccion error 500 bloqueo total de usuarios', label: 'critical' },

    // high (20)
    { text: 'implementar endpoint rest principal para el flujo core del sprint', label: 'high' },
    { text: 'corregir bug importante drag and drop del kanban en el sprint', label: 'high' },
    { text: 'validar limite wip estricto 409 en backend del sprint', label: 'high' },
    { text: 'integrar extraccion pdf con unpdf para ingesta del mvp', label: 'high' },
    { text: 'entregable principal comprometido para demo del sprint', label: 'high' },
    { text: 'high priority fix authentication token refresh bug in api', label: 'high' },
    { text: 'configurar backup automatico diario antes del release mvp', label: 'high' },
    { text: 'resolver bug de sincronizacion en flujo principal del sprint', label: 'high' },
    { text: 'preparar historia de usuario core principal del mvp', label: 'high' },
    { text: 'implementar validacion zod en endpoint api principal de proyectos', label: 'high' },
    { text: 'optimizar consulta lenta que afecta el dashboard principal', label: 'high' },
    { text: 'corregir error importante de permisos eacces en podman rootless', label: 'high' },
    { text: 'completar integracion principal del modulo core de pagos', label: 'high' },
    { text: 'asegurar pruebas smoke test del flujo principal antes del cierre', label: 'high' },
    { text: 'desbloquear tarea importante de integracion api frontend', label: 'high' },
    { text: 'implementar soft delete y restauracion core del sprint', label: 'high' },
    { text: 'prioridad alta resolver fallo en endpoint rest de tareas', label: 'high' },
    { text: 'integracion obligatoria del sprint para mover tarjetas kanban', label: 'high' },
    { text: 'bug funcional importante en guardado de configuracion api', label: 'high' },
    { text: 'entregar historia core de autenticacion del sprint actual', label: 'high' },

    // medium (20)
    { text: 'mejorar filtros de busqueda por prioridad y epica en tablero', label: 'medium' },
    { text: 'anadir paginacion y filtros en historial de daily checkins', label: 'medium' },
    { text: 'refactorizar componentes y estilos en panel de ajustes', label: 'medium' },
    { text: 'mostrar contador de story points por columna en vista kanban', label: 'medium' },
    { text: 'mejorar mensajes de validacion en formularios de interfaz', label: 'medium' },
    { text: 'medium priority update readme documentation and examples', label: 'medium' },
    { text: 'exportar resumen de sprint a markdown desde vista dashboard', label: 'medium' },
    { text: 'anadir atajos de teclado para navegar el tablero kanban', label: 'medium' },
    { text: 'ordenar listado de proyectos por fecha en dashboard', label: 'medium' },
    { text: 'mejorar contraste de badges y etiquetas en modo oscuro', label: 'medium' },
    { text: 'crear seed de datos de ejemplo para documentacion', label: 'medium' },
    { text: 'ajustar espaciado y layout en tarjetas del dashboard', label: 'medium' },
    { text: 'permitir filtrar logs de conectores mcp por fecha en interfaz', label: 'medium' },
    { text: 'mostrar aviso informativo cuando cambia el modelo en ajustes', label: 'medium' },
    { text: 'mejorar tooltip explicativo en selector de formulario', label: 'medium' },
    { text: 'normalizar etiquetas de estado y filtros en espanol', label: 'medium' },
    { text: 'refactorizar helper de fechas y formato en vista historial', label: 'medium' },
    { text: 'agregar soporte de busqueda por texto en listado de tareas', label: 'medium' },
    { text: 'actualizar documentacion tecnica y guias de uso en readme', label: 'medium' },
    { text: 'mejorar rendimiento de renderizado en tabla con filtros', label: 'medium' },

    // low (20)
    { text: 'cambiar icono decorativo menor en pie de pagina', label: 'low' },
    { text: 'ajustar color secundario cosmetico de borde decorativo', label: 'low' },
    { text: 'limpiar comentarios obsoletos y limpieza menor de configuracion', label: 'low' },
    { text: 'renombrar variable interna cosmetica sin cambio funcional', label: 'low' },
    { text: 'ordenar imports cosmeticos en modulo auxiliar menor', label: 'low' },
    { text: 'low priority cosmetic tweak minor spacing alignment', label: 'low' },
    { text: 'explorar libreria opcional decorativa para futuro sprint', label: 'low' },
    { text: 'ajuste estetico opcional en estado vacio decorativo', label: 'low' },
    { text: 'investigar tipografia opcional secundaria para notas menores', label: 'low' },
    { text: 'pulir texto cosmetico de bienvenida en pantalla secundaria', label: 'low' },
    { text: 'archivar notas antiguas menores de lluvia de ideas', label: 'low' },
    { text: 'nice to have soporte opcional cosmetico de emojis en titulos', label: 'low' },
    { text: 'revisar detalle menor de favicon en pestana del navegador', label: 'low' },
    { text: 'agregar ejemplo menor opcional en plantilla de notas', label: 'low' },
    { text: 'mejora estetica menor cosmetica sin urgencia funcional', label: 'low' },
    { text: 'limpieza menor de archivos temporales obsoletos', label: 'low' },
    { text: 'detalle cosmetico opcional en pie de pagina secundario', label: 'low' },
    { text: 'corregir typo menor en comentario interno obsoleto', label: 'low' },
    { text: 'ajuste menor decorativo opcional sin prioridad', label: 'low' },
    { text: 'limpieza cosmetica de constantes auxiliares no usadas', label: 'low' },
  ],

  task_effort_band: [
    // quick_1h (21)
    { text: 'corregir typo en etiqueta del boton guardar', label: 'quick_1h' },
    { text: 'anadir userns_mode keep id en compose yaml', label: 'quick_1h' },
    { text: 'ajustar variable de entorno en configuracion', label: 'quick_1h' },
    { text: 'cambiar color de badge y borde 0px', label: 'quick_1h' },
    { text: 'actualizar texto de ayuda en formulario de login', label: 'quick_1h' },
    { text: 'quick 30m fix typo in error message', label: 'quick_1h' },
    { text: 'anadir indice simple en tabla sqlite existente', label: 'quick_1h' },
    { text: 'responder correo rapido de confirmacion al cliente', label: 'quick_1h' },
    { text: 'probar conexion del conector mcp mock local', label: 'quick_1h' },
    { text: 'anadir campo booleano en esquema zod', label: 'quick_1h' },
    { text: 'revisar logs y confirmar estado del servicio', label: 'quick_1h' },
    { text: 'activar flag de configuracion en settings', label: 'quick_1h' },
    { text: 'pequeno ajuste de css en barra lateral', label: 'quick_1h' },
    { text: 'crear endpoint health check simple json', label: 'quick_1h' },
    { text: 'corregir import roto tras renombrar archivo', label: 'quick_1h' },
    { text: 'anadir toast de confirmacion al guardar cambios', label: 'quick_1h' },
    { text: 'verificar permisos de ejecucion del script bash', label: 'quick_1h' },
    { text: 'actualizar limite default wip en constante', label: 'quick_1h' },
    { text: 'agregar filtro simple por id en query sql', label: 'quick_1h' },
    { text: 'borrar rama antigua y limpiar workspace', label: 'quick_1h' },
    { text: 'tarea rapida de 30 minutos o 1 hora', label: 'quick_1h' },

    // medium_3h (21)
    { text: 'implementar endpoint rest con validacion zod y pruebas basicas', label: 'medium_3h' },
    { text: 'crear componente de modal editable para tareas kanban', label: 'medium_3h' },
    { text: 'agregar migracion idempotente y repositorio crud en sqlite', label: 'medium_3h' },
    { text: 'construir vista de listado con filtros y estados de carga', label: 'medium_3h' },
    { text: 'integrar parser de documentos pdf y pruebas unitarias', label: 'medium_3h' },
    { text: 'medium 2h 3h implement rest api handler and repository tests', label: 'medium_3h' },
    { text: 'reparar logica de reordenacion transaccional en columnas', label: 'medium_3h' },
    { text: 'disenar panel lateral colapsable responsive para movil', label: 'medium_3h' },
    { text: 'conectar formulario de daily checkin con api y temporizador', label: 'medium_3h' },
    { text: 'implementar soft delete y papelera de restauracion', label: 'medium_3h' },
    { text: 'crear suite de tests vitest para modulo de horarios', label: 'medium_3h' },
    { text: 'adaptar prompt del agente po y schema de salida', label: 'medium_3h' },
    { text: 'implementar resumen de capacidad semanal por contexto', label: 'medium_3h' },
    { text: 'anadir personalizador de subcolumnas kanban en interfaz', label: 'medium_3h' },
    { text: 'configurar proxy y manejo de errores 409 y 503', label: 'medium_3h' },
    { text: 'implementar buscador y ordenacion en tabla de proyectos', label: 'medium_3h' },
    { text: 'escribir documentacion tecnica de arquitectura y despliegue', label: 'medium_3h' },
    { text: 'refactorizar flujo de estado entre servidor y cliente', label: 'medium_3h' },
    { text: 'implementar exportacion e importacion de configuracion json', label: 'medium_3h' },
    { text: 'crear componente drawer para chatbot conectado al backend', label: 'medium_3h' },
    { text: 'estimacion media de dos a cuatro horas de desarrollo', label: 'medium_3h' },

    // large_6h (21)
    { text: 'disenar e implementar arquitectura completa de motor de sincronizacion oauth2 bidireccional', label: 'large_6h' },
    { text: 'construir sistema multi tenant con autenticacion permisos roles y auditoria completa', label: 'large_6h' },
    { text: 'migrar toda la plataforma a arquitectura distribuida con colas y workers', label: 'large_6h' },
    { text: 'implementar calendario interactivo completo con vista semanal drag and drop y recurrencias', label: 'large_6h' },
    { text: 'desarrollar conector completo azure devops outlook y gmail con webhooks en tiempo real', label: 'large_6h' },
    { text: 'large multi day refactor full end to end authentication and billing system', label: 'large_6h' },
    { text: 'crear motor completo de analitica historica burndown velocity y reportes exportables', label: 'large_6h' },
    { text: 'reescribir modulo completo de base de datos con versionado y replicacion', label: 'large_6h' },
    { text: 'implementar pipeline completo ci cd contenedores podman seguridad y tests e2e', label: 'large_6h' },
    { text: 'construir asistente conversacional avanzado con indexacion semantica vectorial completa', label: 'large_6h' },
    { text: 'disenar sistema completo de notificaciones push email y reglas configurables', label: 'large_6h' },
    { text: 'integrar pasarela de pagos completa suscripciones facturas y conciliacion', label: 'large_6h' },
    { text: 'desarrollar editor visual complejo de flujos con nodos conectores y simulacion', label: 'large_6h' },
    { text: 'auditoria completa de rendimiento seguridad accesibilidad y cobertura total', label: 'large_6h' },
    { text: 'construir suite integral de pruebas end to end en multiples navegadores', label: 'large_6h' },
    { text: 'implementar sincronizacion offline first con resolucion de conflictos crdt', label: 'large_6h' },
    { text: 'disenar e implementar portal completo de administracion y telemetria', label: 'large_6h' },
    { text: 'desarrollar sdk cliente completo publicado con documentacion interactiva', label: 'large_6h' },
    { text: 'migrar interfaz completa a nuevo sistema de diseno con todas las vistas', label: 'large_6h' },
    { text: 'construir motor completo de reglas de automatizacion y planificacion automatica', label: 'large_6h' },
    { text: 'tarea grande compleja de jornada completa seis a ocho horas o mas', label: 'large_6h' },
  ],
};

const STOPWORDS = new Set([
  'de',
  'la',
  'el',
  'los',
  'las',
  'un',
  'una',
  'unos',
  'unas',
  'del',
  'al',
  'con',
  'para',
  'que',
  'cual',
  'cuales',
  'como',
  'dime',
  'ver',
  'hay',
  'tengo',
  'mis',
  'mi',
  'tu',
  'su',
  'me',
  'te',
  'se',
  'lo',
  'le',
  'son',
  'esta',
  'estan',
  'este',
  'the',
  'is',
  'are',
  'am',
  'my',
  'for',
  'and',
  'or',
  'to',
  'of',
  'on',
  'what',
  'how',
  'show',
  'give',
]);

function tokenize(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_]+/g, ' ')
    .trim();

  if (!normalized) return [];
  const rawWords = normalized.split(/\s+/).filter((w) => w.length >= 2);
  const words = rawWords.filter((w) => !STOPWORDS.has(w));
  const baseWords = words.length > 0 ? words : rawWords;
  const tokens: string[] = [...baseWords];

  for (const w of baseWords) {
    if (w.length >= 6) {
      tokens.push(`stem:${w.slice(0, 5)}`);
    }
  }

  for (let i = 0; i < baseWords.length - 1; i++) {
    tokens.push(`${baseWords[i]}_${baseWords[i + 1]}`);
  }
  return tokens;
}

function stratifiedSplit(
  samples: TrainingSample[]
): { train: TrainingSample[]; validation: TrainingSample[] } {
  const byClass = new Map<string, TrainingSample[]>();
  for (const s of samples) {
    const list = byClass.get(s.label) ?? [];
    list.push(s);
    byClass.set(s.label, list);
  }

  const train: TrainingSample[] = [];
  const validation: TrainingSample[] = [];

  for (const [, list] of byClass.entries()) {
    list.forEach((sample, idx) => {
      if (list.length >= 5 && idx % 5 === 4) {
        validation.push(sample);
      } else {
        train.push(sample);
      }
    });
  }

  return { train, validation };
}

function fitNaiveBayes(
  modelKey: FastModelKey,
  samples: TrainingSample[],
  alpha = 0.4
): SerializedNbWeights {
  const classesSet = new Set<string>();
  const classDocCounts: Record<string, number> = {};
  const classTokenTotals: Record<string, number> = {};
  const tokenCounts: Record<string, Record<string, number>> = {};
  const vocab = new Set<string>();

  for (const sample of samples) {
    classesSet.add(sample.label);
    classDocCounts[sample.label] = (classDocCounts[sample.label] ?? 0) + 1;
    if (!tokenCounts[sample.label]) {
      tokenCounts[sample.label] = {};
      classTokenTotals[sample.label] = 0;
    }

    const tokens = tokenize(sample.text);
    for (const tok of tokens) {
      vocab.add(tok);
      tokenCounts[sample.label][tok] =
        (tokenCounts[sample.label][tok] ?? 0) + 1;
      classTokenTotals[sample.label] += 1;
    }
  }

  const classes = Array.from(classesSet).sort();
  return {
    modelKey,
    classes,
    classDocCounts,
    classTokenTotals,
    tokenCounts,
    vocabSize: Math.max(1, vocab.size),
    totalDocs: Math.max(1, samples.length),
    alpha,
  };
}

function scoreNaiveBayes(
  weights: SerializedNbWeights,
  text: string
): { predictedLabel: string; confidence: number; scores: Array<{ label: string; probability: number }> } {
  const tokens = tokenize(text);
  const classes = weights.classes;
  if (classes.length === 0) {
    return { predictedLabel: 'unknown', confidence: 0, scores: [] };
  }

  const logProbs: Array<{ label: string; logProb: number }> = [];
  const denomBase = weights.alpha * weights.vocabSize;

  for (const cls of classes) {
    const docCount = weights.classDocCounts[cls] ?? 0;
    const prior = Math.log((docCount + 0.5) / (weights.totalDocs + 0.5 * classes.length));
    const classTotal = weights.classTokenTotals[cls] ?? 0;
    const clsTokens = weights.tokenCounts[cls] ?? {};
    const denom = classTotal + denomBase;

    let logLik = prior;
    for (const tok of tokens) {
      const count = clsTokens[tok] ?? 0;
      logLik += Math.log((count + weights.alpha) / denom);
    }
    logProbs.push({ label: cls, logProb: logLik });
  }

  const maxLog = Math.max(...logProbs.map((p) => p.logProb));
  const exps = logProbs.map((p) => ({
    label: p.label,
    val: Math.exp(p.logProb - maxLog),
  }));
  const sumExp = exps.reduce((acc, item) => acc + item.val, 0) || 1;

  const scores = exps
    .map((e) => ({
      label: e.label,
      probability: Math.round((e.val / sumExp) * 10000) / 10000,
    }))
    .sort((a, b) => b.probability - a.probability);

  const best = scores[0];
  return {
    predictedLabel: best?.label ?? classes[0],
    confidence: best?.probability ?? 0,
    scores,
  };
}

function evaluateModel(
  weights: SerializedNbWeights,
  validation: TrainingSample[]
): { accuracy: number; macroF1: number } {
  if (validation.length === 0) {
    return { accuracy: 1, macroF1: 1 };
  }

  let correct = 0;
  const tp: Record<string, number> = {};
  const fp: Record<string, number> = {};
  const fn: Record<string, number> = {};

  for (const cls of weights.classes) {
    tp[cls] = 0;
    fp[cls] = 0;
    fn[cls] = 0;
  }

  for (const sample of validation) {
    const pred = scoreNaiveBayes(weights, sample.text).predictedLabel;
    if (pred === sample.label) {
      correct++;
      tp[sample.label] = (tp[sample.label] ?? 0) + 1;
    } else {
      fp[pred] = (fp[pred] ?? 0) + 1;
      fn[sample.label] = (fn[sample.label] ?? 0) + 1;
    }
  }

  let f1Sum = 0;
  let classCount = 0;
  for (const cls of weights.classes) {
    const cTp = tp[cls] ?? 0;
    const cFp = fp[cls] ?? 0;
    const cFn = fn[cls] ?? 0;
    if (cTp + cFp + cFn === 0) continue;
    const precision = cTp + cFp > 0 ? cTp / (cTp + cFp) : 0;
    const recall = cTp + cFn > 0 ? cTp / (cTp + cFn) : 0;
    const f1 =
      precision + recall > 0
        ? (2 * precision * recall) / (precision + recall)
        : 0;
    f1Sum += f1;
    classCount++;
  }

  return {
    accuracy: Math.round((correct / validation.length) * 10000) / 10000,
    macroF1:
      classCount > 0 ? Math.round((f1Sum / classCount) * 10000) / 10000 : 0,
  };
}

function mapEffortHoursToBand(hours: number): string {
  if (hours <= 1.5) return 'quick_1h';
  if (hours <= 4) return 'medium_3h';
  return 'large_6h';
}

function collectSamplesForModel(modelKey: FastModelKey): TrainingSample[] {
  const combined: TrainingSample[] = [...SEED_DATASETS[modelKey]];

  const stored = listFastModelSamples(modelKey);
  for (const s of stored) {
    combined.push({ text: s.text, label: s.label });
  }

  if (modelKey === 'task_priority' || modelKey === 'task_effort_band') {
    const tasks = listTasks();
    for (const task of tasks) {
      const text = `${task.title} ${task.description}`.trim();
      if (!text) continue;
      if (modelKey === 'task_priority') {
        combined.push({ text, label: task.priority });
      } else {
        combined.push({
          text,
          label: mapEffortHoursToBand(task.estimatedHours),
        });
      }
    }
  }

  return combined;
}

function trainSingleModel(modelKey: FastModelKey): FastModelMetrics {
  const samples = collectSamplesForModel(modelKey);
  const { train, validation } = stratifiedSplit(samples);
  const evalWeights = fitNaiveBayes(modelKey, train, 0.4);
  const { accuracy, macroF1 } = evaluateModel(evalWeights, validation);
  const finalWeights = fitNaiveBayes(modelKey, samples, 0.4);
  const trainedAt = new Date().toISOString();

  const metrics: FastModelMetrics = {
    modelKey,
    label: MODEL_LABELS[modelKey],
    accuracy,
    macroF1,
    sampleCount: samples.length,
    trainCount: train.length,
    validationCount: validation.length,
    classes: finalWeights.classes,
    trainedAt,
  };

  upsertFastModelArtifact({
    modelKey,
    weightsJson: JSON.stringify(finalWeights),
    metrics,
  });

  return metrics;
}

const ALL_MODEL_KEYS: FastModelKey[] = [
  'chat_intent',
  'task_priority',
  'task_effort_band',
];

export function ensureFastModelsTrained(): FastModelMetrics[] {
  const existing = listFastModelArtifacts();
  const byKey = new Map(existing.map((a) => [a.modelKey, a]));

  const results: FastModelMetrics[] = [];
  for (const key of ALL_MODEL_KEYS) {
    const found = byKey.get(key);
    if (found && found.metrics && found.metrics.modelKey === key) {
      results.push(found.metrics);
    } else {
      results.push(trainSingleModel(key));
    }
  }
  return results;
}

export function retrainFastModels(): FastModelMetrics[] {
  return ALL_MODEL_KEYS.map((key) => trainSingleModel(key));
}

export function getFastModelsStatus(): FastModelMetrics[] {
  return ensureFastModelsTrained();
}

export function predictFast(
  modelKey: FastModelKey,
  text: string
): FastPredictionResult {
  const t0 = performance.now();
  ensureFastModelsTrained();
  const artifact = getFastModelArtifact(modelKey);
  if (!artifact) {
    const metrics = trainSingleModel(modelKey);
    void metrics;
  }
  const loaded = getFastModelArtifact(modelKey);
  if (!loaded) {
    return {
      modelKey,
      predictedLabel: 'unknown',
      confidence: 0,
      latencyMs: Math.round((performance.now() - t0) * 1000) / 1000,
      scores: [],
    };
  }

  const weights = JSON.parse(loaded.weightsJson) as SerializedNbWeights;
  const scored = scoreNaiveBayes(weights, text);
  const latencyMs = Math.max(
    0.01,
    Math.round((performance.now() - t0) * 1000) / 1000
  );

  return {
    modelKey,
    predictedLabel: scored.predictedLabel,
    confidence: scored.confidence,
    latencyMs,
    scores: scored.scores,
  };
}

export function recordFastModelSample(input: {
  modelKey: FastModelKey;
  text: string;
  label: string;
  source: string;
}): void {
  insertFastModelSample(input);
}
