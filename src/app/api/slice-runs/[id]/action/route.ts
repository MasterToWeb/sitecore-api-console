import { NextResponse } from 'next/server';
import type { SliceRunAction } from '@/lib/types';
import { errorResponse, handleError } from '@/lib/server/respond';
import { applyAction, ConflictError } from '@/lib/server/slice-runner';

type Context = { params: Promise<{ id: string }> };

const ACTIONS: SliceRunAction[] = ['pause', 'resume', 'cancel'];

export async function POST(request: Request, { params }: Context) {
  try {
    const { action } = (await request.json()) as { action?: SliceRunAction };
    if (!action || !ACTIONS.includes(action)) return errorResponse({ error: 'Unknown action.', code: 'BAD_REQUEST' }, 400);
    const run = await applyAction((await params).id, action);
    return run ? NextResponse.json(run) : errorResponse({ error: 'Run not found.', code: 'NOT_FOUND' }, 404);
  } catch (err) {
    if (err instanceof ConflictError) return errorResponse({ error: err.message, code: 'BAD_REQUEST' }, 409);
    return handleError(err);
  }
}
