import test from "node:test";
import assert from "node:assert/strict";
import { rank, expired } from "../extension/recall.mjs";
import { approved } from "../extension/trusted.mjs";
import { reviewFiles, appendRecords } from "../extension/imports.mjs";
import { recapOptions, composeRecap } from "../extension/recap.mjs";
import { seal, unseal } from "../extension/backups.mjs";
import { pairingCode } from "../extension/sync.mjs";

const note = (text, name = "Notes") => ({
  id: crypto.randomUUID(),
  writer: crypto.randomUUID(),
  version: 1,
  name,
  text,
});
const wander = note("Conversation summary · ChatGPT\nProject — Wander\nDecision — We chose Next.js.");
const pref = note("I prefer short answers.");
test("resuming a project, writing style and local subject matching", () => {
  const notes = [pref, wander],
    times = { [wander.id]: Date.now() };
  assert.equal(rank("Let’s pick up where we left off.", notes, times)[0].id, wander.id);
  assert.equal(rank("Can you explain photosynthesis?", notes, times)[0].id, pref.id);
  assert.deepEqual(rank("Please give a detailed explanation.", [pref]), []);
  assert.deepEqual(rank("How does this work?", [pref, note("I prefer long answers.")]), []);
  assert.equal(rank("Help with this traceback", [note("I need to debug a crash.")]).length, 1);
  assert.equal(rank("¿Dónde comer sin carne?", [note("I'm vegetarian.")]).length, 1);
});
test("temporary notes leave suggestions after seven days", () => {
  const n = note("I am visiting Kyoto next week.", "Temporary");
  assert.equal(expired(n, { [n.id]: 1 }, 7 * 86400000 + 1), true);
  assert.equal(expired(n, { [n.id]: 1 }, 7 * 86400000), false);
  assert.deepEqual(rank("Kyoto", [n], { [n.id]: 1 }), []);
});
test("historical decisions stay available without leaking into a default recap", () => {
  const current = note(
    "Conversation summary · Claude\nProject — Wander\nDecision — We switched from Next.js to SvelteKit.",
  );
  for (const notes of [
    [current, wander],
    [wander, current],
  ]) {
    const options = recapOptions(notes);
    assert.ok(options.find((c) => c.historical && !c.checked));
    const draft = composeRecap(
      options.filter((c) => c.checked).map((c) => c.ref),
      notes,
    );
    assert.match(draft, /SvelteKit/);
    assert.doesNotMatch(draft, /We chose Next/);
  }
  const other = note(wander.text.replace("Next.js", "Next.js and Supabase"));
  assert.equal(recapOptions([current, other]).filter((c) => c.checked && c.label === "Decision").length, 2);
});
test("trusted insertion is bound to site and exact version", () => {
  const site = "https://claude.ai";
  const rules = { [site]: {} };
  rules[site] = [{ id: pref.id, writer: pref.writer, version: 1 }];
  const allowed = (notes, text = "Explain photosynthesis", origin = site) =>
    approved(origin, rules, notes, {}, text);
  assert.deepEqual(allowed([pref]), [pref]);
  assert.deepEqual(allowed([pref], "Explain in detail"), []);
  assert.deepEqual(allowed([pref], "My password is private"), []);
  assert.deepEqual(allowed([pref], "Explain photosynthesis", "https://chatgpt.com"), []);
  assert.deepEqual(allowed([{ ...pref, version: 2 }]), []);
  assert.deepEqual(allowed([pref, note("I prefer long answers.")]), []);
});
test("only user turns import, equivalent preferences deduplicate before review", () => {
  const mapping = {
    x: {
      parent: null,
      message: { author: { role: "user" }, content: { parts: ["I prefer short answers."] } },
    },
    y: { parent: "x", message: { author: { role: "assistant" }, content: { parts: ["I prefer tea."] } } },
    z: { parent: null, message: { author: { role: "user" }, content: { parts: ["I prefer cola."] } } },
  };
  const files = [
    { name: "conversations.json", text: JSON.stringify([{ mapping, current_node: "y" }]) },
    {
      name: "claude.json",
      text: JSON.stringify([
        {
          chat_messages: [
            { sender: "human", text: "I prefer coffee." },
            { sender: "assistant", text: "I prefer tea." },
          ],
        },
      ]),
    },
    {
      name: "MyActivity.json",
      text: JSON.stringify([{ header: "Gemini Apps", title: "Prompted I live in Oslo." }]),
    },
    { name: "notes.md", text: "# Daily\n- Prefiero respuestas breves.\n- My password is sensitive." },
  ];
  const r = reviewFiles(files);
  assert.deepEqual(
    r.items.map((i) => i.text),
    ["I prefer short answers.", "I prefer coffee.", "I live in Oslo."],
  );
  assert.equal(r.duplicates, 1);
  assert.equal(r.skipped, 1);
  const data = { writer: pref.writer, snapshots: [pref], touched: {} };
  const { count, changes } = appendRecords(data, r.items);
  assert.equal(count, 2);
  assert.equal(data.snapshots.length, 1);
  assert.equal(changes.snapshots.length, 3);
  assert.throws(() => appendRecords(data, [{ name: "", text: " " }]));
});
test("a backup requires the recovery code", async () => {
  const code = pairingCode(),
    file = await seal([wander], code);
  assert.deepEqual(await unseal(file, code), [wander]);
  await assert.rejects(unseal(file, pairingCode()), /recovery code/);
});
test("a later decision can switch back to the original choice", () => {
  const later = note(
    "Conversation summary · Claude\nProject — Wander\nDecision — We switched from SvelteKit to Next.js.",
  );
  const early = note(
    "Conversation summary · ChatGPT\nProject — Wander\nDecision — We switched from Next.js to SvelteKit.",
  );
  const options = recapOptions([later, early]);
  assert.deepEqual(
    options.filter((o) => o.checked).map((o) => o.line),
    ["Decision — We switched from SvelteKit to Next.js."],
  );
});
test("review flags conflicting candidates from the same import and keeps source filters", () => {
  const { items } = reviewFiles([
    {
      name: "conversations.json",
      text: JSON.stringify([
        {
          chat_messages: [
            { sender: "human", text: "I prefer short answers." },
            { sender: "human", text: "I prefer detailed answers." },
          ],
        },
      ]),
    },
  ]);
  assert.equal(items.length, 2);
  assert.ok(items.every((i) => i.conflict));
  const { changes } = appendRecords({ snapshots: [], writer: pref.writer }, items.slice(0, 1));
  assert.equal(changes.capturedBy[changes.current], "Claude");
});
