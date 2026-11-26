export const paperViews = [
  { id: 'reading-paths', title: 'Reading paths', description: 'Follow a reading sequence or branch into connected papers, datasets, and code.' },
  { id: 'topics', title: 'Topics over time', description: 'Select a topic and year to see the papers published that year.' },
  { id: 'coauthors', title: 'Co-author network', description: 'Select a collaborator to see the papers we wrote together.' },
] as const;

export type PaperView = typeof paperViews[number];
