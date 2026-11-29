import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { answerGlobalChat } from '@/lib/ai/chatbot';
import { closeDb, resetDbForTests } from '@/lib/db';
import {
  createProject,
  createScheduleBlock,
  createTask,
  listChatMessages,
  saveKanbanColumns,
} from '@/lib/db/repositories';

const originalDatabasePath = process.env.DATABASE_PATH;

describe('Global Chatbot engine (src/lib/ai/chatbot.ts)', () => {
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

  it('answers active tasks (with exact sub-column), pending To-Dos, WIP status, and schedule blocks from live SQLite', async () => {
    const project = createProject({
      name: 'Proyecto Chatbot Live',
      description: 'Validar respuestas factuales del chatbot contra SQLite.',
      contextTag: 'empresa',
      wipLimit: 2,
    });

    const columns = saveKanbanColumns(project.id, [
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
          },
        ],
      },
      { key: 'blocked', label: 'Bloqueado', category: 'blocked', accent: '#C084FC' },
      { key: 'done', label: 'Hecho', category: 'done', accent: '#A3E635' },
    ]);

    const inProgressNode = columns.find((c) => c.key === 'in_progress')!;
    const inDevCol = inProgressNode.children.find((c) => c.key === 'in_dev')!;

    createTask({
      projectId: project.id,
      columnId: inDevCol.id,
      title: 'Implementar OAuth2 PKCE',
      priority: 'high',
      estimatedHours: 3,
    });

    createTask({
      projectId: project.id,
      status: 'todo',
      title: 'Escribir checklist de despliegue',
      priority: 'medium',
      estimatedHours: 1.5,
    });

    const todayIndex = (new Date().getDay() + 6) % 7;
    createScheduleBlock({
      dayOfWeek: todayIndex,
      startTime: '16:00',
      endTime: '17:00',
      blockType: 'personal',
      label: 'Bloque Focus Chatbot QA',
      isProtected: false,
    });

    // 1. Active tasks -> must report exact Kanban sub-column 'In Development'
    const activeRes = await answerGlobalChat({
      message: '¿Qué tareas estoy haciendo ahora en progreso?',
      scopeProjectId: project.id,
      mode: 'auto',
    });
    expect(activeRes.assistantMessage.routeTier).toBe('fast_ml');
    expect(activeRes.assistantMessage.intent).toBe('active_tasks');
    expect(activeRes.assistantMessage.content).toContain(
      'Implementar OAuth2 PKCE'
    );
    expect(activeRes.assistantMessage.content).toContain('In Development');

    // 2. Pending To-Dos
    const todosRes = await answerGlobalChat({
      message: 'Muéstrame mis To-Dos pendientes por hacer',
      scopeProjectId: project.id,
      mode: 'auto',
    });
    expect(todosRes.assistantMessage.routeTier).toBe('fast_ml');
    expect(todosRes.assistantMessage.intent).toBe('todos');
    expect(todosRes.assistantMessage.content).toContain(
      'Escribir checklist de despliegue'
    );

    // 3. WIP status
    const wipRes = await answerGlobalChat({
      message: '¿Cómo va el límite WIP actual?',
      scopeProjectId: project.id,
      mode: 'fast',
    });
    expect(wipRes.assistantMessage.routeTier).toBe('fast_ml');
    expect(wipRes.assistantMessage.intent).toBe('wip_status');
    expect(wipRes.assistantMessage.content).toContain('1/2');
    expect(wipRes.assistantMessage.content).toContain('In Development');

    // 4. Schedule blocks from /schedule (life_schedule_blocks)
    const schedRes = await answerGlobalChat({
      message: '¿Cuál es mi horario disponible hoy y esta semana?',
      scopeProjectId: project.id,
      mode: 'auto',
    });
    expect(schedRes.assistantMessage.routeTier).toBe('fast_ml');
    expect(schedRes.assistantMessage.intent).toBe('schedule');
    expect(schedRes.assistantMessage.content).toContain(
      'Bloque Focus Chatbot QA'
    );
    expect(schedRes.assistantMessage.content).toContain('Sueño protegido');

    // Messages were persisted to chat_messages
    const history = listChatMessages(20, project.id);
    expect(history).toHaveLength(8);
  });
});
