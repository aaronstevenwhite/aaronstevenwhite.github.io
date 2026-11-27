export interface ResearchProject {
  id: string;
  title: string;
  description: string;
  datasetGroup?: string;
  papers?: string[];
}

export const researchProjects: ResearchProject[] = [
  { id: 'megaattitude', title: 'MegaAttitude', description: 'Clause selection and the inferences that attitude predicates trigger.', datasetGroup: 'MegaAttitude Project' },
  { id: 'decomp', title: 'Decomp', description: 'Decompositional resources for semantic annotation.', datasetGroup: 'Decompositional Semantics Initiative' },
  { id: 'supermereo', title: 'SuperMereo', description: 'The parts of events and how language describes them.' },
  { id: 'cdae', title: 'CDAE', description: 'Event extraction and argument structure across documents.', datasetGroup: 'STARAMUS' },
  { id: 'lofi', title: 'LoFI', description: 'Underspecified logical representations for language meaning.' },
  { id: 'pds', title: 'PDS', description: 'Probabilistic models of context, inference, and meaning.' },
  { id: 'multivent', title: 'MultiVENT', description: 'Multilingual video retrieval and event-centered report generation.', datasetGroup: 'MultiVENT', papers: ['kriz_multivent-raw_2026'] },
  { id: 'zulu', title: 'Fieldwork methods in Zulu', description: 'Methods for collecting acceptability judgments on clause embedding in Zulu.', papers: ['zong_large-scale_2026'] },
];

export const labProjectUrl = (id: string) => 'https://factslab.io/projects/' + id + '/';
