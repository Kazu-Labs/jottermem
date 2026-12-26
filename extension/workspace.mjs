import { request, $, status } from "./ui.mjs";
import { sites } from "./memory.mjs";

export function el(tag, text, css) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (css) node.className = css;
  return node;
}
export function button(text, action, css) {
  const node = el("button", text, css);
  node.type = "button";
  node.onclick = action;
  return node;
}

export async function privacy(control) {
  let paused;
  const draw = (value) => {
    paused = !!value;
    control.textContent = paused ? "Resume capture" : "Pause capture";
    control.title = paused
      ? "Resume on enabled sites"
      : "Stop capture and draft matching on every site. Unreviewed suggestions will clear.";
    control.setAttribute("aria-pressed", String(paused));
    document.body.classList.toggle("paused", paused);
  };
  draw((await chrome.storage.local.get("paused")).paused);
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.paused) draw(changes.paused.newValue);
  });
  control.onclick = async () => {
    control.disabled = true;
    try {
      await request({ type: "pause", paused: !paused });
      if (location.pathname.endsWith("popup.html")) location.reload();
      else
        status(paused ? "Paused on all sites. Saved notes still sync." : "Capture resumed on enabled sites.");
    } catch (e) {
      status(e.message);
    } finally {
      control.disabled = false;
    }
  };
}

export function navigation() {
  const header = el("header", null, "bar");
  const brand = el("a", null, "brand");
  brand.href = "home.html";
  const icon = el("img");
  icon.src = "mark.svg";
  icon.alt = "";
  brand.append(icon, "Jottermem");
  const nav = el("nav");
  for (const [title, link] of [
    ["Home", "home.html"],
    ["Memories", "home.html#memories"],
    ["Settings", "settings.html"],
  ]) {
    const a = el("a", title);
    a.href = link;
    nav.append(a);
  }
  const highlight = () => {
    for (const a of nav.children) {
      if (a.href === location.href) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
  };
  highlight();
  window.addEventListener("hashchange", highlight);
  const toggle = button("Pause capture", null, "pause");
  toggle.id = "pause";
  header.append(brand, nav, toggle);
  document.body.prepend(header);
  privacy(toggle);
}

export function destinations(container, note, modes, from, report = status, sameSite = false) {
  container.replaceChildren();
  if (!note) return;
  for (const [origin, name] of Object.entries(sites)) {
    if (!modes[origin] || (from === name && !sameSite)) continue;
    const action = button(
      from === name ? "New " + name + " draft" : "Continue in " + name,
      async () => {
        for (const node of container.children) node.disabled = true;
        report("Opening " + name + "…");
        try {
          await request({
            type: "handoff",
            destination: origin,
            recap: note.recap,
            lines: note.lines,
            id: note.id,
            writer: note.writer,
            version: note.version,
          });
          report("Added to a new " + name + " draft. Review it before sending.");
        } catch (e) {
          report(e.message);
        } finally {
          for (const node of container.children) node.disabled = false;
        }
      },
      container.childElementCount ? "" : "primary",
    );
    container.append(action);
  }
}
