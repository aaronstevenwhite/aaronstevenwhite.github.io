# Design and metadata

The Konica II and IIIA use a material hierarchy that translates well to the web. Large lettering identifies the camera, engraved scales sit close to their controls, and the silver top plate reads separately from the darker grip and finder windows. The site uses an oblique Helvetica Neue wordmark on a silver-gray field, an adjacent charcoal navigation panel, and upright lettering for controls and research records. The proportions come from the Konica objects and manuals. Helvetica is a documented period reference for the web typography. [Konica II research report](https://ajcc.gr.jp/event/conference/201405/NLNo.111_14_06_hasegawa.pdf) · [Konica III instruction booklet](https://www.dujingtou.com/wp-content/uploads/2018/12/konica_iii.pdf) · [Konica IIIA museum photographs](https://kameramuseum.de/objekte/konishiroku-konica-iii-a/) · [Haas foundry type specimen at MoMA](https://www.moma.org/collection/works/106768)

The III manual’s green cover supplies the accent. The IIIA documentation describes a bright-line finder and controls grouped by task. The web translation applies those decisions to alignment, focus, and disclosure. A shared grid aligns page titles, navigation, section labels, and index rows. Titles and primary links stay visible. Methods, citations, analytics, and record provenance open in context. The sites use native dialog and disclosure controls, dark appearance, reduced-motion preferences, and responsive targets. [Konica IIIA finder and controls](https://www.cameramanuals.org/konica/konica_iiia_iiim.pdf) · [WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [W3C dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

The two sites share the CSS tokens, masthead, search component, catalogue types, and schema. Their copies are checked in so that GitHub Pages can build either repository independently. Apply shared changes to both repositories. The explorer imports a copy of the same CSS tokens.

Search loads a small, static index on demand. Catalogue records and the panproto graph are served as JSON. The graph describes stable identifiers, contributor roles and affiliations, relationships, bibliography, licensing, methods, and provenance. Each site builds its content from local data. Published AT URIs and CIDs identify the underlying Layers and Chive records.

| URL | Representation |
| --- | --- |
| `/research-catalog.json` | Research records and typed relations |
| `/research-catalog.schema.json` | Portable JSON Schema |
| `/research-catalog.panproto.json` | Compiled panproto graph |
| `/search-index.json` | Search projection |

After editing `schemas/research-catalog.schema.json`, copy it to `public/` and run `python scripts/compile-catalog-schema.py` with `panproto==0.74.3` installed. The same script supports `--check`. Keep the schema and graph in sync across both sites. [panproto](https://panproto.dev/) · [Layers and AT Protocol cross-references](https://docs.layers.pub/integration/)
