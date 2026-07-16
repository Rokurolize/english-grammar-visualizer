# Clause

Clause is a bilingual English grammar visualizer for the SCP Foundation Wiki corpus. It reads the local English and Japanese corpus at runtime, exposes sentence structure and translation risks in English and Japanese, and provides a searchable grammar atlas built from all 395 entries in the supplied Royal Grammar reference.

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

## Coverage and evidence boundaries

The catalog includes every English page directory in the supplied corpus and enriches it with titles and tags from the corpus index. Article and tag search uses the in memory catalog. Exact source search delegates to `corpus_query.py` and is run under the shared host resource lease when available.

The grammar atlas exposes all 24 chapters and all 395 structured entries in the supplied reference. Sentence analysis uses explainable rule families spanning all 24 chapters, not a claim of perfect syntactic parsing for every sentence. Every detected signal links back to matching reference entries.

Japanese paragraph alignment uses document order, structural labels, shared identifiers, numbers, and relative length. It is a reading aid rather than a verified translation memory. Low signal pairs are marked for review, and missing Japanese translations never block English grammar analysis.
