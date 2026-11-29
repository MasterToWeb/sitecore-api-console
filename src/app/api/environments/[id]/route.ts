import { NextResponse } from 'next/server';
import type { EnvironmentInput } from '@/lib/types';
import { disconnect } from '@/lib/server/auth';
import { handleError, notFound, toSummary } from '@/lib/server/respond';
import { deleteEnvironment, getEnvironment, updateEnvironment } from '@/lib/server/store';

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const env = await getEnvironment((await params).id);
    return env ? NextResponse.json(toSummary(env)) : notFound();
  } catch (err) {
    return handleError(err);
  }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const env = await updateEnvironment(id, (await request.json()) as EnvironmentInput);
    if (!env) return notFound();
    disconnect(id);
    return NextResponse.json(toSummary(env));
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const { id } = await params;
    disconnect(id);
    return (await deleteEnvironment(id)) ? new NextResponse(null, { status: 204 }) : notFound();
  } catch (err) {
    return handleError(err);
  }
}
