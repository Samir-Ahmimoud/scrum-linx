import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  closeDb,
  getDb,
  resetDbForTests,
  toPlain,
  toPlainList,
  toPlainOrNull,
} from '@/lib/db';
import {
  ProtectedBlockOverlapError,
  ScheduleIntervalError,
  WipLimitExceededError,
  addProjectDocument,
  batchCreateScheduleBlocks,
  commitBacklogDraft,
  createDailyCheckin,
  createGrillSession,
  createProject,
  createScheduleBlock,
  createTask,
  cutScheduleRange,
  deleteProject,
  deleteProjectDocument,
  deleteTask,
  getGrillSessionById,
  getKanbanColumnTree,
  getMcpConnectorById,
  getProjectById,
  getSettings,
  getTaskById,
  getWipSummary,
  listChatMessages,
  listEpics,
  listKanbanColumns,
  listMcpConnectors,
  listProjectDocuments,
  listProjectTrash,
  listProjects,
  listScheduleBlocks,
  listTasks,
  listUserStories,
  restoreEpic,
  restoreTask,
  restoreUserStory,
  saveKanbanColumns,
  softDeleteEpic,
  softDeleteTask,
  softDeleteUserStory,
  updateProject,
  updateScheduleBlock,
  updateSettings,
  updateTaskWithReorder,
} from '@/lib/db/repositories';
import { ensureSchema } from '@/lib/db/schema';
import type { BacklogDraft, KanbanColumnInput } from '@/types/scrum';

const originalDatabasePath = process.env.DATABASE_PATH;

function assertPlainPrototype(obj: unknown, label: string): void {
  expect(obj, `${label} should be an object`).toBeTypeOf('object');
  expect(obj, `${label} should not be null`).not.toBeNull();
  expect(
    Object.getPrototypeOf(obj),
    `${label} must have Object.prototype (not null-prototype)`
  ).toBe(Object.prototype);
}

describe('SQLite layer (node:sqlite) & repositories', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  afterAll(() => {
    closeDb();
    if (originalDatabasePath === undefined) {
      delete process.env.DATABASE_PATH;
    } else {
      process.env.DATABASE_PATH = originalDatabasePath;
    }
  });

  it('creates all tables idempotently and seeds initial settings and 4 MCP connectors', () => {
    const db = getDb();

    // Calling ensureSchema a second time must be idempotent
    ensureSchema(db);

    const tables = toPlainList<{ name: string }>(
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC"
        )
        .all()
    ).map((row) => row.name);

    expect(tables).toEqual(
      expect.arrayContaining([
        'app_settings',
        'projects',
        'project_documents',
        'grill_sessions',
        'epics',
        'user_stories',
        'tasks',
        'mcp_connectors',
      ])
    );

    const settings = getSettings();
    expect(settings.aiConfig.provider).toBe('ollama');
    expect(settings.aiConfig.fastModelEnabled).toBe(false);
    expect(settings.aiConfig.defaultWipLimit).toBe(3);
    expect(settings.uiConfig.theme).toBe('light');

    const connectors = listMcpConnectors();
    expect(connectors).toHaveLength(4);
    expect(connectors.map((c) => c.id)).toEqual(
      expect.arrayContaining([
        'mock-local',
        'azure-devops',
        'outlook-m365',
        'gmail-gcal',
      ])
    );

    const mockConnector = getMcpConnectorById('mock-local');
    expect(mockConnector?.enabled).toBe(true);
    expect(mockConnector?.lastStatus).toBe('connected');

    for (const plannedId of ['azure-devops', 'outlook-m365', 'gmail-gcal']) {
      const planned = getMcpConnectorById(plannedId);
      expect(planned?.enabled).toBe(false);
      expect(planned?.lastStatus).toBe('planned_sprint_4');
    }

    // Settings update persists
    const updated = updateSettings({
      aiConfig: { largeModel: 'gemma4:e4b-it-qat', fastModelEnabled: true },
      uiConfig: { theme: 'dark' },
    });
    expect(updated.aiConfig.largeModel).toBe('gemma4:e4b-it-qat');
    expect(updated.aiConfig.fastModelEnabled).toBe(true);
    expect(updated.uiConfig.theme).toBe('dark');
    expect(getSettings()).toEqual(updated);
  });

  it('converts node:sqlite null-prototype rows into plain Object.prototype objects', () => {
    const db = getDb();
    const rawRow = db
      .prepare("SELECT key, value_json, updated_at FROM app_settings WHERE key = 'ai_config'")
      .get();

    expect(rawRow).toBeDefined();
    expect(Object.getPrototypeOf(rawRow)).toBeNull();

    const plainRow = toPlain<Record<string, unknown>>(rawRow);
    assertPlainPrototype(plainRow, 'toPlain(rawRow)');
    assertPlainPrototype(toPlainOrNull(rawRow), 'toPlainOrNull(rawRow)');
    expect(toPlainOrNull(undefined)).toBeNull();

    const rawList = db.prepare('SELECT id, name FROM mcp_connectors').all();
    const plainList = toPlainList<Record<string, unknown>>(rawList);
    expect(plainList.length).toBe(4);
    for (const item of plainList) {
      assertPlainPrototype(item, 'toPlainList item');
    }

    // Verify repository objects also have Object.prototype
    const project = createProject({
      name: 'Prototype Check',
      description: 'Verificar prototipos planos en repositorios.',
    });
    assertPlainPrototype(project, 'createProject result');

    const doc = addProjectDocument({
      projectId: project.id,
      filename: 'spec.md',
      mimeType: 'text/markdown',
      sizeBytes: 24,
      extractedText: '# Spec\nContenido válido.',
    });
    assertPlainPrototype(doc, 'addProjectDocument result');

    const task = createTask({
      projectId: project.id,
      title: 'Check task prototype',
    });
    assertPlainPrototype(task, 'createTask result');

    const loadedProject = getProjectById(project.id);
    assertPlainPrototype(loadedProject, 'getProjectById result');
    for (const connector of listMcpConnectors()) {
      assertPlainPrototype(connector, `connector ${connector.id}`);
    }
    for (const listedTask of listTasks({ projectId: project.id })) {
      assertPlainPrototype(listedTask, 'listTasks item');
    }
    for (const col of listKanbanColumns()) {
      assertPlainPrototype(col, `kanban column ${col.key}`);
    }
    for (const block of listScheduleBlocks()) {
      assertPlainPrototype(block, `schedule block ${block.id}`);
    }
    const createdBlock = createScheduleBlock({
      dayOfWeek: 0,
      startTime: '08:00',
      endTime: '09:00',
      blockType: 'personal',
      label: 'Bloque lectura',
    });
    assertPlainPrototype(createdBlock, 'createScheduleBlock result');

    const checkin = createDailyCheckin({
      projectId: project.id,
      dateIso: '2026-11-28',
      didYesterday: 'Ayer',
      doingToday: 'Hoy',
      blockers: '',
      energyLevel: 4,
      timeboxSeconds: 120,
      smSummary: 'Resumen',
      proposedActions: [],
      source: 'fallback',
    });
    assertPlainPrototype(checkin, 'createDailyCheckin result');
    for (const msg of listChatMessages()) {
      assertPlainPrototype(msg, 'listChatMessages item');
    }
  });

  it('performs full CRUD for projects and documents with cascade delete', () => {
    const created = createProject({
      name: 'Portal Agile Óptica',
      description: 'Gestor de citas y tareas internas.',
      contextTag: 'empresa',
      priority: 'high',
      wipLimit: 4,
    });

    expect(created.slug).toBe('portal-agile-optica');
    expect(created.wipLimit).toBe(4);
    expect(created.contextTag).toBe('empresa');
    expect(created.priority).toBe('high');

    const listed = listProjects();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(created.id);
    expect(listed[0]?.documentCount).toBe(0);

    const doc1 = addProjectDocument({
      projectId: created.id,
      filename: 'requisitos.md',
      mimeType: 'text/markdown',
      sizeBytes: 128,
      extractedText: '# Requisitos\n- Agenda\n- Stock',
    });
    const doc2 = addProjectDocument({
      projectId: created.id,
      filename: 'notas.txt',
      mimeType: 'text/plain',
      sizeBytes: 64,
      extractedText: 'Notas adicionales.',
    });

    const docs = listProjectDocuments(created.id);
    expect(docs).toHaveLength(2);
    expect(docs.map((d) => d.id)).toEqual(
      expect.arrayContaining([doc1.id, doc2.id])
    );

    const updated = updateProject(created.id, {
      name: 'Portal Agile Óptica v2',
      wipLimit: 2,
      status: 'paused',
      sprintGoal: 'Entregar agenda MVP',
    });
    expect(updated?.name).toBe('Portal Agile Óptica v2');
    expect(updated?.slug).toBe('portal-agile-optica-v2');
    expect(updated?.wipLimit).toBe(2);
    expect(updated?.status).toBe('paused');
    expect(updated?.sprintGoal).toBe('Entregar agenda MVP');

    const withCounts = getProjectById(created.id);
    expect(withCounts?.documentCount).toBe(2);

    expect(deleteProjectDocument(doc2.id)).toBe(true);
    expect(deleteProjectDocument(doc2.id)).toBe(false);
    expect(listProjectDocuments(created.id)).toHaveLength(1);

    expect(deleteProject(created.id)).toBe(true);
    expect(deleteProject(created.id)).toBe(false);
    expect(getProjectById(created.id)).toBeNull();
    expect(listProjectDocuments(created.id)).toHaveLength(0);
  });

  it('commits backlog draft transactionally and updates grill session to committed', () => {
    const project = createProject({
      name: 'Proyecto Backlog Transaccional',
      description: 'Validar commit atómico de épicas, historias y tareas.',
      wipLimit: 2,
    });

    const session = createGrillSession({
      projectId: project.id,
      mode: 'fast',
      maxRounds: 2,
      initialRound: {
        round: 1,
        confidencePercent: 85,
        summary: 'Listo para generar backlog.',
        readyForBacklog: true,
        questions: [],
        answers: [],
        source: 'ai',
        modelUsed: 'gemma4:e4b-it-qat',
        createdAt: new Date().toISOString(),
      },
    });

    const draft: BacklogDraft = {
      sprintGoal: 'Lanzar el MVP de gestión Scrum en una semana.',
      generatedBy: {
        source: 'ai',
        model: 'gemma4:e4b-it-qat',
        generatedAt: new Date().toISOString(),
      },
      epics: [
        {
          tempId: 'ep-1',
          title: 'Core & Persistencia',
          description: 'Esquema y repositorios.',
          color: '#FFDE59',
          userStories: [
            {
              tempId: 'us-1',
              title: 'Persistir proyectos en SQLite',
              description: 'Guardar proyectos y docs.',
              acceptanceCriteria: ['CRUD completo', 'Cascade delete'],
              storyPoints: 3,
              priority: 'high',
              tasks: [
                {
                  tempId: 't-1',
                  title: 'Crear tabla projects',
                  description: 'Definir esquema SQLite.',
                  priority: 'high',
                  storyPoints: 2,
                  estimatedMinutes: 30,
                  status: 'todo',
                },
                {
                  tempId: 't-2',
                  title: 'Implementar repositorio',
                  description: 'Funciones CRUD.',
                  priority: 'medium',
                  storyPoints: 1,
                  estimatedMinutes: 45,
                  status: 'backlog',
                },
              ],
            },
          ],
        },
        {
          tempId: 'ep-2',
          title: 'Interfaz Kanban',
          description: 'Tablero visual con WIP.',
          color: '#5CE1E6',
          userStories: [
            {
              tempId: 'us-2',
              title: 'Mover tarjetas entre columnas',
              description: 'Drag and drop con ordenación.',
              acceptanceCriteria: ['Persiste posición'],
              storyPoints: 5,
              priority: 'critical',
              tasks: [
                {
                  tempId: 't-3',
                  title: 'Conectar PATCH /api/tasks/[id]',
                  description: 'Actualizar estado y posición.',
                  priority: 'critical',
                  storyPoints: 3,
                  estimatedMinutes: 60,
                  status: 'in_progress',
                },
              ],
            },
          ],
        },
      ],
    };

    const committed = commitBacklogDraft({
      projectId: project.id,
      sessionId: session.id,
      draft,
    });

    expect(committed.project.sprintGoal).toBe(draft.sprintGoal);
    expect(committed.project.status).toBe('active');
    expect(committed.project.epicCount).toBe(2);
    expect(committed.project.storyCount).toBe(2);
    expect(committed.project.taskCount).toBe(3);
    expect(committed.project.totalStoryPoints).toBe(6);

    expect(committed.epics.map((e) => e.code)).toEqual(['EP-01', 'EP-02']);
    expect(committed.userStories.map((s) => s.code)).toEqual(['US-01', 'US-02']);
    expect(committed.tasks.map((t) => t.code).sort()).toEqual([
      'T-01',
      'T-02',
      'T-03',
    ]);

    for (const epic of committed.epics) {
      assertPlainPrototype(epic, `epic ${epic.code}`);
    }
    for (const story of committed.userStories) {
      assertPlainPrototype(story, `story ${story.code}`);
    }
    for (const task of committed.tasks) {
      assertPlainPrototype(task, `task ${task.code}`);
      expect(task.aiDecisionMeta?.tier).toBe('large');
      expect(task.aiDecisionMeta?.model).toBe('gemma4:e4b-it-qat');
    }

    const updatedSession = getGrillSessionById(session.id);
    expect(updatedSession?.status).toBe('committed');
    expect(updatedSession?.draftBacklog?.sprintGoal).toBe(draft.sprintGoal);
  });

  it('persists a story with empty tasks array and creates no tasks', () => {
    const project = createProject({
      name: 'Proyecto Historia Sin Tasks',
      description: 'Validar que las tasks son opcionales en el commit.',
    });

    const draft: BacklogDraft = {
      sprintGoal: 'Entregar historias sin tasks al Kanban.',
      epics: [
        {
          tempId: 'ep-1',
          title: 'Épica sin tasks',
          description: 'Solo historias.',
          color: '#FFDE59',
          userStories: [
            {
              tempId: 'us-1',
              title: 'Historia sin tasks',
              description: 'Debe persistirse igualmente.',
              acceptanceCriteria: ['La historia queda en el backlog'],
              storyPoints: 2,
              priority: 'medium',
              tasks: [],
            },
          ],
        },
      ],
    };

    const committed = commitBacklogDraft({
      projectId: project.id,
      draft,
    });

    expect(committed.project.storyCount).toBe(1);
    expect(committed.project.taskCount).toBe(0);
    expect(committed.userStories).toHaveLength(1);
    expect(committed.tasks).toHaveLength(0);
    expect(listUserStories(project.id)).toHaveLength(1);
    expect(listTasks({ projectId: project.id })).toHaveLength(0);
  });

  it('rolls back the entire transaction when commitBacklogDraft fails mid-way', () => {
    const project = createProject({
      name: 'Rollback Test',
      description: 'Validar atomicidad ante error en medio de la transacción.',
    });

    const badDraft = {
      sprintGoal: 'Objetivo que debe revertirse',
      epics: [
        {
          tempId: 'ep-1',
          title: 'Épica válida 1',
          description: 'Desc',
          color: '#FFDE59',
          userStories: [
            {
              tempId: 'us-1',
              title: 'Historia válida 1',
              description: 'Desc',
              acceptanceCriteria: ['AC1'],
              storyPoints: 3,
              priority: 'high',
              tasks: [
                {
                  tempId: 't-1',
                  title: 'Tarea válida',
                  description: 'Desc',
                  priority: 'high',
                  storyPoints: 2,
                  estimatedMinutes: 30,
                },
                {
                  tempId: 't-2',
                  // Triggers TypeError on .trim() after ep-1, us-1, and t-1 were inserted
                  title: undefined as unknown as string,
                  description: 'Debe provocar rollback',
                  priority: 'medium',
                  storyPoints: 1,
                  estimatedMinutes: 15,
                },
              ],
            },
          ],
        },
      ],
    } as BacklogDraft;

    expect(() =>
      commitBacklogDraft({
        projectId: project.id,
        draft: badDraft,
      })
    ).toThrow();

    const reloaded = getProjectById(project.id);
    expect(reloaded?.sprintGoal).toBeNull();
    expect(listEpics(project.id)).toHaveLength(0);
    expect(listUserStories(project.id)).toHaveLength(0);
    expect(listTasks({ projectId: project.id })).toHaveLength(0);
  });

  it('computes WIP limits accurately and reorders columns transactionally', () => {
    const project = createProject({
      name: 'Kanban WIP & Reorder',
      description: 'Probar WIP summary y compactación de posiciones.',
      wipLimit: 2,
    });

    const t1 = createTask({
      projectId: project.id,
      title: 'Tarea 1',
      status: 'todo',
    });
    const t2 = createTask({
      projectId: project.id,
      title: 'Tarea 2',
      status: 'todo',
    });
    const t3 = createTask({
      projectId: project.id,
      title: 'Tarea 3',
      status: 'todo',
    });

    expect([t1.position, t2.position, t3.position]).toEqual([0, 1, 2]);

    // Reorder within same column: move t3 to position 0
    const movedWithin = updateTaskWithReorder(t3.id, { position: 0 });
    expect(movedWithin?.position).toBe(0);

    const todoOrdered = listTasks({ projectId: project.id, status: 'todo' });
    expect(todoOrdered.map((t) => [t.id, t.position])).toEqual([
      [t3.id, 0],
      [t1.id, 1],
      [t2.id, 2],
    ]);

    // Initial WIP summary: 0 / 2 -> not exceeded
    let wip = getWipSummary(project.id);
    expect(wip).toMatchObject({
      inProgressCount: 0,
      wipLimit: 2,
      exceeded: false,
      projectId: project.id,
      blockedByColumn: null,
    });
    expect(wip.columnCounts).toBeTypeOf('object');

    // Move t3 and t1 to in_progress -> 2 / 2 -> not exceeded
    updateTaskWithReorder(t3.id, { status: 'in_progress', position: 0 });
    updateTaskWithReorder(t1.id, { status: 'in_progress', position: 0 });

    wip = getWipSummary(project.id);
    expect(wip.inProgressCount).toBe(2);
    expect(wip.exceeded).toBe(false);

    // Source column (`todo`) positions must be compacted to [0] for remaining t2
    const remainingTodo = listTasks({ projectId: project.id, status: 'todo' });
    expect(remainingTodo.map((t) => [t.id, t.position])).toEqual([[t2.id, 0]]);

    // Target column (`in_progress`) has t1 at 0, t3 at 1
    const inProgressTasks = listTasks({
      projectId: project.id,
      status: 'in_progress',
    });
    expect(inProgressTasks.map((t) => [t.id, t.position])).toEqual([
      [t1.id, 0],
      [t3.id, 1],
    ]);

    // Sprint 2 Hard WIP Enforcement: moving t2 into full in_progress (2/2) MUST throw 409
    let caughtError: unknown = null;
    try {
      updateTaskWithReorder(t2.id, { status: 'in_progress' });
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(WipLimitExceededError);
    expect(caughtError).toMatchObject({
      statusCode: 409,
      code: 'WIP_LIMIT_REACHED',
    });

    // Also creating directly into in_progress when full MUST throw 409
    expect(() =>
      createTask({
        projectId: project.id,
        title: 'Tarea extra en progreso',
        status: 'in_progress',
      })
    ).toThrowError(WipLimitExceededError);

    // t2 remains in todo and inProgressCount stays at 2/2
    expect(getTaskById(t2.id)?.status).toBe('todo');
    wip = getWipSummary(project.id);
    expect(wip.inProgressCount).toBe(2);
    expect(wip.wipLimit).toBe(2);
    expect(wip.exceeded).toBe(false);

    // Global WIP summary uses defaultWipLimit (3)
    const globalWip = getWipSummary();
    expect(globalWip.projectId).toBeNull();
    expect(globalWip.inProgressCount).toBe(2);
    expect(globalWip.wipLimit).toBe(3);
    expect(globalWip.exceeded).toBe(false);

    expect(deleteTask(t2.id)).toBe(true);
    expect(getTaskById(t2.id)).toBeNull();
  });

  it('allows moving between sub-columns inside in_progress at WIP limit and enforces sub-column wipLimit', () => {
    const project = createProject({
      name: 'Sub-Column WIP',
      description: 'Dev Flow con sub-columnas dentro de in_progress.',
      wipLimit: 2,
    });

    const treeInput: KanbanColumnInput[] = [
      { key: 'backlog', label: 'Backlog', category: 'backlog', accent: '#FF5C8A' },
      { key: 'todo', label: 'Por hacer', category: 'todo', accent: '#FFE500' },
      {
        key: 'in_progress',
        label: 'En progreso',
        category: 'in_progress',
        accent: '#00E5FF',
        children: [
          {
            key: 'in_dev',
            label: 'In Development',
            category: 'in_progress',
            accent: '#00E5FF',
          },
          {
            key: 'in_qa',
            label: 'In QA',
            category: 'in_progress',
            accent: '#A3E635',
            wipLimit: 1,
          },
          {
            key: 'in_tech_review',
            label: 'In TechReview',
            category: 'in_progress',
            accent: '#C084FC',
          },
        ],
      },
      { key: 'blocked', label: 'Bloqueado', category: 'blocked', accent: '#C084FC' },
      { key: 'done', label: 'Hecho', category: 'done', accent: '#A3E635' },
    ];

    const savedTree = saveKanbanColumns(project.id, treeInput);
    const inProgressParent = savedTree.find((c) => c.key === 'in_progress');
    expect(inProgressParent?.children).toHaveLength(3);

    const colInDev = inProgressParent!.children.find((c) => c.key === 'in_dev')!;
    const colInQa = inProgressParent!.children.find((c) => c.key === 'in_qa')!;
    const colInTech = inProgressParent!.children.find(
      (c) => c.key === 'in_tech_review'
    )!;

    // Fill project WIP to 2/2 inside In Development
    const t1 = createTask({
      projectId: project.id,
      title: 'Feature A',
      columnId: colInDev.id,
    });
    const t2 = createTask({
      projectId: project.id,
      title: 'Feature B',
      columnId: colInDev.id,
    });
    const t3 = createTask({
      projectId: project.id,
      title: 'Feature C',
      status: 'todo',
    });

    expect(getWipSummary(project.id).inProgressCount).toBe(2);

    // Moving t1 from In Development -> In QA is ALLOWED even though project WIP is 2/2
    const movedToQa = updateTaskWithReorder(t1.id, { columnId: colInQa.id });
    expect(movedToQa?.status).toBe('in_progress');
    expect(movedToQa?.columnId).toBe(colInQa.id);
    expect(movedToQa?.columnLabel).toBe('In QA');

    // Moving t2 from In Development -> In QA MUST be BLOCKED because In QA has wipLimit: 1
    let qaError: unknown = null;
    try {
      updateTaskWithReorder(t2.id, { columnId: colInQa.id });
    } catch (err) {
      qaError = err;
    }
    expect(qaError).toBeInstanceOf(WipLimitExceededError);
    expect(qaError).toMatchObject({
      statusCode: 409,
      code: 'WIP_LIMIT_REACHED',
      wipSummary: expect.objectContaining({
        blockedByColumn: 'In QA',
      }),
    });

    // Moving t2 from In Development -> In TechReview (no sub-limit) is ALLOWED
    const movedToTech = updateTaskWithReorder(t2.id, { columnId: colInTech.id });
    expect(movedToTech?.columnId).toBe(colInTech.id);
    expect(movedToTech?.columnLabel).toBe('In TechReview');

    // Moving t3 from To Do -> In TechReview MUST be BLOCKED because project WIP is 2/2
    expect(() =>
      updateTaskWithReorder(t3.id, { columnId: colInTech.id })
    ).toThrowError(WipLimitExceededError);
  });

  it('supports 2-level and 3-level Kanban column trees and migrates tasks when sub-columns are added or deleted', () => {
    const project = createProject({
      name: 'Multi-Level Migration',
      description: 'Verificar migración automática al cambiar árbol de columnas.',
      wipLimit: 5,
    });

    // Initially uses global flat columns (col-in_progress)
    const taskInParent = createTask({
      projectId: project.id,
      title: 'Tarea en columna padre',
      status: 'in_progress',
    });
    expect(taskInParent.columnId).toBe('col-in_progress');

    // Save 3-level tree where In Progress -> Engineering -> [Coding, Review]
    const tree3Level: KanbanColumnInput[] = [
      { key: 'backlog', label: 'Backlog', category: 'backlog', accent: '#FF5C8A' },
      { key: 'todo', label: 'Por hacer', category: 'todo', accent: '#FFE500' },
      {
        id: 'col-in_progress',
        key: 'in_progress',
        label: 'En progreso',
        category: 'in_progress',
        accent: '#00E5FF',
        children: [
          {
            key: 'engineering',
            label: 'Engineering',
            category: 'in_progress',
            accent: '#00E5FF',
            children: [
              {
                key: 'coding',
                label: 'Coding',
                category: 'in_progress',
                accent: '#00E5FF',
              },
              {
                key: 'review',
                label: 'Review',
                category: 'in_progress',
                accent: '#C084FC',
              },
            ],
          },
          {
            key: 'qa_stage',
            label: 'QA Stage',
            category: 'in_progress',
            accent: '#A3E635',
          },
        ],
      },
      { key: 'blocked', label: 'Bloqueado', category: 'blocked', accent: '#C084FC' },
      { key: 'done', label: 'Hecho', category: 'done', accent: '#A3E635' },
    ];

    const saved3 = saveKanbanColumns(project.id, tree3Level);
    const inProgNode = saved3.find((c) => c.key === 'in_progress')!;
    expect(inProgNode.children).toHaveLength(2);
    const engNode = inProgNode.children.find((c) => c.key === 'engineering')!;
    expect(engNode.children).toHaveLength(2);

    const codingLeaf = engNode.children.find((c) => c.key === 'coding')!;
    const qaLeaf = inProgNode.children.find((c) => c.key === 'qa_stage')!;

    // taskInParent must have migrated automatically to first leaf under In Progress ('Coding')
    const migrated1 = getTaskById(taskInParent.id);
    expect(migrated1?.columnId).toBe(codingLeaf.id);
    expect(migrated1?.columnLabel).toBe('Coding');

    // Move task to QA Stage, then delete QA Stage when saving a 2-level tree
    updateTaskWithReorder(taskInParent.id, { columnId: qaLeaf.id });
    expect(getTaskById(taskInParent.id)?.columnLabel).toBe('QA Stage');

    const tree2LevelReduced: KanbanColumnInput[] = [
      { key: 'backlog', label: 'Backlog', category: 'backlog', accent: '#FF5C8A' },
      { key: 'todo', label: 'Por hacer', category: 'todo', accent: '#FFE500' },
      {
        key: 'in_progress',
        label: 'En progreso',
        category: 'in_progress',
        accent: '#00E5FF',
        children: [
          {
            key: 'active_dev',
            label: 'Active Dev',
            category: 'in_progress',
            accent: '#00E5FF',
          },
        ],
      },
      { key: 'blocked', label: 'Bloqueado', category: 'blocked', accent: '#C084FC' },
      { key: 'done', label: 'Hecho', category: 'done', accent: '#A3E635' },
    ];

    const saved2 = saveKanbanColumns(project.id, tree2LevelReduced);
    const activeDevLeaf = saved2.find((c) => c.key === 'in_progress')!.children[0]!;

    // Task previously in deleted 'QA Stage' must migrate cleanly to 'Active Dev'
    const migratedAfterDelete = getTaskById(taskInParent.id);
    expect(migratedAfterDelete?.columnId).toBe(activeDevLeaf.id);
    expect(migratedAfterDelete?.columnLabel).toBe('Active Dev');
    expect(getKanbanColumnTree(project.id)).toHaveLength(5);
  });

  it('supports soft-delete and restore for Epics, User Stories, and Tasks with WIP-safe fallback to todo', () => {
    const project = createProject({
      name: 'Trash & Restore Project',
      description: 'Probar soft-delete, papelera y restore seguro.',
      wipLimit: 1,
    });

    const committed = commitBacklogDraft({
      projectId: project.id,
      draft: {
        sprintGoal: 'Probar papelera',
        epics: [
          {
            tempId: 'e1',
            title: 'Épica Borrable',
            description: 'Desc',
            color: '#FFE500',
            userStories: [
              {
                tempId: 's1',
                title: 'Historia 1',
                description: 'Desc',
                acceptanceCriteria: ['AC1'],
                storyPoints: 3,
                priority: 'high',
                tasks: [
                  {
                    tempId: 't1',
                    title: 'Tarea en curso original',
                    description: 'Estaba in_progress',
                    priority: 'high',
                    storyPoints: 2,
                    estimatedHours: 2,
                    estimatedMinutes: 120,
                    status: 'in_progress',
                  },
                  {
                    tempId: 't2',
                    title: 'Tarea en todo',
                    description: 'Estaba todo',
                    priority: 'medium',
                    storyPoints: 1,
                    estimatedHours: 1,
                    estimatedMinutes: 60,
                    status: 'todo',
                  },
                ],
              },
            ],
          },
        ],
      },
    });

    const epic = committed.epics[0]!;
    const story = committed.userStories[0]!;
    const taskInProg = committed.tasks.find((t) => t.status === 'in_progress')!;
    const taskTodo = committed.tasks.find((t) => t.status === 'todo')!;

    // 1. Soft-delete single task and restore while WIP has space
    expect(softDeleteTask(taskTodo.id)).toBe(true);
    expect(getTaskById(taskTodo.id)).toBeNull();
    expect(listProjectTrash(project.id).tasks.map((t) => t.id)).toContain(
      taskTodo.id
    );
    const restoredTodo = restoreTask(taskTodo.id);
    expect(restoredTodo?.restoredToTodo).toBe(false);
    expect(restoredTodo?.task.status).toBe('todo');

    // 2. Soft-delete taskInProg, fill WIP (1/1) with another task, then restore taskInProg -> safely moves to 'todo'
    expect(softDeleteTask(taskInProg.id)).toBe(true);
    const blockerTask = createTask({
      projectId: project.id,
      title: 'Ocupando slot WIP',
      status: 'in_progress',
    });
    expect(getWipSummary(project.id).inProgressCount).toBe(1);

    const restoredWithFullWip = restoreTask(taskInProg.id);
    expect(restoredWithFullWip).not.toBeNull();
    expect(restoredWithFullWip?.restoredToTodo).toBe(true);
    expect(restoredWithFullWip?.task.status).toBe('todo');
    expect(restoredWithFullWip?.task.deletedAt).toBeNull();

    // Free WIP and move taskInProg back to in_progress for Epic/Story tests
    expect(softDeleteTask(blockerTask.id)).toBe(true);
    updateTaskWithReorder(taskInProg.id, { status: 'in_progress' });

    // 3. Soft-delete User Story cascades to its tasks, restoreUserStory restores both
    expect(softDeleteUserStory(story.id)).toBe(true);
    expect(listUserStories(project.id)).toHaveLength(0);
    expect(listTasks({ projectId: project.id })).toHaveLength(0);
    const trashAfterStory = listProjectTrash(project.id);
    expect(trashAfterStory.userStories).toHaveLength(1);
    expect(trashAfterStory.tasks.length).toBeGreaterThanOrEqual(2);
    for (const trashedTask of trashAfterStory.tasks) {
      assertPlainPrototype(trashedTask, 'trashed task');
    }

    const restoredStoryRes = restoreUserStory(story.id);
    expect(restoredStoryRes?.userStory.id).toBe(story.id);
    expect(restoredStoryRes?.restoredTasksCount).toBe(2);
    expect(listUserStories(project.id)).toHaveLength(1);

    // 4. Soft-delete Epic cascades to story + tasks, restoreEpic restores all safely even when WIP is full
    expect(softDeleteEpic(epic.id)).toBe(true);
    expect(listEpics(project.id)).toHaveLength(0);
    expect(listUserStories(project.id)).toHaveLength(0);
    expect(listTasks({ projectId: project.id })).toHaveLength(0);

    // Occupy WIP=1 before restoring Epic
    createTask({
      projectId: project.id,
      title: 'Otro trabajo ocupando WIP',
      status: 'in_progress',
    });

    const restoredEpicRes = restoreEpic(epic.id);
    expect(restoredEpicRes?.epic.id).toBe(epic.id);
    expect(restoredEpicRes?.restoredStoriesCount).toBe(1);
    expect(restoredEpicRes?.restoredTasksCount).toBe(2);
    expect(restoredEpicRes?.movedToTodoCount).toBe(1);
    expect(getTaskById(taskInProg.id)?.status).toBe('todo');
  });

  it('synchronizes estimatedHours and estimatedMinutes bidirectionally across create, update, and commit', () => {
    const project = createProject({
      name: 'Duration Sync',
      description: 'Validar sincronización bidireccional horas <-> minutos.',
    });

    const tByHours = createTask({
      projectId: project.id,
      title: 'Por horas',
      estimatedHours: 2.5,
    });
    expect(tByHours.estimatedHours).toBe(2.5);
    expect(tByHours.estimatedMinutes).toBe(150);

    const tByMinutes = createTask({
      projectId: project.id,
      title: 'Por minutos',
      estimatedMinutes: 90,
    });
    expect(tByMinutes.estimatedHours).toBe(1.5);
    expect(tByMinutes.estimatedMinutes).toBe(90);

    const updatedHours = updateTaskWithReorder(tByHours.id, {
      estimatedHours: 3.5,
    });
    expect(updatedHours?.estimatedHours).toBe(3.5);
    expect(updatedHours?.estimatedMinutes).toBe(210);

    const updatedMinutes = updateTaskWithReorder(tByMinutes.id, {
      estimatedMinutes: 45,
    });
    expect(updatedMinutes?.estimatedHours).toBe(0.75);
    expect(updatedMinutes?.estimatedMinutes).toBe(45);

    const committed = commitBacklogDraft({
      projectId: project.id,
      draft: {
        sprintGoal: 'Sync horas',
        epics: [
          {
            tempId: 'ep-sync',
            title: 'Épica Sync',
            description: 'Desc',
            color: '#00E5FF',
            userStories: [
              {
                tempId: 'us-sync',
                title: 'US Sync',
                description: 'Desc',
                acceptanceCriteria: ['AC1'],
                storyPoints: 2,
                priority: 'medium',
                tasks: [
                  {
                    tempId: 'ts-1',
                    title: 'Draft por horas',
                    description: 'Desc',
                    priority: 'medium',
                    storyPoints: 2,
                    estimatedHours: 4,
                    estimatedMinutes: 60, // hours takes precedence when provided
                    status: 'backlog',
                  },
                  {
                    tempId: 'ts-2',
                    title: 'Draft solo minutos',
                    description: 'Desc',
                    priority: 'low',
                    storyPoints: 1,
                    estimatedMinutes: 30,
                    status: 'todo',
                  },
                ],
              },
            ],
          },
        ],
      },
    });

    const draftByHours = committed.tasks.find(
      (t) => t.title === 'Draft por horas'
    );
    const draftByMinutes = committed.tasks.find(
      (t) => t.title === 'Draft solo minutos'
    );
    expect(draftByHours?.estimatedHours).toBe(4);
    expect(draftByHours?.estimatedMinutes).toBe(240);
    expect(draftByMinutes?.estimatedHours).toBe(0.5);
    expect(draftByMinutes?.estimatedMinutes).toBe(30);
  });

  it('creates schedule blocks for every selected day in a single batch', () => {
    const result = batchCreateScheduleBlocks({
      days: [1, 3],
      startTime: '08:00',
      endTime: '09:00',
      blockType: 'flexible',
      label: 'Rutina matinal',
    });

    expect(result.createdBlocks).toHaveLength(2);
    expect(result.createdBlocks.map((b) => b.dayOfWeek).sort()).toEqual([1, 3]);
    expect(
      result.blocks.filter((b) => b.label === 'Rutina matinal')
    ).toHaveLength(2);
  });

  it('rolls back every cut and insert of the batch when one day fails', () => {
    const db = getDb();
    const before = listScheduleBlocks();

    db.exec(`
      CREATE TRIGGER fail_batch_day BEFORE INSERT ON life_schedule_blocks
      WHEN NEW.day_of_week = 3
      BEGIN SELECT RAISE(ABORT, 'forced batch failure'); END;
    `);

    expect(() =>
      batchCreateScheduleBlocks({
        days: [1, 3],
        startTime: '08:00',
        endTime: '10:00',
        blockType: 'flexible',
        label: 'Lote atómico',
      })
    ).toThrow(/forced batch failure/);

    db.exec('DROP TRIGGER fail_batch_day');

    const after = listScheduleBlocks();
    expect(after).toHaveLength(before.length);
    expect(after.filter((b) => b.label === 'Lote atómico')).toHaveLength(0);
    expect(
      after
        .map((b) => `${b.id}:${b.startTime}-${b.endTime}`)
        .sort()
    ).toEqual(
      before
        .map((b) => `${b.id}:${b.startTime}-${b.endTime}`)
        .sort()
    );
    const empresaDay1 = after.filter(
      (b) => b.dayOfWeek === 1 && b.blockType === 'empresa'
    );
    expect(empresaDay1.map((b) => b.startTime)).toContain('09:00');
  });

  it('cuts a range only on the selected days and keeps other days intact', () => {
    const result = cutScheduleRange({
      days: [2],
      startTime: '09:00',
      endTime: '10:00',
    });

    expect(result.affectedCount).toBe(1);
    const empresaDay2 = result.blocks
      .filter((b) => b.dayOfWeek === 2 && b.blockType === 'empresa')
      .map((b) => `${b.startTime}-${b.endTime}`);
    expect(empresaDay2).toEqual(['10:00-14:00', '15:00-18:00']);

    const empresaDay1 = result.blocks
      .filter((b) => b.dayOfWeek === 1 && b.blockType === 'empresa')
      .map((b) => `${b.startTime}-${b.endTime}`);
    expect(empresaDay1).toEqual(['09:00-14:00', '15:00-18:00']);
  });

  it('trims overnight blocks when the cut omits blockTypes and keeps metadata', () => {
    const result = cutScheduleRange({
      days: [0],
      startTime: '00:00',
      endTime: '07:00',
    });

    expect(result.affectedCount).toBe(1);
    const sleepDay6 = result.blocks.filter(
      (b) => b.dayOfWeek === 6 && b.blockType === 'sleep'
    );
    expect(sleepDay6).toHaveLength(1);
    expect(sleepDay6[0].id).toBe('sched-sleep-d6');
    expect(sleepDay6[0].startTime).toBe('23:00');
    expect(sleepDay6[0].endTime).toBe('24:00');
    expect(sleepDay6[0].isProtected).toBe(true);
    expect(sleepDay6[0].label).toBe('Sueño protegido');

    const sleepDay0 = result.blocks
      .filter((b) => b.dayOfWeek === 0 && b.blockType === 'sleep')
      .map((b) => `${b.startTime}-${b.endTime}`);
    expect(sleepDay0).toEqual(['23:00-07:00']);

    const sleepDay1 = result.blocks
      .filter((b) => b.dayOfWeek === 1 && b.blockType === 'sleep')
      .map((b) => `${b.startTime}-${b.endTime}`);
    expect(sleepDay1).toEqual(['23:00-07:00']);
  });

  it('splits an overnight block into same-day pieces when the cut falls inside it', () => {
    const result = cutScheduleRange({
      days: [0],
      startTime: '02:00',
      endTime: '03:00',
    });

    expect(result.affectedCount).toBe(1);
    const sleepPieces = result.blocks
      .filter((b) => b.dayOfWeek === 0 && b.blockType === 'sleep')
      .map((b) => `${b.startTime}-${b.endTime}`)
      .sort();
    expect(sleepPieces).toEqual(['00:00-02:00', '03:00-07:00', '23:00-07:00']);

    const sleepDay6 = result.blocks
      .filter((b) => b.dayOfWeek === 6 && b.blockType === 'sleep')
      .map((b) => `${b.startTime}-${b.endTime}`);
    expect(sleepDay6).toEqual(['23:00-24:00']);
  });

  it('rejects painting Tuesday 00:00–02:00 over the Monday protected tail', () => {
    const before = listScheduleBlocks();

    expect(() =>
      batchCreateScheduleBlocks({
        days: [1],
        startTime: '00:00',
        endTime: '02:00',
        blockType: 'flexible',
        label: 'Madrugada invasiva',
      })
    ).toThrow(ProtectedBlockOverlapError);

    const after = listScheduleBlocks();
    expect(after).toHaveLength(before.length);
    expect(after.filter((b) => b.label === 'Madrugada invasiva')).toHaveLength(0);
    expect(after.find((b) => b.id === 'sched-sleep-d0')?.endTime).toBe('07:00');
  });

  it('rejects painting Monday 00:00–02:00 over the Sunday protected tail', () => {
    const before = listScheduleBlocks();

    expect(() =>
      batchCreateScheduleBlocks({
        days: [0],
        startTime: '00:00',
        endTime: '02:00',
        blockType: 'flexible',
        label: 'Madrugada dominical',
      })
    ).toThrow(ProtectedBlockOverlapError);

    const after = listScheduleBlocks();
    expect(after).toHaveLength(before.length);
    expect(after.filter((b) => b.label === 'Madrugada dominical')).toHaveLength(0);
    expect(after.find((b) => b.id === 'sched-sleep-d6')?.endTime).toBe('07:00');
  });

  it('cuts the Tuesday tail of the Monday block and keeps Tuesday night intact', () => {
    const result = cutScheduleRange({
      days: [1],
      startTime: '00:00',
      endTime: '07:00',
    });

    expect(result.affectedCount).toBe(1);
    const monday = result.blocks.filter((b) => b.id === 'sched-sleep-d0');
    expect(monday).toHaveLength(1);
    expect(monday[0].dayOfWeek).toBe(0);
    expect(monday[0].startTime).toBe('23:00');
    expect(monday[0].endTime).toBe('24:00');
    expect(monday[0].isProtected).toBe(true);
    expect(monday[0].label).toBe('Sueño protegido');
    expect(
      result.blocks
        .filter((b) => b.dayOfWeek === 1 && b.blockType === 'sleep')
        .map((b) => `${b.startTime}-${b.endTime}`)
    ).toEqual(['23:00-07:00']);
  });

  it('cuts only the clicked continuation segment of an overnight block', () => {
    const result = cutScheduleRange({
      days: [1],
      startTime: '00:00',
      endTime: '07:00',
      blockTypes: ['sleep'],
    });

    expect(result.affectedCount).toBe(1);
    const monday = result.blocks.filter((b) => b.id === 'sched-sleep-d0');
    expect(monday).toHaveLength(1);
    expect(monday[0].dayOfWeek).toBe(0);
    expect(monday[0].startTime).toBe('23:00');
    expect(monday[0].endTime).toBe('24:00');
    expect(
      result.blocks
        .filter((b) => b.dayOfWeek === 1 && b.blockType === 'sleep')
        .map((b) => `${b.startTime}-${b.endTime}`)
    ).toEqual(['23:00-07:00']);
  });

  it('cuts only the clicked head segment of an overnight block', () => {
    const result = cutScheduleRange({
      days: [0],
      startTime: '23:00',
      endTime: '24:00',
      blockTypes: ['sleep'],
    });

    expect(result.affectedCount).toBe(1);
    const monday = result.blocks.filter((b) => b.id === 'sched-sleep-d0');
    expect(monday).toHaveLength(1);
    expect(monday[0].dayOfWeek).toBe(1);
    expect(monday[0].startTime).toBe('00:00');
    expect(monday[0].endTime).toBe('07:00');
    expect(
      result.blocks
        .filter((b) => b.dayOfWeek === 1 && b.blockType === 'sleep')
        .map((b) => `${b.startTime}-${b.endTime}`)
        .sort()
    ).toEqual(['00:00-07:00', '23:00-07:00']);
  });

  it('cuts only the block id given and leaves an overlapping same-type block untouched', () => {
    const target = createScheduleBlock({
      dayOfWeek: 2,
      startTime: '22:00',
      endTime: '06:00',
      blockType: 'sleep',
      label: 'Sueño A',
    });
    const twin = createScheduleBlock({
      dayOfWeek: 2,
      startTime: '23:00',
      endTime: '07:00',
      blockType: 'sleep',
      label: 'Sueño B',
    });
    const twinBefore = listScheduleBlocks().find((b) => b.id === twin.id);

    const result = cutScheduleRange({
      days: [3],
      startTime: '00:00',
      endTime: '06:00',
      blockTypes: ['sleep'],
      blockId: target.id,
    });

    expect(result.affectedCount).toBe(1);
    const trimmed = result.blocks.filter((b) => b.id === target.id);
    expect(trimmed).toHaveLength(1);
    expect(trimmed[0].dayOfWeek).toBe(2);
    expect(trimmed[0].startTime).toBe('22:00');
    expect(trimmed[0].endTime).toBe('24:00');
    expect(result.blocks.find((b) => b.id === twin.id)).toEqual(twinBefore);
  });

  it('keeps the unfiltered cut behaviour when blockId is omitted', () => {
    const first = createScheduleBlock({
      dayOfWeek: 2,
      startTime: '22:00',
      endTime: '06:00',
      blockType: 'sleep',
      label: 'Sueño A',
    });
    const second = createScheduleBlock({
      dayOfWeek: 2,
      startTime: '23:00',
      endTime: '07:00',
      blockType: 'sleep',
      label: 'Sueño B',
    });

    const result = cutScheduleRange({
      days: [3],
      startTime: '00:00',
      endTime: '06:00',
      blockTypes: ['sleep'],
    });

    expect(result.affectedCount).toBe(3);
    expect(result.blocks.find((b) => b.id === first.id)?.endTime).toBe('24:00');
    expect(result.blocks.find((b) => b.id === second.id)?.endTime).toBe('24:00');
    expect(result.blocks.find((b) => b.id === 'sched-sleep-d2')?.endTime).toBe(
      '24:00'
    );
  });

  it('does not touch any block when blockId does not exist', () => {
    const snapshot = listScheduleBlocks()
      .map((b) => `${b.id}:${b.dayOfWeek}:${b.startTime}-${b.endTime}:${b.updatedAt}`)
      .sort();

    const result = cutScheduleRange({
      days: [1],
      startTime: '00:00',
      endTime: '07:00',
      blockTypes: ['sleep'],
      blockId: 'sched-missing',
    });

    expect(result.affectedCount).toBe(0);
    expect(
      listScheduleBlocks()
        .map((b) => `${b.id}:${b.dayOfWeek}:${b.startTime}-${b.endTime}:${b.updatedAt}`)
        .sort()
    ).toEqual(snapshot);
  });

  it('rejects an update that invades the protected tail of the previous day', () => {
    const created = createScheduleBlock({
      dayOfWeek: 1,
      startTime: '10:00',
      endTime: '11:00',
      blockType: 'flexible',
      label: 'Franja diurna',
    });
    const snapshot = listScheduleBlocks()
      .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.updatedAt}`)
      .sort();

    expect(() =>
      updateScheduleBlock(created.id, { startTime: '00:00', endTime: '02:00' })
    ).toThrow(ProtectedBlockOverlapError);

    expect(
      listScheduleBlocks()
        .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.updatedAt}`)
        .sort()
    ).toEqual(snapshot);
  });

  it('reports ambiguous stored intervals instead of deleting protected time', () => {
    getDb()
      .prepare(
        "UPDATE life_schedule_blocks SET end_time = start_time WHERE id = 'sched-sleep-d3'"
      )
      .run();

    let caught: unknown = null;
    try {
      cutScheduleRange({ days: [3], startTime: '00:00', endTime: '01:00' });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ScheduleIntervalError);
    expect((caught as ScheduleIntervalError).message).toContain('ambiguo');
    expect(
      listScheduleBlocks().find((b) => b.id === 'sched-sleep-d2')?.endTime
    ).toBe('07:00');
    expect(
      listScheduleBlocks().find((b) => b.id === 'sched-sleep-d3')?.endTime
    ).toBe('23:00');
  });

  it('rejects the whole paint batch when it overlaps a protected block', () => {
    const before = listScheduleBlocks();

    expect(() =>
      batchCreateScheduleBlocks({
        days: [1, 2],
        startTime: '13:30',
        endTime: '15:30',
        blockType: 'flexible',
        label: 'Pintura invasiva',
      })
    ).toThrow(ProtectedBlockOverlapError);

    const after = listScheduleBlocks();
    expect(after).toHaveLength(before.length);
    expect(after.filter((b) => b.label === 'Pintura invasiva')).toHaveLength(0);
    const lunchDay1 = after.find(
      (b) => b.dayOfWeek === 1 && b.blockType === 'meal' && b.startTime === '14:00'
    );
    expect(lunchDay1?.endTime).toBe('15:00');
  });

  it('allows an explicit cut to trim protected blocks on the selected day', () => {
    const result = cutScheduleRange({
      days: [1],
      startTime: '14:00',
      endTime: '15:00',
    });

    expect(result.affectedCount).toBe(1);
    expect(
      result.blocks.filter(
        (b) => b.dayOfWeek === 1 && b.blockType === 'meal' && b.startTime === '14:00'
      )
    ).toHaveLength(0);
    expect(
      result.blocks.filter(
        (b) => b.dayOfWeek === 2 && b.blockType === 'meal' && b.startTime === '14:00'
      )
    ).toHaveLength(1);
  });

  it('updates a schedule block in place preserving untouched fields', () => {
    const created = createScheduleBlock({
      dayOfWeek: 2,
      startTime: '08:00',
      endTime: '09:00',
      blockType: 'flexible',
      label: 'Bloque editable',
      isProtected: false,
    });
    const before = listScheduleBlocks();
    const othersBefore = before
      .filter((b) => b.id !== created.id)
      .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.label}:${b.updatedAt}`)
      .sort();

    const updated = updateScheduleBlock(created.id, {
      label: 'Bloque renombrado',
      blockType: 'personal',
      endTime: '10:00',
    });

    expect(updated?.id).toBe(created.id);
    expect(updated?.dayOfWeek).toBe(2);
    expect(updated?.startTime).toBe('08:00');
    expect(updated?.endTime).toBe('10:00');
    expect(updated?.blockType).toBe('personal');
    expect(updated?.label).toBe('Bloque renombrado');
    expect(updated?.isProtected).toBe(false);
    expect(updated?.createdAt).toBe(created.createdAt);

    const after = listScheduleBlocks();
    expect(after).toHaveLength(before.length);
    expect(
      after
        .filter((b) => b.id !== created.id)
        .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.label}:${b.updatedAt}`)
        .sort()
    ).toEqual(othersBefore);
    expect(updateScheduleBlock('sched-missing', { label: 'x' })).toBeNull();
  });

  it('rejects a schedule update that invades another protected block without mutating data', () => {
    const created = createScheduleBlock({
      dayOfWeek: 1,
      startTime: '10:00',
      endTime: '11:00',
      blockType: 'flexible',
      label: 'Franja libre',
    });
    const snapshot = listScheduleBlocks()
      .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.label}:${b.updatedAt}`)
      .sort();

    let caught: unknown = null;
    try {
      updateScheduleBlock(created.id, { startTime: '13:30', endTime: '15:30' });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ProtectedBlockOverlapError);
    expect(caught).toMatchObject({
      statusCode: 409,
      code: 'PROTECTED_BLOCK_OVERLAP',
    });
    expect((caught as ProtectedBlockOverlapError).message).toContain('Comida');

    expect(
      listScheduleBlocks()
        .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.label}:${b.updatedAt}`)
        .sort()
    ).toEqual(snapshot);

    expect(() =>
      updateScheduleBlock(created.id, { startTime: '11:00', endTime: '11:00' })
    ).toThrowError(ScheduleIntervalError);
  });

  it('keeps 24:00 ends and overnight blocks intact when editing', () => {
    const trimmed = updateScheduleBlock('sched-sleep-d0', { endTime: '24:00' });
    expect(trimmed?.startTime).toBe('23:00');
    expect(trimmed?.endTime).toBe('24:00');
    expect(trimmed?.isProtected).toBe(true);
    expect(trimmed?.label).toBe('Sueño protegido');

    const relabeled = updateScheduleBlock('sched-sleep-d1', {
      label: 'Descanso nocturno',
    });
    expect(relabeled?.startTime).toBe('23:00');
    expect(relabeled?.endTime).toBe('07:00');
    expect(relabeled?.label).toBe('Descanso nocturno');

    const shifted = updateScheduleBlock('sched-sleep-d2', {
      startTime: '23:30',
    });
    expect(shifted?.startTime).toBe('23:30');
    expect(shifted?.endTime).toBe('07:00');
  });

  it('edits metadata of a block that already overlaps a protected block without touching others', () => {
    const created = createScheduleBlock({
      dayOfWeek: 3,
      startTime: '22:30',
      endTime: '06:30',
      blockType: 'flexible',
      label: 'Bloque nocturno',
      isProtected: false,
    });
    const othersBefore = listScheduleBlocks()
      .filter((b) => b.id !== created.id)
      .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.label}:${b.updatedAt}`)
      .sort();

    const updated = updateScheduleBlock(created.id, {
      label: 'Nocturno renombrado',
      blockType: 'personal',
      isProtected: true,
      startTime: '22:30',
      endTime: '06:30',
    });

    expect(updated?.id).toBe(created.id);
    expect(updated?.dayOfWeek).toBe(3);
    expect(updated?.startTime).toBe('22:30');
    expect(updated?.endTime).toBe('06:30');
    expect(updated?.label).toBe('Nocturno renombrado');
    expect(updated?.blockType).toBe('personal');
    expect(updated?.isProtected).toBe(true);
    expect(updated?.createdAt).toBe(created.createdAt);

    const after = listScheduleBlocks();
    expect(after).toHaveLength(othersBefore.length + 1);
    expect(
      after
        .filter((b) => b.id !== created.id)
        .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.label}:${b.updatedAt}`)
        .sort()
    ).toEqual(othersBefore);
  });

  it('still rejects moving a block that overlaps a protected block', () => {
    const created = createScheduleBlock({
      dayOfWeek: 3,
      startTime: '22:30',
      endTime: '06:30',
      blockType: 'flexible',
      label: 'Bloque nocturno',
      isProtected: false,
    });
    const snapshot = listScheduleBlocks()
      .map(
        (b) =>
          `${b.id}:${b.dayOfWeek}:${b.startTime}-${b.endTime}:${b.label}:${b.updatedAt}`
      )
      .sort();

    expect(() =>
      updateScheduleBlock(created.id, { startTime: '22:00' })
    ).toThrow(ProtectedBlockOverlapError);
    expect(() =>
      updateScheduleBlock(created.id, { dayOfWeek: 4 })
    ).toThrow(ProtectedBlockOverlapError);

    expect(
      listScheduleBlocks()
        .map(
          (b) =>
            `${b.id}:${b.dayOfWeek}:${b.startTime}-${b.endTime}:${b.label}:${b.updatedAt}`
        )
        .sort()
    ).toEqual(snapshot);
  });

  it('persists Kanban columns in canonical order and groups repeated categories', () => {
    const tree = saveKanbanColumns(null, [
      { key: 'done', label: 'Done', category: 'done', accent: '#000000' },
      {
        key: 'in-progress',
        label: 'In Progress',
        category: 'in_progress',
        accent: '#000000',
      },
      { key: 'todo-b', label: 'To Do B', category: 'todo', accent: '#000000' },
      { key: 'backlog', label: 'Backlog', category: 'backlog', accent: '#000000' },
      { key: 'todo-a', label: 'To Do A', category: 'todo', accent: '#000000' },
      { key: 'blocked', label: 'Blocked', category: 'blocked', accent: '#000000' },
    ]);

    expect(tree.map((n) => n.category)).toEqual([
      'backlog',
      'todo',
      'in_progress',
      'blocked',
      'done',
    ]);
    expect(tree[1].children.map((c) => c.label)).toEqual(['To Do B', 'To Do A']);
    expect(getKanbanColumnTree().map((n) => n.category)).toEqual([
      'backlog',
      'todo',
      'in_progress',
      'blocked',
      'done',
    ]);
  });
});
