(() => {
  // An isolated, top-frame script installed only for sites explicitly enabled by the user.
  if (window !== top || globalThis.jottermemActive) return;
  const config = {
    "https://chatgpt.com": [
      "#prompt-textarea",
      '[data-message-author-role="user"]',
      '[data-testid="send-button"],#composer-submit-button',
    ],
    "https://claude.ai": [
      '[contenteditable="true"].ProseMirror,[data-testid="chat-input"][contenteditable="true"]',
      '[data-testid="user-message"]',
      'button[aria-label="Send message"],button[data-testid="send-button"]',
    ],
    "https://gemini.google.com": [
      'rich-textarea [contenteditable="true"],.ql-editor[contenteditable="true"]',
      "user-query .query-text, user-query .query-text-line",
      "button.send-button,button[aria-label='Send message']",
    ],
  }[location.origin];
  if (!config) return;
  const [composer, author, sendButton] = config;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const read = (field) => (field.value ?? field.innerText ?? "").trim();
  const normalize = (text) => text.replace(/\s+/g, " ").trim();
  let timer, pendingTimer, observer, hint, hideTimer;
  const message = (payload) => chrome.runtime.sendMessage(payload).catch(() => null);
  function cancel() {
    observer?.disconnect();
    clearTimeout(pendingTimer);
    clearTimeout(timer);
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

  function watchSubmission(field) {
    cancel();
    const draft = read(field);
    if (!draft || draft.length > 1200) return;
    const seen = new Set(document.querySelectorAll(author));
    // A real send gesture alone is insufficient. Wait for the matching, newly
    // rendered user turn. Never scan previous messages or assistant replies.
    observer = new MutationObserver(() => {
      const last = [...document.querySelectorAll(author)].at(-1);
      if (!last || seen.has(last) || normalize(read(last)) !== normalize(draft)) return;
      cancel();
      message({ type: "sent", text: draft }).then((result) => {
        if (result?.pending) show("Remember this?");
        else if (result?.saved) show("Memory saved");
        else show("");
      });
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
