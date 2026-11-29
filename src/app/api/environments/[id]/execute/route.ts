import { NextResponse } from 'next/server';
import { executeOperation, type ExecuteInput } from '@/lib/server/executor';
import { handleError, notFound } from '@/lib/server/respond';
import { getEnvironment } from '@/lib/server/store';

type Context = { params: Promise<{ id: string }> };

export const maxDuration = 900;

export async function POST(request: Request, { params }: Context) {
  try {
    const env = await getEnvironment((await params).id);
    if (!env) return notFound();
    const input = (await request.json()) as ExecuteInput;
    return NextResponse.json(await executeOperation(env, input));
  } catch (err) {
    return handleError(err);
  }
}
