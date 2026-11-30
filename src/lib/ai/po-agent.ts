import { z } from 'zod';
import type {
  AiConfig,
  BacklogDraft,
  GrillMode,
  GrillRoundEntry,
  GrillSession,
  Project,
  ProjectDocument,
} from '@/types/scrum';
import { AiOfflineError, chatStructured } from './client';

export const PrioritySchema = z.enum(['low', 'medium', 'high', 'critical']);

export const TaskStatusSchema = z.enum([
  'backlog',
  'todo',
  'in_progress',
  'blocked',
  'done',
]);

export const FibonacciPointsSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(5),
  z.literal(8),
  z.literal(13),
]);

export const GrillQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(3),
  rationale: z.string().min(1),
  suggestedOptions: z.array(z.string().min(1)).min(1).max(6),
});

export const GrillRoundResultSchema = z.object({
  confidencePercent: z.number().min(0).max(100),
  summary: z.string().min(3),
  readyForBacklog: z.boolean(),
  questions: z.array(GrillQuestionSchema).max(6),
});

export type GrillRoundResult = z.infer<typeof GrillRoundResultSchema>;

function resolveDurationFields(
  estimatedHours?: number,
  estimatedMinutes?: number
): { estimatedHours: number; estimatedMinutes: number } {
  if (estimatedHours !== undefined && Number.isFinite(estimatedHours)) {
    const hours = Math.min(200, Math.max(0.25, Math.round(estimatedHours * 100) / 100));
    return {
      estimatedHours: hours,
      estimatedMinutes: Math.max(15, Math.round(hours * 60)),
    };
  }
  if (estimatedMinutes !== undefined && Number.isFinite(estimatedMinutes)) {
    const minutes = Math.max(5, Math.floor(estimatedMinutes));
    const hours = Math.min(200, Math.max(0.25, Math.round((minutes / 60) * 4) / 4));
    return {
      estimatedHours: hours,
      estimatedMinutes: minutes,
    };
  }
  return { estimatedHours: 1, estimatedMinutes: 60 };
}

export const BacklogDraftTaskSchema = z
  .object({
    tempId: z.string().min(1),
    title: z.string().min(2),
    description: z.string().default(''),
    priority: PrioritySchema,
    storyPoints: FibonacciPointsSchema,
    estimatedHours: z.number().min(0.25).max(120).optional(),
    estimatedMinutes: z.number().int().min(5).max(7200).optional(),
    status: TaskStatusSchema.optional(),
  })
  .transform((t) => {
    const duration = resolveDurationFields(t.estimatedHours, t.estimatedMinutes);
    return {
      tempId: t.tempId,
      title: t.title,
      description: t.description,
      priority: t.priority,
      storyPoints: t.storyPoints,
      estimatedHours: duration.estimatedHours,
      estimatedMinutes: duration.estimatedMinutes,
      status: t.status,
    };
  });

export const BacklogDraftStorySchema = z.object({
  tempId: z.string().min(1),
  title: z.string().min(2),
  description: z.string().default(''),
  acceptanceCriteria: z.array(z.string().min(1)).min(1),
  storyPoints: FibonacciPointsSchema,
  priority: PrioritySchema,
  tasks: z.array(BacklogDraftTaskSchema),
});

export const BacklogDraftEpicSchema = z.object({
  tempId: z.string().min(1),
  title: z.string().min(2),
  description: z.string().default(''),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#FFDE59'),
  userStories: z.array(BacklogDraftStorySchema).min(1),
});

export const BacklogDraftSchema = z.object({
  sprintGoal: z.string().min(3),
  epics: z.array(BacklogDraftEpicSchema).min(1),
  generatedBy: z
    .object({
      source: z.enum(['ai', 'fallback']),
      model: z.string(),
      generatedAt: z.string(),
    })
    .optional(),
});

export const CommitBacklogDraftSchema = z.object({
  sprintGoal: z.string().min(1),
  epics: z
    .array(
      z.object({
        tempId: z.string().min(1),
        title: z.string().min(1),
        description: z.string().default(''),
        color: z.string().default('#FFDE59'),
        userStories: z
          .array(
            z.object({
              tempId: z.string().min(1),
              title: z.string().min(1),
              description: z.string().default(''),
              acceptanceCriteria: z.array(z.string()).default([]),
              storyPoints: z.number().int().min(1).max(100),
              priority: PrioritySchema,
              tasks: z
                .array(
                  z
                    .object({
                      tempId: z.string().min(1),
                      title: z.string().min(1),
                      description: z.string().default(''),
                      priority: PrioritySchema,
                      storyPoints: z.number().int().min(1).max(100),
                      estimatedHours: z.number().min(0.25).max(200).optional(),
                      estimatedMinutes: z.number().int().min(5).max(12000).optional(),
                      status: TaskStatusSchema.optional(),
                    })
                    .transform((t) => {
                      const duration = resolveDurationFields(
                        t.estimatedHours,
                        t.estimatedMinutes
                      );
                      return {
                        tempId: t.tempId,
                        title: t.title,
                        description: t.description,
                        priority: t.priority,
                        storyPoints: t.storyPoints,
                        estimatedHours: duration.estimatedHours,
                        estimatedMinutes: duration.estimatedMinutes,
                        status: t.status,
                      };
                    })
                ),
            })
          )
          .min(1),
      })
    )
    .min(1),
  generatedBy: z
    .object({
      source: z.enum(['ai', 'fallback']),
      model: z.string(),
      generatedAt: z.string(),
    })
    .optional(),
});

export function getMaxRoundsForMode(mode: GrillMode): number {
  return mode === 'fast' ? 2 : 6;
}

function formatDocumentsContext(documents: ProjectDocument[]): string {
  if (documents.length === 0) {
    return 'Sin documentos adjuntos.';
  }

  let budget = 8000;
  const parts: string[] = [];
  for (const doc of documents) {
    if (budget <= 0) break;
    const snippet = doc.extractedText.slice(0, Math.min(budget, 3000));
    budget -= snippet.length;
    parts.push(
      `### Documento: ${doc.filename} (${doc.mimeType}, ${doc.sizeBytes} bytes)\n${snippet}`
    );
  }
  return parts.join('\n\n');
}

function formatPreviousRounds(rounds: GrillRoundEntry[]): string {
  if (rounds.length === 0) {
    return 'Ninguna ronda previa todavía.';
  }

  return rounds
    .map((entry) => {
      const qa =
        entry.answers.length > 0
          ? entry.answers
              .map((a) => `- P: ${a.question}\n  R: ${a.answer}`)
              .join('\n')
          : entry.questions.map((q) => `- P (sin respuesta): ${q.question}`).join('\n');
      return `Ronda ${entry.round} (confianza ${entry.confidencePercent}%): ${entry.summary}\n${qa}`;
    })
    .join('\n\n');
}

export function buildOfflineFallbackRound(params: {
  project: Project;
  documents: ProjectDocument[];
  mode: GrillMode;
  roundNumber: number;
  maxRounds: number;
}): GrillRoundEntry {
  const { project, documents, mode, roundNumber, maxRounds } = params;
  const now = new Date().toISOString();
  const hasDocs = documents.length > 0;
  const docNames = documents.map((d) => d.filename).join(', ');

  if (roundNumber >= maxRounds) {
    return {
      round: roundNumber,
      confidencePercent: 86,
      summary: `Modo fallback offline activo: con tus respuestas sobre "${project.name}" (${project.contextTag}) ya tenemos definición suficiente para generar un Backlog accionable.`,
      readyForBacklog: true,
      questions: [],
      answers: [],
      source: 'fallback',
      modelUsed: 'offline-fallback',
      createdAt: now,
    };
  }

  if (roundNumber === 1) {
    return {
      round: 1,
      confidencePercent: mode === 'fast' ? 58 : 42,
      summary: `Análisis offline inicial para "${project.name}" (contexto ${project.contextTag}${hasDocs ? `, docs: ${docNames}` : ''}). Necesito acotar alcance MVP, criterio de éxito y restricciones operativas.`,
      readyForBacklog: false,
      questions: [
        {
          id: `fb-r1-q1`,
          question: `¿Cuál es el entregable mínimo verificable (MVP) que hace útil "${project.name}" al terminar este primer sprint?`,
          rationale:
            'Evitar sobreingeniería y priorizar valor real desde la primera iteración.',
          suggestedOptions: [
            'Flujo principal end-to-end funcional sin extras',
            'Prototipo navegable + persistencia real de datos',
            'Automatización core lista para uso diario',
          ],
        },
        {
          id: `fb-r1-q2`,
          question: `Dado el contexto "${project.contextTag}" y límite WIP ${project.wipLimit}, ¿cuántas horas reales a la semana puedes dedicar sin invadir descanso?`,
          rationale:
            'Calibrar el tamaño de las tareas y Story Points Fibonacci.',
          suggestedOptions: [
            '3-5 horas/semana en bloques cortos',
            '6-10 horas/semana repartidas',
            'Bloque intensivo de fin de semana',
          ],
        },
        {
          id: `fb-r1-q3`,
          question:
            '¿Qué parte técnica o de negocio te genera mayor incertidumbre o riesgo de bloqueo?',
          rationale:
            'Atacar primero los riesgos y crear spikes o validaciones tempranas.',
          suggestedOptions: [
            'Integración con datos o APIs externas',
            'Definición de UX/flujo de usuario',
            'Validación y pruebas antes de desplegar',
          ],
        },
      ],
      answers: [],
      source: 'fallback',
      modelUsed: 'offline-fallback',
      createdAt: now,
    };
  }

  return {
    round: roundNumber,
    confidencePercent: Math.min(90, 55 + roundNumber * 12),
    summary: `Ronda ${roundNumber} offline para "${project.name}": confirmemos prioridades, criterios de aceptación y dependencias antes de generar el Backlog.`,
    readyForBacklog: roundNumber >= maxRounds,
    questions: [
      {
        id: `fb-r${roundNumber}-q1`,
        question:
          '¿Qué funcionalidad puede quedarse explícitamente fuera del Sprint 1 sin comprometer el objetivo principal?',
        rationale: 'Proteger el foco del sprint y respetar el límite WIP.',
        suggestedOptions: [
          'Reportes avanzados y analítica secundaria',
          'Integraciones externas no críticas',
          'Personalización visual extra',
        ],
      },
      {
        id: `fb-r${roundNumber}-q2`,
        question:
          '¿Cómo validarás que el resultado está terminado (Definition of Done)?',
        rationale: 'Traducir requisitos en criterios de aceptación comprobables.',
        suggestedOptions: [
          'Pruebas automatizadas + smoke test manual',
          'Uso real con datos propios durante 48h',
          'Revisión checklist contra especificaciones',
        ],
      },
    ],
    answers: [],
    source: 'fallback',
    modelUsed: 'offline-fallback',
    createdAt: now,
  };
}

export function buildOfflineFallbackBacklog(params: {
  project: Project;
  documents: ProjectDocument[];
  session: GrillSession;
}): BacklogDraft {
  const { project, documents, session } = params;
  const now = new Date().toISOString();

  const answerHighlights = session.messages
    .flatMap((m) => m.answers)
    .map((a) => `${a.question} -> ${a.answer}`)
    .slice(0, 4);

  const docNote =
    documents.length > 0
      ? `Documentos analizados: ${documents.map((d) => d.filename).join(', ')}.`
      : 'Basado en la descripción inicial del proyecto.';

  const contextNote =
    answerHighlights.length > 0
      ? `Decisiones del Grill-Me: ${answerHighlights.join(' | ')}`
      : docNote;

  return {
    sprintGoal: `Entregar la primera versión operativa y verificable de "${project.name}" respetando el contexto ${project.contextTag} y límite WIP ${project.wipLimit}.`,
    epics: [
      {
        tempId: 'epic-1',
        title: `Base Técnica y Alcance MVP — ${project.name}`,
        description: `Estructura base, modelo de datos y decisiones clave. ${docNote}`,
        color: '#FFDE59',
        userStories: [
          {
            tempId: 'us-1',
            title: 'Definir arquitectura mínima y flujo de datos principal',
            description: `Aterrizar la idea de "${project.name}" en módulos concretos. ${contextNote}`,
            acceptanceCriteria: [
              'Alcance MVP acotado y criterios de éxito documentados',
              'Modelo de datos o entradas/salidas principales definidas',
            ],
            storyPoints: 3,
            priority: project.priority,
            tasks: [
              {
                tempId: 't-1',
                title: 'Especificar requisitos clave y restricciones del MVP',
                description: project.description.slice(0, 280),
                priority: 'high',
                storyPoints: 2,
                estimatedHours: 1,
                estimatedMinutes: 60,
                status: 'todo',
              },
              {
                tempId: 't-2',
                title: 'Preparar entorno base y estructura de carpetas',
                description:
                  'Configurar dependencias, variables y estructura modular mínima.',
                priority: 'high',
                storyPoints: 1,
                estimatedHours: 0.5,
                estimatedMinutes: 30,
                status: 'backlog',
              },
            ],
          },
        ],
      },
      {
        tempId: 'epic-2',
        title: 'Implementación del Flujo Principal',
        description:
          'Construcción incremental de las capacidades centrales orientadas al usuario ejecutor.',
        color: '#5CE1E6',
        userStories: [
          {
            tempId: 'us-2',
            title: `Ejecutar el flujo central de ${project.name}`,
            description:
              'Implementar la funcionalidad principal con persistencia y manejo claro de errores.',
            acceptanceCriteria: [
              'El flujo principal funciona de principio a fin sin errores silenciosos',
              'Los datos persisten entre ejecuciones',
            ],
            storyPoints: 5,
            priority: 'high',
            tasks: [
              {
                tempId: 't-3',
                title: 'Implementar lógica core y validaciones principales',
                description:
                  'Desarrollar las operaciones principales cubriendo casos borde críticos.',
                priority: 'high',
                storyPoints: 3,
                estimatedHours: 2,
                estimatedMinutes: 120,
                status: 'backlog',
              },
              {
                tempId: 't-4',
                title: 'Integrar interfaz o punto de entrada de usuario',
                description:
                  'Conectar la interacción de usuario con el flujo core validado.',
                priority: 'medium',
                storyPoints: 2,
                estimatedHours: 1.5,
                estimatedMinutes: 90,
                status: 'backlog',
              },
            ],
          },
        ],
      },
      {
        tempId: 'epic-3',
        title: 'Verificación, Pruebas y Entrega',
        description:
          'Validación objetiva contra Definition of Done antes de cerrar el sprint.',
        color: '#7ED957',
        userStories: [
          {
            tempId: 'us-3',
            title: 'Validar funcionamiento real y documentar uso',
            description:
              'Comprobar flujo completo con pruebas reproducibles y checklist de cierre.',
            acceptanceCriteria: [
              'Checklist de aceptación verificado al 100%',
              'Comportamiento ante errores documentado y probado',
            ],
            storyPoints: 3,
            priority: 'medium',
            tasks: [
              {
                tempId: 't-5',
                title: 'Ejecutar pruebas de humo end-to-end',
                description:
                  'Validar escenarios normales y casos de error reales.',
                priority: 'medium',
                storyPoints: 2,
                estimatedHours: 1,
                estimatedMinutes: 60,
                status: 'backlog',
              },
              {
                tempId: 't-6',
                title: 'Revisar Sprint Goal y preparar siguiente iteración',
                description:
                  'Registrar lecciones aprendidas y próximos pasos en el backlog.',
                priority: 'low',
                storyPoints: 1,
                estimatedHours: 0.5,
                estimatedMinutes: 30,
                status: 'backlog',
              },
            ],
          },
        ],
      },
    ],
    generatedBy: {
      source: 'fallback',
      model: 'offline-fallback',
      generatedAt: now,
    },
  };
}

export async function generateGrillRound(params: {
  config: AiConfig;
  project: Project;
  documents: ProjectDocument[];
  mode: GrillMode;
  previousRounds: GrillRoundEntry[];
  roundNumber: number;
  useFallback?: boolean;
}): Promise<GrillRoundEntry> {
  const {
    config,
    project,
    documents,
    mode,
    previousRounds,
    roundNumber,
    useFallback = false,
  } = params;

  const maxRounds = getMaxRoundsForMode(mode);
  const now = new Date().toISOString();

  const systemPrompt = [
    'Eres un Agente Product Owner (PO) Senior experto en Scrum pragmático y metodologías ágiles personales.',
    'Tu trabajo es realizar una entrevista "Grill-Me" exigente pero constructiva para eliminar ambigüedades antes de construir un Backlog.',
    'Debes responder SIEMPRE en español y devolver EXCLUSIVAMENTE un objeto JSON válido sin markdown ni texto fuera del JSON.',
    'Esquema JSON obligatorio:',
    '{',
    '  "confidencePercent": number (0 a 100),',
    '  "summary": string (resumen claro de lo entendido hasta ahora y qué falta acotar),',
    '  "readyForBacklog": boolean (true si ya hay claridad suficiente o es la última ronda),',
    '  "questions": [',
    '    {',
    '      "id": "q1",',
    '      "question": string (pregunta concreta y directa),',
    '      "rationale": string (por qué importa esta decisión para el Backlog),',
    '      "suggestedOptions": string[] (2 a 4 respuestas rápidas sugeridas para que el usuario elija o adapte)',
    '    }',
    '  ]',
    '}',
  ].join('\n');

  const userPrompt = [
    `PROYECTO: ${project.name}`,
    `Contexto horario: ${project.contextTag}`,
    `Prioridad: ${project.priority}`,
    `Límite WIP del proyecto: ${project.wipLimit}`,
    `Modo de entrevista: ${mode} (ronda actual ${roundNumber} de máximo ${maxRounds})`,
    '',
    'DESCRIPCIÓN / IDEA INICIAL:',
    project.description,
    '',
    'DOCUMENTOS EXTRAÍDOS:',
    formatDocumentsContext(documents),
    '',
    'HISTORIAL DE RONDAS PREVIAS:',
    formatPreviousRounds(previousRounds),
    '',
    roundNumber >= maxRounds
      ? `Esta es la ronda final (${roundNumber}/${maxRounds}). Marca "readyForBacklog": true y devuelve "questions": [] (o máximo 1 pregunta opcional de confirmación).`
      : `Genera la ronda ${roundNumber} con 3 a 4 preguntas incisivas adaptadas al modo "${mode}". Si el alcance ya está suficientemente claro (confidencePercent >= 85), puedes marcar "readyForBacklog": true.`,
  ].join('\n');

  try {
    const result = await chatStructured({
      config,
      tier: 'large',
      systemPrompt,
      userPrompt,
      schema: GrillRoundResultSchema,
    });

    const isFinalRound = roundNumber >= maxRounds;
    const ready = isFinalRound ? true : result.data.readyForBacklog;

    return {
      round: roundNumber,
      confidencePercent: Math.round(result.data.confidencePercent),
      summary: result.data.summary,
      readyForBacklog: ready,
      questions: isFinalRound ? [] : result.data.questions,
      answers: [],
      source: 'ai',
      modelUsed: result.modelUsed,
      createdAt: now,
    };
  } catch (error) {
    if (error instanceof AiOfflineError && useFallback) {
      return buildOfflineFallbackRound({
        project,
        documents,
        mode,
        roundNumber,
        maxRounds,
      });
    }
    throw error;
  }
}

export async function generateBacklogDraft(params: {
  config: AiConfig;
  project: Project;
  documents: ProjectDocument[];
  session: GrillSession;
  useFallback?: boolean;
}): Promise<BacklogDraft> {
  const { config, project, documents, session, useFallback = false } = params;
  const now = new Date().toISOString();

  const systemPrompt = [
    'Eres un Agente Product Owner (PO) Senior que convierte ideas, documentos y respuestas de un Grill-Me en un Backlog Scrum completo, realista y accionable.',
    'Responde SIEMPRE en español y devuelve EXCLUSIVAMENTE un objeto JSON válido.',
    'REGLAS ESTRICTAS:',
    '- Usa Story Points exclusivamente de la escala Fibonacci: 1, 2, 3, 5, 8 o 13 (NUNCA uses 4, 6, 7, 9, 10).',
    '- Incluye un "sprintGoal" concreto y verificable (1-2 frases).',
    '- Genera entre 2 y 3 "epics" enfocadas en el MVP con colores hex válidos (ej: "#FFDE59", "#5CE1E6", "#FF6B6B", "#7ED957").',
    '- Cada Epic tiene 1-2 "userStories" con "acceptanceCriteria" verificables (2 criterios concisos por historia) y puede incluir 0-2 "tasks" concretas.',
    '- Mantén títulos y descripciones breves, claros y accionables (1 frase por descripción).',
    '- Cada Task debe incluir "estimatedHours" realista en horas (valores sugeridos: 0.5, 1, 1.5, 2, 4, 8) y "priority" ("low"|"medium"|"high"|"critical").',
    '- Las "tasks" son opcionales: sugiérelas cuando aporten detalle accionable y usa "tasks": [] cuando la historia no las necesite.',
    '- No dejes arrays vacíos en epics, userStories ni acceptanceCriteria.',
    'Esquema JSON:',
    '{',
    '  "sprintGoal": string,',
    '  "epics": [',
    '    {',
    '      "tempId": "ep-1",',
    '      "title": string,',
    '      "description": string,',
    '      "color": "#FFDE59",',
    '      "userStories": [',
    '        {',
    '          "tempId": "us-1",',
    '          "title": string,',
    '          "description": string,',
    '          "acceptanceCriteria": [string, string],',
    '          "storyPoints": 3,',
    '          "priority": "high",',
    '          "tasks": [',
    '            {',
    '              "tempId": "task-1",',
    '              "title": string,',
    '              "description": string,',
    '              "priority": "high",',
    '              "storyPoints": 2,',
    '              "estimatedHours": 1.5',
    '            }',
    '          ]',
    '        }',
    '      ]',
    '    }',
    '  ]',
    '}',
  ].join('\n');

  const userPrompt = [
    `PROYECTO: ${project.name}`,
    `Contexto horario: ${project.contextTag}`,
    `Prioridad: ${project.priority}`,
    `Límite WIP del proyecto: ${project.wipLimit}`,
    '',
    'DESCRIPCIÓN:',
    project.description,
    '',
    'DOCUMENTOS ADJUNTOS:',
    formatDocumentsContext(documents),
    '',
    'RONDAS Y RESPUESTAS DEL GRILL-ME:',
    formatPreviousRounds(session.messages),
    '',
    'Genera ahora el BacklogDraft JSON completo y coherente listo para revisión del usuario antes de enviarlo al Kanban.',
  ].join('\n');

  try {
    const result = await chatStructured({
      config,
      tier: 'large',
      systemPrompt,
      userPrompt,
      schema: BacklogDraftSchema,
      timeoutMs: 240_000,
    });

    return {
      ...result.data,
      generatedBy: {
        source: 'ai',
        model: result.modelUsed,
        generatedAt: now,
      },
    };
  } catch (error) {
    if (error instanceof AiOfflineError && useFallback) {
      return buildOfflineFallbackBacklog({
        project,
        documents,
        session,
      });
    }
    throw error;
  }
}
