import { getSearchItems } from '../lib/search-index';

export function GET() {
  return new Response(JSON.stringify(getSearchItems()), { headers: { 'Content-Type': 'application/json' } });
}
