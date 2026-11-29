import { appConfig } from '@/lib/config';
import type { ApiCategory, BuiltRequest, FieldDef } from '../types';

// Configured via NEXT_PUBLIC_XDB_CONTACTS_API_PATH; must match the route registered by the CM module.
const BASE = appConfig.xdbContactsApiPath;

// ---------- Response contract (camelCase JSON from the CM module) ----------

export interface ContactIdentifierInfo {
  source: string;
  identifier: string;
  type: 'Known' | 'Anonymous';
}

export interface ContactMergeInfo {
  isObsolete: boolean;
  successorContactId: string | null;
  mergedContactIds: string[];
}

export interface ContactEventInfo {
  id: string;
  type: string;
  timestamp: string;
  definitionId: string;
  definitionName?: string | null;
  url?: string | null;
  itemId?: string | null;
  itemLanguage?: string | null;
  itemVersion?: number | null;
  durationSeconds?: number | null;
  engagementValue: number;
  text?: string | null;
  data?: string | null;
}

export interface ContactInteractionInfo {
  id: string;
  startDateTime: string;
  endDateTime: string;
  channelId: string;
  channelName?: string | null;
  userAgent?: string | null;
  siteName?: string | null;
  geo?: { country?: string | null; region?: string | null; city?: string | null } | null;
  engagementValue: number;
  eventCount: number;
  events: ContactEventInfo[];
}

export interface ContactDetails {
  contactId: string;
  created: string;
  lastModified: string;
  isKnown: boolean;
  identifiers: ContactIdentifierInfo[];
  merge: ContactMergeInfo;
  facets: Record<string, unknown>;
  interactionsReturned: number;
  interactionsTruncated: boolean;
  interactions: ContactInteractionInfo[];
}

export function isContactDetails(body: unknown): body is ContactDetails {
  const b = body as Partial<ContactDetails> | null;
  return !!b && typeof b === 'object' && typeof b.contactId === 'string' && Array.isArray(b.interactions);
}

export interface ContactProfile {
  fullName?: string;
  title?: string;
  jobTitle?: string;
  gender?: string;
  birthdate?: string;
  preferredLanguage?: string;
  preferredEmail?: string;
  otherEmails: Array<{ key: string; value: string }>;
  preferredPhone?: string;
  otherPhones: Array<{ key: string; value: string }>;
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

function facet(facets: Record<string, unknown>, ...keys: string[]): Record<string, unknown> | undefined {
  const match = Object.keys(facets ?? {}).find((k) => keys.some((key) => k.toLowerCase() === key.toLowerCase()));
  const value = match ? facets[match] : undefined;
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
}

function others(source: unknown): Array<{ key: string; value: string }> {
  if (!source || typeof source !== 'object') return [];
  return Object.entries(source as Record<string, unknown>).flatMap(([key, value]) => (str(value) ? [{ key, value: str(value)! }] : []));
}

/** Friendly view of the Personal, Emails and PhoneNumbers facets returned by the CM module. */
export function contactProfile(details: ContactDetails): ContactProfile {
  const personal = facet(details.facets, 'Personal') ?? {};
  const emails = facet(details.facets, 'Emails') ?? {};
  const phones = facet(details.facets, 'PhoneNumbers', 'Phone Numbers') ?? {};
  const name = [str(personal.firstName), str(personal.middleName), str(personal.lastName), str(personal.suffix)].filter(Boolean).join(' ');
  return {
    fullName: name || str(personal.nickname),
    title: str(personal.title),
    jobTitle: str(personal.jobTitle),
    gender: str(personal.gender),
    birthdate: str(personal.birthdate),
    preferredLanguage: str(personal.preferredLanguage),
    preferredEmail: str(emails.preferredEmail),
    otherEmails: others(emails.others).filter((e) => e.value !== str(emails.preferredEmail)),
    preferredPhone: str(phones.preferredPhoneNumber),
    otherPhones: others(phones.others).filter((p) => p.value !== str(phones.preferredPhoneNumber)),
  };
}

// ---------- Fields ----------

const contactId: FieldDef = {
  name: 'contactId',
  label: 'Contact ID',
  type: 'guid',
  location: 'path',
  required: true,
  placeholder: '00000000-0000-0000-0000-000000000000',
};

function beforeIsDate(request: BuiltRequest): Record<string, string> {
  const before = request.query.before;
  return before && Number.isNaN(Date.parse(before)) ? { before: 'Enter an ISO date/time, e.g. 2025-01-31T00:00:00Z.' } : {};
}

// ---------- Category ----------

export const xdbContactTools: ApiCategory = {
  id: 'xdb-contacts',
  name: 'xDB Contacts',
  shortName: 'Contacts',
  description: 'Look up a single contact with its identifiers, facets, interactions and events, or delete it completely.',
  icon: 'user',
  requirements: [
    `Requires the optional xDB Contact Tools module on the CM instance (endpoint ${BASE}).`,
    'The authenticating user must be an administrator or a member of sitecore\\Sitecore XConnect Data Admin.',
  ],
  sections: [{ id: 'contact', name: 'Contact', description: 'Inspect or remove one contact by ID.', operationIds: ['contact-get', 'contact-delete'] }],
  operations: [
    {
      id: 'contact-get',
      name: 'View contact',
      summary: 'Show a contact with its identifiers, facets, interactions and events.',
      method: 'GET',
      path: `${BASE}/{contactId}`,
      target: 'cm',
      fields: [
        contactId,
        {
          name: 'limit',
          label: 'Max interactions',
          type: 'integer',
          location: 'query',
          defaultValue: '200',
          min: 1,
          max: 1000,
          group: 'Paging',
          help: 'Most recent interactions first. Contacts with thousands of visits (often bots) are slow to load in full.',
        },
        {
          name: 'before',
          label: 'Interactions before',
          type: 'text',
          location: 'query',
          placeholder: '2025-01-31T00:00:00Z',
          group: 'Paging',
          help: 'Optional. Only interactions that started before this date/time.',
        },
      ],
      result: { kind: 'contact' },
      timeoutMs: 180_000,
      maxResponseChars: 20_000_000,
      validate: beforeIsDate,
      tags: ['contacts'],
    },
    {
      id: 'contact-delete',
      name: 'Delete contact',
      summary: 'Permanently delete a contact with all its interactions, facets and identifiers.',
      description: 'Uses the xConnect DeleteContact operation. Device profiles are not removed.',
      method: 'DELETE',
      path: `${BASE}/{contactId}`,
      target: 'cm',
      fields: [contactId],
      result: { kind: 'json' },
      destructive: true,
      confirmation: {
        title: 'Delete this contact?',
        message:
          'The contact, its interactions, facets and identifiers are permanently deleted. If it is the root of a merge tree, all contacts merged into it are deleted too. A contact with an active session is partially recreated when the session ends, and the reporting database keeps its data until rebuilt.',
        confirmLabel: 'Delete contact',
        requireEnvironmentName: true,
      },
      docsUrl: 'https://doc.sitecore.com/xp/en/developers/104/sitecore-experience-platform/deleting-contacts-and-interactions-from-the-xdb.html',
      tags: ['contacts'],
    },
  ],
};
