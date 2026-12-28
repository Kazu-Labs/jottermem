// Suggest explanations as well as IDs. Draft text stays in memory.
import { answerLength, canonical, relevant, equivalent } from "./memory.mjs";
import { conflicts, fold, mentionedProject, project, source } from "./insights.mjs";

// Concept matching is local. It never authorizes insertion.
const concepts = [
  "vegetarian|vegan|plant based|meatless|no meat|sin carne|sans viande",
  "commute|transit|railway|metro|train|subway|public transport|bus|tren|métro",
  "lodging|hotel|stay|accommodation|hostel|alojamiento|hôtel",
  "bug|debug|exception|error|stack trace|crash|traceback|broken|falla|erreur",
  "database|postgresql|postgres|mysql|sqlite|sql|storage|db|base de datos",
  "frontend|website|layout|typography|interface|css|web design|diseño",
  "fitness|training|workout|marathon|running|5k|exercise|correr",
  "vacation|holiday|itinerary|trip|travel|viaje|voyage|vacances",
  "recipe|lunch|meal|cook|dinner|breakfast|restaurant|comida|cena|repas",
  "budget|expenses|afford|cost|price|pricing|spending|presupuesto|prix",
  "deploy|ship|launch|release|rollout|publicar|lancer",
  "writing|rewrite|copywriting|edit|tone|draft|wording|escribir|rédiger",
].map((group) => new RegExp("\\b(?:" + fold(group) + ")s?\\b", "u"));

export function category(note) {
  if (
    note.name === "Temporary" ||
    (!source(note) && /\b(?:this week|today only|tomorrow|next week|until friday)\b/i.test(note.text))
  )
    return "Temporary";
  if (source(note) || note.name === "Projects") return "Projects";
  if (note.name === "Decisions" || /^(?:we|i) (?:chose|decided|switched|picked)\b/i.test(note.text))
    return "Decisions";
  if (
    answerLength(note.text) ||
    note.name === "Preferences" ||
    /^(?:I (?:prefer|like|love|avoid)|my preferred|prefiero|je préfère)/i.test(note.text)
  )
    return "Preferences";
  return "Personal";
}
export function expired(note, touched, now = Date.now()) {
  return category(note) === "Temporary" && (!touched[note.id] || now - touched[note.id] >= 7 * 86400000);
}
export function globalStyle(text) {
  return (
    !!answerLength(text) ||
    /^(?:i (?:always )?prefer (?:bullet points|plain english|step[ -]by[ -]step (?:answers|instructions)|simple language)|my preferred language is [\p{L} -]{2,25}|please (?:use bullet points|keep it simple))[.!]?$/iu.test(
      text.trim(),
    )
  );
}
export const overrides = (text) =>
  /\b(?:in detail|detailed|brief|concise|short|long|exhaustive|thorough|one sentence|instead|this time|reply in|respond in|answer in|write in|no bullet|without|only|bullet points|one paragraph|en detalle|respuestas? (?:breves?|largas?)|en français|en español|ausführlich|réponses? (?:courtes?|longues?))\b/i.test(
    text,
  );

export function rank(draft, ordered, touched = {}, now = Date.now()) {
  if (!draft.trim()) return [];
  const typed = canonical(draft);
  const live = ordered.filter((n) => !n.deleted && !expired(n, touched, now));
  const available = live.filter((n) => !typed.includes(canonical(n.text)));
  const name = mentionedProject(draft, available);
  const resume =
    /\b(?:pick up where (?:we|i) left off|continue (?:where we left off|our last project)|resume (?:our|my|the) (?:work|project)|retomemos|reprenons)\b/i.test(
      draft,
    );
  const last =
    resume &&
    !name &&
    available.filter((n) => project(n) && touched[n.id]).sort((a, b) => touched[b.id] - touched[a.id])[0];
  const title = name || (last && project(last));
  const words = relevant(draft, available);
  const normalized = fold(draft);
  const tags = concepts.filter((c) => c.test(normalized));
  const result = [];
  for (const n of available) {
    const add = (score, reason) => result.push({ id: n.id, reason, score, text: n.text });
    if (title) {
      if (fold(project(n)) === fold(title))
        add(name ? 100 : 75, name ? "Project named in your draft" : "Your most recent project");
      continue;
    }
    if (globalStyle(n.text)) {
      if (draft.trim().length >= 8 && !conflicts(n, live).length && !overrides(draft))
        add(30, "Your answer preferences");
      continue;
    }
    if (words.includes(n.id)) add(60 - words.indexOf(n.id), "Words or topic in your draft");
    else if (tags.length && tags.some((re) => re.test(fold(n.text)))) add(40, "Related subject");
  }
  const chosen = [];
  for (const r of result.sort((a, b) => b.score - a.score)) {
    if (!chosen.some((other) => equivalent(other.text, r.text))) chosen.push(r);
    if (chosen.length === 3) break;
  }
  return chosen.map(({ id, reason, score }) => ({
    id,
    reason,
    project: score >= 75,
    confidence: score === 100 ? "Direct" : score >= 40 ? "Possible" : "General",
  }));
}
