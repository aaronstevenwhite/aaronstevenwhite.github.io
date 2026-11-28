import { loadYaml, loadYamlSafe } from './data';
import { loadBibliography } from './bibtex';
import type { SearchItem } from './site-search';
import { aspect } from './research-stack';
import { codeRepositories, sideProjectSites } from './code-catalogue';
import { researchProjects } from './research-projects';
import { paperViews } from './paper-views';

interface Link { label: string; href: string }
interface Paper { bib_key?: string; citation: string; tags?: string[] }
interface Talk { citation: string; links?: Link[] }
interface Dataset { name: string; description: string; task: string; annotation: string; project?: string; url: string }

const plain = (text: string) => text.replace(/<[^>]*>/g, '').trim();
const pages = [['Papers', '/papers'], ['Presentations', '/presentations'], ['Code', '/code'], ['Dataset catalogue', '/data/'], ['Teaching', '/teaching'], ['CV', '/cv'], ['Research projects', '/projects/']];

export function getSearchItems(): SearchItem[] {
  const bibliography = loadBibliography();
  const paperData = loadYaml<Paper[] | { papers: Paper[] }>('papers.yml');
  const papers = Array.isArray(paperData) ? paperData : paperData.papers;
  const talks = loadYaml<{ year: number; presentations: Talk[] }[]>('presentations.yml');
  const { datasets } = loadYamlSafe<{ datasets: Dataset[] }>('cv/resources.yml', { datasets: [] });

  return [
    ...pages.map(([title, url]) => ({ type: 'Page', title, url })),
    ...paperViews.map(view => ({ type: 'Explorer', title: view.title, description: view.description, url: '/papers/' + view.id + '/' })),
    { type: 'Page', title: 'FACTS.lab', url: 'https://factslab.io/', keywords: 'lab people projects' },
    ...papers.flatMap(paper => {
      const entry = paper.bib_key && bibliography.get(paper.bib_key);
      if (!entry && paper.citation === 'bib') return [];
      return [{
        type: 'Paper',
        title: entry ? entry.title : plain(paper.citation),
        description: entry ? [entry.authors.join(', '), entry.year, entry.journal || entry.booktitle].filter(Boolean).join(' / ') : '',
        keywords: [entry && entry.abstract, ...(paper.tags || [])].filter(Boolean).join(' '),
        url: paper.bib_key ? '/papers#' + encodeURIComponent(paper.bib_key) : '/papers',
      }];
    }),
    ...talks.flatMap(group => (group.presentations || []).map(talk => {
      const citation = plain(talk.citation);
      const title = citation.match(/\d{4}\.\s*(.+?)(?:\.\s*(?:Talk|Poster|Presented|System))/)?.[1] || citation;
      return { type: 'Talk', title, description: String(group.year), keywords: citation, url: talk.links?.find(link => link.label === 'slides')?.href || '/presentations' };
    })),
    ...codeRepositories.map(repo => ({
      type: 'Code', title: repo.title, description: repo.description,
      keywords: [repo.owner, repo.language, ...repo.topics, ...repo.subjects.map(subject => subject.label)].filter(Boolean).join(' '),
      url: repo.tool ? '/code/#' + repo.tool.id : repo.path,
    })),
    ...sideProjectSites.map(project => ({ type: 'Code', title: project.title, description: project.description, url: '/code/#' + project.id })),
    ...datasets.map(dataset => ({ type: 'Dataset', title: dataset.name, description: dataset.description, keywords: [dataset.task, dataset.annotation, dataset.project].filter(Boolean).join(' '), url: dataset.url })),
    { type: 'Dataset', title: aspect.title, description: aspect.description, keywords: 'telicity durativity Layers', url: 'https://factslab.io/data/aspect-is-not-fixed/' },
    ...researchProjects.map(project => ({
      type: 'Project', title: project.title, description: project.description, url: '/projects/#' + project.id,
      keywords: [project.datasetGroup, project.explorer?.label, project.explorer?.url].filter(Boolean).join(' '),
    })),
    { type: 'Explorer', title: 'Code connections', description: 'Relationships among software and research projects', url: '/code/connections/' },
    { type: 'Explorer', title: 'Languages across repositories', url: '/code/languages/' },
  ];
}
