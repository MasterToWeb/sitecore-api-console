// NEXT_PUBLIC_* values are inlined at build time, so the client and server see the same settings.
// Each variable must be referenced literally (not via process.env[name]) for Next.js to inline it.

const flag = (value: string | undefined) => /^(1|true|yes|on)$/i.test(value?.trim() ?? '');

function apiPath(value: string | undefined, fallback: string): string {
  const path = (value?.trim() || fallback).replace(/\/+$/, '');
  return path.startsWith('/') ? path : `/${path}`;
}

function nonNegativeInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value?.trim());
  return value?.trim() && Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export const appConfig = {
  features: {
    /** Requires the optional xDB Contact Tools module on the CM instance. */
    xdbContacts: flag(process.env.NEXT_PUBLIC_FEATURE_XDB_CONTACTS),
  },
  xdbContactsApiPath: apiPath(process.env.NEXT_PUBLIC_XDB_CONTACTS_API_PATH, '/sitecore/api/xdbtools/contacts'),
  /** Must match MinimumContactCutoffDays / MinimumInteractionStartedDaysCutoff on the Processing Engine (Sitecore default 180). */
  purgeMinDays: nonNegativeInt(process.env.NEXT_PUBLIC_PURGE_MIN_DAYS, 180),
} as const;
