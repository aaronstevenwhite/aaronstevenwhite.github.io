const schemaUrl = '/research-catalog.schema.json';

export type RecordKind = 'person' | 'project' | 'paper' | 'talk' | 'software' | 'dataset' | 'explorer';
export interface Funding {
  name: string;
  program?: string;
  award?: string;
  url?: string;
  title?: string;
  awardType?: string;
  amount?: number;
  currency?: string;
  startDate?: string;
  endDate?: string;
  directorate?: string;
  division?: string;
  spendingEndDate?: string;
  spendingUrl?: string;
}
export interface RecordLink { label: string; url: string; mediaType?: string }
export interface CatalogRelation { type: 'memberOf' | 'hasMember' | 'hasProduct' | 'productOf' | 'authored' | 'cites' | 'describedBy' | 'sourceOf' | 'exploredBy' | 'relatedTo'; target: string }
export interface CatalogRecord {
  id: string;
  kind: RecordKind;
  title: string;
  url: string;
  description?: string;
  abstract?: string;
  date?: string;
  year?: number;
  venue?: string;
  status?: 'current' | 'alumni' | 'archived' | 'released' | 'in-development';
  role?: string;
  category?: string;
  license?: string;
  funding?: Funding[];
  version?: string;
  languages?: readonly string[];
  methods?: readonly string[];
  topics?: readonly string[];
  bibliographic?: { key?: string; type?: string; volume?: string; issue?: string; pages?: string; publisher?: string };
  contributors?: { name: string; role: string; record?: string; orcid?: string; affiliation?: string }[];
  relations?: CatalogRelation[];
  identifiers?: { scheme: 'doi' | 'bibtex' | 'at-uri' | 'orcid' | 'github' | 'url'; value: string }[];
  links?: RecordLink[];
  provenance?: {
    source?: string;
    snapshot?: string;
    derivedFrom?: string[];
    layers?: { pds: string; collection: string; handle?: string; uri?: string; cid?: string; projection?: string; manifest?: string };
    chive?: { uri: string; cid?: string; pds?: string; web?: string };
  };
}

export function webUrl(value: string | undefined | null, base: string): string | undefined {
  if (!value?.trim()) return;
  try {
    const url = new URL(value, base);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch {}
}

export function catalogResponse(site: string, records: CatalogRecord[]) {
  const ids = new Set(records.map(record => record.id));
  if (ids.size !== records.length) throw new Error('Research record IDs must be unique');
  for (const { id, relations } of records) {
    for (const { target } of relations || []) {
      if (!ids.has(target) && !/^https:\/\//.test(target)) throw new Error(`Unknown research record ${target} linked from ${id}`);
    }
  }
  return new Response(JSON.stringify({ version: 1, site, records }, null, 2) + '\n', {
    headers: { 'Content-Type': 'application/json', Link: `<${schemaUrl}>; rel="describedby"` },
  });
}

export function citeChive(raw: string | undefined): { uri: string; web: string } | undefined {
  if (!raw || !/^at:\/\/(?:did:[a-z0-9]+:[a-zA-Z0-9._:%-]+|[a-zA-Z0-9.-]+)\/pub\.chive\.eprint\.submission\/[A-Za-z0-9._~:-]+$/.test(raw)) return;
  return { uri: raw, web: 'https://chive.pub/eprints/' + encodeURIComponent(raw) };
}
