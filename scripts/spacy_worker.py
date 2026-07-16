#!/usr/bin/env python3
import json
import sys

EXPECTED_SPACY = "3.8.14"
EXPECTED_MODEL = "3.8.0"


def fail(message):
    print(json.dumps({"ready": False, "error": message}), flush=True)
    raise SystemExit(2)


try:
    import spacy
except Exception as exc:
    fail(f"spaCy is unavailable: {exc}")

if spacy.__version__ != EXPECTED_SPACY:
    fail(f"spaCy {EXPECTED_SPACY} is required, found {spacy.__version__}")

try:
    nlp = spacy.load("en_core_web_sm", exclude=["ner"])
except Exception as exc:
    fail(f"en_core_web_sm {EXPECTED_MODEL} is unavailable: {exc}")

model_version = nlp.meta.get("version", "")
if model_version != EXPECTED_MODEL:
    fail(f"en_core_web_sm {EXPECTED_MODEL} is required, found {model_version}")

print(json.dumps({"ready": True, "spacy": spacy.__version__, "model": model_version}), flush=True)

for line in sys.stdin:
    try:
        request = json.loads(line)
        items = request.get("items", [])
        documents = nlp.pipe((item["text"] for item in items), batch_size=32)
        results = []
        for item, document in zip(items, documents):
            results.append({
                "id": item["id"],
                "tokens": [{
                    "text": token.text,
                    "idx": token.idx,
                    "lemma": token.lemma_,
                    "pos": token.pos_,
                    "tag": token.tag_,
                    "dep": token.dep_,
                    "head": token.head.i,
                    "whitespace": token.whitespace_,
                } for token in document],
            })
        print(json.dumps({"id": request.get("id"), "results": results}, ensure_ascii=False), flush=True)
    except Exception as exc:
        print(json.dumps({"id": request.get("id") if isinstance(request, dict) else None, "error": f"{type(exc).__name__}: {exc}"}), flush=True)
