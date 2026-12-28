"use strict";

// These two functions run in the isolated world of the active tab, with an explicit user action or a checked style grant.
export function loadPreview() {
  if (location.protocol !== "http:" || location.hostname !== "127.0.0.1") return;
  const text = document.querySelector("#context[open] textarea")?.value;
  if (text?.trim()) return { text, name: document.querySelector("main h1")?.textContent || "" };
}

export function insertDraft(origin, text, freshURL, expectedURL, expectedDraft) {
  if (expectedURL && location.href !== expectedURL) return false;
  if (location.origin !== origin || (freshURL && location.href !== freshURL)) return false;
  const selector = {
    "https://chatgpt.com": "#prompt-textarea",
    "https://claude.ai":
      '[contenteditable="true"].ProseMirror, [data-testid="chat-input"][contenteditable="true"]',
    "https://gemini.google.com": 'rich-textarea [contenteditable="true"], .ql-editor[contenteditable="true"]',
    "https://www.perplexity.ai": '#ask-input,textarea[placeholder*="Ask"]',
    "https://copilot.microsoft.com": 'textarea#userInput,textarea[data-testid="composer-input"]',
    "https://grok.com": 'form textarea,textarea[aria-label*="Grok"],[contenteditable="true"].ProseMirror',
  }[origin];
  if (!selector || !text.trim()) return false;
  const field = [...document.querySelectorAll(selector)].find((el) => el.getClientRects().length);
  if (!field) return freshURL ? null : false;
  if (freshURL && (field.value ?? field.innerText ?? "").trim()) return false;
  if (expectedDraft !== undefined) {
    if (
      !document.hasFocus() ||
      field !== document.activeElement ||
      (field.value ?? field.innerText ?? "").trim() !== expectedDraft
    )
      return false;
    if (field instanceof HTMLTextAreaElement) {
      if (field.selectionStart !== field.value.length || field.selectionEnd !== field.value.length)
        return false;
    } else {
      const selection = getSelection();
      if (!selection?.isCollapsed || !selection.rangeCount || !field.contains(selection.anchorNode))
        return false;
      const rest = selection.getRangeAt(0).cloneRange();
      rest.setEnd(field, field.childNodes.length);
      if (rest.toString().trim()) return false;
    }
  }
  if (field instanceof HTMLTextAreaElement) {
    if (field.disabled || field.readOnly) return false;
    const value = field.value + (field.value ? "\n\n" : "") + text + "\n\n";
    field.focus();
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, value);
    field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    return true;
  }
  if (!field.isContentEditable) return false;
  field.focus();
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(false);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  return document.execCommand("insertText", false, (field.textContent ? "\n\n" : "") + text + "\n\n");
}
