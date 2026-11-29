import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  AiOfflineError,
  chatStructured,
  extractJsonFromText,
} from '@/lib/ai/client';
import type { AiConfig } from '@/types/scrum';

const BASE_CONFIG: AiConfig = {
  provider: 'ollama',
  baseUrl: 'http://127.0.0.1:11434',
  largeModel: 'gemma4:e4b-it-qat',
  fastModel: 'qwen2.5:1.5b',
  fastModelEnabled: true,
  defaultWipLimit: 3,
};

const TestSchema = z.object({
  decision: z.string().min(2),
  points: z.number().int().min(1),
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AI client (src/lib/ai/client.ts)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('extractJsonFromText', () => {
    it('extracts JSON wrapped in ```json fences with surrounding prose', () => {
      const raw = [
        'Aquí tienes el análisis solicitado para tu sprint:',
        '',
        '```json',
        '{',
        '  "decision": "priorizar-mvp",',
        '  "points": 3,',
        '  "note": "Incluye {llaves} dentro de string"',
        '}',
        '```',
        '',
        'Espero que te sea útil para el Kanban.',
      ].join('\n');

      expect(extractJsonFromText(raw)).toEqual({
        decision: 'priorizar-mvp',
        points: 3,
        note: 'Incluye {llaves} dentro de string',
      });
    });

    it('strips <think> reasoning tags and extracts JSON arrays or objects', () => {
      const raw =
        '<think>Razonando paso a paso {borrador: 1}...</think>\nTexto previo [{"id": 1}, {"id": 2}] texto posterior';
      expect(extractJsonFromText(raw)).toEqual([{ id: 1 }, { id: 2 }]);
    });

    it('throws when no valid JSON block is present', () => {
      expect(() =>
        extractJsonFromText('Respuesta en prosa sin ningún JSON válido.')
      ).toThrow(/JSON válido/i);
    });
  });

  describe('chatStructured Dual-Tier, retry and offline handling', () => {
    it('routes fast tier to fastModel when enabled, and large tier to largeModel', async () => {
      const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
        const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
          model?: string;
        };
        return jsonResponse({
          message: {
            content: JSON.stringify({
              decision: `model:${parsedBody.model}`,
              points: 2,
            }),
          },
        });
      });

      vi.stubGlobal('fetch', fetchMock);

      const fastResult = await chatStructured({
        config: BASE_CONFIG,
        tier: 'fast',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: TestSchema,
      });

      expect(fastResult.tierUsed).toBe('fast');
      expect(fastResult.modelUsed).toBe('qwen2.5:1.5b');
      expect(fastResult.data.decision).toBe('model:qwen2.5:1.5b');

      const largeResult = await chatStructured({
        config: BASE_CONFIG,
        tier: 'large',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: TestSchema,
      });

      expect(largeResult.tierUsed).toBe('large');
      expect(largeResult.modelUsed).toBe('gemma4:e4b-it-qat');
      expect(largeResult.data.decision).toBe('model:gemma4:e4b-it-qat');
    });

    it('falls back to largeModel when fastModel is empty and to first detected model when largeModel is empty', async () => {
      const calledUrls: string[] = [];
      const calledModels: string[] = [];

      const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
        calledUrls.push(url);
        if (url.endsWith('/api/tags')) {
          return jsonResponse({
            models: [{ name: 'detected-gemma4:latest' }, { name: 'llama3:8b' }],
          });
        }
        const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
          model?: string;
        };
        if (parsedBody.model) {
          calledModels.push(parsedBody.model);
        }
        return jsonResponse({
          message: {
            content: JSON.stringify({ decision: 'ok', points: 5 }),
          },
        });
      });

      vi.stubGlobal('fetch', fetchMock);

      // Case 1: fastModelEnabled true, but fastModel empty -> falls back to largeModel
      const fallbackToLarge = await chatStructured({
        config: {
          ...BASE_CONFIG,
          fastModel: '   ',
        },
        tier: 'fast',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: TestSchema,
      });
      expect(fallbackToLarge.tierUsed).toBe('large');
      expect(fallbackToLarge.modelUsed).toBe('gemma4:e4b-it-qat');

      // Case 2: both largeModel and fastModel empty -> probes /api/tags and uses first detected model
      const fallbackToDetected = await chatStructured({
        config: {
          ...BASE_CONFIG,
          largeModel: '',
          fastModel: '',
        },
        tier: 'fast',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: TestSchema,
      });
      expect(fallbackToDetected.tierUsed).toBe('large');
      expect(fallbackToDetected.modelUsed).toBe('detected-gemma4:latest');
      expect(calledUrls).toContain('http://127.0.0.1:11434/api/tags');
      expect(calledModels).toEqual([
        'gemma4:e4b-it-qat',
        'detected-gemma4:latest',
      ]);
    });

    it('performs a single self-correction retry when the first JSON fails Zod validation', async () => {
      let attempt = 0;
      const promptsSeen: string[] = [];

      const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
        attempt += 1;
        const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
          messages?: Array<{ role: string; content: string }>;
        };
        const userMsg =
          parsedBody.messages?.find((m) => m.role === 'user')?.content ?? '';
        promptsSeen.push(userMsg);

        if (attempt === 1) {
          // Invalid against TestSchema: points is 0 (violates min(1)) and decision is too short
          return jsonResponse({
            message: {
              content: '{"decision": "x", "points": 0}',
            },
          });
        }

        return jsonResponse({
          message: {
            content: '```json\n{"decision": "corregido", "points": 3}\n```',
          },
        });
      });

      vi.stubGlobal('fetch', fetchMock);

      const res = await chatStructured({
        config: BASE_CONFIG,
        tier: 'large',
        systemPrompt: 'sys',
        userPrompt: 'Genera la decisión',
        schema: TestSchema,
      });

      expect(attempt).toBe(2);
      expect(res.data).toEqual({ decision: 'corregido', points: 3 });
      expect(promptsSeen[1]).toContain('Error de validación:');
      expect(promptsSeen[1]).toContain('points');
    });

    it('throws when both initial response and self-correction retry fail Zod validation', async () => {
      const fetchMock = vi.fn(async () =>
        jsonResponse({
          message: {
            content: '{"decision": "x", "points": -5}',
          },
        })
      );
      vi.stubGlobal('fetch', fetchMock);

      await expect(
        chatStructured({
          config: BASE_CONFIG,
          tier: 'large',
          systemPrompt: 'sys',
          userPrompt: 'Genera',
          schema: TestSchema,
        })
      ).rejects.toThrow(/tras reintento/i);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('throws AiOfflineError when fetch rejects due to network failure or connection refused', async () => {
      const fetchMock = vi.fn(async () => {
        throw new TypeError('fetch failed: ECONNREFUSED');
      });
      vi.stubGlobal('fetch', fetchMock);

      let caught: unknown;
      try {
        await chatStructured({
          config: BASE_CONFIG,
          tier: 'large',
          systemPrompt: 'sys',
          userPrompt: 'Hola',
          schema: TestSchema,
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AiOfflineError);
      const offlineErr = caught as AiOfflineError;
      expect(offlineErr.code).toBe('AI_OFFLINE');
      expect(offlineErr.statusCode).toBe(503);
      expect(offlineErr.provider).toBe('ollama');
      expect(offlineErr.baseUrl).toBe('http://127.0.0.1:11434');
    });
  });
});
