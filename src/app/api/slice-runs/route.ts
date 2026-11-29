import { NextResponse } from 'next/server';
import type { CreateSliceRunInput } from '@/lib/types';
import { errorResponse, handleError } from '@/lib/server/respond';
import { ConflictError, createRun, listRuns, startSliceRunner } from '@/lib/server/slice-runner';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    startSliceRunner();
    return NextResponse.json(await listRuns());
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(request: Request) {
  try {
    const run = await createRun((await request.json()) as CreateSliceRunInput);
    return NextResponse.json(run, { status: 201 });
  } catch (err) {
    if (err instanceof ConflictError) return errorResponse({ error: err.message, code: 'BAD_REQUEST' }, 409);
    return handleError(err);
  }
}
