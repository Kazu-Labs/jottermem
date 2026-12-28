// Narrow local rules. No remote classification.
export const experimental = {
  "https://www.perplexity.ai": "Perplexity",
  "https://copilot.microsoft.com": "Copilot",
  "https://grok.com": "Grok",
};
export const sites = {
  "https://chatgpt.com": "ChatGPT",
  "https://claude.ai": "Claude",
  "https://gemini.google.com": "Gemini",
  ...experimental,
};

const patterns = [
  ["Preferences", /^I (?:now )?(?:prefer|like|love|dislike|avoid|always want|usually prefer) /i],
  ["Work", /^I (?:work (?:at|for|as|on|with)|run|manage|lead|build|use|develop|code in) /i],
  [
    "Work",
    /^I(?:'m| am) (?:currently )?(?:working on |building |developing |designing |the founder of |a |an )/i,
  ],
  ["Learning", /^I(?:'m| am) (?:currently )?(?:learning|studying|new to) /i],
  ["Preferences", /^I(?:'m| am) (?:vegetarian|vegan|pescatarian|gluten-free)\b/i],
  ["Personal", /^I (?:(?:now )?live in|(?:just )?moved to|speak|go by) /i],
  ["Personal", /^My (?:name|preferred language|timezone|time zone|favorite [a-z]+) is /i],
];

export const privateText =
  /@|https?:|www\.|\d[\d ().+-]{5,}\d|[\w-]{24,}|\b(?:password|passcode|credential|secret|token|key|pin|otp|ssn|address|email|phone|card|bank|account|salary|income|passport|diagnos\w*|medical|medication|health|therapy|religion|private|confidential|sensitive|forget|don['’]t (?:save|remember|store)|do not (?:save|remember|store))\b/i;

export const canonical = (text) =>
  text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!]+$/, "");

// Keep the user's wording. Only equate unqualified answer-length requests.
// A one-off instruction ("for this answer") must not change a lasting preference.
export function answerLength(text) {
  if (/[\r\n]/.test(text)) return "";
  const clean = text
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ");
  if (
    /^(?:prefiero respuestas (?:cortas|breves|concisas)|je préfère (?:les|des) réponses (?:courtes|concises)|ich bevorzuge kurze antworten)$/.test(
      clean,
    )
  )
    return "short";
  if (
    /^(?:prefiero respuestas (?:largas|detalladas)|je préfère (?:les|des) réponses (?:longues|détaillées)|ich bevorzuge ausführliche antworten)$/.test(
      clean,
    )
  )
    return "long";
  const m = clean.match(
    /^(?:i (?:now )?prefer (short|brief|concise|long|detailed|in-depth) (?:answers|responses|replies)|(?:(?:could|can|would) you |please )?(?:keep (?:it|(?:the |your )?(?:answers|responses|replies)) |be (?:more )?)(short|brief|concise|detailed))(?:(?:,? please)|(?: (?:going forward|from now on)))?$/,
  );
  const value = m?.[1] || m?.[2];
  return value ? (/short|brief|concise/.test(value) ? "short" : "long") : "";
}

export function equivalent(a, b) {
  const length = answerLength(a);
  return canonical(a) === canonical(b) || (!!length && length === answerLength(b));
}

export function extract(message) {
  if (
    typeof message !== "string" ||
    message.length > 1200 ||
    /[`<>]/.test(message) ||
    privateText.test(message)
  )
    return [];
  const notes = [];
  for (let sentence of message.split(/(?<=[.!?])\s+|[\n\r]+/)) {
    sentence = sentence.trim().replace(/^(?:please )?remember (?:that )?/i, "");
    if (sentence.length < 9 || sentence.length > 200) continue;
    if (answerLength(sentence) && !/^i /i.test(sentence)) {
      if (!notes.some((n) => equivalent(n.text, sentence)))
        notes.push({ name: "Preferences", text: sentence, inferred: true });
      if (notes.length === 3) break;
      continue;
    }
    if (sentence.includes("?")) continue;
    const match = patterns.find(([, rule]) => rule.test(sentence.replaceAll("’", "'")));
    if (!match || notes.some((n) => equivalent(n.text, sentence))) continue;
    notes.push({ name: match[0], text: sentence });
    if (notes.length === 3) break;
  }
  return notes;
}

const stop = new Set(
  (
    "and are can could for from give has have help how into just like make need now our " +
    "please prefer should show tell that the then these they this use want what when where which who will " +
    "with would write you your working about some"
  ).split(" "),
);

function words(text) {
  return new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) || []).filter((w) => w.length > 2 && !stop.has(w)),
  );
}

// Add a small intent signal where useful context rarely shares a word with the question.
const interests = [
  /\b(?:food|cook\w*|dinner|lunch|breakfast|meal\w*|eat|restaurants?|recipes?|vegetarian|vegan|gluten-free|pescatarian)\b/i,
  /\b(?:trip|visit|itinerary|hotels?|flights?|trains?|travel\w*|vacation|sightseeing)\b/i,
  /\b(?:debug\w*|programming|code|coding|python|javascript|typescript|functions?|software|react|rust|sql)\b/i,
  /\b(?:design\w*|interface|layout|typography|ui|ux|website)\b/i,
];

export function relevant(draft, notes) {
  const query = words(draft);
  if (!query.size) return [];
  const topics = interests.filter((re) =>
    re.test(draft.replace(/\b(?:python|javascript|typescript|react|rust|sql)\b/gi, "")),
  );
  const typed = canonical(draft);
  return notes
    .filter((n) => !n.deleted && !typed.includes(canonical(n.text)))
    .map((n) => {
      const text = n.name + " " + n.text;
      const direct = [...words(text)].filter((w) => query.has(w)).length;
      const related = topics.some((re) => re.test(text));
      return { id: n.id, score: 2 * direct + Number(related) };
    })
    .filter((n) => n.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((n) => n.id);
}
