import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api/http';
import {
  getMcpConnectorById,
  updateMcpConnector,
} from '@/lib/db/repositories';
import { getMcpAdapter } from '@/lib/mcp/registry';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const connector = getMcpConnectorById(id);
    if (!connector) {
      return NextResponse.json(
        { error: 'Conector MCP no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const adapter = getMcpAdapter(id);
    if (!adapter) {
      return NextResponse.json(
        { error: `No existe adaptador registrado para "${id}".`, code: 'ADAPTER_NOT_FOUND' },
        { status: 400 }
      );
    }

    const result = await adapter.testConnection(connector);
    const updated = updateMcpConnector(id, {
      lastStatus: result.status,
      lastCheckedAt: result.checkedAt,
    });

    return NextResponse.json({
      connector: updated ?? connector,
      result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
