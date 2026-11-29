import { NextResponse } from 'next/server';
import { errorResponse, handleError } from '@/lib/server/respond';
import { ConflictError, deleteRun, getRun } from '@/lib/server/slice-runner';

type Context = { params: Promise<{ id: string }> };

const runNotFound = () => errorResponse({ error: 'Run not found.', code: 'NOT_FOUND' }, 404);

export async function GET(_request: Request, { params }: Context) {
  try {
    const run = await getRun((await params).id);
    return run ? NextResponse.json(run) : runNotFound();
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    return (await deleteRun((await params).id)) ? new NextResponse(null, { status: 204 }) : runNotFound();
  } catch (err) {
    if (err instanceof ConflictError) return errorResponse({ error: err.message, code: 'BAD_REQUEST' }, 409);
    return handleError(err);
  }
}
