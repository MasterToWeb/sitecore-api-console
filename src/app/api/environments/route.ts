import { NextResponse } from 'next/server';
import type { EnvironmentInput } from '@/lib/types';
import { handleError, toSummary } from '@/lib/server/respond';
import { createEnvironment, listEnvironments } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const envs = await listEnvironments();
    return NextResponse.json(envs.map(toSummary));
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as EnvironmentInput;
    const env = await createEnvironment(input);
    return NextResponse.json(toSummary(env), { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
