import { captures, modeNames } from "./modes.mjs";
import { category, expired } from "./recall.mjs";
import { recapOptions, composeRecap } from "./recap.mjs";
import { sites, experimental } from "./memory.mjs";
import { groups, headline, source, search, conflicts, project } from "./insights.mjs";
import { navigation, destinations, el, button } from "./workspace.mjs";
import { $, request, status } from "./ui.mjs";

let paused,
  resumeAt,
  notes = [],
  modes = {},
  touched = {},
  selected,
  selectedNote,
  summaries = {};
const feedback = (text) => ($("feedback").textContent = text);
function link(text, href) {
  const a = el("a", text);
  a.href = href;
  return a;
}
function age(note) {
  const time = touched[note.id];
  if (!time) return "";
  const minutes = Math.floor((Date.now() - time) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + " min ago";
  if (minutes < 1440) return Math.floor(minutes / 60) + " hr ago";
  return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
function meta(note) {
  return [source(note) || note.name, note.capturedBy, expired(note, touched) ? "Needs review" : age(note)]
    .filter(Boolean)
    .join(" · ");
}
function excerpt(note) {
  const lines = note.text.split("\n").slice(1);
  const line =
    lines.find((s) => s.startsWith("Next — ")) ||
    lines.find((s) => s.startsWith("Open question — ")) ||
    lines.find((s) => s.startsWith("Progress — ")) ||
    lines.find((s) => !s.startsWith("Project — "));
  return line?.replace(/^[^—]* — /, "") || headline(note);
}
function noteRow(note, action = () => edit(note), title, subtitle) {
  const row = button("", action, "note");
  const content = el("span");
  content.append(el("strong", title || project(note) || headline(note)), el("span", subtitle || meta(note)));
  if (source(note)) {
    const detail = excerpt(note);
    if (detail && detail !== content.firstChild.textContent) content.append(el("span", detail, "detail"));
  }
  row.append(content, el("span", "›"));
  return row;
}
function edit(note) {
  $("title").textContent = note ? "Edit memory" : "New memory";
  $("topic").value = note?.name || "";
  $("text").value = note?.text || "";
  $("fixed").hidden = !note || !source(note);
  $("delete").hidden = !note;
  $("delete").textContent = "Remove";
  feedback("");
  destinations($("share"), note, modes, "", feedback);
  function dirty() {
    $("expiry").hidden = category({ name: $("topic").value, text: $("text").value }) !== "Temporary";
    const changed = !note || note.text !== $("text").value || note.name !== $("topic").value;
    $("share").hidden = changed;
    $("commit").disabled = !changed;
    $("delete").textContent = "Remove";
    feedback(
      !changed && $("share").childElementCount
        ? "Continue shares this note in a new draft. You send it."
        : "",
    );
  }
  dirty();
  $("form").oninput = dirty;
  async function save(type) {
    try {
      const version = note ? { id: note.id, writer: note.writer, version: note.version } : {};
      await request({ type, ...version, text: $("text").value, name: $("topic").value });
      $("edit").close();
      await refresh();
      status(type === "save" ? "Memory saved." : "Memory removed.");
    } catch (e) {
      feedback(e.message);
    }
  }
  $("form").onsubmit = (event) => {
    event.preventDefault();
    save("save");
  };
  $("delete").onclick = () => {
    if ($("delete").textContent === "Confirm removal") return save("remove");
    $("delete").textContent = "Confirm removal";
    feedback("Remove this memory from your library and connected devices?");
  };
  $("edit").showModal();
}

function renderMemories() {
  const kind = $("kind").value;
  const filtered = search(notes, $("search").value)
    .filter((n) => !kind || (kind === "expired" ? expired(n, touched) : category(n) === kind))
    .filter((n) => !$("filter").value || (source(n) || n.capturedBy || "Notes") === $("filter").value);
  const issues = $("conflicts");
  issues.replaceChildren();
  const seen = new Set();
  for (const n of filtered) {
    if (seen.has(n.id)) continue;
    const others = conflicts(n, notes);
    if (!others.length) continue;
    const card = el("section", null, "card");
    card.append(
      el("strong", "Check these memories"),
      el("p", "These details may conflict. Open either to correct or remove it."),
    );
    for (const item of [n, ...others]) {
      seen.add(item.id);
      card.append(noteRow(item));
    }
    issues.append(card);
  }
  $("results").replaceChildren(
    el("h3", filtered.length + " " + (filtered.length === 1 ? "memory" : "memories")),
    ...filtered.map((n) => noteRow(n)),
  );
  if (!filtered.length)
    $("results").append(
      el(
        "p",
        notes.length
          ? "No matches. Try another search or clear your filters."
          : "Save a detail here or connect an assistant on Home.",
      ),
    );
}

function reviewRecap(group) {
  const dialog = $("recap");
  const details = $("details");
  const actions = $("recap-actions");
  const choices = recapOptions(group.notes);
  const report = (text) => ($("recap-status").textContent = text);
  function preview() {
    const recap = choices.filter((c) => c.checked).map((c) => c.ref);
    $("total").textContent = recap.length + " of " + choices.length + " selected";
    actions.replaceChildren();
    $("draft-preview").textContent = "";
    dialog.querySelector(".manual-copy")?.remove();
    try {
      $("draft-preview").textContent = composeRecap(recap, group.notes);
      destinations(actions, { recap }, modes, "", report);
      actions.append(
        button("Copy draft", () => copyText($("draft-preview").textContent, dialog, "Draft copied.", report)),
      );
      report("Review the draft before copying or continuing. You decide when to send.");
    } catch (e) {
      report(e.message);
    }
  }
  details.replaceChildren(
    ...choices.map((choice) => {
      const label = el("label");
      const input = el("input");
      input.type = "checkbox";
      input.checked = choice.checked;
      input.onchange = () => {
        choice.checked = input.checked;
        preview();
      };
      label.append(
        input,
        el("span", choice.line),
        el("span", choice.site + (choice.historical ? " · Previous decision" : ""), "meta"),
      );
      return label;
    }),
  );
  $("close-recap").onclick = () => dialog.close();
  preview();
  dialog.showModal();
  dialog.scrollTop = 0;
  details.scrollTop = 0;
}

async function connect(origins, mode = "review", summaries = false) {
  if (!(await chrome.permissions.request({ origins: origins.map((o) => o + "/*") })))
    throw Error("Site access was declined. You can still use manual notes.");
  await request({ type: "setup", origins, mode, summaries });
  await refresh();
}

async function copyText(text, container, message, report = status) {
  try {
    await navigator.clipboard.writeText(text);
    report(message);
  } catch {
    let field = container.querySelector(".manual-copy");
    if (!field) {
      field = el("textarea", null, "manual-copy");
      field.setAttribute("aria-label", "Text to copy");
      field.readOnly = true;
      container.append(field);
    }
    field.value = text;
    field.select();
    report("Use Copy on the selected text.");
  }
}

function handoffActions(card, note) {
  const from = source(note) || note.capturedBy;
  const connected = Object.keys(modes).length;
  const controls = el("div", null, "share");
  destinations(controls, note, modes, from, status, connected === 1);
  controls.append(
    button(
      "Copy draft",
      () => copyText(note.text, card, "Draft copied. Paste it into any chat."),
      connected ? "" : "primary",
    ),
  );
  card.append(controls);
  if (connected)
    card.append(el("p", "Only this memory goes into the new draft. You decide when to send.", "caption"));
  if (connected >= 2) return;

  const options = el("div", null, "connect-more");
  options.append(
    el("strong", connected ? "Continue in another assistant" : "Want to open a draft directly?"),
  );
  options.append(
    el(
      "p",
      "Allow access to drafts and new messages on one site. Review before saving. Connecting won’t share this memory.",
    ),
  );
  const buttons = el("div", null, "share");
  for (const [origin, name] of Object.entries(sites)) {
    if (experimental[origin]) continue;
    if (modes[origin]) continue;
    buttons.append(
      button("Connect " + name, async () => {
        for (const b of buttons.children) b.disabled = true;
        try {
          await connect([origin]);
          status(name + " connected. Choose a draft when you’re ready.");
        } catch (error) {
          status(error.message);
        } finally {
          for (const b of buttons.children) b.disabled = false;
        }
      }),
    );
  }
  options.append(buttons);
  card.append(options);
}

function starter() {
  const origin = Object.keys(modes).find((o) => summaries[o]) || Object.keys(modes).find(o => captures(modes[o]));
  $("home-title").textContent = "Save your first memory";
  const names = Object.keys(modes)
    .map((o) => sites[o])
    .join(" · ");
  $("lead").textContent = names
    ? "Connected to " + names
    : "Save a detail and copy it into any chat. No site access needed.";
  $("starter").hidden = false;
  $("capture-help").querySelector(".manual-copy")?.remove();
  $("manage").textContent = names ? "Manage assistants" : "Connect assistants";
  $("manage").href = names ? "settings.html" : "home.html";
  $("capture-help").hidden = !origin;
  if (!origin) return;
  const summary = summaries[origin];
  $("capture-help").querySelector("summary").textContent = "Try saving from " + sites[origin] + " instead";
  $("sample").textContent = summary
    ? "I’m building Wander. We chose Next.js. We finished the map. Should we add offline mode?"
    : "I prefer short answers.";
  $("capture-hint").textContent =
    "Send the example in " +
    sites[origin] +
    ". " +
    (modes[origin] === "review"
      ? "Open Jottermem in the chat and choose " + (summary ? "Save summary." : "Save memory.")
      : "Matching details save automatically.") +
    " Return here to try a new draft.";
  $("open-chat").textContent = "Open " + sites[origin];
  $("open-chat").onclick = () => chrome.tabs.create({ url: origin });
}

function savedMemory(note) {
  const card = el("article", null, "card");
  const row = el("div", null, "row");
  row.append(
    el("span", meta(note), "meta"),
    button("Edit", () => edit(note), "quiet"),
  );
  const preview = el("div", note.text, "saved-text");
  card.append(row, preview);
  handoffActions(card, note);
  $("feature").replaceChildren(card);
}

function feature(group, note = group.notes[0]) {
  const card = el("article", null, "card");
  const row = el("div", null, "row");
  row.append(
    el("span", group.notes.length > 1 ? group.notes.length + " conversations" : meta(note), "meta"),
    button("Edit", () => edit(note), "quiet"),
  );
  if (project(note) && recapOptions(group.notes).length) {
    const controls = el("div", null, "row");
    controls.append(
      button(
        group.notes.length > 1 ? "Build recap" : "Choose details",
        () => reviewRecap(group),
        "quiet recap-link",
      ),
      row.lastChild,
    );
    row.append(controls);
  }
  card.append(row, el("h2", group.title));
  if (group.notes.length > 1) {
    const select = el("select");
    select.setAttribute("aria-label", "Project conversation");
    for (const n of group.notes) {
      select.add(new Option(meta(n) + " · " + excerpt(n).slice(0, 65), n.id));
    }
    select.value = note.id;
    select.onchange = () => {
      selected = group.key;
      selectedNote = select.value;
      feature(
        group,
        group.notes.find((n) => n.id === selectedNote),
      );
    };
    card.append(select);
  }
  const body = el("dl");
  for (const line of note.text.split("\n").slice(1)) {
    const i = line.indexOf(" — ");
    const item = el("div");
    item.append(
      el("dt", i === -1 ? "Note" : line.slice(0, i)),
      el("dd", i === -1 ? line : line.slice(i + 3)),
    );
    body.append(item);
  }
  card.append(body);
  handoffActions(card, note);
  $("feature").replaceChildren(card);
}

function renderHome() {
  const first = !Object.keys(modes).length && !notes.length && location.hash !== "#manual";
  $("welcome").hidden = !first;
  $("resume").hidden = first;
  if (first) return;
  $("assistant-list").replaceChildren();
  for (const [origin, mode] of Object.entries(modes)) {
    const block = el("div");
    block.append(
      el("strong", sites[origin]),
      el(
        "span",
        paused
          ? "Paused"
          : modeNames[mode] + (summaries[origin] ? " · Summaries" : ""),
        "meta",
      ),
    );
    $("assistant-list").append(block);
  }
  if (!Object.keys(modes).length)
    $("assistant-list").append(el("p", "Manual notes only. No sites connected."));
  $("hour").hidden = !!paused || !Object.keys(modes).length;
  $("resume-time").hidden = !paused || !resumeAt;
  if (resumeAt) $("resume-time").textContent = "Resumes at " + new Date(resumeAt).toLocaleTimeString();
  $("overview").hidden = !notes.length;
  const all = groups(notes);
  const current = all.find((g) => g.key === selected) || all[0];
  const projects = $("projects"),
    recent = $("recent");
  projects.replaceChildren();
  recent.replaceChildren();
  $("feature").replaceChildren();
  $("starter").hidden = true;
  $("home-title").textContent = "Continue working";
  if (current) {
    $("lead").textContent = "Review your saved conversation before starting a new draft.";
    feature(
      current,
      current.notes.find((n) => n.id === selectedNote),
    );
    if (all.length > 1) projects.append(el("h3", "More conversations"));
    for (const g of all.filter((g) => g !== current)) {
      const names = [...new Set(g.notes.map(source))].join(" · ");
      projects.append(
        noteRow(
          g.notes[0],
          () => {
            selected = g.key;
            renderHome();
            window.scrollTo(0, 0);
          },
          g.title,
          names + " · " + g.notes.length + (g.notes.length === 1 ? " chat" : " chats"),
        ),
      );
    }
  } else if (notes.length) {
    $("home-title").textContent = notes.length === 1 ? "Your memory is saved" : "Use your latest memory";
    $("lead").textContent = "Review the text below, then take it into a new chat.";
    savedMemory(notes[0]);
  } else {
    starter();
    return;
  }
  const row = el("div", null, "row");
  row.append(el("h3", "Your memories"), link("View all", "#memories"));
  recent.append(
    row,
    ...notes
      .filter((n) => !source(n) && (current || n !== notes[0]))
      .slice(0, 5)
      .map((n) => noteRow(n)),
  );
  if (recent.childElementCount === 1) recent.append(button("+ New memory", () => edit(), "quiet"));
}
async function renderHistory() {
  const { shares = [] } = await chrome.storage.session.get("shares");
  $("erase-history").disabled = !shares.length;
  $("entries").replaceChildren();
  if (!shares.length) $("entries").append(el("p", "No drafts recorded this session."));
  for (const entry of shares) {
    const details = el("details", null, "card");
    details.append(
      el("summary", entry.site + " · " + new Date(entry.at).toLocaleString()),
      el("div", entry.text, "saved-text"),
    );
    $("entries").append(details);
  }
}
$("erase-history").onclick = async () => {
  try {
    await request({ type: "clearShares" });
    await renderHistory();
    status("Cleared local history. Existing drafts are unchanged.");
  } catch (e) {
    status(e.message);
  }
};
$("hour").onclick = async () => {
  try {
    await request({ type: "pause", paused: true, hour: true });
    status("Capture paused for one hour.");
  } catch (e) {
    status(e.message);
  }
};
function render() {
  const page = location.hash === "#history" ? "history" : location.hash === "#memories" ? "memories" : "home";
  document.title = "Jottermem · " + { home: "Home", memories: "Memories", history: "Draft history" }[page];
  for (const item of ["home", "history", "memories"]) $(item).hidden = page !== item;
  if (page === "history") renderHistory().catch((e) => status(e.message));
  else if (page === "memories") renderMemories();
  else renderHome();
}
async function refresh() {
  const data = await request({ type: "list" });
  notes = data.notes;
  await showLocation();
  touched = data.touched;
  ({
    modes = {},
    summaries = {},
    paused,
    resumeAt,
  } = await chrome.storage.local.get(["modes", "summaries", "paused", "resumeAt"]));
  render();
}
async function showLocation() {
  const { syncStatus, editor, editorStatus, backupError } = await chrome.storage.local.get([
    "syncStatus",
    "editor",
    "editorStatus",
    "backupError",
  ]);
  $("local-status").href = backupError ? "library.html#backups" : "settings.html";
  $("local-status").textContent = backupError
    ? "Check backup"
    : syncStatus?.error || editorStatus?.error
      ? "Check sync"
      : syncStatus?.at
        ? "Folder checked · " +
          new Date(syncStatus.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : editor
          ? "Editor connected"
          : "Saved locally";
}
function onboard() {
  for (const [origin, name] of Object.entries(sites)) {
    if (experimental[origin]) continue;
    const label = el("label");
    const box = el("input");
    box.type = "checkbox";
    box.value = origin;
    label.append(box, name);
    $("choices").append(label);
  }
  const chosen = () => Array.from($("choices").querySelectorAll(":checked"), (n) => n.value);
  $("choices").onchange = () => {
    const origins = chosen();
    $("enable").disabled = !origins.length;
    $("enable").textContent = origins.length === 1 ? "Connect " + sites[origins[0]] : "Connect assistants";
  };
  const selectedMode = () => $("onboard").elements.mode.value;
  const notice = $("mode-notice").textContent;
  function modeChanged() {
    const manual = selectedMode() === "manual";
    $("capture-options").hidden = manual;
    $("mode-notice").textContent = manual
      ? "Site access lets you open a draft when you choose. Jottermem won’t monitor chats."
      : $("ask-first").checked
        ? "Ask first replaces automatic saves. Review suggestions before saving. Project summaries require Summarize conversations."
        : notice;
  }
  $("memory-modes").onchange = () => {
    $("ask-first").checked = false;
    modeChanged();
  };
  $("ask-first").onchange = modeChanged;
  modeChanged();
  $("onboard").onsubmit = async (e) => {
    e.preventDefault();
    const origins = chosen();
    $("enable").disabled = true;
    try {
      const mode = selectedMode() === "manual" ? "manual" : $("ask-first").checked ? "review" : selectedMode();
      await connect(origins, mode, $("summarize").checked);
      status(mode === "manual" ? "Connected for manual sharing." : "Connected. Look for the Jottermem button in your chat.");
    } catch (error) {
      status(error.message);
    } finally {
      $("enable").disabled = !chosen().length;
    }
  };
}
$("starter-text").value = "I prefer short answers.";
$("copy-example").onclick = () =>
  copyText($("sample").textContent, $("capture-help"), "Example copied. Paste it into the chat.");
$("starter").onsubmit = async (event) => {
  event.preventDefault();
  const text = $("starter-text").value.trim();
  if (!text) return status("Write a detail to save first.");
  $("save-first").disabled = true;
  try {
    await request({ type: "save", name: "Notes", text });
    $("starter-text").value = "I prefer short answers.";
    await refresh();
    status("Memory saved.");
  } catch (error) {
    status(error.message);
  } finally {
    $("save-first").disabled = false;
  }
};
navigation();
onboard();
$("search").oninput = renderMemories;
$("filter").onchange = $("kind").onchange = renderMemories;
function findNote() {
  location.hash = "#memories";
  render();
  $("search").focus();
}
$("find-note").onclick = findNote;
window.addEventListener("keydown", (e) => {
  if (
    e.key === "/" &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !document.querySelector("dialog[open]") &&
    !e.target.closest("input, textarea, select")
  ) {
    e.preventDefault();
    findNote();
  }
});
$("end-trial").onclick = () => $("trial").close();
$("try").onclick = () => {
  const rows = ["Wander is a walking guide to Kyoto.", "The map works offline.", "Our test budget is $200."];
  const choices = rows.map((text, i) => {
    const input = el("input"),
      label = el("label", null, "check-row");
    input.type = "checkbox";
    input.checked = i !== 2;
    label.append(input, el("span", text));
    input.onchange = renderTrial;
    return label;
  });
  function renderTrial() {
    const text = rows.filter((_, i) => choices[i].firstChild.checked).join("\n");
    $("example-preview").textContent = text
      ? text + "\n\nWhat should we test next?"
      : "Choose a detail to continue.";
    $("example-next").disabled = !text;
    $("example-reply").textContent = "";
  }
  $("example-lines").replaceChildren(...choices);
  $("example-next").onclick = () => {
    const [project, offline, budget] = choices.map((l) => l.firstChild.checked);
    $("example-reply").textContent =
      (project ? "Try a Kyoto walking route" : "Try a typical task") +
      (offline ? " in airplane mode." : " with a first-time user.") +
      (budget ? " Set aside $200 for testing." : "");
  };
  renderTrial();
  $("trial").showModal();
};
$("new").onclick = () => edit();
$("close").onclick = () => $("edit").close();
window.addEventListener("hashchange", () => {
  status("");
  render();
});
let last = "";
chrome.storage.onChanged.addListener((changes) => {
  if (changes.shares && !$("history").hidden) renderHistory().catch((e) => status(e.message));
  if (changes.syncStatus || changes.editorStatus || changes.editor || changes.backupError) showLocation();
  if (changes.snapshots || changes.modes || changes.summaries || changes.paused || changes.resumeAt) {
    const next = JSON.stringify([
      changes.paused?.newValue,
      changes.resumeAt?.newValue,
      changes.snapshots?.newValue,
      changes.modes?.newValue,
      changes.summaries?.newValue,
    ]);
    if (last === next) return;
    last = next;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => refresh().catch((e) => status(e.message)), 150);
  }
});
let refreshTimer;
refresh().catch((e) => status(e.message));
