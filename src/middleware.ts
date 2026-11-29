import { NextResponse, type NextRequest } from 'next/server';

const DEFAULT_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

function allowedHosts(): string[] {
  const configured = process.env.SITECORE_APIS_ALLOWED_HOSTS?.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  return configured?.length ? configured : DEFAULT_HOSTS;
}

function hostname(hostHeader: string): string {
  return hostHeader.startsWith('[') ? hostHeader.slice(0, hostHeader.indexOf(']') + 1) : hostHeader.split(':')[0];
}

/** Protects the local API against DNS rebinding and cross-site requests. */
export function middleware(request: NextRequest) {
  const host = request.headers.get('host')?.toLowerCase() ?? '';
  if (!allowedHosts().includes(hostname(host))) {
    return NextResponse.json({ error: 'Host not allowed.' }, { status: 403 });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const origin = request.headers.get('origin');
    if (origin) {
      let originHost = '';
      try {
        originHost = new URL(origin).host.toLowerCase();
      } catch {
        // Treated as a mismatch below.
      }
      if (originHost !== host) {
        return NextResponse.json({ error: 'Cross-origin request blocked.' }, { status: 403 });
      }
    }
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' && request.method !== 'DELETE') {
      return NextResponse.json({ error: 'Content-Type must be application/json.' }, { status: 415 });
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: '/api/:path*',
};
