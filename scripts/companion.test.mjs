import test from "node:test";
import assert from "node:assert/strict";
import { extract, equivalent } from "../extension/memory.mjs";
import { project, conflicts } from "../extension/insights.mjs";
import { summarize } from "../extension/summary.mjs";
import { selectedText } from "../extension/handoff.mjs";

test("equivalent requests are reviewable, qualified and private instructions stay out", () => {
  const original = "I prefer short answers.";
  for (const other of [
    "Keep the answers short, please.",
    "Keep it brief, please.",
    "Could you be more concise going forward?",
  ]) {
    assert.ok(equivalent(original, other));
    assert.equal(extract(other)[0].inferred, true);
    assert.equal(summarize("", "Claude", other), "");
    assert.equal(conflicts({ text: other }, [{ id: 2, text: "I prefer detailed answers." }]).length, 1);
  }
  for (const text of [
    "Keep it brief for this answer.",
    "Never keep it brief.",
    "Keep it short. Don’t save this.",
  ])
    assert.deepEqual(extract(text), []);
});
test("capture named decisions, project progress and next steps without trivia", () => {
  const text = summarize(
    "",
    "ChatGPT",
    "For Wander, let’s go with Next.js. The map works now. Offline maps can wait.",
  );
  assert.equal(project({ text }), "Wander");
  assert.match(text, /Decision — let’s go with Next.js/);
  assert.match(text, /Progress — The map/);
  assert.match(text, /Next — Offline/);
  assert.equal(summarize("", "ChatGPT", "What is the capital of Sweden?"), "");
  const before = summarize("", "ChatGPT", "We chose Rust. We chose SQLite.");
  const after = summarize(before, "ChatGPT", "We switched from Rust to Go.");
  assert.doesNotMatch(after, /We chose Rust/);
  assert.match(after, /We chose SQLite/);
  const trip = summarize(
    "",
    "Claude",
    "My sister and I are going to Japan in April. Could you plan three days in Kyoto?",
  );
  assert.match(trip, /sister.*April/);
});
test("only reviewed lines are included and invalid selections fail closed", () => {
  const note = { text: "Intro\nA\nB\nC" };
  assert.equal(selectedText(note, [0, 2]), "Intro\nB");
  for (const bad of [[1, 0], [], [2, 2], [4], ["1"], null]) assert.throws(() => selectedText(note, bad));
});
