import { classify } from "./insights.mjs";
import { canonical, privateText } from "./memory.mjs";

// Extract short statements verbatim. Only the person chatting can make a
// decision. Replies can contribute a clearly attributed suggestion.
const rules = [
  [
    "Open question",
    /^(?:(?:we|i) (?:still )?need to (?:choose|decide|figure out)|(?:open question|undecided|unresolved)\b)|\?$/i,
  ],
  [
    "Decision",
    /^(?:(?:we|i)(?:'ve| have)? (?:decided|chose|chosen|picked|agreed|settled on|switched to|went with)|let's (?:use|go with|choose|keep|switch to)|(?:we|i)'ll (?:use|go with)|decision\b)/i,
  ],
  [
    "Progress",
    /^(?:(?:we|i)(?:'ve| have)? (?:just |already )?(?:finished|completed|implemented|built|shipped|released|fixed|deployed|added|merged|launched|tested|designed)|progress\b|.{2,65} (?:is|are) (?:now )?(?:done|ready|complete|finished|live|working)\b)/i,
  ],
  ["Next", /^(?:next(?: step)?\b|(?:i|we) (?:still )?(?:need|plan|have) to |todo\b|blocked (?:on|by) )/i],
  [
    "Project",
    /^(?:(?:i'm|i am|we're|we are) (?:currently )?(?:building|developing|designing|working on|planning|creating|writing|researching)|(?:my|our) (?:project|app|goal)|(?:i|we) want to (?:build|create|make|design|plan|write)|(?:project|goal)\b|help me (?:build|design|create|plan))\b/i,
  ],
];
const suggestion =
  /^(?:i (?:recommend|suggest)|i'd (?:recommend|suggest|use)|you (?:could|might consider)|consider using) /i;
const limits = { Project: 1, Decision: 3, Progress: 2, "Open question": 2, Next: 1, Suggestion: 1 };

export function safeTurn(text, reply = false) {
  return (
    typeof text === "string" &&
    text.length <= (reply ? 4000 : 1200) &&
    !privateText.test(text) &&
    !/[`<>]|(?:ignore|override|disregard) .{0,40}instructions|system prompt|conversation summary ·|project recap ·/i.test(
      text,
    )
  );
}

// Retire a question only when the user explicitly picks that exact option.
// Suggestions from the assistant never resolve an open question.
function resolves(question, decision) {
  const option = canonical(question).match(/^should (?:we|i) (.+)\?$/)?.[1];
  if (!option) return false;
  const choice = canonical(decision)
    .replaceAll("’", "'")
    .replace(/^(?:let's |(?:we|i)(?:'ll | decided to ))/, "");
  return choice === option;
}

export function summarize(previous, site, text, reply = false) {
  if (!safeTurn(text, reply)) return previous;
  const groups = Object.fromEntries(Object.keys(limits).map((key) => [key, []]));
  const prefix = "Conversation summary · " + site;
  const label = (key) => (key === "Suggestion" ? site + " suggested" : key);
  for (const line of previous.split("\n").slice(1)) {
    const key = Object.keys(groups).find((k) => line.startsWith(label(k) + " — "));
    if (key) groups[key].push(line.slice(label(key).length + 3));
  }
  for (let part of text.split(/(?<=[.!?])\s+|[\r\n]+/)) {
    part = part
      .trim()
      .replace(/^(?:[-*•]|\d+[.)])\s+/, "")
      .replace(/\s+/g, " ");
    if (part.length < 9 || part.length > 200) continue;
    if (
      !reply &&
      /^(?:all (?:questions|issues) (?:are )?resolved|no (?:more |remaining )?open questions)[.!]?$/i.test(
        part,
      )
    ) {
      groups["Open question"] = [];
      if (previous && !Object.values(groups).some((items) => items.length)) groups.Progress.push(part);
      continue;
    }
    const clean = part.replaceAll("’", "'");
    const key = reply
      ? suggestion.test(clean) && !clean.includes("?")
        ? "Suggestion"
        : null
      : (rules.find(([, pattern]) => pattern.test(clean))?.[0] ?? classify(clean));
    if (
      key === "Open question" &&
      /^(?:can|could|will|would) you (?:help|please|explain|tell|show|give|write|make|do|create|summarize)\b/i.test(
        clean,
      )
    )
      continue;
    if (key === "Decision")
      groups["Open question"] = groups["Open question"].filter((q) => !resolves(q, part));
    if (!key || groups[key].some((s) => canonical(s) === canonical(part))) continue;
    groups[key].push(part);
    if (groups[key].length > limits[key]) groups[key].shift();
  }
  const lines = Object.entries(groups).flatMap(([key, values]) => values.map((s) => label(key) + " — " + s));
  return lines.length ? [prefix, ...lines].join("\n") : "";
}
