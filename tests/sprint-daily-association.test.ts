import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DAILY_ASSOCIATION_LABEL,
  DAILY_ASSOCIATION_UNKNOWN_LABEL,
  resolveDailyAssociationLabel,
} from '@/lib/ui/labels';
import type { SprintDailyCheckinSnapshot } from '@/types/scrum';

const ROOT = process.cwd();

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

const sprintsPage = read('src/app/sprints/page.tsx');

function section(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  expect(from).toBeGreaterThan(-1);
  expect(to).toBeGreaterThan(from);
  return source.slice(from, to);
}

function makeCheckin(
  checkinId: string,
  association?: SprintDailyCheckinSnapshot['association']
): SprintDailyCheckinSnapshot {
  return {
    checkinId,
    projectId: null,
    dateIso: '2026-12-01',
    didYesterday: '',
    doingToday: '',
    blockers: '',
    energyLevel: 3,
    timeboxSeconds: 60,
    timeboxMeasured: true,
    smSummary: '',
    proposedActions: [],
    source: 'ai',
    association,
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T09:00:00.000Z',
  };
}

describe('etiquetas de asociación de dailies', () => {
  it('traduce cada asociación registrada al texto visible', () => {
    expect(DAILY_ASSOCIATION_LABEL.directa).toBe('Directa');
    expect(DAILY_ASSOCIATION_LABEL.temporal_aproximada).toBe(
      'Temporal aproximada'
    );
    const checkins = [
      makeCheckin('checkin-directo', 'directa'),
      makeCheckin('checkin-aprox', 'temporal_aproximada'),
    ];
    expect(resolveDailyAssociationLabel(checkins, 'checkin-directo')).toBe(
      'Directa'
    );
    expect(resolveDailyAssociationLabel(checkins, 'checkin-aprox')).toBe(
      'Temporal aproximada'
    );
  });

  it('cae en No registrada sin campo, sin daily o sin coincidencia', () => {
    expect(DAILY_ASSOCIATION_UNKNOWN_LABEL).toBe('No registrada');
    expect(
      resolveDailyAssociationLabel([makeCheckin('checkin-historico')], 'checkin-historico')
    ).toBe('No registrada');
    expect(resolveDailyAssociationLabel(undefined, 'checkin-historico')).toBe(
      'No registrada'
    );
    expect(resolveDailyAssociationLabel([], 'checkin-historico')).toBe(
      'No registrada'
    );
    expect(
      resolveDailyAssociationLabel(
        [makeCheckin('checkin-directo', 'directa')],
        'checkin-ausente'
      )
    ).toBe('No registrada');
  });

  it('busca por checkinId y no por fecha ni índice', () => {
    const checkins = [
      makeCheckin('checkin-a', 'temporal_aproximada'),
      makeCheckin('checkin-b', 'directa'),
    ];
    expect(resolveDailyAssociationLabel(checkins, 'checkin-b')).toBe('Directa');
    expect(resolveDailyAssociationLabel(checkins, 'checkin-a')).toBe(
      'Temporal aproximada'
    );
    expect(resolveDailyAssociationLabel([...checkins].reverse(), 'checkin-b')).toBe(
      'Directa'
    );
  });
});

describe('columna Asociación en la evolución diaria del informe', () => {
  it('declara la columna accesible en la tabla Evolución diaria', () => {
    const table = section(
      sprintsPage,
      'Evolución diaria (',
      'Retrospectiva · indicios y propuestas'
    );
    expect(table).toContain('<th scope="col" className="p-2">Asociación</th>');
    expect(table).toContain('resolveDailyAssociationLabel(');
    expect(table).toContain('selectedSprint.report?.dailySnapshot?.checkins');
    expect(table).toContain('point.checkinId');
    const labels = read('src/lib/ui/labels.ts');
    expect(labels).toContain('entry.checkinId === checkinId');
    expect(labels).not.toContain('dateIso');
  });

  it('renderiza las etiquetas y el fallback por fila', () => {
    const checkins = [
      makeCheckin('checkin-directo', 'directa'),
      makeCheckin('checkin-aprox', 'temporal_aproximada'),
      makeCheckin('checkin-historico'),
    ];
    const markup = renderToStaticMarkup(
      createElement(
        'table',
        null,
        createElement(
          'thead',
          null,
          createElement(
            'tr',
            null,
            createElement('th', { scope: 'col' }, 'Asociación')
          )
        ),
        createElement(
          'tbody',
          null,
          checkins.map((checkin) =>
            createElement(
              'tr',
              { key: checkin.checkinId },
              createElement(
                'td',
                null,
                resolveDailyAssociationLabel(checkins, checkin.checkinId)
              )
            )
          )
        )
      )
    );
    expect(markup).toContain('<th scope="col">Asociación</th>');
    expect(markup).toContain('Directa');
    expect(markup).toContain('Temporal aproximada');
    expect(markup).toContain('No registrada');
  });
});
