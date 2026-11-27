export function paperDoi(value, links = []) {
  const candidates = [value, ...links.map(link => link.href).filter(href => /^https?:\/\/(?:dx\.)?doi\.org\//i.test(href))];
  for (const candidate of candidates) {
    const doi = candidate?.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\/|^doi:\s*/i, '').toLowerCase();
    if (doi && /^10\.\d{4,9}\/\S+$/.test(doi)) return doi;
  }
}
