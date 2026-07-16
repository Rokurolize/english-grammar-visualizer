# Clause

Clause is a bilingual English grammar visualizer for the SCP Foundation Wiki corpus. It reads the local English and Japanese corpus at runtime, exposes sentence structure and translation risks in English and Japanese, and provides a searchable grammar atlas built from all 395 entries in the supplied Royal Grammar reference. Its clause terrace preserves English order from left to right, raises nested phrases vertically, and moves embedded clauses into depth.

The English source is always available when it exists in the corpus. A Japanese article translation is optional. When a matching Japanese page exists, Clause presents structure based paragraph alignment as an explicitly unverified comparison. Grammar explanations, role labels, visualizations, controls, warnings, and reference metadata remain bilingual regardless of translation availability.

## Material sources

By default, Clause expects the sibling repository at `/home/roku/src/Rokurolize/scp-wiki-translation` and uses:

```text
scripts/corpus_query.py
corpus/en
corpus/jp
resources/royal_grammar_cleaned.txt
```

Override these locations with `SCP_TRANSLATION_ROOT`, `CORPUS_QUERY_PATH`, and `ROYAL_GRAMMAR_PATH`. See `.env.example` for the complete runtime configuration. The corpus and grammar source are read at runtime and are not copied into this repository.

## Development

Install dependencies and start the application server:

```sh
npm install
npm run dev
```

Open `http://127.0.0.1:5173/#reader` for the corpus reader or `http://127.0.0.1:5173/#grammar` for the grammar atlas.

Create and serve a production build with:

```sh
npm run build
npm start
```

Run parser and alignment tests with:

```sh
npm test
```

Run the Chromium acceptance tests with:

```sh
npx playwright install chromium
npm run test:e2e
```

## Grammar index

The application requires Node 24 or newer and Python 3.12 for index generation. Install the pinned spaCy 3.8.14 and en_core_web_sm 3.8.0 environment once, then build the resumable index:

```sh
npm run grammar:python:setup
/home/roku/.local/bin/roku-resource-lease run --timeout 3600 --label clause-grammar-index background -- npm run grammar:index:build
npm run grammar:index:verify -- --audit-corpus
```

The SQLite index records source hashes, cleaner and analyzer versions, normalized parser spans, tags, dependencies, and packed evaluations for every Royal Grammar entry. It does not store source sentences or token text. The analysis API reconstructs tokens and the deterministic clause graph from the current local source and reports changed pages as stale. Missing and incompatible indexes return a structured fallback analysis.

Install the release-pinned index with `npm run grammar:index:fetch`. The fetcher reads `grammar-index.release.json`, verifies the compressed and uncompressed SHA256 values and schema metadata, and replaces an existing incompatible database only when `--replace-incompatible` is supplied explicitly.

Package a verified full index with `npm run grammar:index:package`. The resulting `grammar-index-schema1-<snapshot>.sqlite.gz` and JSON manifest belong in the `v0.2.0` GitHub Release rather than the Git repository.

## Coverage and evidence boundaries

The catalog includes every English page directory in the supplied corpus and enriches it with titles and tags from the corpus index. Article and tag search uses the in memory catalog. Exact source search delegates to `corpus_query.py` and is run under the shared host resource lease when available.

The grammar atlas exposes all 24 chapters and all 395 structured entries in the supplied reference. Every entry has bilingual detector metadata, visualization metadata, and fixtures, and every evaluator returns `matched`, `possible`, `absent`, or `insufficient_context`. Context-dependent distinctions remain uncertain instead of being inferred from missing evidence.

The Three.js scene is lazy loaded and rendered only on demand. It caps device pixel ratio at 1.5, does not use shadows or postprocessing, and does not capture wheel zoom. WebGL2 failure and context loss switch to the synchronized keyboard-navigable HTML outline.

Japanese paragraph alignment uses document order, structural labels, shared identifiers, numbers, and relative length. It is a reading aid rather than a verified translation memory. Low signal pairs are marked for review, and missing Japanese translations never block English grammar analysis.
