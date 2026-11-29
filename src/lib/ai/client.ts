import type { ZodType, ZodTypeDef } from 'zod';
import type { AiConfig, AiProvider, LocalModelsResponse } from '@/types/scrum';

export class AiOfflineError extends Error {
  readonly code = 'AI_OFFLINE' as const;
  readonly statusCode = 503 as const;
  readonly provider: AiProvider;
  readonly baseUrl: string;
  readonly causeDetail?: string;

  constructor(
    message: string,
    options: {
      provider: AiProvider;
      baseUrl: string;
      causeDetail?: string;
    }
  ) {
    super(message);
    this.name = 'AiOfflineError';
    this.provider = options.provider;
    this.baseUrl = options.baseUrl;
    this.causeDetail = options.causeDetail;
  }
}

export function resolveBaseUrl(
  config: Pick<AiConfig, 'provider' | 'baseUrl'>
): string {
  const configured = config.baseUrl?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }

  if (config.provider === 'lmstudio') {
    const fallback =
      process.env.LMSTUDIO_BASE_URL?.trim() ||
      process.env.OLLAMA_BASE_URL?.trim() ||
      'http://localhost:1234';
    return fallback.replace(/\/+$/, '');
  }

  const fallback =
    process.env.OLLAMA_BASE_URL?.trim() || 'http://localhost:11434';
  return fallback.replace(/\/+$/, '');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function listLocalModels(
  config: Pick<AiConfig, 'provider' | 'baseUrl'>
): Promise<LocalModelsResponse> {
  const baseUrl = resolveBaseUrl(config);
  const endpoint =
    config.provider === 'lmstudio'
      ? `${baseUrl}/v1/models`
      : `${baseUrl}/api/tags`;

  try {
    const res = await fetchWithTimeout(
      endpoint,
      { method: 'GET', headers: { Accept: 'application/json' } },
      8000
    );

    if (!res.ok) {
      return {
        online: false,
        provider: config.provider,
        baseUrl,
        models: [],
        error: `El proveedor ${config.provider} respondió con HTTP ${res.status}.`,
      };
    }

    const payload = (await res.json()) as Record<string, unknown>;
    const rawModels: string[] = [];

    if (config.provider === 'lmstudio') {
      const data = Array.isArray(payload.data) ? payload.data : [];
      for (const item of data) {
        if (item && typeof item === 'object') {
          const id = (item as Record<string, unknown>).id;
          if (typeof id === 'string' && id.trim()) {
            rawModels.push(id.trim());
          }
        }
      }
    } else {
      const models = Array.isArray(payload.models) ? payload.models : [];
      for (const item of models) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const name = rec.name ?? rec.model;
          if (typeof name === 'string' && name.trim()) {
            rawModels.push(name.trim());
          }
        }
      }
    }

    const uniqueModels = Array.from(new Set(rawModels));
    return {
      online: true,
      provider: config.provider,
      baseUrl,
      models: uniqueModels,
      error: null,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      online: false,
      provider: config.provider,
      baseUrl,
      models: [],
      error: `No se pudo conectar a ${config.provider} en ${baseUrl}: ${detail}`,
    };
  }
}

/**
 * Extracts a JSON object or array from raw LLM text, stripping markdown code fences,
 * reasoning tags, and surrounding prose.
 */
export function extractJsonFromText(raw: string): unknown {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const strippedFence = withoutThink
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // First try direct parse on stripped content
  try {
    return JSON.parse(strippedFence);
  } catch {
    // Fall through to balanced bracket extraction
  }

  const candidates = [strippedFence, withoutThink];
  for (const text of candidates) {
    const firstObj = text.indexOf('{');
    const firstArr = text.indexOf('[');
    let start = -1;
    let openChar = '{';
    let closeChar = '}';

    if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
      start = firstObj;
      openChar = '{';
      closeChar = '}';
    } else if (firstArr !== -1) {
      start = firstArr;
      openChar = '[';
      closeChar = ']';
    }

    if (start === -1) {
      continue;
    }

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < text.length; i++) {
      const ch = text[i];

      if (escaped) {
        escaped = false;
        continue;
      }

      if (ch === '\\' && inString) {
        escaped = true;
        continue;
      }

      if (ch === '"') {
        inString = !inString;
        continue;
      }

      if (inString) {
        continue;
      }

      if (ch === openChar) {
        depth++;
      } else if (ch === closeChar) {
        depth--;
        if (depth === 0) {
          const slice = text.slice(start, i + 1);
          return JSON.parse(slice);
        }
      }
    }
  }

  throw new Error('No se encontró un bloque JSON válido en la respuesta del modelo.');
}

async function resolveModelForTier(
  config: AiConfig,
  tier: 'large' | 'fast',
  baseUrl: string
): Promise<{ model: string; tierUsed: 'large' | 'fast' }> {
  if (tier === 'fast' && config.fastModelEnabled && config.fastModel.trim()) {
    return { model: config.fastModel.trim(), tierUsed: 'fast' };
  }

  if (config.largeModel.trim()) {
    return { model: config.largeModel.trim(), tierUsed: 'large' };
  }

  const probed = await listLocalModels({ provider: config.provider, baseUrl });
  if (!probed.online) {
    throw new AiOfflineError(
      probed.error ??
        `Proveedor ${config.provider} no disponible en ${baseUrl}.`,
      {
        provider: config.provider,
        baseUrl,
        causeDetail: probed.error ?? undefined,
      }
    );
  }

  if (probed.models.length === 0) {
    throw new AiOfflineError(
      `No hay modelos instalados en ${config.provider} (${baseUrl}). Descarga o carga un modelo primero.`,
      {
        provider: config.provider,
        baseUrl,
      }
    );
  }

  return { model: probed.models[0], tierUsed: 'large' };
}

async function invokeChatCompletion(options: {
  provider: AiProvider;
  baseUrl: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  timeoutMs: number;
}): Promise<string> {
  const { provider, baseUrl, model, systemPrompt, userPrompt, timeoutMs } =
    options;

  const isLmStudio = provider === 'lmstudio';
  const endpoint = isLmStudio
    ? `${baseUrl}/v1/chat/completions`
    : `${baseUrl}/api/chat`;

  const buildBody = (includeThinkFalse: boolean) =>
    isLmStudio
      ? {
          model,
          temperature: 0.2,
          stream: false,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }
      : {
          model,
          stream: false,
          format: 'json',
          ...(includeThinkFalse ? { think: false } : {}),
          options: { temperature: 0.2 },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        };

  const sendRequest = async (includeThinkFalse: boolean): Promise<Response> => {
    try {
      return await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(buildBody(includeThinkFalse)),
        },
        timeoutMs
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new AiOfflineError(
        `Error de conexión con ${provider} en ${baseUrl}: ${detail}`,
        { provider, baseUrl, causeDetail: detail }
      );
    }
  };

  let res = await sendRequest(true);

  if (!isLmStudio && res.status === 400) {
    const errText = await res.text().catch(() => '');
    if (errText.toLowerCase().includes('think')) {
      res = await sendRequest(false);
    } else {
      throw new Error(
        `${provider} rechazó la petición (HTTP 400): ${errText.slice(0, 300)}`
      );
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status >= 500 || res.status === 404) {
      throw new AiOfflineError(
        `${provider} respondió con HTTP ${res.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`,
        { provider, baseUrl, causeDetail: errText }
      );
    }
    throw new Error(
      `${provider} rechazó la petición (HTTP ${res.status}): ${errText.slice(0, 300)}`
    );
  }

  const json = (await res.json()) as Record<string, unknown>;

  if (isLmStudio) {
    const choices = Array.isArray(json.choices) ? json.choices : [];
    const first = choices[0] as Record<string, unknown> | undefined;
    const msg = first?.message as Record<string, unknown> | undefined;
    const content = msg?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new Error('LM Studio devolvió una respuesta vacía.');
    }
    return content;
  }

  const msg = json.message as Record<string, unknown> | undefined;
  const content =
    typeof msg?.content === 'string'
      ? msg.content
      : typeof json.response === 'string'
        ? json.response
        : '';

  if (!content.trim()) {
    throw new Error('Ollama devolvió una respuesta vacía.');
  }
  return content;
}

export interface ChatStructuredParams<T> {
  config: AiConfig;
  tier: 'large' | 'fast';
  systemPrompt: string;
  userPrompt: string;
  schema: ZodType<T, ZodTypeDef, unknown>;
  timeoutMs?: number;
}

export interface ChatStructuredResult<T> {
  data: T;
  modelUsed: string;
  tierUsed: 'large' | 'fast';
}

export async function chatStructured<T>(
  params: ChatStructuredParams<T>
): Promise<ChatStructuredResult<T>> {
  const baseUrl = resolveBaseUrl(params.config);
  const { model, tierUsed } = await resolveModelForTier(
    params.config,
    params.tier,
    baseUrl
  );

  const timeoutMs =
    params.timeoutMs ?? (tierUsed === 'fast' ? 45_000 : 180_000);

  const firstRaw = await invokeChatCompletion({
    provider: params.config.provider,
    baseUrl,
    model,
    systemPrompt: params.systemPrompt,
    userPrompt: params.userPrompt,
    timeoutMs,
  });

  let validationErrorMessage = '';

  try {
    const parsed = extractJsonFromText(firstRaw);
    const result = params.schema.safeParse(parsed);
    if (result.success) {
      return { data: result.data, modelUsed: model, tierUsed };
    }
    validationErrorMessage = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
  } catch (error) {
    validationErrorMessage =
      error instanceof Error ? error.message : String(error);
  }

  // Single self-correction retry sending the exact validation error
  const correctionPrompt = [
    params.userPrompt,
    '',
    '---',
    'Tu respuesta anterior NO cumplió con el esquema JSON requerido.',
    `Error de validación: ${validationErrorMessage}`,
    `Respuesta anterior (fragmento): ${firstRaw.slice(0, 1200)}`,
    'Corrige y devuelve ÚNICAMENTE un objeto JSON válido que cumpla estrictamente el esquema solicitado, sin markdown ni texto adicional.',
  ].join('\n');

  const retryRaw = await invokeChatCompletion({
    provider: params.config.provider,
    baseUrl,
    model,
    systemPrompt: params.systemPrompt,
    userPrompt: correctionPrompt,
    timeoutMs,
  });

  const retryParsed = extractJsonFromText(retryRaw);
  const retryResult = params.schema.safeParse(retryParsed);
  if (!retryResult.success) {
    const retryIssues = retryResult.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(
      `El modelo ${model} no generó un JSON válido tras reintento: ${retryIssues}`
    );
  }

  return { data: retryResult.data, modelUsed: model, tierUsed };
}
