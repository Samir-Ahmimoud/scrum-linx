import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api/http';
import { listMcpConnectors } from '@/lib/db/repositories';
import { getMcpAdapter } from '@/lib/mcp/registry';
import { MCP_SDK_PROTOCOL_VERSION } from '@/lib/mcp/types';

export async function GET(): Promise<NextResponse> {
  try {
    const connectors = listMcpConnectors();
    const enriched = await Promise.all(
      connectors.map(async (connector) => {
        const adapter = getMcpAdapter(connector.id);
        const implemented = adapter?.isImplemented ?? false;
        const tools =
          adapter && implemented && connector.enabled
            ? await adapter.listTools(connector)
            : [];
        const previewItems =
          adapter && implemented && connector.enabled
            ? await adapter.fetchImportableItems(connector)
            : [];
        return {
          ...connector,
          implemented,
          tools,
          previewItems,
        };
      })
    );

    return NextResponse.json({
      connectors: enriched,
      protocolVersion: MCP_SDK_PROTOCOL_VERSION,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
