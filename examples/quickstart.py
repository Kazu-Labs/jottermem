"""Run `python examples/quickstart.py` from a checkout after installation.

This demo creates a temporary SQLite database and removes it on exit.
"""

from pathlib import Path
from tempfile import TemporaryDirectory

from jottermem import Memory


def demo(path: Path) -> None:
    with Memory(path) as mem:
        records = mem.remember("I live in Boston. I work at Acme.")
        print("Saved:", [record.text for record in records])
        mem.remember("I work at Acme.")
        print("After repeating the employer:", len(mem.list_memories()), "memories")

        mem.remember("I like coffee.", key="drink")
        mem.remember("I prefer green tea.", key="drink")

    # Reopen the file to demonstrate persistence between sessions.
    with Memory(path) as mem:
        print("Recalled:", mem.recall("Where do I live?", k=1)[0].memory.text)
        print("Drink history:")
        for record in mem.list_memories(include_superseded=True):
            if record.key == "drink":
                print(f"  {record.status}: {record.text}")

        mem.forget(records[0].id)
        print("After forgetting the city:", [r.text for r in mem.list_memories()])


if __name__ == "__main__":
    with TemporaryDirectory() as folder:
        demo(Path(folder) / "example.db")
