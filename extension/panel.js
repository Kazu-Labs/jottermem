import { modeNames, reviewHint } from "./modes.mjs";
import { sites } from "./memory.mjs";
import { headline, project, source } from "./insights.mjs";
import { selectedText } from "./handoff.mjs";
import { $, request, status } from "./ui.mjs";
import { button, destinations, el } from "./workspace.mjs";

const ref = ({ id, version, writer }) => ({ id, version, writer });
let serial = 0,
  active,
  dirty = false,
  busy = false,
  lastPreview;
const content = $("content");
const titled = (note) => project(note) || headline(note);
const actions = (...nodes) => {
  const row = el("div", null, "actions");
  row.append(...nodes);
  return row;
};
function action(label, run, css) {
  return button(
    label,
    async (event) => {
      if (busy) return;
      busy = true;
      const node = event.currentTarget;
      node.disabled = true;
      try {
        await run();
      } catch (error) {
        status(error.message);
        $("reload").hidden = false;
      } finally {
        busy = false;
        node.disabled = false;
      }
    },
    css,
  );
}
function review(data, call, previous) {
  const candidate = data.pending[0];
  const text = el("textarea");
  text.rows = 8;
  text.dataset.key = candidate.binding || candidate.id;
  text.value = candidate.text;
  if (previous?.dataset.key === text.dataset.key && previous.value !== candidate.text) {
    const edits = el("details");
    edits.append(el("summary", "Your previous edits"), el("div", previous.value, "quote"));
    content.append(edits);
    dirty = true;
  }
  text.setAttribute("aria-label", "Text to remember");
  text.oninput = () => {
    dirty = true;
  };
  const title = candidate.selection
    ? "Save this highlight?"
    : candidate.conflict
      ? "Update this memory?"
      : candidate.binding
        ? "Review summary"
        : "Remember this?";
  content.append(el("h1", title));
  if (candidate.sensitive) content.append(el("p", reviewHint));
  if (candidate.conflict)
    content.append(el("p", "Currently saved"), el("div", candidate.conflict.text, "quote"));
  content.append(
    text,
    el(
      "p",
      candidate.binding
        ? "Editing saves a fixed copy. Nothing is shared with another assistant."
        : "Review before saving to your library.",
    ),
  );
  const save = async (type, keepBoth = false) => {
    const id = await call("panelSave", {
      ignore: type === "ignore",
      name: candidate.name,
      text: text.value,
      pending: candidate.id,
      keepBoth,
    });
    await refresh(true, id);
    status(type === "save" ? "Memory saved." : "Suggestion dismissed.");
  };
  const saveLabel = candidate.binding
    ? candidate.target
      ? "Update summary"
      : "Save summary"
    : "Save memory";
  const row = actions(
    action(candidate.conflict ? "Replace" : saveLabel, () => save("save"), "primary"),
    action("Ignore", () => save("ignore")),
  );
  if (candidate.conflict) row.append(action("Keep both", () => save("save", true)));
  content.append(row);
}

function draft(data, call, note, site) {
  content.replaceChildren();
  if (lastPreview !== note.id) status("");
  lastPreview = note.id;
  const matching = data.match && data.notes[0].id === note.id;
  content.append(
    el(
      "h1",
      matching && project(note)
        ? "Continue " + project(note) + "?"
        : titled(note) === note.text
          ? "Your saved memory"
          : titled(note),
    ),
  );
  if (data.reasons[note.id] && data.match) content.append(el("p", data.reasons[note.id]));
  const lines = note.text.split("\n");
  const time = data.touched[note.id];
  const meta = [
    source(note) || note.name,
    time && new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
  ];
  for (const [key, label] of [
    ["Decision", "decision"],
    ["Progress", "update"],
    ["Open question", "open question"],
  ]) {
    const n = lines.filter((s) => s.startsWith(key + " — ")).length;
    if (n) meta.push(n + " " + label + (n === 1 ? "" : "s"));
  }
  content.append(el("p", meta.filter(Boolean).join(" · ")));
  if (time && Date.now() - time > 90 * 86400000)
    content.append(el("p", "Last changed over 90 days ago. Check that this is still current."));
  if (data.notes.length > 1) {
    const select = el("select");
    select.setAttribute("aria-label", "Choose a memory");
    data.notes.forEach((n) => select.add(new Option(titled(n).slice(0, 55), n.id)));
    select.value = note.id;
    select.onchange = () =>
      draft(
        data,
        call,
        data.notes.find((n) => n.id === select.value),
        site,
      );
    content.append(select);
  }
  const options = el("details");
  const list = el("div");
  list.id = "choices";
  const preview = el("div");
  preview.id = "preview";
  preview.setAttribute("aria-live", "polite");
  const row = actions();
  const boxes = [];
  if (lines.length > 1) {
    options.append(el("summary", "Choose details"), list);
    lines.forEach((line, i) => {
      if (!line.trim()) return;
      const label = el("label");
      const box = el("input");
      box.type = "checkbox";
      box.checked = true;
      box.onchange = () => {
        dirty = true;
        render();
      };
      label.append(box, el("span", line));
      list.append(label);
      boxes.push({ box, i });
    });
    content.append(options);
  }
  content.append(preview, row, el("p", "The site can see text added to its draft. You decide when to send."));
  function render() {
    const indices = boxes.length ? boxes.filter((x) => x.box.checked).map((x) => x.i) : undefined;
    row.replaceChildren();
    if (indices?.length === 0) {
      preview.textContent = "Choose a detail to continue.";
      return;
    }
    const text = selectedText(note, indices);
    preview.textContent = text;
    destinations(row, { ...note, lines: indices }, data.modes, site);
    const add = action(
      "Add context here",
      async () => {
        await call("insert", { ref: ref(note), lines: indices });
        add.hidden = true;
        status("Added to your draft. Review before sending.");
      },
      matching || !row.childElementCount ? "primary" : "",
    );
    if (matching) {
      row.firstChild?.classList.remove("primary");
      row.prepend(add);
    } else row.append(add);
    row.append(
      action("Copy", async () => {
        try {
          await navigator.clipboard.writeText(text);
          status("Draft copied.");
        } catch {
          getSelection().selectAllChildren(preview);
          status("Copy the selected text.");
        }
      }),
    );
    if (matching)
      row.append(
        action("Dismiss", async () => {
          await call("dismiss");
          await refresh(true);
        }),
      );
  }
  render();
}
function privacy(data, call) {
  const box = $("controls");
  box.replaceChildren();
  const change = async (type, fields, label) => {
    await call(type, fields);
    await refresh(true);
    status(label);
  };
  if (data.paused) {
    box.append(action("Resume all sites", () => change("pause", { paused: false }, "Capture resumed.")));
  } else if (data.modes[active.origin]) {
    box.append(
      action(data.muted ? "Resume this conversation" : "Pause this conversation", () =>
        change("mute", { value: !data.muted }, data.muted ? "Capture resumed." : "Paused for this chat."),
      ),
      action("Pause all sites for one hour", () =>
        change("pause", { paused: true, hour: true }, "Capture paused for one hour."),
      ),
    );
  }
  if (data.undo) {
    box.append(
      el("p", "Last saved · " + titled(data.undo).slice(0, 65)),
      action("Undo last save", () => change("undo", { ref: ref(data.undo) }, "Last save undone.")),
    );
  }
  if (data.linked.length || data.pending.length) {
    const details = el("details");
    details.append(
      el("summary", "Forget this conversation"),
      el(
        "p",
        "Remove these linked notes from your library and synced devices, clear pending suggestions and pause this chat. Backups, version history and the original chat remain.",
      ),
    );
    for (const n of data.linked) details.append(el("div", n.text, "quote"));
    details.append(
      action("Confirm and forget", () =>
        change("forget", { refs: data.linked.map(ref) }, "Forgot linked memories and paused this chat."),
      ),
    );
    box.append(details);
  }
}

async function refresh(force = false, preferred, previous) {
  const turn = ++serial;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (turn !== serial) return;
  const origin = tab?.url && new URL(tab.url).origin;
  const switched = active?.tabId !== tab?.id || active?.url !== tab?.url;
  if (!force && !switched && dirty) {
    const { paused, muted = {} } = await chrome.storage.local.get(["paused", "muted"]);
    const scopeKey = "scope-" + tab.id;
    const scope = (await chrome.storage.session.get(scopeKey))[scopeKey];
    if (turn !== serial) return;
    if (!paused && !muted[scope?.key]) {
      $("reload").hidden = false;
      return;
    }
  }
  if (switched) {
    lastPreview = undefined;
    content.replaceChildren();
    $("controls").replaceChildren();
    $("privacy").open = false;
    status("");
  }
  active = { tabId: tab?.id, url: tab?.url, origin };
  const context = active;
  const call = (type, fields = {}) => request({ type, ...context, ...fields });
  dirty = false;
  $("reload").hidden = true;
  const site = sites[origin];
  if (!site || tab.incognito) {
    $("site-name").textContent = "";
    content.replaceChildren(
      el("h1", "Open a chat"),
      el("p", "Use Jottermem beside ChatGPT, Claude or Gemini. Connect an assistant in Settings."),
    );
    return;
  }
  const data = await call("panel");
  if (turn !== serial) return;
  content.replaceChildren();
  $("site-name").textContent =
    site +
    " · " +
    (data.paused || data.muted
      ? "Capture paused"
      : modeNames[data.modes[origin]] || "Manual only");
  privacy(data, call);
  if (data.paused || data.muted) {
    status("");
    content.append(
      el("h1", "Capture paused"),
      el(
        "p",
        data.paused
          ? data.resumeAt
            ? "All sites until " + new Date(data.resumeAt).toLocaleTimeString()
            : "Paused on all sites."
          : "Paused for this conversation.",
      ),
    );
    $("privacy").open = true;
  } else if (data.pending.length && !preferred) review(data, call, switched ? null : previous);
  else if (data.notes.length) {
    draft(data, call, data.notes.find((n) => n.id === preferred) || data.notes[0], site);
    if (preferred && data.pending.length)
      content.append(button("Review next suggestion", () => refresh(true), "quiet"));
  } else
    content.append(
      el("h1", "Ready when you are"),
      el(
        "p",
        "Highlight part of a chat and right-click to remember it. Type a project name to find related context.",
      ),
    );
  if (data.warning) status(data.warning);
}
const load = () => refresh().catch((e) => status(e.message));
$("reload").onclick = () =>
  refresh(true, undefined, dirty ? content.querySelector("textarea") : null).catch((e) => status(e.message));
chrome.tabs.onActivated.addListener(load);
chrome.tabs.onUpdated.addListener((id, change) => {
  if (active?.tabId === id && change.url) load();
});
let timer;
chrome.storage.onChanged.addListener((changes) => {
  if (
    !changes["tab-" + active?.tabId] &&
    !changes.paused &&
    !changes.muted &&
    !changes.modes &&
    !changes.snapshots
  )
    return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!busy) load();
  }, 170);
});
load();
