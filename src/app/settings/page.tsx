'use client';

import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Cpu,
  Flame,
  Gauge,
  Loader2,
  RefreshCw,
  Save,
  Server,
  Sparkles,
  Zap,
  ZapOff,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { RollingNumber } from '@/components/RollingNumber';
import { BlurIconSwap } from '@/components/BlurIconSwap';
import { BrutalSkeleton } from '@/components/BrutalSkeleton';
import { useToast } from '@/components/ToastProvider';
import type {
  AiConfig,
  AiProvider,
  AppSettings,
  FastModelMetrics,
  FastPredictionResult,
  LocalModelsResponse,
} from '@/types/scrum';

const PROVIDER_DEFAULTS: Record<AiProvider, string> = {
  ollama: 'http://localhost:11434',
  lmstudio: 'http://localhost:1234',
};

export default function SettingsPage() {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [config, setConfig] = useState<AiConfig>({
    provider: 'ollama',
    baseUrl: 'http://localhost:11434',
    largeModel: 'gemma4:e4b-it-qat',
    fastModel: '',
    fastModelEnabled: false,
    defaultWipLimit: 3,
  });

  const [probeResult, setProbeResult] = useState<LocalModelsResponse | null>(
    null
  );
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Fast ML Lab state (US-09b)
  const [fastModels, setFastModels] = useState<FastModelMetrics[]>([]);
  const [predictText, setPredictText] = useState<string>(
    'Corregir bloqueo urgente en pasarela de pagos antes de la entrega'
  );
  const [predictions, setPredictions] = useState<FastPredictionResult[]>([]);
  const [predicting, setPredicting] = useState(false);
  const [retraining, setRetraining] = useState(false);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [settingsRes, modelsRes, fastRes] = await Promise.all([
        fetch('/api/settings', { cache: 'no-store' }),
        fetch('/api/ai/models', { cache: 'no-store' }),
        fetch('/api/ai/fast-model', { cache: 'no-store' }),
      ]);

      if (settingsRes.ok) {
        const data = (await settingsRes.json()) as AppSettings;
        setConfig(data.aiConfig);
      }

      if (modelsRes.ok) {
        const probe = (await modelsRes.json()) as LocalModelsResponse;
        setProbeResult(probe);
      }

      if (fastRes.ok) {
        const fastData = (await fastRes.json()) as {
          models?: FastModelMetrics[];
        };
        setFastModels(fastData.models ?? []);
      }
    } catch {
      setErrorMessage('No se pudo cargar la configuración inicial.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const handleProviderChange = (nextProvider: AiProvider) => {
    setSaveMessage(null);
    setConfig((prev) => {
      const trimmed = prev.baseUrl.trim();
      const isDefaultOther =
        !trimmed ||
        trimmed === PROVIDER_DEFAULTS.ollama ||
        trimmed === PROVIDER_DEFAULTS.lmstudio ||
        trimmed === 'http://localhost:1234/v1';

      return {
        ...prev,
        provider: nextProvider,
        baseUrl: isDefaultOther
          ? PROVIDER_DEFAULTS[nextProvider]
          : prev.baseUrl,
      };
    });
  };

  const handleProbeModels = async () => {
    setProbing(true);
    setErrorMessage(null);
    setSaveMessage(null);
    try {
      const res = await fetch('/api/ai/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: config.provider,
          baseUrl: config.baseUrl.trim(),
        }),
      });
      const data = (await res.json()) as LocalModelsResponse & {
        error?: string;
      };
      if (!res.ok) {
        setErrorMessage(data.error ?? 'Error al probar conexión con IA local.');
      } else {
        setProbeResult(data);
        if (data.online && data.models.length > 0 && !config.largeModel.trim()) {
          setConfig((prev) => ({ ...prev, largeModel: data.models[0] }));
        }
        showToast({
          type: data.online ? 'success' : 'warning',
          title: data.online
            ? `${data.models.length} modelo(s) detectado(s)`
            : 'Proveedor IA offline',
          message: data.baseUrl,
        });
      }
    } catch {
      setErrorMessage('No se pudo comunicar con /api/ai/models.');
    } finally {
      setProbing(false);
    }
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setErrorMessage(null);
    setSaveMessage(null);

    try {
      const normalizedWip = Math.min(
        25,
        Math.max(1, Number(config.defaultWipLimit) || 3)
      );

      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aiConfig: {
            provider: config.provider,
            baseUrl: config.baseUrl.trim(),
            largeModel: config.largeModel.trim(),
            fastModel: config.fastModel.trim(),
            fastModelEnabled: config.fastModelEnabled,
            defaultWipLimit: normalizedWip,
          },
        }),
      });

      const payload = (await res.json()) as AppSettings & { error?: string };
      if (!res.ok) {
        setErrorMessage(payload.error ?? 'Error al guardar la configuración.');
        return;
      }

      setConfig(payload.aiConfig);
      setSaveMessage(
        'Configuración guardada correctamente en SQLite local.'
      );
      showToast({
        type: 'success',
        title: 'Configuración guardada',
        message: `Modelo: ${payload.aiConfig.largeModel} · WIP por defecto: ${payload.aiConfig.defaultWipLimit}`,
      });
      window.dispatchEvent(new Event('scrum-linx:settings-updated'));
    } catch {
      setErrorMessage('Error de red al guardar en /api/settings.');
    } finally {
      setSaving(false);
    }
  };

  const handlePredictLive = async () => {
    const trimmed = predictText.trim();
    if (!trimmed) {
      showToast({
        type: 'warning',
        title: 'Escribe un texto para predecir',
      });
      return;
    }

    setPredicting(true);
    try {
      const res = await fetch('/api/ai/fast-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'predict',
          text: trimmed,
        }),
      });
      const data = (await res.json()) as {
        predictions?: FastPredictionResult[];
        error?: string;
      };
      if (!res.ok || !data.predictions) {
        showToast({
          type: 'error',
          title: 'Error en predicción rápida',
          message: data.error,
        });
        return;
      }
      setPredictions(data.predictions);
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al consultar /api/ai/fast-model',
      });
    } finally {
      setPredicting(false);
    }
  };

  const handleRetrain = async () => {
    setRetraining(true);
    try {
      const res = await fetch('/api/ai/fast-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'retrain' }),
      });
      const data = (await res.json()) as {
        models?: FastModelMetrics[];
        error?: string;
      };
      if (!res.ok || !data.models) {
        showToast({
          type: 'error',
          title: 'Error al re-entrenar modelos rápidos',
          message: data.error,
        });
        return;
      }
      setFastModels(data.models);
      showToast({
        type: 'success',
        title: 'Modelos Fast ML re-entrenados',
        message:
          'Métricas Accuracy y Macro-F1 actualizadas con tus correcciones locales.',
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al re-entrenar modelos',
      });
    } finally {
      setRetraining(false);
    }
  };

  const detectedModels = probeResult?.models ?? [];

  if (loading) {
    return (
      <div role="status" className="space-y-6">
        <span className="sr-only">
          Cargando configuración de IA Dual-Tier...
        </span>
        <BrutalSkeleton variant="card" className="min-h-[180px]" />
        <BrutalSkeleton variant="card" className="min-h-[320px]" />
        <BrutalSkeleton variant="card" className="min-h-[260px]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Intro banner */}
      <section className="brutal-card-lg bg-[var(--accent-cyan)] p-5 text-[#0D0D0D] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="brutal-badge bg-[#0D0D0D] text-[#00E5FF]">
              US-02 · US-09b · DUAL-TIER IA LOCAL + FAST ML
            </span>
            <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">
              Configuración de IA Local, Fast ML y Límites WIP
            </h1>
            <p className="mt-1 text-sm font-medium text-[#0D0D0D]/85">
              Conecta tu instancia local de Ollama o LM Studio (100% privada) y
              entrena los clasificadores Fast Decision ML (&lt;5ms) con tus
              propias correcciones.
            </p>
          </div>
          {probeResult && (
            <div
              className={`brutal-badge px-3 py-2 text-xs ${
                probeResult.online
                  ? 'bg-[var(--accent-lime)] text-[#0D0D0D]'
                  : 'bg-[var(--accent-coral)] text-[#0D0D0D]'
              }`}
            >
              {probeResult.online
                ? `ONLINE · ${probeResult.models.length} MODELO${
                    probeResult.models.length === 1 ? '' : 'S'
                  }`
                : 'IA OFFLINE'}
            </div>
          )}
        </div>
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="brutal-card flex items-start gap-3 bg-[var(--accent-coral)] p-4 text-[#0D0D0D]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="text-sm font-bold">{errorMessage}</div>
        </div>
      )}

      {saveMessage && (
        <div
          role="status"
          className="brutal-card flex items-start gap-3 bg-[var(--accent-lime)] p-4 text-[#0D0D0D]"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="text-sm font-bold">{saveMessage}</div>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Provider + Endpoint */}
        <section className="brutal-card space-y-5 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5" strokeWidth={2.5} />
            <h2 className="text-lg font-extrabold">
              1. Proveedor Local y Detección de Modelos
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleProviderChange('ollama')}
              className={`brutal-btn flex-col items-start p-4 text-left ${
                config.provider === 'ollama'
                  ? 'bg-[var(--accent-yellow)] text-[#0D0D0D]'
                  : 'brutal-btn-secondary'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-mono text-base font-bold">Ollama</span>
                <span className="brutal-badge bg-[#FFFFFF] text-[#0D0D0D]">
                  :11434
                </span>
              </div>
              <span className="text-xs font-medium opacity-80">
                API nativa /api/tags y /api/chat (ideal con Gemma, Qwen, Llama).
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleProviderChange('lmstudio')}
              className={`brutal-btn flex-col items-start p-4 text-left ${
                config.provider === 'lmstudio'
                  ? 'bg-[var(--accent-yellow)] text-[#0D0D0D]'
                  : 'brutal-btn-secondary'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-mono text-base font-bold">LM Studio</span>
                <span className="brutal-badge bg-[#FFFFFF] text-[#0D0D0D]">
                  :1234/v1
                </span>
              </div>
              <span className="text-xs font-medium opacity-80">
                Servidor OpenAI-compatible local (/v1/models y /v1/chat/completions).
              </span>
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
            <div>
              <label
                htmlFor="ai-base-url"
                className="mb-1.5 block font-mono text-xs font-bold uppercase"
              >
                URL Base del Proveedor
              </label>
              <input
                id="ai-base-url"
                type="url"
                value={config.baseUrl}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, baseUrl: e.target.value }))
                }
                placeholder={PROVIDER_DEFAULTS[config.provider]}
                className="brutal-input font-mono"
              />
              <p className="mt-1 font-mono text-[11px] brutal-text-muted">
                {config.provider === 'lmstudio'
                  ? 'Introduce la URL raíz (ej. http://localhost:1234). El cliente añade /v1/models automáticamente.'
                  : 'Por defecto http://localhost:11434 (o http://host.containers.internal:11434 dentro de Podman).'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleProbeModels()}
              disabled={probing}
              className="brutal-btn brutal-btn-cyan h-[46px] px-4 text-sm"
            >
              {probing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span>Probar conexión y detectar modelos</span>
            </button>
          </div>

          {/* Probe status + clickable pills */}
          {probeResult && (
            <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`brutal-badge text-[#0D0D0D] ${
                      probeResult.online
                        ? 'bg-[var(--accent-lime)]'
                        : 'bg-[var(--accent-coral)]'
                    }`}
                  >
                    {probeResult.online
                      ? `ONLINE · ${probeResult.models.length} modelos`
                      : 'OFFLINE'}
                  </span>
                  <span className="font-mono text-xs brutal-text-muted">
                    {probeResult.baseUrl}
                  </span>
                </div>
              </div>

              {probeResult.error && (
                <p className="mt-2 font-mono text-xs font-bold text-[var(--accent-coral)]">
                  {probeResult.error}
                </p>
              )}

              {detectedModels.length > 0 ? (
                <div className="mt-3 space-y-2">
                  <p className="font-mono text-[11px] font-bold uppercase brutal-text-muted">
                    Modelos detectados (clic para asignar como Modelo Grande):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {detectedModels.map((modelName) => {
                      const isLarge = config.largeModel === modelName;
                      const isFast =
                        config.fastModelEnabled &&
                        config.fastModel === modelName;
                      return (
                        <button
                          key={modelName}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              largeModel: modelName,
                            }))
                          }
                          className={`brutal-btn px-3 py-1.5 font-mono text-xs ${
                            isLarge
                              ? 'bg-[var(--accent-yellow)] text-[#0D0D0D]'
                              : isFast
                                ? 'bg-[var(--accent-violet)] text-[#0D0D0D]'
                                : 'brutal-btn-secondary'
                          }`}
                        >
                          <span>{modelName}</span>
                          {isLarge && <span className="underline">LARGE</span>}
                          {isFast && <span className="underline">FAST</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                probeResult.online && (
                  <p className="mt-2 text-xs brutal-text-muted">
                    El servidor respondió pero no devolvió modelos instalados.
                    Ejecuta por ejemplo{' '}
                    <code className="font-mono font-bold">
                      ollama pull gemma4:e4b-it-qat
                    </code>
                    .
                  </p>
                )
              )}
            </div>
          )}
        </section>

        {/* Tier 1: Large Model */}
        <section className="brutal-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" strokeWidth={2.5} />
            <h2 className="text-lg font-extrabold">
              2. Modelo Grande (Razonamiento PO / SM)
            </h2>
          </div>
          <p className="text-sm brutal-text-muted">
            Encargado de las rondas de entrevista <strong>PO Grill-Me</strong>,
            análisis de documentos, síntesis de Backlogs y Daily Standup SM.
          </p>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="large-model-select"
                className="mb-1.5 block font-mono text-xs font-bold uppercase"
              >
                Seleccionar de modelos detectados
              </label>
              <select
                id="large-model-select"
                value={
                  detectedModels.includes(config.largeModel)
                    ? config.largeModel
                    : ''
                }
                onChange={(e) => {
                  if (e.target.value) {
                    setConfig((prev) => ({
                      ...prev,
                      largeModel: e.target.value,
                    }));
                  }
                }}
                className="brutal-input font-mono"
              >
                <option value="">
                  {detectedModels.length > 0
                    ? '-- Elegir modelo detectado --'
                    : '-- Sin modelos detectados (usa entrada manual) --'}
                </option>
                {detectedModels.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="large-model-manual"
                className="mb-1.5 block font-mono text-xs font-bold uppercase"
              >
                Identificador activo (o entrada manual)
              </label>
              <input
                id="large-model-manual"
                type="text"
                value={config.largeModel}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, largeModel: e.target.value }))
                }
                placeholder="gemma4:e4b-it-qat"
                className="brutal-input font-mono"
              />
            </div>
          </div>
        </section>

        {/* Tier 2: Fast Model Layer */}
        <section className="brutal-card-lg space-y-4 bg-[var(--bg-surface-muted)] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5" strokeWidth={2.5} />
              <h2 className="text-lg font-extrabold">
                3. Capa de Decisión Rápida (Arquitectura Dual-Tier)
              </h2>
            </div>
            <span className="brutal-badge bg-[var(--accent-violet)] text-[#0D0D0D]">
              DUAL-TIER + US-09b
            </span>
          </div>

          <label className="brutal-card flex cursor-pointer items-center justify-between gap-4 p-4">
            <div>
              <span className="flex items-center gap-2 font-bold">
                <BlurIconSwap
                  active={config.fastModelEnabled}
                  on={Zap}
                  off={ZapOff}
                  size={18}
                />
                <span>
                  Activar modelo rápido SLM opcional para enrutado ágil
                </span>
              </span>
              <span className="mt-0.5 block text-xs brutal-text-muted">
                Si está desactivado o el modelo rápido no responde, el sistema
                usa los clasificadores locales Fast ML (&lt;5ms) o el Modelo
                Grande.
              </span>
            </div>
            <input
              type="checkbox"
              checked={config.fastModelEnabled}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  fastModelEnabled: e.target.checked,
                }))
              }
              className="h-6 w-6 shrink-0 accent-[#0D0D0D]"
            />
          </label>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="fast-model-select"
                className="mb-1.5 block font-mono text-xs font-bold uppercase"
              >
                Selector de Modelo Rápido (SLM)
              </label>
              <select
                id="fast-model-select"
                disabled={!config.fastModelEnabled}
                value={
                  detectedModels.includes(config.fastModel)
                    ? config.fastModel
                    : ''
                }
                onChange={(e) => {
                  if (e.target.value) {
                    setConfig((prev) => ({
                      ...prev,
                      fastModel: e.target.value,
                    }));
                  }
                }}
                className="brutal-input font-mono disabled:opacity-50"
              >
                <option value="">-- Elegir modelo ligero --</option>
                {detectedModels.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="fast-model-manual"
                className="mb-1.5 block font-mono text-xs font-bold uppercase"
              >
                Nombre manual del Modelo Rápido
              </label>
              <input
                id="fast-model-manual"
                type="text"
                disabled={!config.fastModelEnabled}
                value={config.fastModel}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, fastModel: e.target.value }))
                }
                placeholder="qwen2.5:1.5b / llama3.2:1b"
                className="brutal-input font-mono disabled:opacity-50"
              />
            </div>
          </div>

          <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-4 text-xs leading-relaxed">
            <div className="mb-1 flex items-center gap-2 font-mono font-bold uppercase">
              <Cpu className="h-4 w-4" />
              <span>Cómo funciona la Capa Dual-Tier</span>
            </div>
            <p className="brutal-text-muted">
              Los 3 clasificadores locales (<code>chat_intent</code>,{' '}
              <code>task_priority</code>, <code>task_effort_band</code>) operan
              en &lt;5 ms sobre SQLite y aprenden automáticamente de cada tarea
              que creas o ajustas en el Kanban.
            </p>
          </div>
        </section>

        {/* Global WIP Limit */}
        <section className="brutal-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Flame className="h-5 w-5" strokeWidth={2.5} />
            <h2 className="text-lg font-extrabold">
              4. Límite WIP Global por Defecto
            </h2>
          </div>
          <div className="max-w-xs">
            <label
              htmlFor="default-wip-limit"
              className="mb-1.5 block font-mono text-xs font-bold uppercase"
            >
              Máximo estricto en progreso (1–25)
            </label>
            <input
              id="default-wip-limit"
              type="number"
              min={1}
              max={25}
              value={config.defaultWipLimit}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  defaultWipLimit: Math.min(
                    25,
                    Math.max(1, Number(e.target.value) || 1)
                  ),
                }))
              }
              className="brutal-input font-mono text-lg font-bold"
            />
          </div>
          <p className="text-xs brutal-text-muted">
            Se aplica como valor inicial en nuevos proyectos y como límite WIP
            por defecto en el tablero global.
          </p>
        </section>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="submit"
            disabled={saving}
            className="brutal-btn brutal-btn-primary px-6 py-3 text-base"
          >
            {saving ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Save className="h-5 w-5" />
            )}
            <span>Guardar configuración</span>
          </button>
        </div>
      </form>

      {/* US-09b Fast Decision ML Lab */}
      <section className="brutal-card-lg space-y-5 bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--border-color)] pb-4">
          <div className="flex items-center gap-2.5">
            <Brain className="h-6 w-6" strokeWidth={2.5} />
            <div>
              <span className="brutal-badge bg-[var(--accent-lime)] text-[#0D0D0D]">
                US-09b · NAIVE BAYES LOCAL (&lt;5MS)
              </span>
              <h2 className="mt-1 text-xl font-extrabold">
                Laboratorio de Modelos de Decisión Rápida (US-09b · &lt;5ms)
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={retraining}
            onClick={() => void handleRetrain()}
            className="brutal-btn brutal-btn-violet text-xs sm:text-sm"
          >
            {retraining ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            <span>Re-entrenar con mis correcciones</span>
          </button>
        </div>

        {/* Metrics cards */}
        <div className="grid gap-4 md:grid-cols-3">
          {fastModels.map((model) => (
            <div
              key={model.modelKey}
              className="border-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                  {model.modelKey}
                </span>
                <span className="brutal-badge bg-[var(--accent-cyan)] text-[#0D0D0D]">
                  {model.classes.length} clases
                </span>
              </div>
              <p className="text-sm font-extrabold">{model.label}</p>

              <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-2">
                  <span className="block text-[10px] brutal-text-muted">
                    ACCURACY
                  </span>
                  <strong className="text-base">
                    <RollingNumber
                      value={Math.round(model.accuracy * 1000) / 10}
                      decimals={1}
                      suffix="%"
                    />
                  </strong>
                </div>
                <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-2">
                  <span className="block text-[10px] brutal-text-muted">
                    MACRO-F1
                  </span>
                  <strong className="text-base">
                    <RollingNumber
                      value={Math.round(model.macroF1 * 1000) / 10}
                      decimals={1}
                      suffix="%"
                    />
                  </strong>
                </div>
              </div>

              <p className="font-mono text-[11px] brutal-text-muted">
                Muestras: {model.sampleCount} (train {model.trainCount} / val{' '}
                {model.validationCount})
              </p>
            </div>
          ))}
        </div>

        {/* Live Prediction Playground */}
        <div className="border-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-4 space-y-3">
          <div className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase">
            <Gauge className="h-4 w-4" />
            <span>Probar predicción en vivo (&lt;5ms)</span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={predictText}
              onChange={(e) => setPredictText(e.target.value)}
              placeholder="Describe una tarea o pregunta del chat..."
              className="brutal-input flex-1 text-sm font-semibold"
            />
            <button
              type="button"
              disabled={predicting}
              onClick={() => void handlePredictLive()}
              className="brutal-btn brutal-btn-primary shrink-0 text-xs sm:text-sm"
            >
              {predicting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              <span>Predecir ahora</span>
            </button>
          </div>

          {predictions.length > 0 && (
            <div className="grid gap-3 pt-2 md:grid-cols-3">
              {predictions.map((pred) => (
                <div
                  key={pred.modelKey}
                  className="border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="brutal-badge bg-[#0D0D0D] text-[#00E5FF]">
                      {pred.modelKey}
                    </span>
                    <span className="brutal-badge bg-[var(--accent-lime)] text-[#0D0D0D]">
                      {pred.latencyMs.toFixed(2)} ms
                    </span>
                  </div>
                  <p className="font-mono text-base font-extrabold">
                    {pred.predictedLabel}
                  </p>
                  <p className="font-mono text-[11px] brutal-text-muted">
                    Confianza: {Math.round(pred.confidence * 100)}%
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
