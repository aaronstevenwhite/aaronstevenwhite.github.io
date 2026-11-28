import { catalogResponse, webUrl, type CatalogRecord, type RecordLink } from '../lib/catalog';
import { getSearchItems } from '../lib/search-index';
import { loadBibliography } from '../lib/bibtex';
import { codeRepositories } from '../lib/code-catalogue';
import { loadYaml, loadYamlSafe } from '../lib/data';
import { chiveMetadata, paperMetadata } from '../lib/paper-metadata';
import { aspect, featuredTools } from '../lib/research-stack';
import { labProjectUrl, researchProjects } from '../lib/research-projects';
import { fundingFor } from '../lib/funding';

const site = 'https://aaronstevenwhite.io';
const personId = 'person:aswhite';
type Link = { label: string; href: string };
type Paper = { bib_key?: string; citation: string; tags?: string[]; links?: Link[]; chive_uri?: string };
type Dataset = { name: string; version?: string; description?: string; task?: string; annotation?: string; url: string; paper_url?: string; project?: string };

function linksFor(links: Link[] | undefined): RecordLink[] {
  return (links || []).flatMap(link => {
    if (link.label.toLowerCase() === 'bib') return [];
    const url = webUrl(link.href, site);
    return url ? [{ label: link.label.replace(/&nbsp;/g, ' '), url }] : [];
  });
}

const year = (value: string | undefined) => /^\d{4}$/.test(value ?? '') ? Number(value) : undefined;

export function GET() {
  const bibliography = loadBibliography();
  const paperData = loadYaml<Paper[] | { papers: Paper[] }>('papers.yml');
  const sourcePapers = Array.isArray(paperData) ? paperData : paperData.papers;
  const { datasets } = loadYamlSafe<{ datasets: Dataset[] }>('cv/resources.yml', { datasets: [] });
  const aspectReference = { cid: aspect.chiveCid, pds: aspect.chivePds };
  const records: CatalogRecord[] = [...new Map(sourcePapers.map((paper, index) => [paper.bib_key || 'unkeyed-' + index, paper])).entries()].flatMap(([key, paper]) => {
    const entry = bibliography.get(key);
    if (!entry && paper.citation === 'bib') return [];
    const { doi, publication, source } = paperMetadata(entry?.doi, paper.links);
    const { chive, abstract, keywords } = chiveMetadata(paper.chive_uri, paper.chive_uri === aspect.chiveUri ? aspectReference : undefined);
    return [{
      id: 'paper:' + key, kind: 'paper', title: entry?.title || paper.citation.replace(/<[^>]*>/g, ''),
      url: site + '/papers' + (paper.bib_key ? '#' + encodeURIComponent(key) : ''),
      date: publication?.date, year: year(entry?.year), abstract: abstract || entry?.abstract, venue: entry?.journal || entry?.booktitle || publication?.venue,
      topics: keywords?.length ? [...new Set([...(paper.tags || []), ...keywords])] : paper.tags,
      links: linksFor(paper.links),
      bibliographic: { key, type: entry?.type, volume: entry?.volume || publication?.volume, issue: entry?.number || publication?.issue, pages: entry?.pages || publication?.pages, publisher: entry?.publisher || publication?.publisher },
      contributors: entry?.authors.map(name => ({ name, role: 'author', record: name === 'Aaron Steven White' ? personId : undefined })),
      identifiers: [
        ...(paper.bib_key ? [{ scheme: 'bibtex' as const, value: paper.bib_key }] : []),
        ...(doi ? [{ scheme: 'doi' as const, value: doi }] : []),
        ...(chive ? [{ scheme: 'at-uri' as const, value: chive.uri }] : []),
      ],
      provenance: chive || source ? { chive, source } : undefined,
      relations: researchProjects.filter(project => project.papers?.includes(key))
        .map(project => ({ type: 'productOf' as const, target: 'project:' + project.id })),
    }];
  });
  const authored = records.filter(record => record.contributors?.some(contributor => contributor.record === personId));
  records.push({
    id: personId, kind: 'person', title: 'Aaron Steven White', url: site + '/', role: 'Associate Professor of Linguistics',
    relations: [{ type: 'relatedTo', target: 'https://factslab.io/people/aaron-steven-white/' }, ...authored.map(record => ({ type: 'authored' as const, target: record.id }))],
  });
  for (const project of researchProjects) records.push({
    id: 'project:' + project.id, kind: 'project', title: project.title, url: site + '/projects/#' + project.id, description: project.description,
    links: [{ label: 'Project page at FACTS.lab', url: labProjectUrl(project.id) }, ...(project.explorer ? [project.explorer] : [])],
    relations: [
      ...(project.papers || []).map(key => ({ type: 'hasProduct' as const, target: 'paper:' + key })),
      ...datasets.filter(dataset => dataset.project && dataset.project === project.datasetGroup && webUrl(dataset.url, site))
        .map(dataset => ({ type: 'hasProduct' as const, target: 'dataset:' + dataset.name })),
      ...(project.explorer ? [{ type: 'exploredBy' as const, target: project.explorer.url }] : []),
    ],
  });
  for (const tool of featuredTools) records.push({
    id: 'software:' + tool.id, kind: 'software', title: tool.title, url: site + '/code/#' + tool.id, description: tool.description,
    category: tool.id === 'chive' ? 'Side project' : 'Library',
    links: [{ label: 'Website', url: tool.website }, { label: 'Source code', url: tool.repository }],
    relations: tool.role ? [{ type: 'relatedTo', target: 'https://factslab.io/code/' + tool.id + '/' }] : undefined,
  });
  const softwareByPath = new Map(codeRepositories.map(repo => [repo.path, repo]));
  for (const item of getSearchItems().filter(item => item.type === 'Talk' || item.type === 'Code')) {
    if (item.type === 'Code' && featuredTools.some(tool => item.url === '/code/#' + tool.id)) continue;
    const url = webUrl(item.url, site);
    if (!url) continue;
    const kind = item.type === 'Talk' ? 'talk' : 'software';
    const id = kind + ':' + (item.type === 'Code' ? url : [item.description, item.title, url].join(':'));
    const repo = item.type === 'Code' ? softwareByPath.get(item.url) : undefined;
    if (!records.some(record => record.id === id)) records.push({
      id, kind, title: item.title, url, year: kind === 'talk' ? year(item.description) : undefined,
      description: kind === 'talk' ? item.keywords : item.description,
      category: item.type === 'Code' ? repo?.kind === 'library' ? 'Library' : repo?.kind === 'application' ? 'Application' : 'Side project' : undefined,
      languages: repo?.languages.map(({ language }) => language),
      identifiers: repo ? [{ scheme: 'github', value: repo.id }] : undefined,
    });
  }
  for (const dataset of datasets) {
    const url = webUrl(dataset.url, site);
    if (!url) continue;
    const id = 'dataset:' + dataset.name;
    if (records.some(record => record.id === id)) continue;
    const citation = webUrl(dataset.paper_url, site);
    const project = dataset.project && researchProjects.find(project => project.datasetGroup === dataset.project);
    records.push({ id, kind: 'dataset', title: dataset.name, url, description: dataset.description, version: dataset.version || undefined,
      methods: [dataset.task, dataset.annotation].flatMap(item => item ? [item] : []),
      links: citation ? [{ label: 'Paper', url: citation }] : undefined,
      relations: project ? [{ type: 'productOf', target: 'project:' + project.id }] : undefined,
    });
  }
  const { chive } = chiveMetadata(aspect.chiveUri, aspectReference);
  records.push({
    id: 'dataset:' + aspect.id, kind: 'dataset', title: aspect.title, url: 'https://factslab.io/data/' + aspect.id + '/',
    description: aspect.description, year: aspect.year, license: aspect.license, version: aspect.version, languages: aspect.languages, methods: aspect.methods,
    contributors: aspect.contributors.map(person => ({ ...person, role: 'author', record: person.name === 'Aaron Steven White' ? personId : undefined })),
    relations: [{ type: 'productOf', target: 'project:supermereo' }, { type: 'relatedTo', target: 'software:layers' }, { type: 'describedBy', target: 'paper:white_aspect_2026' }],
    links: [{ label: 'Paper on Chive', url: chive!.web }, { label: 'Source data', url: aspect.source }],
    provenance: { chive, source: aspect.source, layers: { pds: aspect.pds, handle: aspect.handle, collection: aspect.collection, uri: aspect.corpusUri, cid: aspect.corpusCid }, derivedFrom: [aspect.layersCatalogUri, aspect.layersEprintUri, ...aspect.ontologyRefs] },
  });
  return catalogResponse(site, records.map(record => {
    const funding = fundingFor(record.id);
    return funding.length ? { ...record, funding } : record;
  }));
}
