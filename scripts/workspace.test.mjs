import { test } from "node:test";
import assert from "node:assert/strict";
import {
  project,
  mentionedProject,
  groups,
  search,
  conflicts,
  centralSentence,
  classify,
} from "../extension/insights.mjs";
import { summarize } from "../extension/summary.mjs";
import { handoff } from "../extension/handoff.mjs";

const note = (id, site, text) => ({ id, name: "Chat summaries", text: summarize("", site, text) });
const chat = note("1", "ChatGPT", "I'm building a travel app called Wander. We chose Next.js.");
const claude = note("2", "Claude", "I'm working on Wander using Supabase. We finished the map.");
const other = note("3", "Gemini", "I'm designing Café Noir. We finished the menu.");
test("named projects group across sites without combining or mutating their text", () => {
  const all = [chat, claude, other];
  assert.equal(project(chat), "Wander");
  assert.equal(project(claude), "Wander");
  assert.equal(mentionedProject("Resume Wander!", all), "Wander");
  assert.equal(mentionedProject("Wanderer", all), "");
  assert.equal(mentionedProject("Compare Wander with Cafe Noir", all), "");
  assert.deepEqual(
    groups(all).map((g) => g.notes.map((n) => n.id)),
    [["1", "2"], ["3"]],
  );
  assert.ok(!chat.text.includes("Supabase"));
  const untitled = note("4", "Claude", "I'm building a travel app.");
  assert.equal(project(untitled), "");
  assert.equal(groups([untitled, { ...untitled, id: "5" }]).length, 2);
  assert.deepEqual(search([...all, { ...other, deleted: true }], "MENU cafe gemini"), [other]);
  assert.deepEqual(search(all, "wander map"), [claude]);
});
test("correction prompts only target conflicting single-valued facts", () => {
  const items = ["My timezone is UTC.", "I live in London.", "I prefer short answers.", "I like tea."].map(
    (text, id) => ({ id, text }),
  );
  const matches = (text) => conflicts({ text }, items).map((n) => n.id);
  assert.deepEqual(matches("My time zone is now Pacific."), [0]);
  assert.deepEqual(matches("My time zone is now UTC."), []);
  assert.deepEqual(matches("I just moved to Paris."), [1]);
  assert.deepEqual(matches("I now prefer detailed answers."), [2]);
  assert.deepEqual(matches("I prefer brief answers."), []);
  assert.deepEqual(matches("I like coffee."), []);
  assert.deepEqual(matches("I live in London.\nI work in Paris."), []);
});
test("local scoring accepts new wording and abstains when ambiguous", () => {
  for (const text of [
    "The billing prototype passed all tests today.",
    "The pilot rollout went live yesterday.",
    "Hemos terminado la primera integración.",
    "Nous avons terminé les tests de paiement.",
  ]) {
    assert.equal(classify(text), "Progress");
    assert.ok(summarize("", "Claude", text).includes("Progress — " + text));
  }
  assert.equal(classify("The team has just signed up."), undefined);
  assert.equal(classify("What if the pilot rollout went live?"), undefined);
  assert.equal(centralSentence("Thanks. That was great!"), "");
  const paragraph =
    "Riverside needs a larger venue. The Riverside venue seats two hundred people. We checked the venue this morning.";
  assert.ok(paragraph.includes(centralSentence(paragraph)) && centralSentence(paragraph).length > 20);
});
test("handoff checks the destination, permission and note version before sharing", async () => {
  const note = { id: "one", version: 1, writer: "device", text: "Approved text" };
  let current, allow, opened, executions, stored;
  const data = {
    modes: {
      "https://claude.ai": "auto",
      "https://chatgpt.com": "review",
      "https://gemini.google.com": "auto",
    },
  };
  globalThis.chrome = {
    storage: { local: { get: async () => ({ ...data, snapshots: [stored] }) } },
    permissions: { contains: async () => allow },
    tabs: {
      create: async ({ url }) => {
        opened = url;
        return { id: 6 };
      },
      get: async () => ({ url: opened, status: "complete", active: true, ...current() }),
    },
    scripting: {
      executeScript: async (payload) => {
        executions.push(payload);
        return [{ result: true }];
      },
    },
  };
  try {
    for (const [destination, path] of [
      ["https://claude.ai", "/new"],
      ["https://chatgpt.com", "/"],
      ["https://gemini.google.com", "/app"],
    ]) {
      stored = note;
      allow = true;
      current = () => ({});
      executions = [];
      const run = () => handoff({ ...note, destination, text: "untrusted request value" });
      assert.ok(await run());
      assert.equal(opened, destination + path);
      assert.deepEqual(executions[0].args, [destination, note.text, opened]);
      assert.deepEqual(executions[0].target, { tabId: 6 });
      executions = [];
      for (const unsafe of [
        { url: destination + "/chat/another" },
        { url: "https://example.org/" },
        { incognito: true },
        { active: false },
      ]) {
        current = () => unsafe;
        await assert.rejects(run, /untouched/);
      }
      current = () => {
        stored = { ...note, version: 2 };
        return {};
      };
      await assert.rejects(run, /changed/);
      stored = note;
      current = () => {
        allow = false;
        return {};
      };
      await assert.rejects(run, /Connect/);
      assert.equal(executions.length, 0);
    }
    await assert.rejects(handoff({ destination: "https://example.org" }), /supported/);
  } finally {
    delete globalThis.chrome;
  }
});
