import { globalStyle } from "./recall.mjs";

// Older installs retain the exact capture scopes they approved.
export const modeNames = {
  manual: "Manual",
  smart: "Smart",
  automatic: "Automatic",
  review: "Ask first",
  auto: "Auto-save",
};

export const captures = (mode) => ["smart", "automatic", "auto", "review"].includes(mode);
export const tracksProjects = (mode) => mode === "smart" || mode === "automatic";

// Obvious credentials, private turns and opt-outs are already skipped by safeTurn.
// These signals instead hold an eligible suggestion in the local review panel.
const personal =
  /\b(?:my (?:name|family|child|partner|wife|husband|doctor|diagnosis|home|employer)|i (?:go by|(?:now )?live in|(?:just )?moved to|work (?:at|for))|birth(?:day|date)|born|divorce|pregnant|depression|anxiety|allerg\w*|debt|rent|mortgage|insurance|taxes|visa|immigration)\b|[$€£]\s*\d/i;
export const flagged = (text) => personal.test(text);
export const reviewHint =
  "This may contain personal details. Remove anything you don’t want saved or synced.";

export function canSave(mode, item, turn) {
  if (item.inferred || item.conflict || flagged(turn)) return false;
  if (mode === "auto" || mode === "automatic") return true;
  return mode === "smart" && globalStyle(item.text);
}

export function canSaveSummary(mode, text, turn, reply) {
  if (flagged(turn) || flagged(text)) return false;
  if (mode === "auto" || mode === "automatic") return true;
  if (mode !== "smart" || reply) return false;
  // Never promote a question or an assistant recommendation to a decision.
  return text
    .split("\n")
    .slice(1)
    .every((line) => /^(?:Project|Decision|Progress|Next) — /u.test(line) && !line.includes("?"));
}
