import { test } from "node:test";
import assert from "node:assert/strict";
import { recapOptions, composeRecap } from "../extension/recap.mjs";
import { summarize } from "../extension/summary.mjs";
import { handoff } from "../extension/handoff.mjs";
const chat = {
  id: "a",
  writer: "local",
  version: 2,
  text: summarize(
    "",
    "ChatGPT",
    "I’m building Wander. We chose SQLite. We finished planning. Should we support offline mode?",
  ),
};
const claude = {
  id: "b",
  writer: "local",
  version: 3,
  text:
    summarize(
      "",
      "Claude",
      "We’re building Wander. We chose SQLite. We finished offline mode. Next, test in Paris.",
    ) + "\nClaude suggested — I recommend caching.",
};
const notes = [claude, chat];
const selected = recapOptions(notes)
  .filter((c) => c.checked)
  .map((c) => c.ref);
test("project recap carries a decision across assistants and only shares checked lines", () => {
  const text = composeRecap(selected, notes);
  assert.match(text, /^Project recap · Wander/);
  assert.equal(text.match(/SQLite/g).length, 1);
  assert.ok(text.includes("planning") && text.includes("offline mode") && text.includes("Next, test"));
  assert.ok(!text.includes("Should we") && !text.includes("caching"));
  assert.equal(summarize("", "Gemini", text), "");
  assert.equal(claude.version, 3);
});
test("an empty, stale, unbounded or mixed-project selection never becomes a draft", () => {
  assert.throws(() => composeRecap([], notes), /Choose/);
  assert.throws(() => composeRecap(selected, [chat]), /changed/);
  for (const changes of [{ version: 3 }, { deleted: true }, { writer: "remote" }]) {
    assert.throws(() => composeRecap(selected, [{ ...chat, ...changes }, claude]), /changed/);
  }
  assert.throws(
    () => composeRecap(selected, [{ ...chat, text: chat.text.replace("Wander", "Sky") }, claude]),
    /one project/,
  );
  assert.throws(() => composeRecap([{ ...selected[0], index: 0 }], notes), /saved/);
  assert.throws(() => composeRecap(Array(100).fill(selected[0]), notes), /1,200/);
});
test("the recap is checked again after the destination opens", async () => {
  let current = notes;
  const destination = "https://claude.ai";
  globalThis.chrome = {
    storage: { local: { get: async () => ({ modes: { [destination]: "review" }, snapshots: current }) } },
    permissions: { contains: async () => true },
    tabs: {
      create: async () => ({ id: 3 }),
      get: async () => {
        current = [claude];
        return { url: destination + "/new", active: true, status: "complete" };
      },
    },
    scripting: { executeScript: () => assert.fail("must not share after deletion") },
  };
  try {
    await assert.rejects(handoff({ destination, recap: selected }), /changed/);
  } finally {
    delete globalThis.chrome;
  }
});
