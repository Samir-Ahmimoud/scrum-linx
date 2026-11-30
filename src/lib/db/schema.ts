import type { DatabaseSync } from 'node:sqlite';
import type { AiConfig, ScheduleBlockType, TaskStatus, UiConfig } from '@/types/scrum';

export function getDefaultAiConfig(): AiConfig {
  return {
    provider: 'ollama',
    baseUrl: process.env.OLLAMA_BASE_URL?.trim() || 'http://localhost:11434',
    largeModel: '',
    fastModel: '',
    fastModelEnabled: false,
    defaultWipLimit: 3,
  };
}

export function getDefaultUiConfig(): UiConfig {
  return {
    theme: 'light',
  };
}

function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all();
  for (const rawRow of rows) {
    const row = Object.assign({}, rawRow as Record<string, unknown>);
    if (String(row.name ?? '') === column) {
      return true;
    }
  }
  return false;
}

export function ensureSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      description TEXT NOT NULL,
      context_tag TEXT NOT NULL,
      priority TEXT NOT NULL,
      wip_limit INTEGER NOT NULL,
      status TEXT NOT NULL,
      sprint_goal TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_documents (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      extracted_text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS grill_sessions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      mode TEXT NOT NULL,
      status TEXT NOT NULL,
      current_round INTEGER NOT NULL,
      max_rounds INTEGER NOT NULL,
      messages_json TEXT NOT NULL,
      draft_backlog_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS epics (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      color TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      deleted_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_stories (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      epic_id TEXT REFERENCES epics(id) ON DELETE SET NULL,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      acceptance_criteria_json TEXT NOT NULL,
      story_points INTEGER NOT NULL,
      priority TEXT NOT NULL,
      deleted_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      epic_id TEXT REFERENCES epics(id) ON DELETE SET NULL,
      story_id TEXT REFERENCES user_stories(id) ON DELETE SET NULL,
      column_id TEXT,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL,
      priority TEXT NOT NULL,
      story_points INTEGER NOT NULL,
      estimated_minutes INTEGER NOT NULL,
      estimated_hours REAL,
      position INTEGER NOT NULL,
      ai_decision_meta_json TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mcp_connectors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      provider TEXT NOT NULL,
      transport TEXT NOT NULL,
      enabled INTEGER NOT NULL,
      config_json TEXT NOT NULL,
      last_status TEXT NOT NULL,
      last_checked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kanban_columns (
      id TEXT PRIMARY KEY,
      project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
      parent_id TEXT REFERENCES kanban_columns(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      label TEXT NOT NULL,
      category TEXT NOT NULL,
      accent TEXT NOT NULL,
      wip_limit INTEGER,
      sort_order INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS life_schedule_blocks (
      id TEXT PRIMARY KEY,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      block_type TEXT NOT NULL,
      label TEXT NOT NULL,
      is_protected INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_checkins (
      id TEXT PRIMARY KEY,
      project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      date_iso TEXT NOT NULL,
      did_yesterday TEXT NOT NULL,
      doing_today TEXT NOT NULL,
      blockers TEXT NOT NULL,
      energy_level INTEGER NOT NULL,
      timebox_seconds INTEGER NOT NULL,
      timebox_measured INTEGER,
      sm_summary TEXT NOT NULL,
      proposed_actions_json TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'fallback',
      sprint_id TEXT REFERENCES sprints(id) ON DELETE SET NULL,
      sprint_association_recorded INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fast_model_samples (
      id TEXT PRIMARY KEY,
      model_key TEXT NOT NULL,
      text TEXT NOT NULL,
      label TEXT NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fast_model_artifacts (
      model_key TEXT PRIMARY KEY,
      weights_json TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      trained_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      scope_project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      route_tier TEXT NOT NULL,
      intent TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sprints (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      goal TEXT NOT NULL,
      status TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      capacity_snapshot_json TEXT,
      commitment_json TEXT,
      burndown_baseline_json TEXT,
      activated_at TEXT,
      closed_at TEXT,
      rollover_sprint_id TEXT,
      report_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sprint_tasks (
      sprint_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      project_name TEXT NOT NULL,
      context_tag TEXT NOT NULL,
      title TEXT NOT NULL,
      status_at_activation TEXT NOT NULL,
      story_points INTEGER NOT NULL,
      estimated_hours REAL NOT NULL,
      status_at_close TEXT,
      added_at TEXT NOT NULL,
      PRIMARY KEY (sprint_id, task_id)
    );

    CREATE TABLE IF NOT EXISTS sprint_task_events (
      id TEXT PRIMARY KEY,
      sprint_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      story_points INTEGER NOT NULL,
      occurred_at TEXT NOT NULL,
      UNIQUE (sprint_id, task_id, from_status, to_status, occurred_at)
    );

    CREATE TABLE IF NOT EXISTS sprint_improvement_applications (
      id TEXT PRIMARY KEY,
      sprint_id TEXT NOT NULL,
      proposal_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      project_name TEXT NOT NULL,
      task_id TEXT NOT NULL,
      task_code TEXT NOT NULL,
      task_title TEXT NOT NULL,
      proposal_title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (sprint_id, proposal_id)
    );
  `);

  runColumnMigrations(db);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_project_documents_project
      ON project_documents(project_id);

    CREATE INDEX IF NOT EXISTS idx_grill_sessions_project
      ON grill_sessions(project_id, updated_at);

    CREATE INDEX IF NOT EXISTS idx_epics_project
      ON epics(project_id, sort_order);

    CREATE INDEX IF NOT EXISTS idx_user_stories_project
      ON user_stories(project_id, epic_id);

    CREATE INDEX IF NOT EXISTS idx_tasks_project_status_pos
      ON tasks(project_id, status, position);

    CREATE INDEX IF NOT EXISTS idx_tasks_status_pos
      ON tasks(status, position);

    CREATE INDEX IF NOT EXISTS idx_tasks_deleted
      ON tasks(deleted_at, project_id, status);

    CREATE INDEX IF NOT EXISTS idx_kanban_columns_project
      ON kanban_columns(project_id, parent_id, sort_order);

    CREATE INDEX IF NOT EXISTS idx_schedule_day
      ON life_schedule_blocks(day_of_week, start_time);

    CREATE INDEX IF NOT EXISTS idx_daily_checkins_date
      ON daily_checkins(date_iso, created_at);

    CREATE INDEX IF NOT EXISTS idx_chat_created
      ON chat_messages(created_at);

    CREATE INDEX IF NOT EXISTS idx_sprints_status
      ON sprints(status, created_at);

    CREATE UNIQUE INDEX IF NOT EXISTS idx_sprints_single_active
      ON sprints(status) WHERE status = 'active';

    CREATE INDEX IF NOT EXISTS idx_sprint_tasks_task
      ON sprint_tasks(task_id, sprint_id);

    CREATE INDEX IF NOT EXISTS idx_sprint_task_events_sprint
      ON sprint_task_events(sprint_id, occurred_at);
  `);

  seedInitialData(db);
}

function runColumnMigrations(db: DatabaseSync): void {
  if (!hasColumn(db, 'epics', 'deleted_at')) {
    db.exec('ALTER TABLE epics ADD COLUMN deleted_at TEXT;');
  }
  if (!hasColumn(db, 'user_stories', 'deleted_at')) {
    db.exec('ALTER TABLE user_stories ADD COLUMN deleted_at TEXT;');
  }
  if (!hasColumn(db, 'tasks', 'deleted_at')) {
    db.exec('ALTER TABLE tasks ADD COLUMN deleted_at TEXT;');
  }
  if (!hasColumn(db, 'tasks', 'column_id')) {
    db.exec('ALTER TABLE tasks ADD COLUMN column_id TEXT;');
  }
  if (!hasColumn(db, 'tasks', 'estimated_hours')) {
    db.exec('ALTER TABLE tasks ADD COLUMN estimated_hours REAL;');
  }
  if (!hasColumn(db, 'sprints', 'report_json')) {
    db.exec('ALTER TABLE sprints ADD COLUMN report_json TEXT;');
  }
  if (!hasColumn(db, 'sprints', 'burndown_baseline_json')) {
    db.exec('ALTER TABLE sprints ADD COLUMN burndown_baseline_json TEXT;');
  }
  if (!hasColumn(db, 'daily_checkins', 'timebox_measured')) {
    db.exec('ALTER TABLE daily_checkins ADD COLUMN timebox_measured INTEGER;');
  }
  if (!hasColumn(db, 'daily_checkins', 'sprint_id')) {
    db.exec(
      'ALTER TABLE daily_checkins ADD COLUMN sprint_id TEXT REFERENCES sprints(id) ON DELETE SET NULL;'
    );
  }
  if (!hasColumn(db, 'daily_checkins', 'sprint_association_recorded')) {
    db.exec(
      'ALTER TABLE daily_checkins ADD COLUMN sprint_association_recorded INTEGER;'
    );
  }

  db.exec(
    'UPDATE tasks SET estimated_hours = ROUND(estimated_minutes / 60.0, 2) WHERE estimated_hours IS NULL;'
  );
}

function seedInitialData(db: DatabaseSync): void {
  const now = new Date().toISOString();

  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO app_settings (key, value_json, updated_at)
    VALUES (?, ?, ?)
  `);

  insertSetting.run('ai_config', JSON.stringify(getDefaultAiConfig()), now);
  insertSetting.run('ui_config', JSON.stringify(getDefaultUiConfig()), now);

  const countRow = db
    .prepare('SELECT COUNT(*) AS count FROM mcp_connectors')
    .get() as { count?: number } | undefined;

  if (!countRow || Number(countRow.count ?? 0) === 0) {
    const insertConnector = db.prepare(`
      INSERT OR IGNORE INTO mcp_connectors (
        id, name, provider, transport, enabled, config_json, last_status, last_checked_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const connectors = [
      {
        id: 'mock-local',
        name: 'MCP Mock Local (Demo)',
        provider: 'mock-local',
        transport: 'mock',
        enabled: 1,
        config: {
          mode: 'simulated',
          description:
            'Servidor MCP local de demostración con herramientas de lectura e importación simulada al Kanban.',
        },
        lastStatus: 'connected',
        lastCheckedAt: now,
      },
      {
        id: 'azure-devops',
        name: 'Azure DevOps Boards',
        provider: 'azure-devops',
        transport: 'stdio',
        enabled: 0,
        config: {
          plannedSprint: 4,
          organization: '',
          project: '',
          notes: 'Planificado para Sprint 4 (US-17).',
        },
        lastStatus: 'planned_sprint_4',
        lastCheckedAt: null,
      },
      {
        id: 'outlook-m365',
        name: 'Outlook / Microsoft 365',
        provider: 'outlook-m365',
        transport: 'http-sse',
        enabled: 0,
        config: {
          plannedSprint: 4,
          scopes: ['Mail.Read', 'Calendars.Read', 'Mail.Send'],
          notes: 'Planificado para Sprint 4 (US-18).',
        },
        lastStatus: 'planned_sprint_4',
        lastCheckedAt: null,
      },
      {
        id: 'gmail-gcal',
        name: 'Gmail + Google Calendar',
        provider: 'gmail-gcal',
        transport: 'http-sse',
        enabled: 0,
        config: {
          plannedSprint: 4,
          scopes: ['gmail.readonly', 'calendar.readonly'],
          notes: 'Planificado para Sprint 4 (US-18).',
        },
        lastStatus: 'planned_sprint_4',
        lastCheckedAt: null,
      },
    ];

    for (const c of connectors) {
      insertConnector.run(
        c.id,
        c.name,
        c.provider,
        c.transport,
        c.enabled,
        JSON.stringify(c.config),
        c.lastStatus,
        c.lastCheckedAt,
        now,
        now
      );
    }
  }

  const colCountRow = db
    .prepare('SELECT COUNT(*) AS count FROM kanban_columns WHERE project_id IS NULL')
    .get() as { count?: number } | undefined;

  if (!colCountRow || Number(colCountRow.count ?? 0) === 0) {
    const insertCol = db.prepare(`
      INSERT OR IGNORE INTO kanban_columns (
        id, project_id, parent_id, key, label, category, accent, wip_limit, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const defaultColumns: Array<{
      id: string;
      key: TaskStatus;
      label: string;
      category: TaskStatus;
      accent: string;
      sortOrder: number;
    }> = [
      {
        id: 'col-backlog',
        key: 'backlog',
        label: 'Backlog',
        category: 'backlog',
        accent: '#FF5C8A',
        sortOrder: 0,
      },
      {
        id: 'col-todo',
        key: 'todo',
        label: 'Por hacer',
        category: 'todo',
        accent: '#FFE500',
        sortOrder: 1,
      },
      {
        id: 'col-in_progress',
        key: 'in_progress',
        label: 'En progreso',
        category: 'in_progress',
        accent: '#00E5FF',
        sortOrder: 2,
      },
      {
        id: 'col-blocked',
        key: 'blocked',
        label: 'Bloqueado',
        category: 'blocked',
        accent: '#C084FC',
        sortOrder: 3,
      },
      {
        id: 'col-done',
        key: 'done',
        label: 'Hecho',
        category: 'done',
        accent: '#A3E635',
        sortOrder: 4,
      },
    ];

    for (const col of defaultColumns) {
      insertCol.run(
        col.id,
        null,
        null,
        col.key,
        col.label,
        col.category,
        col.accent,
        null,
        col.sortOrder,
        now
      );
    }
  }

  const schedCountRow = db
    .prepare('SELECT COUNT(*) AS count FROM life_schedule_blocks')
    .get() as { count?: number } | undefined;

  if (!schedCountRow || Number(schedCountRow.count ?? 0) === 0) {
    const insertBlock = db.prepare(`
      INSERT OR IGNORE INTO life_schedule_blocks (
        id, day_of_week, start_time, end_time, block_type, label, is_protected, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedBlocks: Array<{
      id: string;
      day: number;
      start: string;
      end: string;
      type: ScheduleBlockType;
      label: string;
      protected: number;
    }> = [];

    for (let day = 0; day <= 6; day++) {
      seedBlocks.push(
        {
          id: `sched-sleep-d${day}`,
          day,
          start: '23:00',
          end: '07:00',
          type: 'sleep',
          label: 'Sueño protegido',
          protected: 1,
        },
        {
          id: `sched-lunch-d${day}`,
          day,
          start: '14:00',
          end: '15:00',
          type: 'meal',
          label: 'Comida',
          protected: 1,
        },
        {
          id: `sched-dinner-d${day}`,
          day,
          start: '21:00',
          end: '22:00',
          type: 'meal',
          label: 'Cena',
          protected: 1,
        }
      );

      if (day <= 4) {
        seedBlocks.push(
          {
            id: `sched-emp-am-d${day}`,
            day,
            start: '09:00',
            end: '14:00',
            type: 'empresa',
            label: 'Bloque Empresa (Mañana)',
            protected: 0,
          },
          {
            id: `sched-emp-pm-d${day}`,
            day,
            start: '15:00',
            end: '18:00',
            type: 'empresa',
            label: 'Bloque Empresa (Tarde)',
            protected: 0,
          },
          {
            id: `sched-pers-d${day}`,
            day,
            start: '18:00',
            end: '19:30',
            type: 'personal',
            label: 'Proyectos Personales',
            protected: 0,
          },
          {
            id: `sched-free-d${day}`,
            day,
            start: '19:30',
            end: '21:00',
            type: 'free_time',
            label: 'Tiempo Libre protegido',
            protected: 1,
          }
        );
      } else {
        seedBlocks.push({
          id: `sched-wknd-d${day}`,
          day,
          start: '10:00',
          end: '14:00',
          type: 'fin_de_semana',
          label: 'Bloque Fin de Semana',
          protected: 0,
        });
      }
    }

    for (const b of seedBlocks) {
      insertBlock.run(
        b.id,
        b.day,
        b.start,
        b.end,
        b.type,
        b.label,
        b.protected,
        now,
        now
      );
    }
  }
}
