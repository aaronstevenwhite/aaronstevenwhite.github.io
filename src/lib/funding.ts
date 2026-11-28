import type { Funding } from './catalog';
import data from '../data/funding.json';

const awards: Record<string, Funding> = data.awards;
const records: Record<string, string[]> = data.records;

export function fundingFor(record: string): Funding[] {
  return (records[record] || []).map(id => {
    const award = awards[id];
    if (!award) throw new Error('Unknown funding source ' + id + ' for ' + record);
    return award;
  });
}
