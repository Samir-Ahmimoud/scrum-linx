import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import {
  WipLimitExceededError,
  createTask,
  getMcpConnectorById,
  getProjectById,
  getWipSummary,
} from '@/lib/db/repositories';
import { getMcpAdapter } from '@/lib/mcp/registry';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const ImportMcpSchema = z.object({
  projectId: z.string().min(1),
  toolName: z.string().min(1).optional(),
  itemIds: z.array(z.string().min(1)).optional(),
});

export async function POST(
  request: NextRequest,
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

    const body = await request.json();
    const { projectId, toolName, itemIds } = ImportMcpSchema.parse(body);

    const project = getProjectById(projectId);
    if (!project) {
      return NextResponse.json(
        { error: 'Proyecto destino no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const adapter = getMcpAdapter(id);
    if (!adapter || !adapter.isImplemented) {
      return NextResponse.json(
        {
          error: `El conector "${connector.name}" está planificado para Sprint 4 y aún no admite importación en vivo.`,
          code: 'NOT_IMPLEMENTED',
        },
        { status: 400 }
      );
    }

    if (!connector.enabled) {
      return NextResponse.json(
        {
          error: `El conector "${connector.name}" está deshabilitado. Actívalo antes de importar.`,
          code: 'CONNECTOR_DISABLED',
        },
        { status: 400 }
      );
    }

    const items = await adapter.fetchImportableItems(connector, {
      toolName,
      itemIds,
    });

    if (items.length === 0) {
      return NextResponse.json(
        {
          error: 'No se encontraron ítems para importar con los filtros indicados.',
          code: 'NO_ITEMS',
        },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const createdTasks = items.map((item) => {
      const baseInput = {
        projectId,
        title: `[${item.externalKey}] ${item.title}`,
        description: `${item.description}\n\nOrigen MCP: ${item.sourceLabel} (${item.sourceTool})`,
        priority: item.priority,
        storyPoints: item.storyPoints,
        estimatedHours: item.estimatedHours,
        estimatedMinutes: item.estimatedMinutes,
        aiDecisionMeta: {
          tier: 'mcp' as const,
          sourceConnectorId: id,
          sourceItemId: item.id,
          rationale: `Importado mediante ${item.sourceTool}`,
          classifiedAt: now,
        },
      };

      try {
        return createTask({
          ...baseInput,
          status: item.suggestedStatus,
        });
      } catch (err) {
        if (err instanceof WipLimitExceededError) {
          return createTask({
            ...baseInput,
            status: 'todo',
          });
        }
        throw err;
      }
    });

    const wipSummary = getWipSummary(projectId);

    return NextResponse.json(
      {
        importedCount: createdTasks.length,
        tasks: createdTasks,
        wipSummary,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
