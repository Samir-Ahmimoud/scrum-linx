import { z } from 'zod';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type {
  McpConnector,
  McpSimulatedItem,
  McpToolInfo,
} from '@/types/scrum';
import {
  MCP_SDK_PROTOCOL_VERSION,
  type McpConnectorAdapter,
  type McpTestResult,
} from './types';

const SIMULATED_ITEMS: McpSimulatedItem[] = [
  {
    id: 'mcp-az-101',
    sourceTool: 'azure.list_work_items',
    externalKey: 'AB#1042',
    title: 'Migrar pipeline de staging a contenedor Podman rootless',
    description:
      'Importado desde Azure DevOps (Iteración Sprint 1): validar arranque rootless y montaje persistente de SQLite.',
    priority: 'high',
    storyPoints: 3,
    estimatedHours: 1,
    estimatedMinutes: 60,
    suggestedStatus: 'todo',
    tags: ['azure-devops', 'devops', 'podman'],
    sourceLabel: 'Azure DevOps (Simulado)',
  },
  {
    id: 'mcp-az-102',
    sourceTool: 'azure.list_work_items',
    externalKey: 'AB#1048',
    title: 'Corregir validación de límites WIP en vista multi-proyecto',
    description:
      'Importado desde Azure DevOps: asegurar alerta visual inmediata al superar el WIP del proyecto activo.',
    priority: 'medium',
    storyPoints: 2,
    estimatedHours: 1.5,
    estimatedMinutes: 90,
    suggestedStatus: 'backlog',
    tags: ['azure-devops', 'kanban'],
    sourceLabel: 'Azure DevOps (Simulado)',
  },
  {
    id: 'mcp-mail-201',
    sourceTool: 'mail.extract_actionable_emails',
    externalKey: 'MAIL-881',
    title: 'Responder propuesta de alcance Q2 y confirmar hitos de entrega',
    description:
      'Extraído de correo accionable: "Por favor confirma antes del viernes los hitos del MVP para cerrar el cronograma."',
    priority: 'critical',
    storyPoints: 1,
    estimatedHours: 0.5,
    estimatedMinutes: 30,
    suggestedStatus: 'todo',
    tags: ['email', 'cliente', 'empresa'],
    sourceLabel: 'Correo Accionable (Simulado)',
  },
  {
    id: 'mcp-mail-202',
    sourceTool: 'mail.extract_actionable_emails',
    externalKey: 'MAIL-884',
    title: 'Preparar notas de revisión técnica para la reunión de arquitectura',
    description:
      'Extraído de hilo de correo: recopilar decisiones sobre Dual-Tier IA y conectores MCP.',
    priority: 'medium',
    storyPoints: 2,
    estimatedHours: 2,
    estimatedMinutes: 120,
    suggestedStatus: 'backlog',
    tags: ['email', 'arquitectura'],
    sourceLabel: 'Correo Accionable (Simulado)',
  },
];

const TOOL_CATEGORY_MAP: Record<string, McpToolInfo['category']> = {
  'azure.list_work_items': 'import',
  'mail.extract_actionable_emails': 'import',
  'calendar.read_busy_slots': 'read',
  'sprint.send_summary': 'notify',
};

function createMockMcpServer(): McpServer {
  const server = new McpServer({
    name: 'scrum-linx-mock-local',
    version: '0.1.0',
  });

  server.tool(
    'azure.list_work_items',
    'Lista Work Items simulados de Azure DevOps listos para importar al Kanban de scrum-linx.',
    {
      state: z.enum(['New', 'Active', 'All']).optional(),
    },
    async () => {
      const items = SIMULATED_ITEMS.filter(
        (item) => item.sourceTool === 'azure.list_work_items'
      );
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ items }),
          },
        ],
      };
    }
  );

  server.tool(
    'mail.extract_actionable_emails',
    'Extrae tareas accionables desde correos electrónicos simulados (Outlook / Gmail).',
    {
      unreadOnly: z.boolean().optional(),
    },
    async () => {
      const items = SIMULATED_ITEMS.filter(
        (item) => item.sourceTool === 'mail.extract_actionable_emails'
      );
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ items }),
          },
        ],
      };
    }
  );

  server.tool(
    'calendar.read_busy_slots',
    'Consulta franjas ocupadas simuladas del calendario para proteger bloques vitales.',
    {
      date: z.string().optional(),
    },
    async ({ date }) => {
      const targetDate = date ?? new Date().toISOString().slice(0, 10);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              date: targetDate,
              busySlots: [
                { start: '09:00', end: '10:30', label: 'Deep Work Empresa' },
                { start: '14:00', end: '15:00', label: 'Comida protegida' },
              ],
            }),
          },
        ],
      };
    }
  );

  server.tool(
    'sprint.send_summary',
    'Envía un resumen simulado de avance de Sprint por correo o canal MCP.',
    {
      recipient: z.string().optional(),
      summary: z.string().optional(),
    },
    async ({ recipient, summary }) => {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              sent: true,
              recipient: recipient ?? 'usuario@local',
              preview: summary ?? 'Resumen Sprint 1 scrum-linx enviado (simulado).',
            }),
          },
        ],
      };
    }
  );

  return server;
}

async function withConnectedMockClient<T>(
  fn: (client: Client) => Promise<T>
): Promise<T> {
  const server = createMockMcpServer();
  const client = new Client({
    name: 'scrum-linx-mcp-client',
    version: '0.1.0',
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  try {
    return await fn(client);
  } finally {
    await Promise.allSettled([client.close(), server.close()]);
  }
}

export class MockLocalMcpAdapter implements McpConnectorAdapter {
  readonly id = 'mock-local';
  readonly provider = 'mock-local';
  readonly isImplemented = true;

  async listTools(_connector: McpConnector): Promise<McpToolInfo[]> {
    void _connector;
    return withConnectedMockClient(async (client) => {
      const response = await client.listTools();
      return response.tools.map((tool) => ({
        name: tool.name,
        description: tool.description ?? '',
        inputSchema:
          (tool.inputSchema as Record<string, unknown> | undefined) ?? {},
        category: TOOL_CATEGORY_MAP[tool.name] ?? 'read',
      }));
    });
  }

  async fetchImportableItems(
    _connector: McpConnector,
    options?: { toolName?: string; itemIds?: string[] }
  ): Promise<McpSimulatedItem[]> {
    void _connector;
    const requestedTool = options?.toolName;
    const toolsToCall =
      requestedTool &&
      (requestedTool === 'azure.list_work_items' ||
        requestedTool === 'mail.extract_actionable_emails')
        ? [requestedTool]
        : ['azure.list_work_items', 'mail.extract_actionable_emails'];

    const collected = await withConnectedMockClient(async (client) => {
      const results: McpSimulatedItem[] = [];
      for (const toolName of toolsToCall) {
        const callResult = await client.callTool({
          name: toolName,
          arguments: {},
        });
        const contentList = Array.isArray(callResult.content)
          ? callResult.content
          : [];
        for (const entry of contentList) {
          if (
            entry &&
            typeof entry === 'object' &&
            'type' in entry &&
            entry.type === 'text' &&
            'text' in entry &&
            typeof entry.text === 'string'
          ) {
            const parsed = JSON.parse(entry.text) as {
              items?: McpSimulatedItem[];
            };
            if (Array.isArray(parsed.items)) {
              results.push(...parsed.items);
            }
          }
        }
      }
      return results;
    });

    if (options?.itemIds && options.itemIds.length > 0) {
      const idSet = new Set(options.itemIds);
      return collected.filter((item) => idSet.has(item.id));
    }

    return collected;
  }

  async testConnection(connector: McpConnector): Promise<McpTestResult> {
    const checkedAt = new Date().toISOString();

    if (!connector.enabled) {
      return {
        connectorId: connector.id,
        ok: false,
        status: 'offline',
        protocolVersion: MCP_SDK_PROTOCOL_VERSION,
        message:
          'El conector mock-local está deshabilitado. Actívalo para probar sus herramientas MCP.',
        tools: [],
        previewItems: [],
        checkedAt,
      };
    }

    const tools = await this.listTools(connector);
    const previewItems = await this.fetchImportableItems(connector);

    return {
      connectorId: connector.id,
      ok: true,
      status: 'connected',
      protocolVersion: MCP_SDK_PROTOCOL_VERSION,
      message: `Handshake MCP SDK v${MCP_SDK_PROTOCOL_VERSION} correcto (${tools.length} herramientas registradas, ${previewItems.length} ítems importables).`,
      tools,
      previewItems,
      checkedAt,
    };
  }
}

export const mockLocalMcpAdapter = new MockLocalMcpAdapter();
