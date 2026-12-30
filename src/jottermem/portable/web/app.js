"use strict";

const systemDark = matchMedia("(prefers-color-scheme: dark)");
let mode = "system";
try { mode = localStorage.getItem("appearance") || mode; } catch {}

function applyTheme() {
  const dark = mode === "dark" || (mode === "system" && systemDark.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelectorAll("[data-mode]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  });
}
applyTheme();
systemDark.addEventListener("change", applyTheme);

document.addEventListener("DOMContentLoaded", () => {
  const $ = selector => document.querySelector(selector);
  const composer = $("#composer");
  applyTheme();
  const checkForm = $(".check-form");
  if (checkForm) {
    function count() {
      const size = checkForm.querySelectorAll("input[type=checkbox]:checked").length;
      checkForm.querySelector(".count").textContent = size + " selected";
      checkForm.querySelector(".primary").disabled = !size;
    }
    checkForm.onchange = count;
    count();
  }
  if (!$("#sidebar")) return;
  const starter = $("#starter");
  if (starter) {
    const notes = Array.from(starter.querySelectorAll("[name=note]"));
    const example = $("#example");
    const taken = new Set(JSON.parse(starter.dataset.taken));
    const name = starter.elements.name;
    function validate() {
      const slug = name.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      name.setCustomValidity(!slug ? "Include at least one English letter or number." :
        taken.has(slug) ? "That name is in use. Choose a different one." : "");
      const filled = notes.some(field => field.value.trim());
      example.hidden = filled;
      starter.querySelector(".primary").disabled = !filled || !name.value.trim();
    }
    example.onclick = () => {
      if (notes.some(field => field.value.trim())) return;
      notes.forEach(field => { field.value = field.placeholder; });
      validate();
      notes[0].focus();
    };
    starter.oninput = validate;
    window.addEventListener("pageshow", validate);
    validate();
  }
  const draft = composer?.elements.text;
  const search = $("input[type=search]");
  const narrow = matchMedia("(max-width:820px)");
  const toast = $("#toast");
  let timer;

  function notify(message) {
    clearTimeout(timer);
    toast.textContent = message;
    timer = setTimeout(() => { toast.textContent = ""; }, 3200);
  }
  if (toast.textContent) {
    timer = setTimeout(() => toast.replaceChildren(), toast.querySelector("form") ? 9000 : 3200);
    const url = new URL(location.href);
    for (const key of ["notice","undo","count"]) url.searchParams.delete(key);
    history.replaceState(null, "", url);
  }
  applyTheme();
  document.querySelectorAll("[data-mode]").forEach(button => {
    button.onclick = () => {
      mode = button.dataset.mode;
      try { localStorage.setItem("appearance", mode); } catch {}
      applyTheme();
    };
  });

  function sidebar(open) {
    document.body.classList.toggle("drawer", narrow.matches && open);
    document.body.classList.toggle("collapsed", !narrow.matches && !open);
    $(".page").inert = narrow.matches && open;
    $("#toggle").setAttribute("aria-expanded", String(open));
    if (narrow.matches && open) search.focus();
  }
  sidebar(!narrow.matches);
  narrow.addEventListener("change", () => sidebar(!narrow.matches));
  $("#toggle").onclick = () => sidebar($("#toggle").getAttribute("aria-expanded") !== "true");
  $("#shade").onclick = () => sidebar(false);
  function startSearch() {
    sidebar(true);
    search.focus();
    search.select();
  }
  if ($("#retry")) $("#retry").onclick = startSearch;

  function choose(name) {
    $("#choose").close();
    if (narrow.matches) sidebar(false);
    if (!composer) {
      location.assign("/?topic=" + encodeURIComponent(name));
      return;
    }
    composer.elements.topic.value = name;
    $(".picker span").textContent = name;
    draft.focus();
  }
  const chosenTopic = new URL(location.href).searchParams.get("topic");
  if (chosenTopic && composer) {
    choose(chosenTopic);
    history.replaceState(null, "", "/");
  }
  $("#new-topic").onsubmit = event => {
    event.preventDefault();
    choose(event.target.elements.name.value.trim());
    event.target.reset();
  };
  document.querySelectorAll("[data-topic]").forEach(button => {
    button.onclick = () => {
      if (button.matches(".sample")) {
        if (draft.value.trim() && !confirm("Replace your draft with this example?")) return;
        draft.value = button.lastElementChild.textContent;
        draft.setCustomValidity("");
      }
      choose(button.dataset.topic);
      if (button.matches(".sample")) draft.select();
    };
  });

  for (const time of document.querySelectorAll("time")) {
    const date = new Date(time.dateTime);
    if (Number.isNaN(date.valueOf())) continue;
    time.textContent = date.toLocaleDateString(undefined, {month:"short", day:"numeric", year:"numeric"});
    time.title = date.toLocaleString();
  }

  const context = $("#context");
  const choices = context.querySelector(".selection");
  const preview = context.querySelector("textarea");
  const selectAll = $("#choose-all");
  const saveProfile = $('[data-open="save-profile"]');
  const copySelection = context.querySelector("[data-copy]");
  const selected = () => Array.from(choices.querySelectorAll("input:checked"));

  function updateStats() {
    const count = selected().length;
    const tokens = Math.ceil(preview.value.trim().length / 4);
    $("#summary").textContent = count + " selected · ~" + tokens + " tokens";
    copySelection.disabled = !preview.value.trim();
  }

  function compose() {
    const picked = selected();
    choices.inert = false;
    selectAll.disabled = false;
    $("#edit-hint").hidden = true;
    selectAll.textContent = picked.length === choices.childElementCount ? "Clear all" : "Select all";
    saveProfile.disabled = !picked.length;
    preview.value = picked.map(input => "- " + input.dataset.topic + ": " + input.dataset.text).join("\n");
    updateStats();
  }

  function prepareContext() {
    choices.replaceChildren();
    for (const item of document.querySelectorAll("article[data-ref]")) {
      const label = document.createElement("label");
      label.className = "choice";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = item.dataset.ref;
      input.checked = true;
      const text = document.createElement("span");
      text.textContent = input.dataset.text = item.querySelector("p").textContent;
      const topic = document.createElement("small");
      topic.textContent = input.dataset.topic = item.querySelector(".meta a").textContent;
      label.append(input, text, topic);
      choices.append(label);
    }
    choices.scrollTop = 0;
    compose();
  }
  choices.onchange = compose;
  selectAll.onclick = () => {
    const all = selected().length === choices.childElementCount;
    choices.querySelectorAll("input").forEach(input => { input.checked = !all; });
    compose();
  };
  preview.oninput = () => {
    // Never regenerate text over someone's redactions or save unredacted entries as a profile.
    choices.inert = true;
    saveProfile.disabled = selectAll.disabled = true;
    $("#edit-hint").hidden = false;
    updateStats();
  };
  $("#reset-preview").onclick = compose;

  const config = $("#connect pre");
  const template = config.textContent;
  $("#connect").onchange = () => {
    const options = JSON.parse(template);
    const env = options.mcpServers.jottermem.env;
    const readOnly = $("#readonly").checked;
    if (readOnly) env.JOTTERMEM_READ_ONLY = "1";
    const mode = $("#memory-mode").value;
    env.JOTTERMEM_MEMORY_MODE = mode;
    $("#mode-help").textContent = {
      manual: readOnly ? "Recall notes only when asked." : "Recall and save only when explicitly requested.",
      smart: readOnly ? "Recall notes for related questions." : "Recall related notes and save clear preferences and decisions. Review uncertain details first.",
      automatic: readOnly ? "Check for context and writing preferences before answering." : "Check for context before answering and save meaningful updates proactively."
    }[mode];
    const restricted = $("#restrict").checked;
    $("#scope").hidden = !restricted;
    const topics = Array.from(document.querySelectorAll("#scope input:checked"), input => input.value);
    if (restricted) env.JOTTERMEM_TOPICS = topics.join(",");
    const invalid = restricted && !topics.length;
    $("#connect [data-copy]").disabled = invalid;
    const client = $("#mcp-client").value;
    $("#config-guide").textContent = {
      generic: "Merge this configuration into your client’s MCP settings, then restart the client.",
      desktop: "Merge the Jottermem entry under mcpServers in Settings → Developer → Edit Config. Restart Claude Desktop.",
      claude: "Merge into .mcp.json in your project and restart Claude Code. Keep personal paths out of Git.",
      codex: "Merge both tables into ~/.codex/config.toml. Restart Codex and run codex mcp list.",
      cursor: "Merge the Jottermem entry under mcpServers in ~/.cursor/mcp.json. Restart Cursor."
    }[client];
    if (invalid) {
      config.textContent = "Choose at least one topic first.";
      return;
    }
    config.textContent = client === "codex" ? [
      "[mcp_servers.jottermem]",
      "command = " + JSON.stringify(options.mcpServers.jottermem.command),
      "",
      "[mcp_servers.jottermem.env]",
      ...Object.entries(env).map(([key, value]) => key + " = " + JSON.stringify(value))
    ].join("\n") : JSON.stringify(options, null, 2);
  };

  const importer = $("#import-form");
  const fileInput = importer.querySelector("[type=file]");
  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    if (!file) return;
    try {
      if (file.size > 256 * 1024) throw Error("Choose a file up to 256 KB.");
      const text = new TextDecoder("utf-8", {fatal: true}).decode(await file.arrayBuffer());
      if (text.includes("\0")) throw Error("Choose a text or Markdown file.");
      importer.elements.raw.value = text;
      importer.elements.raw.setCustomValidity("");
      if (importer.elements.topic.value === "General") {
        importer.elements.topic.value = file.name.replace(/\.[^.]*$/, "").slice(0,100);
      }
    } catch (e) {
      importer.elements.raw.setCustomValidity(e.message || "Choose a UTF-8 text file.");
      importer.elements.raw.reportValidity();
    }
    fileInput.value = "";
  };
  importer.elements.raw.oninput = () => importer.elements.raw.setCustomValidity("");

  async function pin(button) {
    const item = button.closest("article");
    const state = button.getAttribute("aria-pressed") !== "true";
    button.disabled = true;
    try {
      const body = new URLSearchParams({
        csrf_token: importer.elements.csrf_token.value, ref: item.dataset.ref, state: state ? "1" : "0"
      });
      const response = await fetch("/pin", {method:"POST", body});
      if (!response.ok) throw Error();
      button.setAttribute("aria-pressed", String(state));
      button.title = state ? "Unpin memory" : "Pin memory";
      button.setAttribute("aria-label", button.title);
      if (location.pathname === "/pinned" && !state) {
        item.remove();
        if (!$("article")) location.reload();
      } else if (state && location.pathname !== "/search") {
        $(".list-head").after(item);
      }
      notify(state ? "Pinned" : "Unpinned");
    } catch {
      notify("Couldn’t update pin. Reload and try again.");
    } finally { button.disabled = false; }
  }

  function prepare(dialog, article) {
    if (dialog.id === "context") prepareContext();
    if (dialog.id === "save-profile") {
      $("#profile-refs").replaceChildren(...selected().map(checkbox => {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = "member";
        input.value = checkbox.value;
        return input;
      }));
    }
    if (!article) return;
    const form = dialog.querySelector("form");
    form.action = "/topic/" + article.dataset.slug + "/" + dialog.id;
    form.elements.line.value = article.dataset.line;
    form.elements.revision.value = article.dataset.revision;
    const text = article.querySelector("p").textContent;
    if (dialog.id === "edit") form.elements.text.value = text;
    else form.querySelector("p").textContent = text;
  }

  async function copy(button) {
    const dialog = button.closest("dialog");
    const source = dialog ? dialog.querySelector(button.dataset.copy) : button.closest("article").querySelector("p");
    try {
      await navigator.clipboard.writeText(source.value ?? source.textContent);
      if (dialog) dialog.close();
      notify("Copied to clipboard");
    } catch {
      if (source.select) source.select();
      else window.getSelection().selectAllChildren(source);
      if (dialog) button.textContent = "Press Ctrl / ⌘ + C to copy";
      else notify("Press Ctrl / ⌘ + C to copy");
    }
  }
  document.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-pin")) pin(button);
    if (button.hasAttribute("data-purge") && !confirm("Delete this item forever? This cannot be undone.")) event.preventDefault();
    if (button.hasAttribute("data-close")) button.closest("dialog").close();
    if (button.hasAttribute("data-copy")) copy(button);
    if (button.dataset.open) {
      if (narrow.matches && document.body.classList.contains("drawer")) sidebar(false);
      const dialog = document.getElementById(button.dataset.open);
      prepare(dialog, button.closest("article"));
      dialog.showModal();
    }
  });

  document.addEventListener("keydown", event => {
    if ($("dialog[open]") || event.isComposing) return;
    if (event.key === "Escape" && narrow.matches) {
      sidebar(false);
      $("#toggle").focus();
    }
    if (event.key === "/" && !event.target.matches("input, textarea") && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      startSearch();
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && event.target === draft) {
      composer.requestSubmit();
    }
  });
  document.querySelectorAll("textarea[name=text],input[name=new_name]").forEach(field => {
    field.oninput = () => field.setCustomValidity(field.value.trim() ? "" : "Enter some text first.");
  });
});

// Never interrupt an edit, dialog or non-empty draft with a background refresh.
document.addEventListener("DOMContentLoaded", () => {
  const stamp = document.querySelector('meta[name="jottermem"]')?.content;
  const refresh = document.querySelector("#browser-refresh");
  if (!stamp || !refresh) return;
  refresh.onclick = () => location.reload();
  async function check() {
    if (document.hidden) return;
    try {
      const response = await fetch("/extension/status", { cache:"no-store" });
      if (!response.ok || (await response.json()).change === stamp) return;
      if (location.pathname === "/" && !document.querySelector("dialog[open],#toast form") &&
          !document.querySelector("input:focus,textarea:focus") &&
          !document.querySelector("#composer textarea")?.value && !document.querySelector("input[type=search]")?.value) {
        location.reload();
      } else refresh.hidden = false;
    } catch { /* The launcher may have been closed. */ }
  }
  document.addEventListener("visibilitychange", check);
  setInterval(check, 5000);
});
