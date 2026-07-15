import json
import os
from datetime import datetime, timezone

REGISTRY_PATH = "documents.json"


def _load():
    if not os.path.exists(REGISTRY_PATH):
        return []
    with open(REGISTRY_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def _save(records):
    with open(REGISTRY_PATH, "w", encoding="utf-8") as f:
        json.dump(records, f, indent=2)


def add_document(doc_id: str, filename: str, chunks_indexed: int):
    records = _load()
    records.append({
        "doc_id": doc_id,
        "filename": filename,
        "chunks_indexed": chunks_indexed,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    _save(records)


def list_documents():
    return sorted(_load(), key=lambda r: r["created_at"], reverse=True)


def get_document(doc_id: str):
    for r in _load():
        if r["doc_id"] == doc_id:
            return r
    return None
