import { sites, canonical, answerLength, extract, privateText } from "./memory.mjs";
import { safeTurn, summarize } from "./summary.mjs";
import { category } from "./recall.mjs";
import { conflicts } from "./insights.mjs";

export const fingerprint = (text) =>
  answerLength(text) ? "style:" + answerLength(text) : "text:" + canonical(text);

// Follow the active ChatGPT branch. Do not ingest tool calls, system prompts,
// generated responses, or the contents of file attachments.
function turns(chat) {
  if (chat.mapping && typeof chat.mapping === "object") {
    const out = [],
      seen = new Set();
    let node = chat.current_node;
    while (node && !seen.has(node) && Object.hasOwn(chat.mapping, node)) {
      seen.add(node);
      const { message, parent } = chat.mapping[node] || {};
      if (message?.author?.role === "user" && !message.metadata?.is_visually_hidden_from_conversation) {
        const parts = message.content?.parts;
        if (Array.isArray(parts)) out.push(parts.filter((v) => typeof v === "string").join("\n"));
      }
      node = parent;
    }
    return { site: "ChatGPT", texts: out.reverse() };
  }
  if (Array.isArray(chat.chat_messages)) {
    return {
      site: "Claude",
      texts: chat.chat_messages
        .filter((m) => m?.sender === "human")
        .map(
          (m) =>
            m.text ||
            (Array.isArray(m.content)
              ? m.content
                  .filter((c) => c?.type === "text")
                  .map((c) => c.text)
                  .join("\n")
              : ""),
        ),
    };
  }
  if (
    typeof chat.title === "string" &&
    /gemini|bard/i.test([chat.header, ...(Array.isArray(chat.products) ? chat.products : [])].join(" ")) &&
    /^(?:Prompted|Asked) /i.test(chat.title)
  ) {
    return { site: "Gemini", texts: [chat.title.replace(/^(?:Prompted|Asked) /i, "")] };
  }
  if (Array.isArray(chat.messages)) {
    return {
      site: "Gemini",
      texts: chat.messages
        .filter((m) => m?.role === "user")
        .map((m) => m.text || (Array.isArray(m.parts) ? m.parts.map((c) => c?.text).join("\n") : "")),
    };
  }
}

export function reviewFiles(files, notes = []) {
  const known = new Set(notes.filter((n) => !n.deleted).map((n) => fingerprint(n.text)));
  const result = { items: [], duplicates: 0, skipped: 0, unrecognized: [], limited: false };
  function add(name, text, from, site) {
    if (!text?.trim()) return;
    text = text.trim();
    if (text.length > 5000 || privateText.test(text) || privateText.test(name)) {
      result.skipped++;
      return;
    }
    const key = fingerprint(text);
    if (known.has(key)) {
      result.duplicates++;
      return;
    }
    if (result.items.length >= 500) {
      result.limited = true;
      return;
    }
    known.add(key);
    const item = { id: "candidate-" + result.items.length, name: name.slice(0, 60), text, from, site };
    const earlier = conflicts(item, result.items);
    for (const other of earlier) other.conflict = true;
    result.items.push({
      ...item,
      kind: category(item),
      conflict: !!earlier.length || !!conflicts(item, notes).length,
    });
  }
  for (const { name, text } of files) {
    if (!/\.json$/i.test(name)) {
      let topic = name.replace(/\.[^.]*$/, "").slice(0, 60) || "Notes",
        code = false;
      let frontMatter = /^---\s*\r?\n/.test(text);
      for (const [i, line] of text.split(/\r?\n/).entries()) {
        if (frontMatter) {
          if (i && line.trim() === "---") frontMatter = false;
          continue;
        }
        if (/^\s*(?:~~~|\x60\x60\x60)/.test(line)) {
          code = !code;
          continue;
        }
        if (code || !line.trim() || /^---\s*$/.test(line)) continue;
        if (/^#+\s/.test(line)) {
          topic = line.replace(/^#+\s+/, "").trim() || "Notes";
          continue;
        }
        const value = line.replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s*)?/, "").trim();
        const items = extract(value);
        add(
          items.length === 1 && canonical(value) === canonical(items[0].text) ? items[0].name : topic,
          value,
          name,
        );
      }
      continue;
    }
    let data;
    try {
      data = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch {
      result.unrecognized.push(name);
      continue;
    }
    let recognized = false;
    const list = Array.isArray(data) ? data : data?.conversations || [data];
    for (const chat of Array.isArray(list) ? list : []) {
      const record = chat && turns(chat);
      if (!record) continue;
      recognized = true;
      let summary = "";
      for (const turn of record.texts) {
        if (!safeTurn(turn) || !turn.trim()) {
          result.skipped++;
          continue;
        }
        summary = summarize(summary, record.site, turn) || summary;
        for (const item of extract(turn)) {
          if (!summary.includes(" — " + item.text)) add(item.name, item.text, record.site, record.site);
        }
      }
      if (summary) add("Chat summaries", summary, record.site);
    }
    if (!recognized) result.unrecognized.push(name);
  }
  return result;
}

// A single atomic library update. An import never overwrites an existing ID,
// reactivates a deleted record, or transfers browser sharing permissions.
export function appendRecords(data, items) {
  if (!Array.isArray(items) || !items.length || items.length > 500)
    throw Error("Select between 1 and 500 memories.");
  const known = new Set(data.snapshots.filter((n) => !n.deleted).map((n) => fingerprint(n.text)));
  const added = [],
    touched = { ...data.touched },
    capturedBy = { ...data.capturedBy };
  for (const { name, text, site } of items) {
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 150 ||
      typeof text !== "string" ||
      !text.trim() ||
      text.length > 10000 ||
      text.includes("\0") ||
      name.includes("\0")
    )
      throw Error("Check the selected topics and text.");
    const key = fingerprint(text);
    if (known.has(key)) continue;
    known.add(key);
    const id = crypto.randomUUID();
    added.push({ id, writer: data.writer, version: 1, name: name.trim(), text: text.trim() });
    if (Object.values(sites).includes(site)) capturedBy[id] = site;
    touched[id] = Date.now();
  }
  if (!added.length) throw Error("These memories are already saved.");
  const changes = { snapshots: [...added, ...data.snapshots], touched, capturedBy, current: added[0].id };
  if (new TextEncoder().encode(JSON.stringify(changes)).length > 8 * 1024 * 1024)
    throw Error("The library would exceed 8 MB. Choose fewer memories.");
  return { changes, count: added.length };
}
