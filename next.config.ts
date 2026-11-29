import type { NextConfig } from 'next';
import { realpathSync } from 'node:fs';

// On Windows, a cwd with different casing than the real path makes webpack load Next's modules twice.
if (process.platform === 'win32') {
  const cwd = process.cwd();
  const real = realpathSync.native(cwd);
  if (cwd !== real) {
    throw new Error(`Path casing mismatch. Run from "${real}" instead of "${cwd}".`);
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['undici'],
};

export default nextConfig;
