import type { RecordLink } from './catalog';

export interface ResearchProject {
  id: string;
  title: string;
  description: string;
  datasetGroup?: string;
  papers?: string[];
  explorer?: RecordLink;
}

export const researchProjects: ResearchProject[] = [
  { id: 'megaattitude', title: 'MegaAttitude', description: 'Clause selection and the inferences that attitude predicates trigger.', datasetGroup: 'MegaAttitude Project' },
  { id: 'decomp', title: 'Decomp', description: 'Decompositional resources for semantic annotation.', datasetGroup: 'Decompositional Semantics Initiative' },
  { id: 'supermereo', title: 'SuperMereo', description: 'The parts of events and how language describes them.' },
  {
    id: 'cdae', title: 'CDAE', description: 'Event extraction and event-keyed summarization across documents.',
    datasetGroup: 'STARAMUS',
    papers: ['walden_cross-document_2025', 'gantt_event_2024', 'vashishtha_famus_2024'],
    explorer: { label: '*AMuS explorer', url: 'https://staramus.github.io/' },
  },
  { id: 'lofi', title: 'LoFI', description: 'Underspecified logical representations for language meaning.' },
  { id: 'pds', title: 'PDS', description: 'Probabilistic models of context, inference, and meaning.' },
  { id: 'multivent', title: 'MultiVENT', description: 'Multilingual video retrieval and event-centered report generation.', datasetGroup: 'MultiVENT', papers: ['kriz_multivent-raw_2026'] },
  { id: 'zulu', title: 'Subordinate Clause Typology', description: 'How languages vary in the forms and meanings of subordinate clauses.', papers: ['zong_large-scale_2026'] },
];

export const labProjectUrl = (id: string) => 'https://factslab.io/projects/' + id + '/';
