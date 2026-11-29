import { NextResponse } from 'next/server';
import { startDeviceFlow } from '@/lib/server/auth';
import { errorResponse, handleError, notFound } from '@/lib/server/respond';
import { getEnvironment } from '@/lib/server/store';

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Context) {
  try {
    const env = await getEnvironment((await params).id);
    if (!env) return notFound();
    if (env.grantType !== 'device_code') {
      return errorResponse({ error: 'This environment does not use browser sign-in.', code: 'BAD_REQUEST' }, 400);
    }
    return NextResponse.json(await startDeviceFlow(env));
  } catch (err) {
    return handleError(err);
  }
}
