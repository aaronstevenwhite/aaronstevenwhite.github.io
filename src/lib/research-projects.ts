export interface ResearchProject {
  id: string;
  title: string;
  description: string;
  datasetGroup?: string;
}

export const researchProjects: ResearchProject[] = [
  { id: 'megaattitude', title: 'MegaAttitude', description: 'Clause selection and the inferences that attitude predicates trigger.', datasetGroup: 'MegaAttitude Project' },
  { id: 'decomp', title: 'Decomp', description: 'Decompositional resources for semantic annotation.', datasetGroup: 'Decompositional Semantics Initiative' },
  { id: 'supermereo', title: 'SuperMereo', description: 'The parts of events and how language describes them.' },
  { id: 'cdae', title: 'CDAE', description: 'Event extraction and argument structure across documents.', datasetGroup: 'STARAMUS' },
  { id: 'lofi', title: 'LoFI', description: 'Underspecified logical representations for language meaning.' },
  { id: 'pds', title: 'PDS', description: 'Probabilistic models of context, inference, and meaning.' },
];

export const labProjectUrl = (id: string) => 'https://factslab.io/projects/' + id + '/';
