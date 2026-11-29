import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import {
  getMcpConnectorById,
  updateMcpConnector,
} from '@/lib/db/repositories';
import { getMcpAdapter } from '@/lib/mcp/registry';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const UpdateConnectorSchema = z.object({
  enabled: z.boolean().optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const existing = getMcpConnectorById(id);
    if (!existing) {
      return NextResponse.json(
        { error: 'Conector MCP no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const parsed = UpdateConnectorSchema.parse(body);
    const adapter = getMcpAdapter(id);

    let nextStatus = existing.lastStatus;
    if (parsed.enabled !== undefined) {
      if (adapter?.isImplemented) {
        nextStatus = parsed.enabled ? 'connected' : 'offline';
      } else {
        nextStatus = 'planned_sprint_4';
      }
    }

    const connector = updateMcpConnector(id, {
      enabled: parsed.enabled,
      config: parsed.config,
      lastStatus: nextStatus,
    });

    return NextResponse.json({ connector });
  } catch (error) {
    return handleApiError(error);
  }
}
