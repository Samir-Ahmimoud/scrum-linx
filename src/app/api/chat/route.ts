import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { answerGlobalChat } from '@/lib/ai/chatbot';
import { handleApiError } from '@/lib/api/http';
import { clearChatMessages, listChatMessages } from '@/lib/db/repositories';

const PostChatSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  scopeProjectId: z.string().min(1).nullable().optional(),
  mode: z.enum(['auto', 'fast', 'large']).optional().default('auto'),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const sp = request.nextUrl.searchParams;
    const limitRaw = sp.get('limit');
    const limit = limitRaw ? Math.min(200, Math.max(1, Number(limitRaw) || 60)) : 60;
    const scopeProjectId = sp.get('scopeProjectId') || null;
    const messages = listChatMessages(limit, scopeProjectId);

    return NextResponse.json({ messages });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = PostChatSchema.parse(body);

    const response = await answerGlobalChat({
      message: parsed.message,
      scopeProjectId: parsed.scopeProjectId ?? null,
      mode: parsed.mode,
    });

    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  try {
    const scopeProjectId =
      request.nextUrl.searchParams.get('scopeProjectId') || null;
    const deletedCount = clearChatMessages(scopeProjectId);
    return NextResponse.json({ cleared: true, deletedCount });
  } catch (error) {
    return handleApiError(error);
  }
}
