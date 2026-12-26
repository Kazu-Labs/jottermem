// All indexes are derived on device. A group is a view, never a merged record.
export const fold = (value) =>
  value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
export const source = (note) =>
  note.text.match(/^Conversation summary · (ChatGPT|Claude|Gemini)\n/)?.[1] || "";
export const headline = (note) =>
  note.text
    .replace(/^Conversation summary · [^\n]+\n/, "")
    .replace(/^[^\n]+? — /, "")
    .split("\n")[0];

export function project(note) {
  if (!source(note)) return "";
  const line = note.text.match(/^Project — (.+)$/m)?.[1];
  if (!line) return "";
  const title = line
    .replace(
      /^(?:.*\b(?:called|named|codename)\s+|(?:project|goal|proyecto|projet)\s*[:—-]\s*|(?:my|our) (?:project|app) is |.*?\b(?:building|designing|developing|creating|planning|working on|build|desarrollando|construyendo|trabajando en|travaille sur)\s+)/i,
      "",
    )
    .replace(/[“”"‘’]/g, "")
    .split(/[,!?;]|\.(?:\s|$)|\s(?:using|with|for|in|and|con|avec)\s/i)[0]
    .trim();
  if (!title || title.length > 64 || /^(?:a|an|the|my|our|this|a new|an existing)\s/i.test(title)) return "";
  return title;
}

export function mentionedProject(text, notes) {
  const words = " " + fold(text).replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
  const matches = new Map();
  for (const n of notes) {
    if (n.deleted) continue;
    const title = project(n);
    const key = fold(title)
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
    if (key.length >= 3 && words.includes(" " + key + " ")) matches.set(key, title);
  }
  return matches.size === 1 ? [...matches.values()][0] : "";
}

export function groups(notes) {
  const result = new Map();
  for (const note of notes) {
    if (note.deleted || !source(note)) continue;
    const title = project(note);
    const key = title ? "project:" + fold(title) : note.id;
    if (!result.has(key)) result.set(key, { key, title: title || headline(note), notes: [] });
    result.get(key).notes.push(note);
  }
  return [...result.values()];
}

export function search(notes, query) {
  const terms = fold(query).split(" ").filter(Boolean);
  return notes.filter((n) => {
    if (n.deleted) return false;
    const corpus = fold([n.name, n.text, n.capturedBy].join(" "));
    return terms.every((t) => corpus.includes(t));
  });
}

// Only single-valued facts justify a replacement prompt. Two interests or
// two programming languages can easily coexist.
const facts = [
  ["Time zone", /^my (?:timezone|time zone) is (?:now )?(.+)/i],
  ["Location", /^i (?:(?:now )?live in|(?:just )?moved to) (.+)/i],
  ["Name", /^(?:my name is |i go by )(?:now )?(.+)/i],
  ["Preferred language", /^my preferred language is (?:now )?(.+)/i],
  [
    "Answer length",
    /^i (?:now )?prefer (short|brief|concise|long|detailed|in-depth) (?:answers|responses|replies)$/i,
  ],
];
function fact(text) {
  if (/[\n?]/.test(text)) return;
  for (const [label, rule] of facts) {
    const m = fold(text)
      .replace(/[.!]+$/, "")
      .match(rule);
    if (!m) continue;
    const value = label === "Answer length" ? (/short|brief|concise/.test(m[1]) ? "short" : "long") : m[1];
    return { label, value };
  }
}
export function conflicts(item, notes) {
  const key = fact(item.text);
  if (!key) return [];
  return notes.filter((n) => {
    if (n.deleted || item.id === n.id) return false;
    const other = fact(n.text);
    return other?.label === key.label && other.value !== key.value;
  });
}

// Compare a new sentence to representative examples using inverse document
// frequency. Keep its original words and abstain on short or ambiguous matches.
const samples = {
  Project: [
    "my project is a new travel app",
    "we are creating a tool for planning trips",
    "i am building a website",
    "estoy trabajando en un proyecto",
    "estoy construyendo una aplicación",
    "je travaille sur un projet",
  ],
  Decision: [
    "the team agreed on our final choice",
    "our final decision is to switch",
    "we settled on the new approach",
    "we have selected the framework",
    "decidimos usar la versión",
    "hemos elegido la plataforma",
    "nous avons choisi la version",
  ],
  Progress: [
    "the first prototype passed all tests",
    "the team has just completed the migration",
    "already shipped to production",
    "the rollout went live today",
    "the feature is ready for testing",
    "hemos terminado la primera versión",
    "ya terminamos el diseño",
    "nous avons terminé les tests",
  ],
  Next: [
    "on the roadmap for next week",
    "still on our todo list",
    "the remaining task is testing",
    "our next milestone is the launch",
    "el siguiente paso es probar",
    "la prochaine étape est de tester",
  ],
  "Open question": [
    "the remaining issue is unresolved",
    "we are still undecided about this",
    "queda por decidir si",
    "nous devons encore décider",
  ],
};
const filler = new Set(
  "the our are has have for and this that with just was had they their une les des una los las".split(" "),
);
const tokens = (text) =>
  new Set((fold(text).match(/[\p{L}\p{N}]{3,}/gu) || []).filter((t) => !filler.has(t)));
const examples = Object.entries(samples).flatMap(([key, lines]) =>
  lines.map((line) => ({ key, terms: tokens(line) })),
);
const count = new Map();
for (const { terms } of examples) for (const t of terms) count.set(t, (count.get(t) || 0) + 1);
const weight = (t) => Math.log((examples.length + 1) / (1 + (count.get(t) || 0)));
const mass = (set) => [...set].reduce((sum, t) => sum + weight(t), 0);
export function classify(text) {
  if (/[?]|\b(?:never|not|if|would|might|could|please|no|pas|don't|didn't|hasn't|haven't)\b/i.test(text))
    return;
  const terms = tokens(text);
  if (terms.size < 3) return;
  const scores = new Map();
  for (const { key, terms: example } of examples) {
    const overlap = [...terms].filter((t) => example.has(t));
    if (overlap.length < 2) continue;
    const score = mass(overlap) / Math.sqrt(mass(terms) * mass(example));
    scores.set(key, Math.max(score, scores.get(key) || 0));
  }
  const [best, second] = [...scores].sort((a, b) => b[1] - a[1]);
  if (best && best[1] >= 0.49 && best[1] - (second?.[1] || 0) > 0.1) return best[0];
}

// A language-independent fallback for paragraphs without a matching label.
// Prefer a central sentence with terms repeated in several other sentences.
// The caller always requires review for this lower-confidence suggestion.
export function centralSentence(text) {
  const parts = text
    .split(/(?<=[.!?。！？])\s*|[\n\r]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20 && s.length <= 200 && !/[?？]/.test(s));
  if (parts.length < 3) return "";
  const words = parts.map(tokens);
  const frequency = new Map();
  for (const group of words)
    for (const word of group) if (word.length >= 4) frequency.set(word, (frequency.get(word) || 0) + 1);
  const ranked = words
    .map((group, i) => {
      const repeat = [...group].filter((w) => frequency.get(w) > 1);
      return {
        part: parts[i],
        score:
          repeat.length < 2
            ? 0
            : repeat.reduce((sum, w) => sum + frequency.get(w) - 1, 0) / Math.sqrt(group.size),
      };
    })
    .sort((a, b) => b.score - a.score);
  return ranked[0].score >= 0.8 ? ranked[0].part : "";
}
