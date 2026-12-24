from __future__ import annotations

import threading
import uuid
from pathlib import Path

from .embeddings import EmbeddingFunction, HashingEmbedder
from .extraction import Extractor, SentenceExtractor
from .models import MemoryRecord, RecallResult
from .similarity import cosine, normalize
from .storage import SQLiteStore
from .text import tokenize

DEFAULT_DEDUP_THRESHOLD = 0.92
DEFAULT_KEYWORD_BOOST = 0.05

# When accelerated by sqlite-vec, recall() over-fetches this many nearest
# neighbors before applying the keyword-overlap boost and re-sorting, so the
# boost can still reorder within a reasonably large candidate pool instead
# of just the raw top-k. A document with very high keyword overlap but poor
# vector rank outside this pool won't surface — an inherent ANN+rerank
# tradeoff, not present in the (slower) full brute-force scan.
_VEC_OVERFETCH_MIN = 50
_VEC_OVERFETCH_MULTIPLIER = 10


class Memory:
    """The main entry point: `remember()` facts, `recall()` them back.

    Zero-config usage stores everything in a single SQLite file next to
    your script, using a dependency-free embedder and a rule-based
    extractor. Every component is swappable via the constructor.
    """

    def __init__(
        self,
        path: str | Path = "jottermem.db",
        embedder: EmbeddingFunction | None = None,
        extractor: Extractor | None = None,
        namespace: str = "default",
        dedup_threshold: float = DEFAULT_DEDUP_THRESHOLD,
        keyword_boost: float = DEFAULT_KEYWORD_BOOST,
        use_sqlite_vec: bool | str = "auto",
    ):
        self.embedder = embedder or HashingEmbedder()
        self.extractor = extractor or SentenceExtractor()
        self.store = SQLiteStore(
            path, dim=self.embedder.dim, use_sqlite_vec=use_sqlite_vec
        )
        self._write_lock = threading.Lock()
        self.namespace = namespace
        self.dedup_threshold = dedup_threshold
        self.keyword_boost = keyword_boost

    def close(self) -> None:
        self.store.close()

    def __enter__(self) -> "Memory":
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    def remember(
        self,
        text: str,
        metadata: dict | None = None,
        key: str | None = None,
        namespace: str | None = None,
    ) -> list[MemoryRecord]:
        """Extract atomic facts from `text` and store each one.

        Dedup: a fact whose cosine similarity to an existing active memory
        (in the same namespace) meets `dedup_threshold` is treated as a
        repeat — the existing record is touched and returned instead of
        inserting a near-duplicate.

        Staleness: if `key` is given, any existing active memory in this
        namespace with the same key is marked superseded before the new
        fact is inserted. Use a stable key (e.g. `"employer"`) for facts
        that change over time so recall() only surfaces the current value.

        Dedup and staleness compose: if a fact matches an existing memory
        that was stored under a *different* key (or no key), passing a
        `key` here claims it — the prior holder of that key is superseded
        and the matched memory's key is updated — rather than silently
        dropping the key because a duplicate was found first.
        """
        ns = namespace or self.namespace
        facts = self.extractor.extract(text)
        if not facts:
            return []

        # The lookup and subsequent insert/supersession form one logical
        # write. A store lock per SQL statement alone permits duplicate races.
        with self._write_lock:
            return self._remember_facts(facts, ns, key, metadata)

    def _remember_facts(
        self, facts: list[str], ns: str, key: str | None, metadata: dict | None
    ) -> list[MemoryRecord]:
        results: list[MemoryRecord] = []
        for fact in facts:
            embedding = normalize(self.embedder([fact])[0])
            duplicate = self._find_duplicate(ns, embedding)
            if duplicate is not None:
                if key is not None and duplicate.key != key:
                    self._supersede_prior_key_holder(ns, duplicate.id, key)
                    self.store.set_key(duplicate.id, key)
                    duplicate.key = key
                self.store.touch(duplicate.id)
                results.append(duplicate)
                continue

            new_id = uuid.uuid4().hex
            if key is not None:
                self._supersede_prior_key_holder(ns, new_id, key)

            record = self.store.insert(
                id=new_id,
                text=fact,
                embedding=embedding,
                namespace=ns,
                key=key,
                metadata=metadata,
            )
            results.append(record)

        return results

    def _supersede_prior_key_holder(
        self, namespace: str, claimant_id: str, key: str
    ) -> None:
        existing = self.store.find_active_by_key(namespace, key)
        if existing is not None and existing.id != claimant_id:
            self.store.supersede(existing.id, superseded_by=claimant_id)

    def recall(
        self,
        query: str,
        k: int = 5,
        namespace: str | None = None,
        filter: dict | None = None,
        include_superseded: bool = False,
    ) -> list[RecallResult]:
        """Hybrid semantic + keyword-overlap search over stored memories."""
        ns = namespace or self.namespace
        if k <= 0:
            return []
        query_vec = normalize(self.embedder([query])[0])
        query_tokens = set(tokenize(query))

        scored_pairs: list[tuple[MemoryRecord, float]] | None = None
        if filter is None:
            overfetch_k = max(k * _VEC_OVERFETCH_MULTIPLIER, _VEC_OVERFETCH_MIN)
            scored_pairs = self.store.vec_search(
                ns, query_vec, k=overfetch_k, include_superseded=include_superseded
            )

        if scored_pairs is None:
            scored_pairs = [
                (record, cosine(query_vec, vec))
                for record, vec in self.store.iter_candidates(
                    ns, include_superseded=include_superseded, metadata_filter=filter
                )
            ]

        scored: list[RecallResult] = []
        for record, score in scored_pairs:
            if self.keyword_boost and query_tokens:
                text_tokens = set(tokenize(record.text))
                overlap = len(query_tokens & text_tokens)
                score += self.keyword_boost * overlap
            scored.append(RecallResult(memory=record, score=score))

        scored.sort(key=lambda r: r.score, reverse=True)
        return scored[:k]

    def forget(self, id: str) -> bool:
        """Permanently delete a memory by id. Returns False if not found."""
        return self.store.delete(id)

    def list_memories(
        self,
        namespace: str | None = None,
        filter: dict | None = None,
        include_superseded: bool = False,
    ) -> list[MemoryRecord]:
        ns = namespace or self.namespace
        return self.store.list_records(
            ns, include_superseded=include_superseded, metadata_filter=filter
        )

    def _find_duplicate(
        self, namespace: str, embedding: list[float]
    ) -> MemoryRecord | None:
        nearest = self.store.vec_search(namespace, embedding, k=1)
        if nearest is not None:
            if not nearest:
                return None
            record, score = nearest[0]
            return record if score >= self.dedup_threshold else None

        best_record: MemoryRecord | None = None
        best_score = 0.0
        for record, vec in self.store.iter_candidates(namespace):
            score = cosine(embedding, vec)
            if score > best_score:
                best_score = score
                best_record = record
        if best_record is not None and best_score >= self.dedup_threshold:
            return best_record
        return None
