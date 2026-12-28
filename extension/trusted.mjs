// Exact, versioned grants stay on this browser and are independent of auto-save.
import { privateText, canonical } from "./memory.mjs";
import { globalStyle, overrides, expired } from "./recall.mjs";
import { conflicts } from "./insights.mjs";

export const freshPaths = {
  "https://chatgpt.com": "/",
  "https://claude.ai": "/new",
  "https://gemini.google.com": "/app",
};

export function canTrust(note) {
  return (
    note &&
    !note.deleted &&
    note.text.length <= 120 &&
    !privateText.test(note.text) &&
    !/[\r\n]/.test(note.text) &&
    globalStyle(note.text)
  );
}
export function approved(origin, rules, notes, touched, typed) {
  if (
    !Object.hasOwn(freshPaths, origin) ||
    typed.trim().length < 8 ||
    typed.length > 1200 ||
    privateText.test(typed) ||
    overrides(typed) ||
    /[<>]|conversation summary ·|project recap ·/i.test(typed)
  )
    return [];
  return notes
    .filter((n) => {
      const grant = rules?.[origin]?.find(
        (g) => n.id === g.id && n.writer === g.writer && n.version === g.version,
      );
      return (
        grant &&
        canTrust(n) &&
        !expired(n, touched) &&
        !conflicts(n, notes).length &&
        !canonical(typed).includes(canonical(n.text))
      );
    })
    .slice(0, 3);
}
