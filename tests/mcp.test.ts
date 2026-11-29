import { describe, expect, it } from 'vitest';
import {
  getMcpAdapter,
  listRegisteredMcpAdapters,
} from '@/lib/mcp/registry';
import { MCP_SDK_PROTOCOL_VERSION } from '@/lib/mcp/types';
import type { McpConnector } from '@/types/scrum';

function makeConnector(overrides: Partial<McpConnector> & { id: string }): McpConnector {
  const now = new Date().toISOString();
  return {
    name: overrides.id,
    provider: overrides.id,
    transport: 'mock',
    enabled: true,
    config: {},
    lastStatus: 'connected',
    lastCheckedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('MCP modular layer (@modelcontextprotocol/sdk)', () => {
  it('lists tools, tests connection, and fetches importable items for mock-local via SDK', async () => {
    const adapter = getMcpAdapter('mock-local');
    expect(adapter).not.toBeNull();
    expect(adapter?.isImplemented).toBe(true);

    const connector = makeConnector({ id: 'mock-local', enabled: true });

    const tools = await adapter!.listTools(connector);
    expect(tools).toHaveLength(4);
    expect(tools.map((t) => t.name)).toEqual([
      'azure.list_work_items',
      'mail.extract_actionable_emails',
      'calendar.read_busy_slots',
      'sprint.send_summary',
    ]);
    for (const tool of tools) {
      expect(tool.description.length).toBeGreaterThan(5);
      expect(tool.inputSchema).toBeTypeOf('object');
    }

    const testResult = await adapter!.testConnection(connector);
    expect(testResult.ok).toBe(true);
    expect(testResult.status).toBe('connected');
    expect(testResult.protocolVersion).toBe(MCP_SDK_PROTOCOL_VERSION);
    expect(testResult.tools).toHaveLength(4);
    expect(testResult.previewItems).toHaveLength(4);

    // Fetch all importable items
    const allItems = await adapter!.fetchImportableItems(connector);
    expect(allItems).toHaveLength(4);
    expect(allItems.map((i) => i.id)).toEqual([
      'mcp-az-101',
      'mcp-az-102',
      'mcp-mail-201',
      'mcp-mail-202',
    ]);

    // Filter by toolName and itemIds
    const mailItems = await adapter!.fetchImportableItems(connector, {
      toolName: 'mail.extract_actionable_emails',
    });
    expect(mailItems).toHaveLength(2);
    expect(mailItems.every((i) => i.sourceTool === 'mail.extract_actionable_emails')).toBe(
      true
    );

    const singleItem = await adapter!.fetchImportableItems(connector, {
      itemIds: ['mcp-az-101'],
    });
    expect(singleItem).toHaveLength(1);
    expect(singleItem[0]?.externalKey).toBe('AB#1042');

    // Disabled mock-local reports offline in testConnection
    const disabledResult = await adapter!.testConnection(
      makeConnector({ id: 'mock-local', enabled: false })
    );
    expect(disabledResult.ok).toBe(false);
    expect(disabledResult.status).toBe('offline');
    expect(disabledResult.tools).toEqual([]);
  });

  it('registers azure-devops, outlook-m365 and gmail-gcal with isImplemented === false', async () => {
    const plannedIds = ['azure-devops', 'outlook-m365', 'gmail-gcal'] as const;

    const allAdapters = listRegisteredMcpAdapters();
    expect(allAdapters).toHaveLength(4);

    for (const id of plannedIds) {
      const adapter = getMcpAdapter(id);
      expect(adapter, `adapter ${id} should be registered`).not.toBeNull();
      expect(adapter?.isImplemented).toBe(false);

      const connector = makeConnector({
        id,
        enabled: false,
        lastStatus: 'planned_sprint_4',
      });
      expect(await adapter!.listTools(connector)).toEqual([]);
      expect(await adapter!.fetchImportableItems(connector)).toEqual([]);

      const testRes = await adapter!.testConnection(connector);
      expect(testRes.ok).toBe(false);
      expect(testRes.status).toBe('planned_sprint_4');
      expect(testRes.protocolVersion).toBe(MCP_SDK_PROTOCOL_VERSION);
    }

    expect(getMcpAdapter('non-existent-provider')).toBeNull();
  });
});
