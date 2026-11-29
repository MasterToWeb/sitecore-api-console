import { NextResponse } from 'next/server';
import type { ConnectInput } from '@/lib/types';
import { connect, signOut } from '@/lib/server/auth';
import { handleError, notFound, toSummary } from '@/lib/server/respond';
import { getEnvironment } from '@/lib/server/store';

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    const env = await getEnvironment((await params).id);
    if (!env) return notFound();
    const text = await request.text();
    const input = (text ? JSON.parse(text) : {}) as ConnectInput;
    await connect(env, input);
    return NextResponse.json(toSummary((await getEnvironment(env.id)) ?? env));
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const env = await getEnvironment((await params).id);
    if (!env) return notFound();
    await signOut(env);
    return NextResponse.json(toSummary((await getEnvironment(env.id)) ?? env));
  } catch (err) {
    return handleError(err);
  }
}

