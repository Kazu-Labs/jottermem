# Python memory guide

Install the library with `python -m pip install jottermem`, or use `python -m pip install -e .` from a checkout. The default setup uses only the standard library. See [the editor guide](../README.md) for the separate Markdown store.

## Remember, recall and forget

```python
from jottermem import Memory

with Memory("agent.db", namespace="alex") as mem:
    mem.remember("I work at Acme.", metadata={"topic": "work"})
    results = mem.recall("Where do I work?", k=3, filter={"topic": "work"})
    for hit in results:
        print(hit.score, hit.memory.text)

    records = mem.list_memories(filter={"topic": "work"})
    if records:
        mem.forget(records[0].id)
```

- Use `":memory:"` for temporary storage. Closing that connection discards the database.
- A namespace scopes writes and searches in a shared file. You can pass it at construction or per call. Enforce user permissions separately. In particular, `forget(id)` removes a record by ID across namespaces.
- A rule-based extractor splits text into facts. Each write returns a list of records. A close match to an active fact in the same namespace reuses the record. The default cosine threshold is 0.92.
- Recall ranks by cosine similarity with a keyword overlap boost. Results can be empty or have low scores. The default hashing embedder works best when queries share vocabulary with the stored facts.
- The store supports multiple threads. Use one shared `Memory` instance to serialize competing writes during deduplication.

## Keep changing facts current

Use one stable key for each value you want to update. Each new value supersedes the previous one. Supply one fact per keyed write.

```python
from jottermem import Memory

with Memory(":memory:") as mem:
    mem.remember("I work at Acme.", key="employer")
    mem.remember("I work at Globex.", key="employer")
    print([r.text for r in mem.list_memories()])  # ['I work at Globex.']
    history = mem.list_memories(include_superseded=True)
```

Jottermem relies on keys to resolve changes. It does not infer contradictions from arbitrary text. Reusing an existing fact with a new key moves that fact to the new key.

## Swapping components

For semantic retrieval install `python -m pip install "jottermem[sentence-transformers]"`. The first use can download model files. Use a fresh database when switching embedding models so all vectors use the same representation.

```python
from jottermem import Memory
from jottermem.embeddings import SentenceTransformerEmbedder

with Memory("semantic.db", embedder=SentenceTransformerEmbedder()) as mem:
    mem.remember("I travel by bicycle.")
    print(mem.recall("How do I commute?"))
```

A custom embedder exposes `dim` and implements `__call__(texts: list[str]) -> list[list[float]]`. The library normalizes each nonzero vector. A custom extractor implements `extract(text: str) -> list[str]`.

For model-assisted extraction, pass `extractor=LLMExtractor(complete)` to `Memory`. Import `LLMExtractor` from `jottermem.extraction` and supply your own `complete(prompt: str) -> str` function. Review the provider’s data handling before sending private facts.

## Accelerating search with sqlite-vec

Install `python -m pip install "jottermem[sqlite-vec]"` on a Python build with SQLite extension loading. In the default `use_sqlite_vec="auto"` mode, Jottermem checks the index against existing rows on open and falls back to a Python scan if acceleration is unavailable. Pass `True` to require successful startup with the extension or `False` to use a full scan.

The accelerated path applies the keyword boost within the closest `max(50, 10 * k)` vector matches. A strong keyword match outside that window can be missed. Metadata filters use the full scan. See the [benchmark methodology and results](../BENCHMARKS.md).

## SQLite MCP server

Install `python -m pip install "jottermem[mcp]"` and configure a client that runs local commands. Set absolute paths to the installed executable and your database. The defaults are `jottermem.db` in the server's working directory and the namespace `default`.

```json
{
  "mcpServers": {
    "jottermem": {
      "command": "/path/to/jottermem-mcp",
      "env": {
        "JOTTERMEM_DB_PATH": "/path/to/agent.db",
        "JOTTERMEM_NAMESPACE": "alex"
      }
    }
  }
}
```

This server exposes `remember`, `recall`, `forget` and `list_memories`. The Markdown editor uses `jottermem-portable-mcp` instead.
