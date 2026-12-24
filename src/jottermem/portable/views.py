"""Server-rendered views for the local editor. User text stays plain text."""

from __future__ import annotations

import json
import re
from html import escape as esc

from .format import iter_facts
from .setup import _mcp_config_snippet
from .store import PortableStore, revision

NOTICES = {
    "added": "Memory saved",
    "duplicate": "Already saved in this topic",
    "saved": "Changes saved",
    "removed": "Memory deleted",
    "deleted": "Topic deleted",
    "renamed": "Topic renamed",
    "taken": "Choose a different name. This name is already in use.",
}
SAMPLES = {
    "Personal": "I live in Lisbon and speak English and Portuguese.",
    "Work": "I’m a product designer working on a travel app.",
    "Preferences": "I prefer short answers with practical examples.",
}


def icon(name: str) -> str:
    return f'<svg aria-hidden="true" viewBox="0 0 24 24"><use href="/icons.svg#{name}"/></svg>'


def control(name: str, label: str, attrs: str) -> str:
    return (
        f'<button type="button" class="icon" title="{label}" aria-label="{label}" '
        f"{attrs}>{icon(name)}</button>"
    )


def dialog(key: str, title: str, content: str) -> str:
    return f"""<dialog id="{key}" aria-labelledby="{key}-title">
        <header><h2 id="{key}-title">{esc(title)}</h2>{control("close", "Close", "data-close")}</header>
        {content}</dialog>"""


def layout(title: str, body: str) -> str:
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)} · Jottermem</title>
<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/app.css"><script src="/app.js"></script>
</head><body>{body}</body></html>"""


def error_page(message: str) -> str:
    return layout(
        "Oops",
        f"<main><h1>Something went wrong</h1><p>{esc(message)}</p>"
        '<a class="primary" href="/">Back to memories</a></main>',
    )


def sidebar(topics: dict[str, str], active: str, query: str) -> str:
    links = ""
    for slug, name in topics.items():
        current = 'aria-current="page"' if active == slug else ""
        links += f"""<a href="/topic/{slug}" {current}>
          {icon("folder")}<span>{esc(name)}</span></a>"""
    if not links:
        links = '<p class="hint">Group memories by topic as you save them.</p>'
    current = 'aria-current="page"' if not active else ""
    return f"""<aside id="sidebar" aria-label="Library">
      <a href="/" class="brand">{icon("logo")}Jottermem</a>
      <form action="/search" role="search">{icon("search")}
        <input name="q" type="search" aria-label="Search memories" placeholder="Search memories"
               value="{esc(query)}" required><kbd>/</kbd>
      </form>
      <nav><a href="/" {current}>{icon("stack")}All memories</a>
        <div class="label">Topics {control("plus", "New topic", 'data-open="choose"')}</div>
        {links}
      </nav>
      <footer>
        <button data-open="connect">{icon("connect")}Connect AI</button>
        <button data-open="help">{icon("help")}Help &amp; shortcuts</button>
      </footer>
    </aside><button id="shade" aria-label="Close sidebar" tabindex="-1"></button>"""


def toolbar() -> str:
    themes = "".join(
        control(symbol, key.title() + " theme", f'data-mode="{key}"')
        for key, symbol in [("system", "system"), ("light", "sun"), ("dark", "moon")]
    )
    return f"""<header class="bar">
        {control("panel", "Toggle sidebar", 'id="toggle" aria-controls="sidebar"')}
        <button class="location" data-open="folder">{icon("lock")}Local folder</button>
        <div class="modes" role="group" aria-label="Appearance">{themes}</div>
    </header>"""


def composer(token: str, topic: str) -> str:
    return f"""<form id="composer" action="/add" method="post">
        {token}<input type="hidden" name="topic" value="{esc(topic)}">
        <textarea name="text" aria-label="New memory" rows="2" maxlength="10000" required
          placeholder="What would you like to remember?"></textarea>
        <div class="row">
          <button type="button" class="picker" data-open="choose" aria-label="Choose topic">
            {icon("folder")}<span>{esc(topic)}</span>{icon("down")}</button>
          <button class="primary" title="Ctrl or ⌘ + Enter">{icon("plus")}Save memory</button>
        </div></form>"""


def examples() -> str:
    cards = ""
    for name, sample in SAMPLES.items():
        cards += f"""<button class="sample" data-topic="{name}">
          <span class="badge {name}">{icon(name.lower())}</span>{icon("arrow")}
          <strong>{name}</strong><span>{sample}</span></button>"""
    return f"""<section class="starters" aria-label="No memories yet">
        <h2>Try an example</h2><div class="cards">{cards}</div></section>"""


def render_entries(contents: dict[str, str], names: dict[str, str], query: str) -> str:
    entries = []
    pattern = re.compile(re.escape(query), re.IGNORECASE) if query else None
    for slug, content in contents.items():
        version = revision(content)
        for fact in iter_facts(content):
            if pattern and not (pattern.search(fact.text) or pattern.search(names[slug])):
                continue
            text = esc(fact.text)
            if pattern:
                parts = []
                pos = 0
                for match in pattern.finditer(fact.text):
                    parts.extend([esc(fact.text[pos : match.start()]), f"<mark>{esc(match[0])}</mark>"])
                    pos = match.end()
                text = "".join(parts) + esc(fact.text[pos:])
            name = esc(names[slug])
            date = esc(fact.timestamp)
            item = f"""<article data-slug="{slug}" data-line="{fact.line}" data-revision="{version}">
              <div class="meta"><a href="/topic/{slug}" aria-label="in {name}">{icon("folder")}{name}</a>
              <time datetime="{date}">{date[:10]}</time></div>
              <p>{text}</p><div class="tools">
              {control("copy", "Copy memory", "data-copy")}
              {control("edit", "Edit memory", 'data-open="edit"')}
              {control("trash", "Delete memory", 'data-open="remove"')}</div></article>"""
            entries.append((fact.timestamp, fact.line, item))
    entries.sort(key=lambda entry: entry[:2], reverse=True)
    return "".join(item for _, _, item in entries)


def topic_dialogs(slug: str, name: str, content: str, token: str) -> str:
    path = "/topic/" + slug
    version = f'<input type="hidden" name="revision" value="{revision(content)}">'
    return (
        dialog(
            "markdown",
            "Edit Markdown",
            f"""
          <form action="{path}/save" method="post">{token}{version}
          <p>Use one bullet per memory. Start each line with a dash and a space.</p>
          <textarea name="content" aria-label="Markdown" rows="14" autofocus>{esc(content)}</textarea>
          <button class="primary">Save changes</button></form>""",
        )
        + dialog(
            "rename",
            "Rename topic",
            f"""
          <form action="{path}/rename" method="post">{token}
          <input aria-label="Topic name" name="new_name" value="{esc(name)}" required maxlength="100" autofocus>
          <button class="primary">Rename</button></form>""",
        )
        + dialog(
            "delete",
            "Delete topic?",
            f"""
          <form action="{path}/delete" method="post">{token}{version}
          <p>This permanently deletes <strong>{esc(name)}</strong> and its entire Markdown file.</p>
          <button class="danger">Delete topic</button></form>""",
        )
    )


def dialogs(store: PortableStore, names: dict[str, str], token: str) -> str:
    root = store.root.resolve()
    snippet = esc(json.dumps(_mcp_config_snippet(root), indent=2))
    choices = "".join(
        f'<button data-topic="{esc(n)}">{icon("folder")}{esc(n)}</button>'
        for n in {"general": "General", **names}.values()
    )
    result = dialog(
        "choose",
        "Choose a topic",
        f"""
       <div class="choices">{choices}</div>
       <form id="new-topic"><label>New topic<input name="name" placeholder="e.g. Travel plans"
         maxlength="100" required pattern=".*[a-zA-Z0-9].*" title="Include a letter A–Z or number"></label>
         <p>The topic is created when you save a memory.</p><button class="primary">Use topic</button></form>""",
    )
    result += dialog(
        "folder",
        "Your local folder",
        f"""
        <p>Memories live in plain Markdown files on this computer. Back up the whole folder, including index.json.</p>
        <code>{esc(str(root))}</code><button data-copy="code">{icon("copy")}Copy path</button>
        <p>Anyone with access to these files can read them. A synced folder may also send them to your cloud provider.</p>""",
    )
    result += dialog(
        "connect",
        "Use memories with AI",
        f"""
        <p>For any chat, copy a memory or use <strong>Copy context</strong> to preview the current list before sharing.</p>
        <h3>Connect a local MCP client</h3>
        <p>Install <code>pip install "jottermem[mcp]"</code> in this environment. Merge this configuration into your client’s MCP settings, then restart the client.</p>
        <pre>{snippet}</pre><button data-copy="pre">{icon("copy")}Copy config</button>
        <p>Connected clients can read and write this folder. Only connect clients you trust.</p>""",
    )
    result += dialog(
        "help",
        "Help & shortcuts",
        """
        <p>Save one detail at a time. Choose a topic to group related details. Search by text or topic name.</p>
        <p>Open a topic to edit its full Markdown file, rename it or delete it.</p>
        <p><kbd>/</kbd> Search all memories</p><p><kbd>Ctrl / ⌘</kbd> + <kbd>Enter</kbd> Save a memory</p>
        <p><kbd>Esc</kbd> Close a dialog or sidebar</p>""",
    )
    result += dialog(
        "context",
        "Copy context",
        f"""
        <p>Review and edit what you want to share. This won’t change your saved memories.</p>
        <textarea rows="10" aria-label="Context to copy"></textarea>
        <button class="primary" data-copy="textarea">{icon("copy")}Copy to clipboard</button>""",
    )
    for action, title, body in [
        (
            "edit",
            "Edit memory",
            '<textarea name="text" aria-label="Memory" rows="4" required autofocus></textarea>'
            '<button class="primary">Save changes</button>',
        ),
        ("remove", "Delete memory?", '<p></p><button class="danger">Delete permanently</button>'),
    ]:
        result += dialog(
            action,
            title,
            f"""<form method="post">{token}
            <input type="hidden" name="line"><input type="hidden" name="revision">{body}</form>""",
        )
    return result


def render(store: PortableStore, csrf: str, path: str, params: dict[str, list[str]]) -> str:
    names = {info.slug: info.topic for info in store.list_topics()}
    search = path == "/search"
    slug = path.split("/")[-1] if path.startswith("/topic/") else ""
    query = params.get("q", [""])[0].strip() if search else ""
    name = names.get(slug, slug or "General")
    title = "Search results" if search else name if slug else "Your memories"
    token = f"<input type='hidden' name='csrf_token' value='{csrf}'>"
    if slug:
        token += '<input type="hidden" name="scoped" value="1">'
    contents = {key: store.read(key) or "" for key in names if not slug or key == slug}
    entries = render_entries(contents, names, query) if not search or query else ""
    notice = NOTICES.get(params.get("notice", [""])[0], "")
    body = (
        sidebar(names, slug or ("/search" if search else ""), query) + '<div class="page">' + toolbar()
    )
    heading = f"<h1>{esc(title)}</h1>"
    if search:
        heading += f'<p>Results for “{esc(query)}” · <a href="/">Clear search</a></p>'
    elif slug:
        if slug in contents:
            heading += (
                f'<div class="actions"><button data-open="markdown">{icon("file")}Edit Markdown</button>'
                + control("edit", "Rename topic", 'data-open="rename"')
                + control("trash", "Delete topic", 'data-open="delete"')
                + "</div>"
            )
            body += topic_dialogs(slug, name, contents[slug], token)
        else:
            heading += "<p>No memories yet. Save one to create this topic.</p>"
    else:
        heading += "<p>Keep the details that matter across AI conversations.</p>"
    body += f'<main><div class="hero">{heading}</div>{composer(token, name)}'
    if entries:
        body += f"""<section><div class="row list-head"><h2>{"Matches" if search else "Recent memories"}</h2>
            <button data-open="context">{icon("copy")}Copy context</button></div>{entries}</section>"""
    elif search:
        message = "No matches. Try a different word or topic." if query else "Enter a search term."
        body += f'<p class="empty">{message} <button id="retry">Search again</button></p>'
    elif not slug:
        body += examples()
    elif slug in contents:
        body += '<p class="empty">No memories yet. Add one above or open the Markdown file.</p>'
    body += f'</main></div>{dialogs(store, names, token)}<div id="toast" role="status">{notice}</div>'
    return layout(title, body)
