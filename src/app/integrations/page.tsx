'use client';

import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  Kanban,
  Loader2,
  Plug,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/components/ToastProvider';
import {
  MCP_STATUS_META,
  PRIORITY_META,
  formatHours,
} from '@/lib/ui/labels';
import type {
  McpConnector,
  McpSimulatedItem,
  McpToolInfo,
  ProjectWithCounts,
} from '@/types/scrum';

interface EnrichedMcpConnector extends McpConnector {
  implemented: boolean;
  tools: McpToolInfo[];
  previewItems: McpSimulatedItem[];
}

interface McpTestResponse {
  connector: McpConnector;
  result: {
    connectorId: string;
    ok: boolean;
    status: McpConnector['lastStatus'];
    protocolVersion: string;
    message: string;
    tools: McpToolInfo[];
    previewItems: McpSimulatedItem[];
    checkedAt: string;
  };
}

const PLANNED_CAPABILITIES: Record<
  string,
  { badge: string; summary: string; capabilities: string[] }
> = {
  'azure-devops': {
    badge: 'US-17 · SPRINT 4',
    summary:
      'Sincronización bidireccional de Work Items, Bugs, Sprints y Pull Requests desde Azure DevOps Boards vía MCP stdio.',
    capabilities: [
      'Listar Work Items por iteración y estado',
      'Importar incidencias y tareas con trazabilidad externa',
      'Actualizar estado al mover tarjetas en el Kanban local',
    ],
  },
  'outlook-m365': {
    badge: 'US-18 · SPRINT 4',
    summary:
      'Lectura de huecos ocupados en calendario corporativo y extracción de correos accionables mediante Microsoft Graph MCP.',
    capabilities: [
      'Mail.Read para detectar compromisos y entregas',
      'Calendars.Read para estimar capacidad real del Sprint',
      'Mail.Send para enviar resúmenes de cierre bajo confirmación',
    ],
  },
  'gmail-gcal': {
    badge: 'US-18 · SPRINT 4',
    summary:
      'Integración con Gmail y Google Calendar para proyectos personales o de fin de semana sin salir del flujo local-first.',
    capabilities: [
      'Detección de tareas en hilos etiquetados',
      'Cálculo de bloques libres de fin de semana',
      'Sincronización unidireccional segura con tokens locales',
    ],
  },
};

export default function IntegrationsPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [protocolVersion, setProtocolVersion] = useState<string>('...');
  const [connectors, setConnectors] = useState<EnrichedMcpConnector[]>([]);
  const [projects, setProjects] = useState<ProjectWithCounts[]>([]);

  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const [testMessage, setTestMessage] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<{
    count: number;
    projectId: string;
    projectName: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadIntegrations = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [mcpRes, projRes] = await Promise.all([
        fetch('/api/mcp/connectors', { cache: 'no-store' }),
        fetch('/api/projects', { cache: 'no-store' }),
      ]);

      if (mcpRes.ok) {
        const mcpData = (await mcpRes.json()) as {
          connectors?: EnrichedMcpConnector[];
          protocolVersion?: string;
        };
        const list = mcpData.connectors ?? [];
        setConnectors(list);
        if (mcpData.protocolVersion) {
          setProtocolVersion(mcpData.protocolVersion);
        }
        const mock = list.find((c) => c.id === 'mock-local');
        if (mock && mock.previewItems.length > 0) {
          setSelectedItemIds((prev) =>
            prev.length > 0 ? prev : mock.previewItems.map((i) => i.id)
          );
        }
      } else {
        setErrorMessage('No se pudieron cargar los conectores MCP.');
      }

      if (projRes.ok) {
        const projData = (await projRes.json()) as {
          projects?: ProjectWithCounts[];
        };
        const projList = projData.projects ?? [];
        setProjects(projList);
        if (projList.length > 0) {
          setSelectedProjectId((prev) => prev || projList[0].id);
        }
      }
    } catch {
      setErrorMessage('Error de red al cargar integraciones MCP.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIntegrations();
  }, [loadIntegrations]);

  const handleToggleMock = async (connector: EnrichedMcpConnector) => {
    setTogglingId(connector.id);
    setErrorMessage(null);
    setTestMessage(null);
    try {
      const res = await fetch(`/api/mcp/connectors/${connector.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !connector.enabled }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setErrorMessage(data.error ?? 'No se pudo actualizar el conector.');
        return;
      }
      showToast({
        type: 'info',
        title: `Conector ${connector.id} ${
          !connector.enabled ? 'habilitado' : 'deshabilitado'
        }`,
      });
      await loadIntegrations();
    } catch {
      setErrorMessage('Error de red al actualizar el estado del conector.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleTestConnection = async (connectorId: string) => {
    setTestingId(connectorId);
    setErrorMessage(null);
    setTestMessage(null);
    try {
      const res = await fetch(`/api/mcp/connectors/${connectorId}/test`, {
        method: 'POST',
      });
      const data = (await res.json()) as McpTestResponse & { error?: string };
      if (!res.ok) {
        setErrorMessage(data.error ?? 'Error al probar conexión MCP.');
        return;
      }

      setTestMessage(data.result.message);
      showToast({
        type: 'success',
        title: 'Conexión MCP verificada',
        message: `${data.result.tools.length} tools descubiertas.`,
      });
      setConnectors((prev) =>
        prev.map((conn) =>
          conn.id === connectorId
            ? {
                ...conn,
                ...data.connector,
                tools: data.result.tools,
                previewItems: data.result.previewItems,
              }
            : conn
        )
      );
      if (data.result.previewItems.length > 0) {
        setSelectedItemIds(data.result.previewItems.map((i) => i.id));
      }
    } catch {
      setErrorMessage('Error de red al ejecutar test MCP.');
    } finally {
      setTestingId(null);
    }
  };

  const handleImportItems = async (connectorId: string) => {
    if (!selectedProjectId) {
      setErrorMessage(
        'Selecciona o crea un proyecto destino antes de importar ítems al Kanban.'
      );
      return;
    }
    if (selectedItemIds.length === 0) {
      setErrorMessage('Marca al menos un ítem simulado para importar.');
      return;
    }

    setImporting(true);
    setErrorMessage(null);
    setImportSuccess(null);
    try {
      const res = await fetch(`/api/mcp/connectors/${connectorId}/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: selectedProjectId,
          itemIds: selectedItemIds,
        }),
      });
      const data = (await res.json()) as {
        importedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setErrorMessage(data.error ?? 'No se pudieron importar los ítems MCP.');
        return;
      }

      const targetProj = projects.find((p) => p.id === selectedProjectId);
      const count = data.importedCount ?? selectedItemIds.length;
      setImportSuccess({
        count,
        projectId: selectedProjectId,
        projectName: targetProj?.name ?? 'Proyecto seleccionado',
      });
      showToast({
        type: 'success',
        title: `${count} tareas importadas desde MCP`,
        message: `Destino: ${targetProj?.name ?? 'Proyecto seleccionado'}`,
      });
    } catch {
      setErrorMessage('Error de red al importar tareas desde MCP.');
    } finally {
      setImporting(false);
    }
  };

  const toggleItemSelection = (itemId: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(itemId)
        ? prev.filter((id) => id !== itemId)
        : [...prev, itemId]
    );
  };

  if (loading) {
    return (
      <div className="brutal-card flex items-center gap-3 p-6">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="font-mono text-sm font-bold">
          Cargando adaptadores y registro MCP...
        </span>
      </div>
    );
  }

  const mockConnector = connectors.find((c) => c.id === 'mock-local');
  const plannedConnectors = connectors.filter((c) => c.id !== 'mock-local');

  return (
    <div className="space-y-6">
      {/* Architecture Header */}
      <section className="brutal-card-lg bg-[var(--accent-violet)] p-5 text-[#0D0D0D] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="brutal-badge bg-[#0D0D0D] text-[#C084FC]">
                US-06 · @modelcontextprotocol/sdk
              </span>
              <span className="brutal-badge bg-[#FFFFFF] text-[#0D0D0D]">
                PROTOCOLO {protocolVersion}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
              Conectores MCP Modulares
            </h1>
            <p className="mt-1 text-sm font-medium text-[#0D0D0D]/90">
              Arquitectura desacoplada sobre el SDK oficial de Model Context
              Protocol. Cada conector expone tools estandarizadas para lectura
              e importación segura hacia el Kanban de scrum-linx.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadIntegrations()}
            className="brutal-btn bg-[#FFFFFF] text-[#0D0D0D] text-xs"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Actualizar</span>
          </button>
        </div>
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="brutal-card flex items-start gap-3 bg-[var(--accent-coral)] p-4 text-[#0D0D0D]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm font-bold">{errorMessage}</p>
        </div>
      )}

      {testMessage && (
        <div
          role="status"
          className="brutal-card flex items-start gap-3 bg-[var(--accent-cyan)] p-4 text-[#0D0D0D]"
        >
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm font-bold">{testMessage}</p>
        </div>
      )}

      {importSuccess && (
        <div
          role="status"
          className="brutal-card flex flex-col gap-3 bg-[var(--accent-lime)] p-4 text-[#0D0D0D] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0" />
            <p className="text-sm font-bold">
              Se importaron {importSuccess.count} tareas al proyecto{' '}
              <strong>{importSuccess.projectName}</strong>.
            </p>
          </div>
          <Link
            href={`/kanban?projectId=${importSuccess.projectId}`}
            className="brutal-btn bg-[#FFE500] text-[#0D0D0D] text-xs"
          >
            <Kanban className="h-4 w-4" />
            <span>Abrir Kanban del proyecto →</span>
          </Link>
        </div>
      )}

      {/* Active Mock Local Connector */}
      {mockConnector && (
        <section className="brutal-card-lg space-y-5 p-5 sm:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="brutal-badge bg-[var(--accent-yellow)] text-[#0D0D0D]">
                  <Plug className="h-3.5 w-3.5" />
                  mock-local
                </span>
                <span
                  className="brutal-badge text-[#0D0D0D]"
                  style={{
                    backgroundColor:
                      MCP_STATUS_META[mockConnector.lastStatus].color,
                  }}
                >
                  {MCP_STATUS_META[mockConnector.lastStatus].label}
                </span>
                <span className="brutal-badge bg-[var(--bg-surface-muted)]">
                  TRANSPORTE: {mockConnector.transport}
                </span>
              </div>
              <h2 className="text-xl font-bold">{mockConnector.name}</h2>
              <p className="text-sm brutal-text-muted">
                Servidor MCP real sobre{' '}
                <code className="font-mono font-bold">InMemoryTransport</code>{' '}
                del SDK oficial. Permite probar descubrimiento de tools e
                importación de Work Items y correos simulados al Kanban.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="brutal-btn brutal-btn-secondary cursor-pointer px-3.5 py-2 text-xs">
                <input
                  type="checkbox"
                  checked={mockConnector.enabled}
                  disabled={togglingId === mockConnector.id}
                  onChange={() => void handleToggleMock(mockConnector)}
                  className="h-4 w-4 accent-[#0D0D0D]"
                />
                <span>
                  {mockConnector.enabled ? 'Habilitado' : 'Deshabilitado'}
                </span>
              </label>

              <button
                type="button"
                disabled={
                  !mockConnector.enabled || testingId === mockConnector.id
                }
                onClick={() => void handleTestConnection(mockConnector.id)}
                className="brutal-btn brutal-btn-cyan text-xs sm:text-sm"
              >
                {testingId === mockConnector.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Terminal className="h-4 w-4" />
                )}
                <span>Probar conexión y listar Tools MCP</span>
              </button>
            </div>
          </div>

          {!mockConnector.enabled ? (
            <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-4 text-sm brutal-text-muted">
              El conector <code className="font-mono font-bold">mock-local</code>{' '}
              está deshabilitado. Activa el interruptor superior para listar sus
              tools MCP e importar ítems de prueba.
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Tools list */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-2 font-mono text-sm font-bold uppercase">
                    <Wrench className="h-4 w-4" />
                    <span>Tools MCP Descubiertas ({mockConnector.tools.length})</span>
                  </h3>
                </div>

                {mockConnector.tools.length === 0 ? (
                  <p className="text-xs brutal-text-muted">
                    Pulsa «Probar conexión y listar Tools MCP» para descubrir las
                    herramientas del servidor.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {mockConnector.tools.map((tool) => (
                      <div
                        key={tool.name}
                        className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <code className="font-mono text-xs font-bold">
                            {tool.name}
                          </code>
                          <span className="brutal-badge bg-[var(--accent-yellow)] text-[#0D0D0D]">
                            {tool.category}
                          </span>
                        </div>
                        <p className="mt-1 text-xs brutal-text-muted">
                          {tool.description}
                        </p>
                        <pre className="mt-2 overflow-x-auto border border-[var(--border-color)] bg-[var(--bg-surface)] p-2 font-mono text-[10px]">
                          {JSON.stringify(tool.inputSchema, null, 2)}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Simulated Items Import */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-mono text-sm font-bold uppercase">
                    Ítems Simulados Importables (
                    {mockConnector.previewItems.length})
                  </h3>
                  {mockConnector.previewItems.length > 0 && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedItemIds(
                            mockConnector.previewItems.map((i) => i.id)
                          )
                        }
                        className="brutal-btn brutal-btn-secondary px-2 py-1 text-[11px]"
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedItemIds([])}
                        className="brutal-btn brutal-btn-secondary px-2 py-1 text-[11px]"
                      >
                        Ninguno
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {mockConnector.previewItems.map((item) => {
                    const checked = selectedItemIds.includes(item.id);
                    const pMeta = PRIORITY_META[item.priority];
                    return (
                      <label
                        key={item.id}
                        className={`flex cursor-pointer items-start gap-3 border-2 border-[var(--border-color)] p-3 transition-colors ${
                          checked
                            ? 'bg-[var(--bg-surface-muted)]'
                            : 'bg-[var(--bg-surface)] opacity-75'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleItemSelection(item.id)}
                          className="mt-1 h-4 w-4 shrink-0 accent-[#0D0D0D]"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                              {item.externalKey}
                            </span>
                            <span
                              className="brutal-badge text-[#0D0D0D]"
                              style={{ backgroundColor: pMeta.color }}
                            >
                              {pMeta.label}
                            </span>
                            <span className="brutal-badge bg-[var(--accent-cyan)] text-[#0D0D0D]">
                              {item.storyPoints} SP ·{' '}
                              {formatHours(
                                item.estimatedHours,
                                item.estimatedMinutes
                              )}
                            </span>
                          </div>
                          <p className="text-sm font-bold leading-snug">
                            {item.title}
                          </p>
                          <p className="text-xs brutal-text-muted">
                            {item.description}
                          </p>
                          <p className="font-mono text-[10px] brutal-text-muted">
                            {item.sourceLabel} · Tool: {item.sourceTool}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {/* Target Project + Import CTA */}
                <div className="border-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-4 space-y-3">
                  {projects.length === 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-bold">
                        Crea al menos un proyecto antes de importar ítems MCP
                        al Kanban.
                      </p>
                      <Link
                        href="/projects/new"
                        className="brutal-btn brutal-btn-primary text-xs"
                      >
                        <span>Crear proyecto</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label
                          htmlFor="mcp-target-project"
                          className="mb-1 block font-mono text-xs font-bold uppercase"
                        >
                          Proyecto destino en Kanban
                        </label>
                        <select
                          id="mcp-target-project"
                          value={selectedProjectId}
                          onChange={(e) => setSelectedProjectId(e.target.value)}
                          className="brutal-input py-2 text-sm font-semibold"
                        >
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.taskCount} tareas actuales)
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        disabled={importing || selectedItemIds.length === 0}
                        onClick={() => void handleImportItems(mockConnector.id)}
                        className="brutal-btn brutal-btn-primary w-full py-2.5 text-sm"
                      >
                        {importing ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Importando al Kanban...</span>
                          </>
                        ) : (
                          <>
                            <Download className="h-4 w-4" />
                            <span>
                              Simular extracción e importar al Kanban (
                              {selectedItemIds.length})
                            </span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Planned Sprint 4 Connectors */}
      <section className="space-y-3">
        <h2 className="text-xl font-bold">
          Conectores Empresariales y Personales (Arquitectura Lista · Sprint 4)
        </h2>

        <div className="grid gap-4 md:grid-cols-3">
          {plannedConnectors.map((connector) => {
            const info = PLANNED_CAPABILITIES[connector.id] ?? {
              badge: 'SPRINT 4',
              summary: 'Conector MCP planificado para la fase de integraciones.',
              capabilities: [],
            };
            return (
              <article
                key={connector.id}
                className="brutal-card flex flex-col justify-between p-5"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="brutal-badge bg-[var(--accent-violet)] text-[#0D0D0D]">
                      ARQUITECTURA LISTA · SPRINT 4
                    </span>
                    <span className="brutal-badge bg-[var(--bg-surface-muted)]">
                      {connector.transport}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-lg font-bold">{connector.name}</h3>
                    <p className="mt-1 text-xs brutal-text-muted">
                      {info.summary}
                    </p>
                  </div>

                  {info.capabilities.length > 0 && (
                    <ul className="space-y-1 border-t-2 border-[var(--border-color)] pt-2.5 text-xs">
                      {info.capabilities.map((cap) => (
                        <li key={cap} className="flex items-start gap-1.5">
                          <span className="font-mono font-bold">→</span>
                          <span>{cap}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="mt-4 pt-2">
                  <button
                    type="button"
                    disabled
                    title="Disponible en Sprint 4"
                    className="brutal-btn brutal-btn-secondary w-full text-xs"
                  >
                    <Plug className="h-3.5 w-3.5" />
                    <span>Disponible en Sprint 4 ({info.badge})</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
