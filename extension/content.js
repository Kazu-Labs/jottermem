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
    "https://www.perplexity.ai": [
      '#ask-input,textarea[placeholder*="Ask"]',
      '[data-testid="query-title"],[data-testid="user-message"]',
      'button[aria-label="Submit"],button[data-testid="submit-button"]',
      '[data-testid="answer"],[data-testid="assistant-message"]',
    ],
    "https://copilot.microsoft.com": [
      'textarea#userInput,textarea[data-testid="composer-input"]',
      '[data-content="user-message"],[data-testid="user-message"]',
      'button[aria-label="Submit message"],button[data-testid="send-button"]',
      '[data-content="ai-message"],[data-testid="assistant-message"]',
    ],
    "https://grok.com": [
      'form textarea,textarea[aria-label*="Grok"],[contenteditable="true"].ProseMirror',
      '[data-testid="user-message"],[data-role="user"]',
      'button[aria-label="Submit"],button[data-testid="submit-button"]',
      '[data-testid="assistant-message"],[data-role="assistant"]',
    ],
  }[location.origin];
  if (!config) return;
  const [composer, author, sendButton, assistant] = config;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const read = (field) => (field.value ?? field.innerText ?? "").trim();
  const normalize = (text) => text.replace(/\s+/g, " ").trim();
  let preparation,
    prepared = false,
    timer,
    pendingTimer,
    observer,
    hint,
    hideTimer;
  const message = (payload) => chrome.runtime.sendMessage(payload).catch(() => null);
  let generation = 0,
    quietTimer;
  function cancel(clearDraft = true) {
    generation++;
    clearTimeout(preparation);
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
    if (event.type === "grants") {
      automatic = event.automatic;
      clearTimeout(preparation);
    }
    if (event.type === "muted") {
      muted = event.value;
      cancel();
      show(muted ? "Chat paused" : "");
    }
    if (event.type === "cancel") {
      cancel();
      show("");
    }
  }
  chrome.runtime.onMessage.addListener(receive);
  globalThis.jottermemActive = true;

  // A page can reposition its DOM. Only the browser-owned side panel can
  // see saved text or authorize an insertion, never this in-page launcher.
  let muted = true,
    automatic = false;
  let pageURL = location.href;
  async function scope() {
    const href = location.href;
    pageURL = href;
    muted = true;
    const value = await message({ type: "scope" });
    if (!value || controller.signal.aborted) return;
    if (location.href !== href) return scope();
    muted = !!value.muted;
    automatic = !!value.automatic;
    show(muted ? "Chat paused" : "");
  }
  function show(label, sticky = false) {
    hint?.remove();
    clearTimeout(hideTimer);
    if (controller.signal.aborted) return;
    hint = document.createElement("div");
    hint.style.cssText = "position:fixed;bottom:86px;right:16px;z-index:2147483646;";
    const root = hint.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host {color-scheme:light dark}
      aside{display:flex;align-items:center;background:light-dark(#fffefa,#292925);border:1px solid light-dark(#ddd9ce,#4b4942);box-shadow:0 3px 18px #15130714;border-radius:24px;padding:3px}
      button{font:500 13px/1.3 system-ui,sans-serif;display:flex;gap:7px;align-items:center;border:none;border-radius:22px;cursor:pointer;padding:8px;background:none;color:light-dark(#342f28,#f2eee6);max-width:74vw}
      button:hover{background:light-dark(#f5eee7,#3e3933)}
      button:focus-visible{outline:2px solid #cf603a}
      svg{width:19px;height:19px;fill:#ce603e;flex:none}
    `;
    const bar = document.createElement("aside");
    const action = document.createElement("button");
    action.type = "button";
    action.title = label || "Open Jottermem";
    action.setAttribute("aria-label", "Jottermem · " + (label || "Review memories and privacy"));
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("viewBox", "0 0 32 32");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute(
      "d",
      "M1 7q0-2 2-1l9 4q3 1 3 4v14L3 23q-2-1-2-3zM17 14q0-3 3-4l9-4q2-1 2 1v13q0 2-2 3l-12 5zM8 1q7 1 11 6l-3 3-8-4z",
    );
    svg.append(path);
    action.append(svg, label);
    action.onclick = async (event) => {
      if (!event.isTrusted) return;
      if (await message({ type: "open" })) show("");
      else action.textContent = "Open Jottermem in the toolbar";
    };
    bar.append(action);
    if (label) {
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "×";
      close.setAttribute("aria-label", "Dismiss");
      close.onclick = () => show("");
      bar.append(close);
      if (!sticky) hideTimer = setTimeout(() => show(""), 10000);
    }
    root.append(style, bar);
    document.body.append(hint);
  }
  function switched() {
    if (pageURL === location.href) return;
    prepared = false;
    clearTimeout(preparation);
    const before = pageURL;
    pageURL = location.href;
    if (
      permalink() &&
      !/\/(?:c|chat|app|search|chats|conversations)\/[a-zA-Z0-9_-]+/.test(new URL(before).pathname)
    ) {
      scope();
      return;
    }
    cancel();
    active = undefined;
    lastMatch = "";
    scope();
  }
  window.navigation?.addEventListener("currententrychange", switched, { signal: controller.signal });
  window.addEventListener("popstate", switched, options);
  // New chats may acquire their permalink just after the first turn renders.
  // Keep the temporary identity only while that turn is still on the page.
  const permalink = () =>
    location.pathname
      .match(/\/(?:c|chat|app|search|chats|conversations)\/[a-zA-Z0-9_-]+\/?$/)?.[0]
      .replace(/\/$/, "");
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
    if (result?.saved && result.destination && !result.pending)
      show("Continue in " + result.destination + " →", true);
    else if (result?.summary && result.pending) show(result.saved ? "Review suggestions" : "Review summary", true);
    else if (result?.summary) show("Summary saved", true);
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
    lastMatch = "";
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
      if (
        muted ||
        !event.isTrusted ||
        event.key !== "Enter" ||
        event.shiftKey ||
        event.isComposing ||
        event.repeat
      )
        return;
      const field = event.target.closest(composer);
      if (field) watchSubmission(field);
    },
    options,
  );
  document.addEventListener(
    "click",
    (event) => {
      if (muted || !event.isTrusted || !event.target.closest(sendButton)) return;
      const field = [...document.querySelectorAll(composer)].find((el) => el.getClientRects().length);
      if (field) watchSubmission(field);
    },
    options,
  );
  document.addEventListener("compositionstart", () => clearTimeout(preparation), options);
  let lastMatch = "";
  document.addEventListener(
    "input",
    (event) => {
      const field = event.target.closest(composer);
      if (muted || !field || !event.isTrusted) return;
      clearTimeout(timer);
      clearTimeout(preparation);
      const original = read(field);
      if (
        automatic &&
        !prepared &&
        event.inputType === "insertText" &&
        original.length >= 8 &&
        original.length <= 1200 &&
        !event.isComposing &&
        !permalink() &&
        !document.querySelector(author)
      ) {
        preparation = setTimeout(async () => {
          if (
            muted ||
            prepared ||
            !field.isConnected ||
            field !== document.activeElement ||
            read(field) !== original ||
            !document.hasFocus() ||
            document.querySelector(author)
          )
            return;
          const response = await message({ type: "prepare", text: original });
          if (response?.prepared && !controller.signal.aborted) {
            prepared = true;
            show("Preference added · Review draft", true);
          }
        }, 1400);
      }
      timer = setTimeout(async () => {
        const text = read(field);
        const result = await message({ type: "draft", text: text.slice(0, 1500) });
        if (!result || read(field) !== text) return;
        if (muted || !field.isConnected) return;
        if (result.matches && !lastMatch)
          show(result.project ? "Continue your project →" : "Add saved context →", true);
        if (!result.matches && lastMatch) show("");
        lastMatch = result.matches;
      }, 450);
    },
    options,
  );
  window.addEventListener("pagehide", stop, options);
  scope();
})();
