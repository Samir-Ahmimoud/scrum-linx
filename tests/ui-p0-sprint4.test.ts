import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

const schedule = read('src/app/schedule/page.tsx');
const dashboard = read('src/components/DashboardClient.tsx');
const grill = read('src/components/GrillWorkspace.tsx');

function section(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  expect(from).toBeGreaterThan(-1);
  expect(to).toBeGreaterThan(from);
  return source.slice(from, to);
}

describe('editor de bloques existentes en /schedule', () => {
  it('envía PATCH solo con los campos modificados del bloque', () => {
    expect(schedule).toContain('function buildBlockPatch(');
    expect(schedule).toContain('Object.keys(patch).length > 0 ? patch : null');
    expect(schedule).toContain("method: 'PATCH'");
    expect(schedule).toContain('`/api/schedule/${focusedBlock.id}`');
    expect(schedule).toContain('body: JSON.stringify(patch)');
  });

  it('edita en sitio sin eliminar ni recrear el bloque', () => {
    const save = section(schedule, 'const handleSaveBlock', 'const overloaded');
    expect(save).not.toContain('DELETE');
    expect(save).not.toContain('/api/schedule/batch');
    expect(save).not.toContain('/api/schedule/cut');
  });

  it('representa el fin a las 24:00 con una casilla explícita', () => {
    expect(schedule).toContain('editEndAtMidnight');
    expect(schedule).toContain("editEndAtMidnight ? '24:00' : editEnd");
    expect(schedule).toContain('Termina a las 24:00');
    expect(schedule).toContain('disabled={editEndAtMidnight}');
    expect(schedule).toContain('no admite 24:00');
  });

  it('soporta bloques nocturnos con fin menor que el inicio', () => {
    expect(schedule).toContain('const editOvernight = editEndMin < editStartMin');
    expect(schedule).toContain('cruza la medianoche');
    expect(schedule).toContain('editEndMin !== editStartMin');
  });

  it('muestra el conflicto 409/400 sin perder los cambios tecleados', () => {
    const save = section(schedule, 'const handleSaveBlock', 'const overloaded');
    expect(save).toContain('res.status === 409');
    expect(save).toContain('setEditError(');
    expect(save).toContain('Tus cambios siguen aquí');
    expect(save).not.toContain('setFocusedBlock(null)');
    expect(schedule).toContain('role="alert"');
  });

  it('actualiza rejilla y capacidad con la respuesta del PATCH', () => {
    const save = section(schedule, 'const handleSaveBlock', 'const overloaded');
    expect(save).toContain('applyResponse(data)');
    expect(save).toContain('setFocusedBlock(data.block as LifeScheduleBlock)');
  });

  it('permite cancelar sin llamar a la API', () => {
    const close = section(
      schedule,
      'const closeBlockEditor',
      'const handleSaveBlock'
    );
    expect(close).toContain('setFocusedBlock(null)');
    expect(close).not.toContain('fetch(');
    expect(schedule).toContain('onClick={closeBlockEditor}');
  });

  it('expone etiquetas asociadas y cierre con Escape', () => {
    for (const id of [
      'block-day',
      'block-start',
      'block-end',
      'block-type',
      'block-label',
      'block-protected',
    ]) {
      expect(schedule).toContain(`htmlFor="${id}"`);
      expect(schedule).toContain(`id="${id}"`);
    }
    expect(schedule).toContain("event.key === 'Escape'");
  });
});

describe('recorte enfocado por bloque en /schedule', () => {
  it('envía el id del bloque seleccionado al quitar solo ese día', () => {
    const focused = section(
      schedule,
      'if (!focusedSegment) return;',
      'Quitar solo este día'
    );
    expect(focused).toContain("'/api/schedule/cut'");
    expect(focused).toContain('blockTypes: [focusedBlock.blockType]');
    expect(focused).toContain('blockId: focusedBlock.id');
  });

  it('mantiene la acción general por franja sin filtro de bloque', () => {
    const general = section(
      schedule,
      'const handleCut',
      'const handleDeleteBlock'
    );
    expect(general).toContain("'/api/schedule/cut'");
    expect(general).not.toContain('blockId');
  });
});

describe('commit de historias sin tasks en GrillWorkspace', () => {
  it('recarga el proyecto sin navegar al Kanban vacío', () => {
    const commit = section(grill, 'const createdCount', 'setCommitting(false)');
    expect(commit).toContain('if (createdCount === 0)');
    const zero = section(commit, 'if (createdCount === 0)', 'return;');
    expect(zero).toContain('await loadProject()');
    expect(zero).not.toContain('router.push');
    expect(commit).toContain('router.push(`/kanban?projectId=${projectId}`)');
  });

  it('no promete que la historia está en el Kanban', () => {
    expect(grill).toContain('solo las tareas aparecen en el Kanban');
    expect(grill).not.toContain('enviar la historia al Kanban tal cual');
  });
});

describe('controles de proyecto en el Dashboard', () => {
  it('edita el proyecto con PATCH y solo campos cambiados', () => {
    expect(dashboard).toContain('function buildProjectPatch(');
    expect(dashboard).toContain('Object.keys(patch).length > 0 ? patch : null');
    expect(dashboard).toContain("method: 'PATCH'");
    expect(dashboard).toContain('`/api/projects/${project.id}`');
    for (const field of [
      'name',
      'description',
      'contextTag',
      'priority',
      'wipLimit',
      'status',
      'sprintGoal',
    ]) {
      expect(dashboard).toContain(`patch.${field}`);
    }
  });

  it('archiva y restaura con PATCH de estado', () => {
    expect(dashboard).toContain(
      "project.status === 'archived' ? 'active' : 'archived'"
    );
    expect(dashboard).toContain('JSON.stringify({ status })');
    expect(dashboard).toContain('Restaurar');
    expect(dashboard).toContain('Archivar');
  });

  it('advierte del borrado permanente y exige el nombre exacto', () => {
    expect(dashboard).toContain('borra');
    expect(dashboard).toContain('permanentemente');
    expect(dashboard).toContain('deleteConfirmName !== project.name');
    expect(dashboard).toContain('Confirmar eliminación');
    expect(dashboard).toContain('deletingId === project.id');
    expect(dashboard).not.toContain('deleteConfirmName.trim()');
    expect(dashboard).not.toContain('registros de Daily');
  });

  it('envía DELETE con confirmación explícita tras coincidir el nombre', () => {
    const confirm = section(
      dashboard,
      'const handleDeleteConfirm',
      'const totalTasks'
    );
    expect(confirm).toContain("method: 'DELETE'");
    expect(confirm).toContain('`/api/projects/${project.id}`');
    expect(confirm).toContain('confirmed: true');
    expect(confirm).toContain('confirmName: deleteConfirmName');
    expect(confirm).toContain('setDeletingId(project.id)');
    expect(confirm).toContain('setDeletingId(null)');
    expect(confirm).not.toContain('No se ha borrado nada');
    expect(dashboard).not.toContain('Eliminación bloqueada');
  });

  it('cierra el panel, quita el proyecto y confirma el éxito', () => {
    const confirm = section(
      dashboard,
      'const handleDeleteConfirm',
      'const totalTasks'
    );
    expect(confirm).toContain('closeDeletePanel()');
    expect(confirm).toContain(
      'setProjects((prev) => prev.filter((item) => item.id !== project.id))'
    );
    expect(confirm).toContain('void reloadDashboard(false)');
    expect(confirm).toContain('type: \'success\'');
    expect(confirm).toContain('setDeleteError(');
    expect(confirm).not.toContain('setDeleteConfirmName(');
  });

  it('usa estado de carga, errores accesibles y datos actualizados', () => {
    expect(dashboard).toContain('savingId');
    expect(dashboard).toContain('role="alert"');
    expect(dashboard).toContain('aria-expanded={editingId === project.id}');
    expect(dashboard).toContain(
      'mergeProject(data.project as ProjectWithCounts)'
    );
    expect(dashboard).toContain('void reloadDashboard(false)');
  });
});
