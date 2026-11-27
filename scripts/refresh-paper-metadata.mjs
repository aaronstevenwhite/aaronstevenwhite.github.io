/* Refresh metadata for the identifiers already listed in the site's bibliography. */
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { entries } from 'bibtex-parse';
import { load } from 'js-yaml';
import { aspect } from '../src/lib/research-stack.ts';
import { paperDoi } from '../src/lib/paper-doi.mjs';

const path = '../src/data/paper-metadata.json';
const snapshot = new URL(path, import.meta.url);
const previous = existsSync(snapshot) ? JSON.parse(readFileSync(snapshot, 'utf8')) : { version: 1, dois: {}, chive: {} };
const collection = 'pub.chive.eprint.submission';
const chiveUriPattern = /^at:\/\/(did:plc:[a-z2-7]{24})\/pub\.chive\.eprint\.submission\/([A-Za-z0-9._~:-]+)$/;
const cidPattern = /^b[a-z2-7]{20,}$/;
const text = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') || undefined : undefined;
const ordered = records => Object.fromEntries(records.sort(([a], [b]) => a.localeCompare(b, 'en')));
const relative = name => new URL('../' + name, import.meta.url);
const read = name => readFileSync(relative(name), 'utf8');

function check({ version, dois, chive }) {
  if (version !== 1 || !dois || !chive || Array.isArray(dois) || Array.isArray(chive)
      || typeof dois !== 'object' || typeof chive !== 'object') throw new Error('Invalid paper metadata snapshot.');
  for (const [doi, record] of Object.entries(dois)) {
    if (paperDoi(doi) !== doi || !['Crossref', 'DataCite'].includes(record?.registry)
      || Object.entries(record).some(([, value]) => typeof value !== 'string' || !value.trim())) {
      throw new Error(`Invalid DOI metadata for ${doi}`);
    }
  }
  for (const [uri, record] of Object.entries(chive)) {
    if (!chiveUriPattern.test(uri) || !cidPattern.test(record?.cid) || !httpsOrigin(record?.pds)
      || (record.abstract !== undefined && typeof record.abstract !== 'string')
      || (record.keywords !== undefined && (!Array.isArray(record.keywords) || record.keywords.some(keyword => !text(keyword))))) {
      throw new Error(`Invalid Chive metadata for ${uri}`);
    }
  }
}

function httpsOrigin(service) {
  try {
    const url = new URL(service);
    return url.protocol === 'https:' && (service === url.origin || service === url.origin + '/') ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

async function json(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'FACTSlab research catalogue (https://factslab.io/)' },
        signal: AbortSignal.timeout(16000),
        redirect: 'error',
      });
      if (response.status === 404) return undefined;
      if (response.ok) return await response.json();
      if (response.status < 500 && response.status !== 429) {
        throw Object.assign(new Error(`HTTP ${response.status}`), { permanent: true });
      }
      throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      if (attempt === 2 || error.permanent) throw new Error(`Request failed for ${url}`, { cause: error });
      await wait(1500 * (attempt + 1));
    }
  }
}

function dateFromParts(parts) {
  const [year, month, day] = Array.isArray(parts) ? parts : [];
  if (year > 1000 && year < 10000 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
    return [year, month, day].map(part => String(part).padStart(2, '0')).join('-');
  }
}

async function doiMetadata(doi) {
  const id = encodeURIComponent(doi);
  const work = (await json('https://api.crossref.org/works/' + id))?.message;
  if (work) {
    if (paperDoi(work.DOI) !== doi) throw new Error(`Crossref returned a different DOI for ${doi}`);
    const parts = (work.published || work.issued)?.['date-parts']?.[0];
    return {
      registry: 'Crossref', date: dateFromParts(parts), venue: text(work['container-title']?.[0]),
      volume: text(work.volume), issue: text(work.issue), pages: text(work.page), publisher: text(work.publisher),
    };
  }
  const data = (await json('https://api.datacite.org/dois/' + id))?.data?.attributes;
  if (data) {
    if (paperDoi(data.doi) !== doi) throw new Error(`DataCite returned a different DOI for ${doi}`);
    const date = data.dates?.find(entry => entry.dateType === 'Issued' && /^\d{4}-\d{2}-\d{2}$/.test(entry.date))?.date;
    return {
      registry: 'DataCite', date, venue: text(data.container?.title), volume: text(data.container?.volume),
      issue: text(data.container?.issue), publisher: text(data.publisher) || text(data.publisher?.name),
    };
  }
  if (previous.dois[doi]) throw new Error(`Previously indexed DOI ${doi} was unavailable from both registries.`);
  console.warn(`DOI absent from Crossref and DataCite: ${doi}`);
}

async function chiveMetadata(uri) {
  const match = chiveUriPattern.exec(uri);
  if (!match) throw new Error(`Expected a Chive submission URI with a did:plc authority: ${uri}`);
  const [, repo, rkey] = match;
  const did = await json('https://plc.directory/' + repo);
  const service = did?.service?.find(item => item.id === '#atproto_pds' && item.type === 'AtprotoPersonalDataServer');
  const pds = httpsOrigin(service?.serviceEndpoint);
  if (did?.id !== repo || !pds) throw new Error(`No public PDS found for ${repo}`);
  const query = new URLSearchParams({ repo, collection, rkey });
  const record = await json(pds + '/xrpc/com.atproto.repo.getRecord?' + query);
  if (record?.uri !== uri || !cidPattern.test(record.cid) || record.value?.$type !== collection) {
    throw new Error(`Invalid Chive submission response for ${uri}`);
  }
  return {
    pds, cid: record.cid, abstract: typeof record.value.abstract === 'string' ? record.value.abstract.trim() : undefined,
    keywords: Array.isArray(record.value.keywords) ? record.value.keywords.map(text).filter(Boolean) : undefined,
  };
}

if (process.argv.includes('--check')) {
  if (!existsSync(snapshot)) throw new Error('Paper metadata snapshot is missing.');
  check(previous);
  console.log(`Validated ${Object.keys(previous.dois).length} DOI records and ${Object.keys(previous.chive).length} Chive records.`);
} else {
  const lab = existsSync(relative('_data/papers.yml'));
  const source = load(read(lab ? '_data/papers.yml' : 'src/data/papers.yml'));
  const bibPath = 'public/assets/bibliography/';
  const bibFiles = lab
    ? readdirSync(relative(bibPath)).filter(file => file.endsWith('.bib')).map(file => bibPath + file)
    : ['src/data/bibliography/aaronstevenwhite.bib'];
  const bibliography = new Map(bibFiles.flatMap(file => entries(read(file)).map(entry => [entry.key, entry])));
  const papers = Array.isArray(source) ? source : source.papers;
  const dois = new Set(papers.flatMap(paper => {
    const doi = paperDoi(bibliography.get(paper.bib_key)?.DOI, paper.links);
    return doi ? [doi] : [];
  }));
  const uris = new Set([aspect.chiveUri, ...papers.flatMap(paper => paper.chive_uri ? [paper.chive_uri] : [])]);
  const doiRecords = [];
  for (const doi of dois) {
    const metadata = await doiMetadata(doi);
    if (metadata) doiRecords.push([doi, metadata]);
  }
  const chive = ordered(await Promise.all([...uris].map(async uri => [uri, await chiveMetadata(uri)])));
  const next = JSON.stringify({ version: 1, dois: ordered(doiRecords), chive }, null, 2) + '\n';
  check(JSON.parse(next));
  if (!existsSync(snapshot) || next !== readFileSync(snapshot, 'utf8')) {
    const temporary = new URL(path + '.tmp', import.meta.url);
    writeFileSync(temporary, next);
    renameSync(temporary, snapshot);
  }
  console.log(`Indexed ${doiRecords.length} DOI records and ${uris.size} Chive records.`);
}
