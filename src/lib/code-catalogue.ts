import { loadYaml } from './data';
import { labProjectUrl, researchProjects } from './research-projects';
import { infrastructure } from './research-stack';
import snapshot from '../data/code-catalogue.json';

interface Selection {
  libraries: string[];
  projects: { repo: string; project: string; reason: string; source: string }[];
}
interface FeaturedRepository { name: string; owner: string; url: string; description: string; bluesky?: string }
const selection = loadYaml<Selection>('code-libraries.yml');
const { repos: featured } = loadYaml<{ repos: FeaturedRepository[] }>('code.yml');
const editorial = new Map(featured.map(repo => [(repo.owner + '/' + repo.name).toLowerCase(), repo]));
const publicRepositories = new Map(snapshot.repositories.map(repo => [repo.id.toLowerCase(), repo]));

export const libraries = selection.libraries.flatMap(id => {
  const repo = publicRepositories.get(id.toLowerCase());
  if (!repo) return [];
  const [owner, name] = repo.id.split('/');
  const curated = editorial.get(repo.id.toLowerCase());
  const tool = infrastructure.find(item => item.repository.toLowerCase() === repo.url.toLowerCase());
  return [{
    ...repo, owner, name, title: tool?.title || name, tool, bluesky: curated?.bluesky,
    description: curated?.description || repo.description || '',
    path: '/code/repos/' + repo.id.toLowerCase() + '/',
    languages: Object.entries(repo.languages || {}).flatMap(([language, bytes]) =>
      typeof bytes === 'number' && bytes > 0 ? [{ language, bytes }] : []
    ).sort((a, b) => b.bytes - a.bytes),
  }];
}).sort((a, b) => {
  const index = (id: string) => featured.findIndex(repo => (repo.owner + '/' + repo.name).toLowerCase() === id.toLowerCase());
  const rank = (id: string) => index(id) === -1 ? Infinity : index(id);
  return (rank(a.id) - rank(b.id)) || a.title.localeCompare(b.title);
});

export type Library = typeof libraries[number];
export const librariesById = new Map(libraries.map(repo => [repo.id.toLowerCase(), repo]));
export const catalogueDate = snapshot.retrieved;

export const projectSubjects: Record<string, string[]> = {
  megaattitude: ['Lexical semantics', 'Linguistic experiments'],
  decomp: ['Semantic annotation', 'Syntax and parsing'],
  supermereo: ['Event semantics', 'Linguistic experiments'],
  cdae: ['Event extraction', 'Semantic annotation'],
  lofi: ['Logical forms'],
  pds: ['Probabilistic programming', 'Bayesian inference'],
};

const projectNodes = researchProjects.map(project => ({
  id: 'project:' + project.id, kind: 'project' as const, title: project.title,
  description: project.description, path: labProjectUrl(project.id), labels: projectSubjects[project.id] || [],
}));
export const projectCodeUrl = (id: string) => connectionsUrl('project:' + id);
export const connectionsUrl = (id: string) => '/code/connections/?' + new URLSearchParams({ node: id });

export const codeNodes = [
  ...libraries.map(repo => ({
    id: repo.id, kind: 'library' as const, title: repo.title, owner: repo.owner,
    description: repo.description, path: repo.path, labels: repo.subjects.map(subject => subject.label),
  })),
  ...projectNodes,
];
export type CodeNode = typeof codeNodes[number];
export type ConnectionKind = 'research' | 'reference' | 'subject';
export const connectionKinds: { id: ConnectionKind; label: string }[] = [
  { id: 'research', label: 'Research link' },
  { id: 'reference', label: 'Repository reference' },
  { id: 'subject', label: 'Shared subject' },
];
export interface Connection {
  node: CodeNode;
  kind: ConnectionKind;
  reason: string;
  source?: string;
  score: number;
}

export function connections(node: CodeNode): Connection[] {
  const lib = librariesById.get(node.id.toLowerCase());
  const edges = codeNodes.flatMap<Connection>(other => {
    if (other.id === node.id) return [];
    const pair = (repo: string, project: string) => selection.projects.find(edge =>
      edge.repo.toLowerCase() === repo.toLowerCase() && 'project:' + edge.project === project
    );
    const projectLink = node.kind === 'project' ? pair(other.id, node.id) : pair(node.id, other.id);
    if (projectLink) return [{
      node: other, kind: 'research', reason: projectLink.reason, source: projectLink.source, score: 3,
    }];
    const otherLib = librariesById.get(other.id.toLowerCase());
    const forward = lib?.references.find(ref => ref.repo.toLowerCase() === other.id.toLowerCase());
    const reverse = otherLib?.references.find(ref => ref.repo.toLowerCase() === node.id.toLowerCase());
    if (forward || reverse) return [{
      node: other, kind: 'reference', reason: (forward ? node.title : other.title) + ' references ' + (forward ? other.title : node.title) + ' in its repository.',
      source: (forward || reverse)?.url, score: 2,
    }];
    if (node.kind === 'project' && other.kind === 'project') return [];
    const shared = node.labels.filter(label => other.labels.includes(label));
    return shared.length ? [{
      node: other, kind: 'subject', reason: shared.join(', '), score: shared.length,
    }] : [];
  });
  return edges.sort((a, b) => Number(a.kind === 'subject') - Number(b.kind === 'subject') || b.score - a.score || a.node.title.localeCompare(b.node.title));
}
