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
  if (!composer) return;
  const draft = composer.elements.text;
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
    notify(toast.textContent);
    const url = new URL(location.href);
    url.searchParams.delete("notice");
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
    composer.elements.topic.value = name;
    $(".picker span").textContent = name;
    draft.focus();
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

  function prepare(dialog, article) {
    if (dialog.id === "context") {
      dialog.querySelector("textarea").value = Array.from(document.querySelectorAll("article"),
        item => "- " + item.querySelector(".meta a").textContent + ": " + item.querySelector("p").textContent
      ).join("\n");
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
    if (button.hasAttribute("data-close")) button.closest("dialog").close();
    if (button.hasAttribute("data-copy")) copy(button);
    if (button.dataset.open) {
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
