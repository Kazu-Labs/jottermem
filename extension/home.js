import { recapOptions, composeRecap } from "./recap.mjs";
import { sites } from "./memory.mjs";
import { groups, headline, source, search, conflicts, project } from "./insights.mjs";
import { navigation, destinations, el, button } from "./workspace.mjs";
import { $, request, status } from "./ui.mjs";

let notes = [],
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
  return [source(note) || note.name, note.capturedBy, age(note)].filter(Boolean).join(" · ");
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
  const filtered = search(notes, $("search").value).filter(
    (n) => !$("filter").value || (source(n) || n.capturedBy || "Notes") === $("filter").value,
  );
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
          ? "No matches. Try a project name or change the source."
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
    try {
      $("draft-preview").textContent = composeRecap(recap, group.notes);
      destinations(actions, { recap }, modes, "", report);
      report("Only this draft goes to the selected assistant. You send it.");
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
      label.append(input, el("span", choice.line), el("span", choice.site, "meta"));
      return label;
    }),
  );
  $("close-recap").onclick = () => dialog.close();
  preview();
  dialog.showModal();
  dialog.scrollTop = 0;
  details.scrollTop = 0;
}

function feature(group, note = group.notes[0]) {
  const card = el("article", null, "card");
  const row = el("div", null, "row");
  row.append(
    el("span", group.notes.length > 1 ? group.notes.length + " conversations" : meta(note), "meta"),
    button("Edit", () => edit(note), "quiet"),
  );
  if (group.notes.length > 1 && Object.keys(modes).length && recapOptions(group.notes).length) {
    const controls = el("div", null, "row");
    controls.append(
      button("Build recap", () => reviewRecap(group), "quiet recap-link"),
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
  const controls = el("div", null, "share");
  destinations(controls, note, modes, source(note));
  if (!controls.childElementCount && Object.keys(modes).length) destinations(controls, note, modes);
  if (controls.childElementCount) {
    card.append(
      controls,
      el("p", "Shares only this summary in a new draft. You decide when to send.", "caption"),
    );
  } else card.append(link("Connect a destination", "settings.html"));
  $("feature").replaceChildren(card);
}

function renderHome() {
  const first = !Object.keys(modes).length && !notes.length;
  $("welcome").hidden = !first;
  $("resume").hidden = first;
  if (first) return;
  const all = groups(notes);
  const current = all.find((g) => g.key === selected) || all[0];
  const projects = $("projects"),
    recent = $("recent");
  projects.replaceChildren();
  recent.replaceChildren();
  $("feature").replaceChildren();
  if (current) {
    $("lead").textContent = "Choose a conversation to continue in another assistant.";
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
  } else {
    const origin = Object.keys(modes).find((o) => summaries[o]) || Object.keys(modes)[0];
    $("lead").textContent = origin
      ? "Connected to " +
        Object.keys(modes)
          .map((o) => sites[o])
          .join(" · ")
      : "Start with a note or connect your chat sites.";
    const start = el("div", null, "card");
    if (origin) {
      const summary = summaries[origin];
      const example = summary
        ? "I’m building Wander. We chose Next.js. We finished the map. Should we add offline mode?"
        : "I prefer short answers.";
      start.append(
        el("h2", summary ? "Try your first handoff" : "Save your first preference"),
        el("p", "Send a message like this in " + sites[origin] + "."),
        el("blockquote", example),
        el(
          "p",
          (modes[origin] === "review"
            ? "Open the pinned extension to save the suggestion. "
            : "Matching details save automatically. ") +
            (summary
              ? "Return to Home to continue in a new draft."
              : "Find your note in Memories. Turn on Summaries in Settings for project handoffs."),
        ),
        button("Open " + sites[origin], () => chrome.tabs.create({ url: origin }), "primary"),
      );
    } else {
      start.append(
        el("h2", "Take your notes into a chat"),
        el("p", "Choose which assistants can suggest memories and receive drafts."),
      );
    }
    start.append(link("Manage assistants", "settings.html"));
    $("feature").append(start);
  }
  const row = el("div", null, "row");
  row.append(el("h3", "Recent memories"), link("View all", "#memories"));
  recent.append(
    row,
    ...notes
      .filter((n) => !source(n))
      .slice(0, 5)
      .map((n) => noteRow(n)),
  );
  if (recent.childElementCount === 1) recent.append(button("+ New memory", () => edit(), "quiet"));
}
function render() {
  const memories = location.hash === "#memories";
  document.title = "Jottermem · " + (memories ? "Memories" : "Home");
  $("home").hidden = memories;
  $("memories").hidden = !memories;
  if (memories) renderMemories();
  else renderHome();
}
async function refresh() {
  const data = await request({ type: "list" });
  notes = data.notes;
  touched = data.touched;
  ({ modes = {}, summaries = {} } = await chrome.storage.local.get(["modes", "summaries"]));
  render();
}
function onboard() {
  for (const [origin, name] of Object.entries(sites)) {
    const label = el("label");
    const box = el("input");
    box.type = "checkbox";
    box.value = origin;
    label.append(box, name);
    $("choices").append(label);
  }
  const chosen = () => Array.from($("choices").querySelectorAll(":checked"), (n) => n.value);
  $("choices").onchange = () => ($("enable").disabled = !chosen().length);
  $("onboard").onsubmit = async (e) => {
    e.preventDefault();
    const origins = chosen();
    $("enable").disabled = true;
    try {
      if (!(await chrome.permissions.request({ origins: origins.map((o) => o + "/*") })))
        throw Error("Site access was declined. Choose sites again or use manual notes.");
      await request({ type: "setup", origins, auto: $("auto").checked, summaries: $("summarize").checked });
      await refresh();
      status("Connected. Pin Jottermem in your browser toolbar.");
    } catch (error) {
      status(error.message);
    } finally {
      $("enable").disabled = false;
    }
  };
}
navigation();
onboard();
$("search").oninput = renderMemories;
$("filter").onchange = renderMemories;
$("new").onclick = () => edit();
$("close").onclick = () => $("edit").close();
window.addEventListener("hashchange", () => {
  status("");
  render();
});
let last = "";
chrome.storage.onChanged.addListener((changes) => {
  if (changes.snapshots || changes.modes || changes.summaries) {
    const next = JSON.stringify([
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
