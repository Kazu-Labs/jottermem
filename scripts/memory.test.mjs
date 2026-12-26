import assert from "node:assert/strict";
import test from "node:test";
import { extract, relevant } from "../extension/memory.mjs";
import { exchange, merge, pairingCode } from "../extension/sync.mjs";

test("only short qualifying first-person statements are candidates", () => {
  assert.deepEqual(extract("I’m building Jottermem. I prefer short answers. Can you help?"), [
    { name: "Work", text: "I’m building Jottermem." },
    { name: "Preferences", text: "I prefer short answers." },
  ]);
  assert.equal(extract("Remember that I work at Kazu Labs. I work at Kazu Labs.").length, 1);
  for (const input of [
    "I prefer tea?",
    "They prefer tea.",
    "I use alice@example.com",
    "I use a secret key",
    "I live in Paris. Don't remember that.",
    "I work at 123456789",
    "I use `rm`",
    "I use " + "words ".repeat(250),
  ])
    assert.deepEqual(extract(input), []);
});

test("local ranking skips removed notes and exact text already in a draft", () => {
  const notes = ["Python tutor", "Rust", "I use Python for reports.", "I use Python."].map((text, id) => ({
    text,
    id,
    name: "Coding",
  }));
  notes.push({ id: 4, deleted: true });
  assert.deepEqual(relevant("Help me with Python reports. I use Python.", notes), [2, 0]);
  assert.deepEqual(relevant("What should I do?", notes), []);
});

function provider() {
  const files = new Map();
  return {
    files,
    queryPermission: async () => "granted",
    entries: () => files.entries(),
    async getFileHandle(name) {
      let blob = files.get(name)?.blob || new Blob();
      const handle = {
        kind: "file",
        getFile: async () => blob,
        async createWritable() {
          let next;
          return {
            write: async (b) => {
              next = b;
            },
            close: async () => {
              blob = next;
              files.set(name, handle);
            },
          };
        },
      };
      return handle;
    },
  };
}

const A = crypto.randomUUID(),
  B = crypto.randomUUID();
const note = (text) => ({ id: crypto.randomUUID(), name: "Work", text, version: 1, writer: A });

test("two devices converge after independent offline edits, then propagate a removal", async () => {
  const config = { code: pairingCode(), folder: provider() };
  const a = note("I build desktop apps."),
    b = { ...note("I use Python."), writer: B };
  await exchange(config, A, [a], "create");
  assert.deepEqual(await exchange(config, B, [], "join"), [a]);
  assert.deepEqual(await exchange(config, B, [a, b]), merge([a, b]));
  const edit = { ...a, version: 2, text: "I build mobile apps." };
  const first = await exchange(config, A, [edit]);
  assert.deepEqual(first, merge([edit, b]));
  const second = await exchange(config, B, [a, b]);
  assert.deepEqual(second, first);
  const removed = { id: b.id, deleted: true, writer: A, version: 2 };
  await exchange(config, A, [edit, removed]);
  const result = await exchange(config, B, second);
  assert.deepEqual(result, merge([edit, removed]));
  assert.equal(config.folder.files.size, 2);
  for (const handle of config.folder.files.values()) {
    const content = await (await handle.getFile()).text();
    assert(!content.includes("mobile apps") && !content.includes(config.code));
  }
});

test("bad keys, empty joins and revoked access fail without overwriting files", async () => {
  const config = { code: pairingCode(), folder: provider() };
  await assert.rejects(exchange(config, B, [], "join"), /No sync files/);
  await exchange(config, A, [note("Local")], "create");
  const before = [...config.folder.files.values()][0];
  await assert.rejects(exchange({ ...config, code: pairingCode() }, B, [], "join"), /Cannot unlock/);
  await assert.rejects(exchange(config, B, [], "create"), /already/);
  config.folder.queryPermission = async () => "denied";
  await assert.rejects(exchange(config, A, []), /access/);
  assert.deepEqual([...config.folder.files.values()], [before]);
});

test("simultaneous edits converge independently of file order and deletes win ties", () => {
  const a = note("First");
  const b = { ...a, text: "Second", writer: B };
  assert.deepEqual(merge([a], [b]), merge([b], [a]));
  const removed = { id: a.id, writer: B, version: 1, deleted: true };
  assert.deepEqual(merge([a], [removed]), [removed]);
  assert.deepEqual(merge([removed], [a]), [removed]);
  assert.deepEqual(merge([removed], [{ ...a, version: 9 }]), [removed]);
  assert.throws(() => merge([{}]), /invalid/);
});

test("recall works across vocabulary without listing unrelated memories", () => {
  const food = extract("I'm vegetarian.")[0];
  assert.deepEqual(
    relevant("Where should I eat for dinner?", [
      { ...food, id: 1 },
      { ...note("I use Python."), id: 2 },
    ]),
    [1],
  );
});
