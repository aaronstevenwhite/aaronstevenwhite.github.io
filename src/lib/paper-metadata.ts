import snapshot from '../data/paper-metadata.json';
import { citeChive } from './catalog';
import { paperDoi } from './paper-doi.mjs';

type RegistryMetadata = {
  registry: string;
  date?: string;
  venue?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  publisher?: string;
};

type ChiveMetadata = { pds: string; cid: string; abstract?: string; keywords?: string[] };

const dois: Record<string, RegistryMetadata> = snapshot.dois;
const eprints: Record<string, ChiveMetadata> = snapshot.chive;

export function paperMetadata(value: string | undefined, links?: { href: string }[]) {
  const doi: string | undefined = paperDoi(value, links);
  const publication = doi ? dois[doi] : undefined;
  const source = !doi || !publication ? undefined : (
    publication.registry === 'Crossref' ? 'https://api.crossref.org/works/' : 'https://api.datacite.org/dois/'
  ) + encodeURIComponent(doi);
  return { doi, publication, source };
}

export function chiveMetadata(uri: string | undefined, fallback?: { cid: string; pds: string }) {
  const reference = citeChive(uri);
  const record = reference ? eprints[reference.uri] : undefined;
  const provenance = record ? { cid: record.cid, pds: record.pds } : fallback;
  const chive = reference && { ...reference, ...provenance };
  return { chive, abstract: record?.abstract, keywords: record?.keywords };
}
