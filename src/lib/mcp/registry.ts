import type {
  McpConnector,
  McpSimulatedItem,
  McpToolInfo,
} from '@/types/scrum';
import { mockLocalMcpAdapter } from './mock-adapter';
import {
  MCP_SDK_PROTOCOL_VERSION,
  type McpConnectorAdapter,
  type McpTestResult,
} from './types';

class PlannedMcpAdapter implements McpConnectorAdapter {
  readonly id: string;
  readonly provider: string;
  readonly isImplemented = false;

  constructor(id: string, provider: string) {
    this.id = id;
    this.provider = provider;
  }

  async listTools(_connector: McpConnector): Promise<McpToolInfo[]> {
    void _connector;
    return [];
  }

  async fetchImportableItems(_connector: McpConnector): Promise<McpSimulatedItem[]> {
    void _connector;
    return [];
  }

  async testConnection(connector: McpConnector): Promise<McpTestResult> {
    return {
      connectorId: connector.id,
      ok: false,
      status: 'planned_sprint_4',
      protocolVersion: MCP_SDK_PROTOCOL_VERSION,
      message: `El conector "${connector.name}" está planificado para el Sprint 4 (US-16/US-17/US-18). Arquitectura MCP preparada.`,
      tools: [],
      previewItems: [],
      checkedAt: new Date().toISOString(),
    };
  }
}

const ADAPTER_REGISTRY: Record<string, McpConnectorAdapter> = {
  'mock-local': mockLocalMcpAdapter,
  'azure-devops': new PlannedMcpAdapter('azure-devops', 'azure-devops'),
  'outlook-m365': new PlannedMcpAdapter('outlook-m365', 'outlook-m365'),
  'gmail-gcal': new PlannedMcpAdapter('gmail-gcal', 'gmail-gcal'),
};

export function getMcpAdapter(
  connectorIdOrProvider: string
): McpConnectorAdapter | null {
  return ADAPTER_REGISTRY[connectorIdOrProvider] ?? null;
}

export function listRegisteredMcpAdapters(): McpConnectorAdapter[] {
  return Object.values(ADAPTER_REGISTRY);
}
