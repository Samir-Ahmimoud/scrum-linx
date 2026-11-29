import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ensureFastModelsTrained,
  getFastModelsStatus,
  predictFast,
  recordFastModelSample,
  retrainFastModels,
} from '@/lib/ai/fast-classifier';
import { closeDb, resetDbForTests } from '@/lib/db';

const originalDatabasePath = process.env.DATABASE_PATH;

describe('Fast Decision ML (src/lib/ai/fast-classifier.ts)', () => {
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

  it('trains all 3 classifiers with validation accuracy >= 0.70 and persists artifacts', () => {
    const trained = ensureFastModelsTrained();
    expect(trained).toHaveLength(3);

    const status = getFastModelsStatus();
    expect(status).toHaveLength(3);
    expect(status.map((m) => m.modelKey).sort()).toEqual([
      'chat_intent',
      'task_effort_band',
      'task_priority',
    ]);

    for (const metrics of status) {
      expect(
        metrics.accuracy,
        `${metrics.modelKey} accuracy should be >= 0.70`
      ).toBeGreaterThanOrEqual(0.7);
      expect(metrics.macroF1).toBeGreaterThan(0.5);
      expect(metrics.sampleCount).toBeGreaterThan(0);
      expect(metrics.trainCount).toBeGreaterThan(0);
      expect(metrics.validationCount).toBeGreaterThan(0);
      expect(metrics.classes.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('predicts intents, priorities, and effort bands in < 20ms', () => {
    ensureFastModelsTrained();

    const intentRes = predictFast(
      'chat_intent',
      'cuales son mis tareas activas en progreso ahora'
    );
    expect(intentRes.predictedLabel).toBe('active_tasks');
    expect(intentRes.confidence).toBeGreaterThan(0.3);
    expect(intentRes.latencyMs).toBeLessThan(20);
    expect(intentRes.scores.length).toBeGreaterThanOrEqual(3);

    const priorityRes = predictFast(
      'task_priority',
      'caida de produccion servidor error 500 clientes bloqueados'
    );
    expect(priorityRes.predictedLabel).toBe('critical');
    expect(priorityRes.latencyMs).toBeLessThan(20);

    const effortRes = predictFast(
      'task_effort_band',
      'corregir typo en etiqueta del boton guardar'
    );
    expect(effortRes.predictedLabel).toBe('quick_1h');
    expect(effortRes.latencyMs).toBeLessThan(20);
  });

  it('learns from recordFastModelSample + retrainFastModels()', () => {
    const before = getFastModelsStatus();
    const beforePriority = before.find((m) => m.modelKey === 'task_priority')!;

    // Add distinct user samples for a custom token pattern labeled as 'critical'
    for (let i = 0; i < 4; i++) {
      recordFastModelSample({
        modelKey: 'task_priority',
        text: `incidente_zorro_99 bloquea facturacion critica ${i}`,
        label: 'critical',
        source: 'manual_lab',
      });
    }

    const retrained = retrainFastModels();
    const afterPriority = retrained.find(
      (m) => m.modelKey === 'task_priority'
    )!;

    expect(afterPriority.sampleCount).toBe(beforePriority.sampleCount + 4);

    const pred = predictFast(
      'task_priority',
      'incidente_zorro_99 en entorno cliente'
    );
    expect(pred.predictedLabel).toBe('critical');
    expect(pred.latencyMs).toBeLessThan(20);
  });
});
