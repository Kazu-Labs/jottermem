import { fold, project, source } from "./insights.mjs";
import { canonical } from "./memory.mjs";

export const recapPrefix = "Project recap · ";
export const recapLimit = 1200;
const defaults = new Map([
  ["Project", 1],
  ["Decision", 3],
  ["Progress", 2],
  ["Next", 1],
]);

// An explicit switch is evidence about an exact, older choice. Retain
// the original text and its source so the user can still include history.
function decision(line) {
  const text = canonical(line).replaceAll("’", "'");
  const change = text.match(/^decision — (?:we|i) (?:switched|migrated|moved) from (.{1,80}?) to (.+)$/);
  if (change && change[1] !== change[2]) return { from: change[1], to: change[2] };
  const picked = text.match(
    /^decision — (?:(?:we|i) (?:chose|picked|selected|decided on|settled on|went with|switched to)|let's (?:go with|use|choose)) (.+)$/,
  );
  return { to: picked?.[1] };
}

// The caller supplies newest conversations first. Prefer their latest updates,
// then restore a readable order for the selection and the outgoing draft.
export function recapOptions(notes) {
  const seen = new Set(),
    options = [];
  const replaced = new Set(),
    current = new Set();
  for (const note of notes) {
    for (const line of note.text.split("\n").reverse()) {
      const { from, to } = decision(line);
      if (!from) continue;
      if (!current.has(from)) replaced.add(from);
      if (!replaced.has(to)) current.add(to);
    }
  }
  const remaining = new Map(defaults);
  let length = recapPrefix.length + project(notes[0]).length;
  for (const note of notes) {
    const { id, writer, version } = note;
    const lines = note.text.split("\n");
    for (let index = lines.length - 1; index > 0; index--) {
      const line = lines[index].trim();
      const label = line.split(" — ")[0];
      if (!line || seen.has(canonical(line))) continue;
      seen.add(canonical(line));
      if (label === "Project" && line === "Project — " + project(note)) continue;
      const historical = label === "Decision" && replaced.has(decision(line).to);
      const checked = !historical && remaining.get(label) > 0 && length + line.length + 1 <= recapLimit;
      if (checked) {
        remaining.set(label, remaining.get(label) - 1);
        length += line.length + 1;
      }
      options.push({
        ref: { id, writer, version, index },
        site: source(note),
        line,
        label,
        checked,
        historical,
      });
    }
  }
  const order = [...defaults.keys(), "Open question"];
  const rank = (label) => (order.includes(label) ? order.indexOf(label) : order.length);
  return options.sort((a, b) => rank(a.label) - rank(b.label));
}

// Use exactly the same rendering for preview and delivery. Re-read every
// selected line by version so an update while the tab loads cancels sharing.
export function composeRecap(refs, notes) {
  if (!Array.isArray(refs) || !refs.length) throw Error("Choose at least one detail.");
  const byId = new Map(notes.map((n) => [n.id, n]));
  let title;
  const lines = refs.map(({ id, writer, version, index }) => {
    const n = byId.get(id);
    if (!n || n.deleted || n.writer !== writer || n.version !== version)
      throw Error("A conversation changed. Reopen the recap to review it.");
    const name = project(n);
    if (!name || (title && fold(name) !== fold(title))) throw Error("Choose conversations from one project.");
    title ||= name;
    const line = n.text.split("\n")[index]?.trim();
    if (!Number.isInteger(index) || index < 1 || !line) throw Error("Choose a saved detail.");
    return line;
  });
  const text = [recapPrefix + title, ...lines].join("\n");
  if (text.length > recapLimit)
    throw Error("Deselect a few details to keep the recap within 1,200 characters.");
  return text;
}
