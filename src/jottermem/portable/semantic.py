"""Opt-in similarity search for the Markdown editor. No persisted vector cache."""

from __future__ import annotations

import math
from threading import Lock

from ..embeddings import EmbeddingFunction


class SemanticSearch:
    def __init__(self, embedder: EmbeddingFunction):
        self.embedder = embedder
        self.lock = Lock()

    def rank(self, query: str, items: dict[str, str]) -> dict[str, float]:
        if not query.strip() or not items:
            return {}
        with self.lock:
            vectors = self.embedder([query, *items.values()])
        target = vectors[0]
        norm = math.sqrt(sum(v * v for v in target))
        scores = {}
        for key, vector in zip(items, vectors[1:]):
            length = norm * math.sqrt(sum(v * v for v in vector))
            if length:
                score = sum(x * y for x, y in zip(target, vector)) / length
                if score >= 0.25:
                    scores[key] = score
        return dict(sorted(scores.items(), key=lambda p: p[1], reverse=True)[:20])
