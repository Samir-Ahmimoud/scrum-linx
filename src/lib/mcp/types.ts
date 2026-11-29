import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/sdk/types.js';
import type {
  McpConnector,
  McpConnectorStatus,
  McpSimulatedItem,
  McpToolInfo,
} from '@/types/scrum';

export const MCP_SDK_PROTOCOL_VERSION = LATEST_PROTOCOL_VERSION;

export interface McpTestResult {
  connectorId: string;
  ok: boolean;
  status: McpConnectorStatus;
  protocolVersion: string;
  message: string;
  tools: McpToolInfo[];
  previewItems: McpSimulatedItem[];
  checkedAt: string;
}

export interface McpConnectorAdapter {
  readonly id: string;
  readonly provider: string;
  readonly isImplemented: boolean;
  testConnection(connector: McpConnector): Promise<McpTestResult>;
  listTools(connector: McpConnector): Promise<McpToolInfo[]>;
  fetchImportableItems(
    connector: McpConnector,
    options?: { toolName?: string; itemIds?: string[] }
  ): Promise<McpSimulatedItem[]>;
}
