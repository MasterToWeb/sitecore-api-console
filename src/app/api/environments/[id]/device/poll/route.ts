import { NextResponse } from 'next/server';
import type { DevicePollResult } from '@/lib/types';
import { pollDeviceFlow } from '@/lib/server/auth';
import { errorResponse, handleError, notFound, toSummary } from '@/lib/server/respond';
import { getEnvironment } from '@/lib/server/store';

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    const env = await getEnvironment((await params).id);
    if (!env) return notFound();
    const { flowId } = (await request.json()) as { flowId?: unknown };
    if (typeof flowId !== 'string') return errorResponse({ error: 'flowId is required.', code: 'BAD_REQUEST' }, 400);

    const result = await pollDeviceFlow(env, flowId);
    const body: DevicePollResult =
      result.status === 'complete' ? { status: 'complete', environment: toSummary((await getEnvironment(env.id)) ?? env) } : result;
    return NextResponse.json(body);
  } catch (err) {
    return handleError(err);
  }
}
