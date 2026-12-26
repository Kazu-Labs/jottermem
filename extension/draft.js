"use strict";

// These two functions run in the isolated world of the active tab, on click only.
export function loadPreview() {
  if (location.protocol !== "http:" || location.hostname !== "127.0.0.1") return;
  const text = document.querySelector("#context[open] textarea")?.value;
  if (text?.trim()) return { text, name: document.querySelector("main h1")?.textContent || "" };
}

export function insertDraft(origin, text, freshURL, expectedURL) {
  if (expectedURL && location.href !== expectedURL) return false;
  if (location.origin !== origin || (freshURL && location.href !== freshURL)) return false;
  const selector = {
    "https://chatgpt.com": "#prompt-textarea",
    "https://claude.ai":
      '[contenteditable="true"].ProseMirror, [data-testid="chat-input"][contenteditable="true"]',
    "https://gemini.google.com": 'rich-textarea [contenteditable="true"], .ql-editor[contenteditable="true"]',
  }[origin];
  if (!selector || !text.trim()) return false;
  const field = [...document.querySelectorAll(selector)].find((el) => el.getClientRects().length);
  if (!field) return freshURL ? null : false;
  if (freshURL && (field.value ?? field.innerText ?? "").trim()) return false;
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
