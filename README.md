# aaronstevenwhite.io

Personal academic website for Aaron Steven White, built with [Astro](https://astro.build/).

## Development

```bash
npm ci
npm run dev          # http://localhost:4321
npm run build        # Build to dist/
```

## Editing Content

| Content | File |
|---|---|
| News | `src/data/news.yml` |
| Papers | `src/data/papers.yml` + `src/data/bibliography/aaronstevenwhite.bib` |
| Presentations | `src/data/presentations.yml` |
| Code repos | `src/data/code.yml` |
| Data products | `src/data/cv/resources.yml` |
| Teaching | `src/data/teaching.yml` |
| Syllabi | `src/data/syllabi/*.yml` |
| Featured home items | `src/data/featured.yml` |
| Reading paths | `src/data/reading_paths.yml` |
| CV sections | `src/data/cv/*.yml` |
| Co-author URLs | `src/data/coauthor_urls.yml` |
| Talk map venues | `src/data/talk_locations.yml` |

## Pre-build Scripts

```bash
npx tsx scripts/generate-slide-thumbs.ts   # Generate PDF slide thumbnails
```

GitHub language stats and commit activity are cached in `src/data/github_languages.json` and `src/data/github_stats.json`.

The reading graph uses the curated sequences in `src/data/reading_paths.yml`. It distinguishes those sequences, documented paper and resource links, and suggestions ranked by shared terms. The generated graph records the source coverage for each node.

`scripts/prepare-paper-graph.mjs` refreshes `src/data/paper-graph.json`. It accepts optional `--pdf-dir=PATH`, `--archive-ref=REF`, `--projects-dir=PATH`, `--chive-record=FILE`, `--layers-corpus=FILE`, and `--layers-data=FILE` inputs. Use `--fetch` to incorporate public PDF and README links. PDF extraction uses Poppler's `pdftotext`. The live site builds from the checked-in graph and record snapshots.

See [Design and metadata](DESIGN.md) for the shared catalogue, Chive and Layers provenance, and panproto schema generation.

## Deploy

Pushes to `master` trigger a GitHub Actions workflow that builds and deploys to GitHub Pages.
