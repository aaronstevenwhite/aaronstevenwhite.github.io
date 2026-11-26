import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import yaml from 'js-yaml';
import { entries } from 'bibtex-parse';

const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const [key, ...value] = arg.split('=');
  return [key, value.join('=') || true];
}));
const readYaml = async file => yaml.load(await fs.readFile('src/data/' + file, 'utf8'));
const site = 'https://aaronstevenwhite.io';
const [{ papers }, { repos }, { datasets }, { paths }, bibliography] = await Promise.all([
  readYaml('papers.yml'), readYaml('code.yml'), readYaml('cv/resources.yml'), readYaml('reading_paths.yml'),
  fs.readFile('src/data/bibliography/aaronstevenwhite.bib', 'utf8'),
]);
const bib = new Map(entries(bibliography).map(entry => [entry.key, entry]));
const clean = value => String(value || '').replace(/<[^>]*>/g, '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
const urlKey = value => {
  try { const u = new URL(value, site); return (u.hostname + u.pathname).replace(/\/$/, '').toLowerCase(); }
  catch { return ''; }
};
const command = (name, params, input) => {
  const result = spawnSync(name, params, { input, maxBuffer: 22_000_000, timeout: 10_000 });
  return result.status === 0 ? result.stdout : null;
};
const read = async file => fs.readFile(file).catch(() => null);
const readSnapshot = async key => typeof args[key] === 'string'
  ? JSON.parse(await fs.readFile(args[key], 'utf8'))
  : undefined;
const [chive, layersManifest] = await Promise.all([readSnapshot('--chive-record'), readSnapshot('--layers-corpus')]);

async function download(url, limit = 18_000_000) {
  if (!args['--fetch'] || !url?.startsWith('https://')) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(9_000) });
    if (!response.ok || Number(response.headers.get('content-length')) > limit) return null;
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) return null;
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } catch { return null; }
}

function pdfText(buffer) {
  if (!buffer?.subarray(0, 5).equals(Buffer.from('%PDF-'))) return '';
  const stdout = command('pdftotext', ['-enc', 'UTF-8', '-nopgbrk', '-', '-'], buffer);
  if (!stdout) return '';
  return stdout.toString('utf8').replace(/(\p{L})-\s*\n\s*(\p{L})/gu, '$1$2')
    .split(/^\s*(?:\d+\s+)?(?:references|bibliography)\s*$/im)[0].slice(0, 120_000);
}

async function paperText(paper, pdfUrl) {
  const name = paper.bib_key + '.pdf';
  const cache = typeof args['--pdf-dir'] === 'string' ? path.join(args['--pdf-dir'], name) : null;
  const publicPdf = await read(path.join('public/papers', name));
  const archived = args['--archive-ref'] && command('git', ['show', args['--archive-ref'] + ':papers/' + name]);
  for (const bytes of [cache && await read(cache), publicPdf, archived]) {
    const text = pdfText(bytes);
    if (text.length > 600) return text;
  }
  const source = pdfUrl && new URL(pdfUrl, site);
  if (!source || source.hostname === new URL(site).hostname) return '';
  const downloaded = await download(source.href.replace(/^http:/, 'https:'));
  const text = pdfText(downloaded);
  if (text.length > 600 && cache) await fs.writeFile(cache, downloaded);
  return text;
}

function authors(raw) {
  return String(raw || '').split(/\s+and\s+/i).map(name => {
    const [family, given] = clean(name).split(/,\s*/, 2);
    return given ? given + ' ' + family : family;
  }).filter(Boolean);
}

if (typeof args['--pdf-dir'] === 'string') await fs.mkdir(args['--pdf-dir'], { recursive: true });

const papersByKey = new Map(papers.filter(paper => paper.bib_key).map(paper => [paper.bib_key, paper]));
const configuredPapers = [...papersByKey.values()].filter(paper => bib.get(paper.bib_key)?.TITLE || paper.citation !== 'bib');
const paperNodes = [];
const alternateSources = {
  gantt_decomposing_2022: 'https://aclanthology.org/2022.tacl-1.2.pdf',
  grove_factivity_2025: 'https://juliangrove.github.io/ur-comp-sem-2023/readings/grove_factivity_2023.pdf',
  white_lexicalization_2022: 'https://jefflidz.com/Docs/WhiteLidz2022.pdf',
};
for (let offset = 0; offset < configuredPapers.length; offset += 7) {
  paperNodes.push(...await Promise.all(configuredPapers.slice(offset, offset + 7).map(async paper => {
    const entry = bib.get(paper.bib_key);
    const title = clean(entry?.TITLE) || clean(paper.citation);
    const eprint = chive?.uri === paper.chive_uri ? chive : undefined;
    const abstract = clean(eprint?.value.abstract || entry?.ABSTRACT);
    const pdf = alternateSources[paper.bib_key] || paper.links?.find(link => link.label.trim().toLowerCase() === 'pdf')?.href;
    const body = await paperText(paper, pdf);
    return {
      id: 'paper:' + paper.bib_key, kind: 'paper', title, year: entry?.YEAR, authors: authors(entry?.AUTHOR),
      url: '/papers/#' + encodeURIComponent(paper.bib_key), abstract, body, topics: paper.tags || [],
      evidence: body ? (paper.bib_key === 'grove_factivity_2025' ? 'Author manuscript' : 'Full text') : abstract.length > 120 ? 'Abstract' : 'Title and topics',
      record: eprint ? {
        service: 'Chive', uri: eprint.uri, cid: eprint.cid,
        url: 'https://chive.pub/eprints/' + encodeURIComponent(eprint.uri),
        abstract, keywords: eprint.value.keywords || [],
      } : undefined,
    };
  })));
}
const paperById = new Map(paperNodes.map(node => [node.id, node]));
const paperByURL = new Map(paperNodes.flatMap(node => {
  const key = node.id.slice('paper:'.length);
  const entry = bib.get(key);
  const paper = papersByKey.get(key);
  return [entry?.URL, entry?.DOI && 'https://doi.org/' + entry.DOI, ...(paper?.links || [])
    .filter(link => /^(pdf|doi|paper)$/i.test(link.label)).map(link => link.href)]
    .filter(Boolean).map(url => [urlKey(url), node.id]);
}));
function repoDocument(repo) {
  if (typeof args['--projects-dir'] !== 'string') return;
  const local = path.join(args['--projects-dir'], repo.name);
  const remote = command('git', ['-C', local, 'remote', 'get-url', 'origin'])?.toString().trim()
    .replace(/^git@github\.com:/, 'https://github.com/').replace(/\.git$/, '');
  if (!remote || urlKey(remote) !== urlKey(repo.url)) return;
  const files = command('git', ['-C', local, 'ls-tree', '-r', '--name-only', 'HEAD'])?.toString().split('\n') || [];
  const candidates = files.filter(file => /^readme\.(md|rst)$/i.test(file) ||
    /^(src|lib|python|crates|packages)\/[^/]+(?:\/src)?\/(?:index|lib|__init__)\.(ts|py|rs|js)$/.test(file)).slice(0, 12);
  const documents = candidates.flatMap(file => {
    const text = command('git', ['-C', local, 'show', 'HEAD:' + file])?.toString().slice(0, 11_000);
    return text ? [{ file, text }] : [];
  });
  if (documents.length) return { text: documents.map(item => item.text).join('\n'), hasSource: documents.some(item => item.file.includes('/')) };
}

const codeNodes = [];
for (let offset = 0; offset < repos.length; offset += 7) {
  codeNodes.push(...await Promise.all(repos.slice(offset, offset + 7).map(async repo => {
    const local = repoDocument(repo);
    const slug = urlKey(repo.url).match(/^github\.com\/([a-z0-9_.-]+\/[a-z0-9_.-]+)$/)?.[1];
    const remote = !local && slug ? await download('https://raw.githubusercontent.com/' + slug + '/HEAD/README.md', 450_000) : null;
    return {
      id: 'software:' + repo.owner + '/' + repo.name, kind: 'software', title: repo.name,
      description: clean(repo.description), abstract: clean(repo.description), body: local?.text || remote?.toString('utf8') || '',
      url: repo.url, topics: [],
      evidence: local?.hasSource ? 'Repository documentation and source files' : local || remote ? 'Repository documentation' : 'Repository description',
    };
  })));
}
const datasetNodes = datasets.filter(item => item.url && item.name).map(item => ({
  id: 'dataset:' + item.name, kind: 'dataset', title: item.name, description: clean(item.description),
  abstract: clean(item.description), body: [item.task, item.annotation, item.source_corpus, item.paper].filter(Boolean).join(' '),
  url: item.url, topics: [], evidence: 'Dataset documentation',
}));
const layersSample = typeof args['--layers-data'] === 'string' && await read(args['--layers-data']);
const rows = layersSample ? JSON.parse(layersSample).rows : [];
const corpus = layersManifest?.records?.[0];
const countsByGenerality = Object.entries(rows.reduce((counts, row) => ({
  ...counts, [row.generality]: (counts[row.generality] || 0) + 1,
}), {}));
const aspect = {
  id: 'dataset:aspect-is-not-fixed', kind: 'dataset', title: 'Aspect is not a fixed property of linguistic expressions',
  description: '312 event descriptions and measurements of telicity, durativity, and similarity.',
  abstract: 'English transitive verbs, telicity, durativity, and sentence similarity.',
  body: rows.map(row => [row.text, row.verb, row.generality, ...Object.keys(row.measures || {})].join(' ')).join('\n'),
  url: 'https://factslab.io/data/aspect-is-not-fixed/', topics: [],
  evidence: rows.length ? 'Released Layers records' : 'Dataset documentation',
  record: corpus ? {
    service: 'Layers', uri: corpus.uri, cid: corpus.cid,
    url: 'https://factslab.io/data/aspect-is-not-fixed/',
    fields: [
      ['Corpus version', corpus.value.version],
      ['Corpus expression records', corpus.value.expressionCount],
      ['Explorer stimuli', rows.length],
      ...countsByGenerality.map(([kind, count]) => [kind.charAt(0).toUpperCase() + kind.slice(1), count]),
    ],
  } : undefined,
};
datasetNodes.push(aspect);

const nodes = [...paperNodes, ...datasetNodes, ...codeNodes];
const byId = new Map(nodes.map(node => [node.id, node]));
const resourcesByURL = new Map(codeNodes.concat(datasetNodes).map(node => [urlKey(node.url), node.id]));
const documented = new Map(nodes.map(node => [node.id, new Set()]));
function connect(from, to) {
  if (!from || !to || from === to || !byId.has(from) || !byId.has(to)) return;
  documented.get(from).add(to);
  documented.get(to).add(from);
}
for (const node of paperNodes) {
  const paper = papersByKey.get(node.id.slice('paper:'.length));
  for (const link of paper.links || []) {
    if (/\b(code|data|dataset|corpus)\b/i.test(link.label)) connect(node.id, resourcesByURL.get(urlKey(link.href)));
  }
}
for (const dataset of datasets) connect('dataset:' + dataset.name, paperByURL.get(urlKey(dataset.paper_url)));
connect('paper:white_aspect_2026', aspect.id);
const layers = codeNodes.find(node => /^layers$/i.test(node.title));
if (layers && rows.length) connect(aspect.id, layers.id);

const stop = new Set(('about above after again also among and another any are because been before being below between both but can could does during each either every first for from further had has have how however into its may might more most much must new next not now one only other our out over same see should since some such than that the their them then there these they this those through thus under until use used using very was were what when where whether which while who will with would you your etal arxiv doi https http pp paper papers article studies study work figure figures table tables section sections results show shown shown based method methods github readme license copyright author authors abstract introduction conclusion review experiments experiment evidence proposed approach approaches lang package options install running').split(' '));
const words = text => [...String(text).normalize('NFKC').toLowerCase().matchAll(/[\p{L}][\p{L}-]{2,32}/gu)].map(match => match[0]);
function counts(text) {
  const tokens = words(text);
  const counts = new Map();
  for (const [index, token] of tokens.entries()) {
    if (stop.has(token)) continue;
    counts.set(token, (counts.get(token) || 0) + 1);
    const next = tokens[index + 1];
    if (!next || stop.has(next) || next === token) continue;
    const phrase = token + ' ' + next;
    counts.set(phrase, (counts.get(phrase) || 0) + 1);
  }
  return counts;
}

const frequencies = new Map();
const features = new Map();
for (const node of nodes) {
  const featuresForNode = new Map();
  for (const [text, weight] of [[node.title, 3], [node.abstract, 2.2], [node.body, 1]]) {
    const terms = counts(text);
    if (!terms.size) continue;
    const norm = Math.sqrt([...terms.values()].reduce((sum, n) => sum + Math.log1p(n) ** 2, 0));
    for (const [term, n] of terms) {
      featuresForNode.set(term, (featuresForNode.get(term) || 0) + weight * Math.log1p(n) / norm);
    }
  }
  for (const term of featuresForNode.keys()) frequencies.set(term, (frequencies.get(term) || 0) + 1);
  features.set(node.id, featuresForNode);
}
for (const terms of features.values()) {
  for (const [term, weight] of terms) {
    const df = frequencies.get(term);
    if (df < 2 || df > nodes.length * .4) terms.delete(term);
    else terms.set(term, weight * Math.log((nodes.length + 1) / df));
  }
  const norm = Math.hypot(...terms.values()) || 1;
  for (const [term, weight] of terms) terms.set(term, weight / norm);
}

function match(from, to) {
  const a = features.get(from.id);
  const b = features.get(to.id);
  const overlap = [...a].filter(([term]) => b.has(term)).map(([term, weight]) => [term, weight * b.get(term)]);
  const similarity = overlap.reduce((sum, [, weight]) => sum + weight, 0);
  const ranked = overlap.sort(([termA, a], [termB, b]) =>
    b * (termB.includes(' ') ? 1.65 : 1) - a * (termA.includes(' ') ? 1.65 : 1));
  const reasons = [];
  for (const [term] of ranked) {
    if (reasons.some(chosen => chosen.includes(term) || term.includes(chosen))) continue;
    reasons.push(term);
    if (reasons.length === 3) break;
  }
  const topics = from.topics.filter(topic => to.topics.includes(topic)).length;
  return { to: to.id, kind: 'content', reasons, similarity, topics, score: similarity + topics * .018 };
}
const connections = Object.fromEntries(nodes.map(node => {
  const direct = [...documented.get(node.id)].map(to => ({ to, kind: 'documented' }));
  const related = nodes.filter(other => other.id !== node.id && !documented.get(node.id).has(other.id))
    .map(other => match(node, other))
    .filter(edge => edge.reasons.length >= 2 && (edge.similarity >= .07 ||
      (node.kind === 'paper' && byId.get(edge.to).kind === 'paper' && edge.topics > 0 && edge.similarity >= .038)))
    .sort((a, b) => b.score - a.score || a.to.localeCompare(b.to));
  const chosen = related.filter(edge => byId.get(edge.to).kind === 'paper').slice(0, 4)
    .concat(related.filter(edge => byId.get(edge.to).kind !== 'paper').slice(0, 3))
    .map(({ similarity, topics, score, ...edge }) => edge);
  return [node.id, [...direct, ...chosen]];
}));

const orderedPaths = paths.map(({ id, label, description, papers }) => ({
  id, label, description, papers: papers.map(paper => {
    const nodeId = 'paper:' + paper.bib_key;
    if (!paperById.has(nodeId)) throw Error('Reading path references a missing paper: ' + nodeId);
    return { node: nodeId, note: paper.note };
  }),
}));
const output = { nodes: nodes.map(({ abstract, body, topics, ...node }) => node), paths: orderedPaths, connections };
await fs.writeFile('src/data/paper-graph.json', JSON.stringify(output, null, 2) + '\n');
const coverage = nodes.reduce((counts, item) => {
  counts[item.evidence] = (counts[item.evidence] || 0) + 1;
  return counts;
}, {});
console.log(JSON.stringify({ nodes: nodes.length, paths: orderedPaths.length, coverage }, null, 2));
