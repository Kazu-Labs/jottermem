(() => {
  // An isolated, top-frame script installed only for sites explicitly enabled by the user.
  if (window !== top || globalThis.jottermemActive) return;
  const config = {
    "https://chatgpt.com": [
      "#prompt-textarea",
      '[data-message-author-role="user"]',
      '[data-testid="send-button"],#composer-submit-button',
      '[data-message-author-role="assistant"]',
    ],
    "https://claude.ai": [
      '[contenteditable="true"].ProseMirror,[data-testid="chat-input"][contenteditable="true"]',
      '[data-testid="user-message"]',
      'button[aria-label="Send message"],button[data-testid="send-button"]',
      '[data-testid="assistant-message"],.font-claude-response',
    ],
    "https://gemini.google.com": [
      'rich-textarea [contenteditable="true"],.ql-editor[contenteditable="true"]',
      "user-query .query-text, user-query .query-text-line",
      "button.send-button,button[aria-label='Send message']",
      "model-response",
    ],
  }[location.origin];
  if (!config) return;
  const [composer, author, sendButton, assistant] = config;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const read = (field) => (field.value ?? field.innerText ?? "").trim();
  const normalize = (text) => text.replace(/\s+/g, " ").trim();
  let timer, pendingTimer, observer, hint, hideTimer;
  const message = (payload) => chrome.runtime.sendMessage(payload).catch(() => null);
  let generation = 0,
    quietTimer;
  function cancel(clearDraft = true) {
    generation++;
    clearTimeout(quietTimer);
    observer?.disconnect();
    clearTimeout(pendingTimer);
    if (clearDraft) clearTimeout(timer);
  }
  function stop() {
    cancel();
    hint?.remove();
    controller.abort();
    chrome.runtime.onMessage.removeListener(receive);
    delete globalThis.jottermemActive;
  }
  function receive(event) {
    if (event.type === "disable") stop();
    if (event.type === "cancel") {
      cancel();
      show("");
    }
  }
  chrome.runtime.onMessage.addListener(receive);
  globalThis.jottermemActive = true;

  // Keep actual note text inside the extension. The page only sees a generic affordance.
  function show(label) {
    hint?.remove();
    if (!label || controller.signal.aborted) return;
    hint = document.createElement("div");
    hint.style.cssText = "position:fixed;bottom:22px;right:22px;z-index:2147483646;";
    const root = hint.attachShadow({ mode: "closed" });
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText =
      "font:500 13px system-ui;background:#292824;color:#fffefa;border:1px solid #7776;border-radius:24px;padding:11px 17px;box-shadow:0 4px 20px #0002;cursor:pointer";
    button.textContent = "Jottermem · " + label;
    button.onclick = async (event) => {
      if (event.isTrusted && !(await message({ type: "open" })))
        button.textContent = "Open Jottermem in the toolbar";
    };
    root.append(button);
    document.body.append(hint);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => hint.remove(), 6500);
  }

  // New chats may acquire their permalink just after the first turn renders.
  // Keep the temporary identity only while that turn is still on the page.
  const permalink = () =>
    location.pathname.match(/\/(?:c|chat|app)\/[a-zA-Z0-9_-]+\/?$/)?.[0].replace(/\/$/, "");
  async function fingerprint(path) {
    const bytes = new TextEncoder().encode(location.origin + (path || crypto.randomUUID()));
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  let active;
  async function conversation(user) {
    const path = permalink();
    if (active && !active.path && active.user.isConnected) active.path = path;
    if (!active || active.path !== path || (!path && !active.user.isConnected)) {
      active = { id: await fingerprint(path), path, temporary: !path };
    }
    active.user = user;
    return active;
  }

  function notice(result) {
    if (result?.summary) show(result.saved ? "Summary saved" : "Review summary");
    else if (result?.pending) show("Remember this?");
    else if (result?.saved) show("Memory saved");
    else show("");
  }

  // The worker authorizes exactly one new reply after an eligible user turn.
  // Do not read older replies, a different chat, or each token as it streams.
  function watchReply(user, seen, thread, turn) {
    let reply;
    const valid = () =>
      user.isConnected &&
      [...document.querySelectorAll(author)].at(-1) === user &&
      (!thread.path || permalink() === thread.path);
    function check(changes = []) {
      if (!valid()) return cancel(false);
      thread.path ||= permalink();
      const el = [...document.querySelectorAll(assistant)].at(-1);
      if (!el || seen.has(el) || !(user.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))
        return;
      if (el === reply && !changes.some((change) => el.contains(change.target))) return;
      reply = el;
      clearTimeout(quietTimer);
      quietTimer = setTimeout(async () => {
        if (!valid() || !el.isConnected) return cancel(false);
        // Wait for streaming to settle before reading any reply text.
        const text = read(el);
        if (!text) return;
        cancel(false);
        const current = generation;
        const id = thread.id;
        thread.path ||= permalink();
        if (thread.temporary && thread.path) {
          const stable = await fingerprint(thread.path);
          if (generation !== current || !valid()) return;
          thread.id = stable;
          thread.temporary = false;
        }
        const result = await message({
          type: "reply",
          thread: id,
          turn,
          stable: thread.id !== id ? thread.id : undefined,
          text: text.length <= 4000 ? text : "",
        });
        if (generation === current && result?.summary) notice(result);
      }, 1600);
    }
    observer = new MutationObserver(check);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    pendingTimer = setTimeout(() => cancel(false), 90000);
    check();
  }

  function watchSubmission(field) {
    cancel();
    const draft = read(field);
    if (!draft || draft.length > 1200) return;
    const seen = new Set(document.querySelectorAll(author));
    const priorReplies = new WeakSet(document.querySelectorAll(assistant));
    const original = permalink();
    // A gesture alone is insufficient. Wait for the matching newly rendered user turn.
    observer = new MutationObserver(async () => {
      if (original && original !== permalink()) return cancel();
      const last = [...document.querySelectorAll(author)].at(-1);
      if (!last || seen.has(last) || normalize(read(last)) !== normalize(draft)) return;
      cancel();
      const current = generation;
      const thread = await conversation(last);
      if (generation !== current || !last.isConnected) return;
      const result = await message({ type: "sent", text: draft, thread: thread.id });
      if (generation !== current) return;
      notice(result);
      if (result?.turn) watchReply(last, priorReplies, thread, result.turn);
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    pendingTimer = setTimeout(cancel, 12000);
  }

  document.addEventListener(
    "keydown",
    (event) => {
      if (!event.isTrusted || event.key !== "Enter" || event.shiftKey || event.isComposing || event.repeat)
        return;
      const field = event.target.closest(composer);
      if (field) watchSubmission(field);
    },
    options,
  );
  document.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted || !event.target.closest(sendButton)) return;
      const field = [...document.querySelectorAll(composer)].find((el) => el.getClientRects().length);
      if (field) watchSubmission(field);
    },
    options,
  );
  let lastMatch = "";
  document.addEventListener(
    "input",
    (event) => {
      const field = event.target.closest(composer);
      if (!field || !event.isTrusted) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const text = read(field);
        const result = await message({ type: "draft", text: text.slice(0, 1500) });
        if (!result || read(field) !== text) return;
        if (result.matches && !lastMatch) show("Relevant memories");
        if (!result.matches && lastMatch) show("");
        lastMatch = result.matches;
      }, 450);
    },
    options,
  );
  window.addEventListener("pagehide", stop, options);
})();
