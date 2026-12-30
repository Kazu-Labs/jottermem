"""Server-rendered views for the local editor. User text stays plain text."""

from __future__ import annotations

import json
import re
from html import escape as esc

from .format import iter_facts, slugify
from .library import profile_revision, reference
from .semantic import SemanticSearch
from .setup import _mcp_config_snippet
from .store import PortableStore, revision

NOTICES = {
    "added": "Memory saved",
    "disconnected": "Browser access removed",
    "duplicate": "Already saved in this topic",
    "saved": "Changes saved",
    "profile": "Profile saved",
    "unlinked": "Profile removed",
    "restored": "Restored",
    "purged": "Permanently deleted",
    "imported": "Imported",
    "removed": "Memory moved to Trash",
    "deleted": "Topic moved to Trash",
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


def sidebar(
    topics: dict[str, str],
    active: str,
    query: str,
    profiles: dict,
    semantic: bool,
    related: bool,
) -> str:
    links = ""
    for slug, name in topics.items():
        current = 'aria-current="page"' if active == slug else ""
        links += f"""<a href="/topic/{slug}" {current}>
          {icon("folder")}<span>{esc(name)}</span></a>"""
    if not links:
        links = '<p class="hint">Group memories by topic as you save them.</p>'

    def link(key: str, url: str, symbol: str, label: str) -> str:
        selected = 'aria-current="page"' if key == active else ""
        return f'<a href="{url}" {selected}>{icon(symbol)}<span>{esc(label)}</span></a>'

    profile_links = "".join(
        link("/profiles/" + uid, "/profiles/" + uid, "profile", profile["name"])
        for uid, profile in sorted(
            profiles.items(), key=lambda x: x[1]["name"].casefold()
        )
    )
    toggle = ""
    if semantic:
        checked = "checked" if related else ""
        toggle = f'<label class="semantic"><input type="checkbox" name="related" value="1" {checked}>Search by meaning</label>'

    return f"""<aside id="sidebar" aria-label="Library">
      <a href="/" class="brand">{icon("logo")}Jottermem</a>
      <form action="/search" role="search">{icon("search")}
        <input name="q" type="search" aria-label="Search memories" placeholder="Search memories"
               value="{esc(query)}" required><kbd>/</kbd>
        {toggle}
      </form>
      <nav>{link("", "/", "stack", "All memories")}
        {link("/pinned", "/pinned", "pin", "Pinned")}
        <div class="label">Profiles<a class="icon" href="/profiles/new" aria-label="New profile" title="New profile">{icon("plus")}</a></div>
        {profile_links or '<a class="profile-start" href="/profiles/new">Create a profile</a>'}
        <div class="label">Topics {control("plus", "New topic", 'data-open="choose"')}</div>
        {links}
      </nav>
      <footer>
        <button data-open="import">{icon("import")}Import memories</button>
        {link("/trash", "/trash", "trash", "Trash")}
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
        <h2>Try an example</h2>
        <p class="guide">Choose a card to edit it before saving.</p><div class="cards">{cards}</div></section>"""


def render_entries(
    contents: dict[str, str],
    names: dict[str, str],
    query: str,
    pins: set[str],
    members: set[str] | None,
    scores: dict[str, float] | None,
) -> str:
    entries = []
    pattern = re.compile(re.escape(query), re.IGNORECASE) if query else None
    for slug, content in contents.items():
        version = revision(content)
        for fact in iter_facts(content):
            key = reference(slug, fact.text)
            if members is not None and key not in members:
                continue
            if scores is not None and key not in scores:
                continue
            if (
                scores is None
                and pattern
                and not (pattern.search(fact.text) or pattern.search(names[slug]))
            ):
                continue
            text = esc(fact.text)
            if pattern:
                parts = []
                pos = 0
                for match in pattern.finditer(fact.text):
                    parts.extend(
                        [
                            esc(fact.text[pos : match.start()]),
                            f"<mark>{esc(match[0])}</mark>",
                        ]
                    )
                    pos = match.end()
                text = "".join(parts) + esc(fact.text[pos:])
            name = esc(names[slug])
            date = esc(fact.timestamp)
            pinned = key in pins
            label = "Unpin memory" if pinned else "Pin memory"
            item = f"""<article data-ref="{key}" data-slug="{slug}" data-line="{fact.line}" data-revision="{version}">
              <div class="meta"><a href="/topic/{slug}" aria-label="in {name}">{icon("folder")}{name}</a>
              <time datetime="{date}">{date[:10]}</time></div>
              <p>{text}</p><div class="tools">
              <button class="icon" type="button" title="{label}" aria-label="{label}" aria-pressed="{str(pinned).lower()}" data-pin>{icon("pin")}</button>
              {control("copy", "Copy memory", "data-copy")}
              {control("edit", "Edit memory", 'data-open="edit"')}
              {control("trash", "Delete memory", 'data-open="remove"')}</div></article>"""
            entries.append(
                (
                    scores[key] if scores is not None else float(pinned),
                    fact.timestamp,
                    fact.line,
                    item,
                )
            )
    entries.sort(key=lambda entry: entry[:-1], reverse=True)
    return "".join(entry[-1] for entry in entries)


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
            "Move topic to Trash?",
            f"""
          <form action="{path}/delete" method="post">{token}{version}
          <p>You can restore <strong>{esc(name)}</strong> and its Markdown file from Trash.</p>
          <button class="danger">Move to Trash</button></form>""",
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
        "import",
        "Import memories",
        f"""
       <form method="post" action="/import/preview" id="import-form">{token}
       <p>Choose a Markdown or text file, or paste notes below. Review them before saving.</p>
       <label class="file-pick">{icon("file")}Choose file<input type="file" accept=".txt,.md,.markdown,text/plain,text/markdown"></label>
       <textarea name="raw" rows="5" placeholder="One memory per line" aria-label="Notes to import" required></textarea>
       <label>Save to topic<input name="topic" required maxlength="100" list="topics" value="General"></label>
       <datalist id="topics">{"".join(f'<option value="{esc(n)}"></option>' for n in names.values())}</datalist>
       <p class="guide">Up to 500 notes · 256 KB · Duplicates skipped</p>
       <button class="primary">Review import</button></form>""",
    )
    result += dialog(
        "choose",
        "Choose a topic",
        f"""
       <div class="choices">{choices}</div>
       <form id="new-topic"><label>New topic<input name="name" placeholder="e.g. Travel plans"
         maxlength="100" required pattern=".*[a-zA-Z0-9].*" title="Include a letter A–Z or number"></label>
         <p>The topic is created when you save a memory.</p><button class="primary">Use topic</button></form>""",
    )
    connected = bool(store._read_index().get("browser", {}).get("grants"))
    browser_help = (
        f"""<h3>Browser connected</h3>
        <p>Saved memories and deletions sync both ways. Keep the editor running to receive changes. Pins and profiles stay here.</p>
        <form method="post" action="/extension/disconnect">{token}
        <button>Disconnect all browsers</button></form>
        <p>Existing browser and device copies will remain.</p>"""
        if connected
        else """<h3>Use one library</h3><p>Open the Jottermem extension on this page and choose <strong>Connect library</strong>. Notes from your chats will appear here automatically.</p>"""
    )
    result += dialog(
        "folder",
        "Your local folder",
        f"""
        <p>Memories live in plain Markdown files on this computer. Back up the whole folder, including index.json.</p>
        <code>{esc(str(root))}</code><button data-copy="code">{icon("copy")}Copy path</button>
        <p>Anyone with access to these files can read them. A synced folder may also send them to your cloud provider.</p>{browser_help}""",
    )
    result += dialog(
        "connect",
        "Use memories with AI",
        f"""
        <p>For any chat, copy a memory or use <strong>Copy context</strong> to preview the current list before sharing.</p>
        {browser_help}
        <h3>Connect a local MCP client</h3>
        <p>Install once with Python 3.11 or newer.</p>
        <code>python -m pip install "jottermem[mcp]"</code>
        <label>Assistant
        <select id="mcp-client">
          <option value="generic">Other MCP client (JSON)</option>
          <option value="desktop">Claude Desktop</option>
          <option value="claude">Claude Code</option>
          <option value="codex">Codex</option>
          <option value="cursor">Cursor</option>
        </select></label>
        <label>Memory mode
        <select id="memory-mode" aria-describedby="mode-help">
          <option value="manual">Manual</option>
          <option value="smart" selected>Smart · Recommended</option>
          <option value="automatic">Automatic</option>
        </select></label>
        <p id="mode-help" aria-live="polite">Recall related notes and save clear preferences and decisions. Review uncertain details first.</p>
        <label class="check"><input type="checkbox" id="readonly">Read only</label>
        <label class="check"><input type="checkbox" id="restrict">Limit topics</label>
        <div id="scope" hidden>{"".join(f'<label class="check"><input type="checkbox" value="{s}">{esc(n)}</label>' for s, n in names.items())}</div>
        <p>Your assistant decides when to call tools. Modes guide behavior. Use Read only and Limit topics to enforce access.</p>
        <p id="config-guide" aria-live="polite">Merge this configuration into your client’s MCP settings, then restart the client.</p>
        <pre>{snippet}</pre><button data-copy="pre">{icon("copy")}Copy config</button>""",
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
        <div class="row"><span id="summary" aria-live="polite"></span><button id="choose-all" type="button">Clear all</button></div>
        <div class="selection"></div>
        <label class="preview">Clipboard preview<textarea rows="3" aria-label="Context to copy"></textarea></label>
        <p id="edit-hint" hidden>Edits only affect this copy. <button id="reset-preview">Reset preview</button></p>
        <div class="row share-actions">
          <button data-open="save-profile">{icon("profile")}Save as profile</button>
          <button class="primary" data-copy="textarea">{icon("copy")}Copy to clipboard</button>
        </div>""",
    )
    result += dialog(
        "save-profile",
        "Save as profile",
        f"""
      <form action="/profile/save" method="post">{token}
      <p>Reuse this selection across chats. Editing a memory in the editor also updates it in your profile.</p>
      <label>Profile name<input name="name" placeholder="e.g. Coding" maxlength="60" required autofocus></label>
      <div id="profile-refs"></div><button class="primary">Save profile</button></form>""",
    )
    for action, title, body in [
        (
            "edit",
            "Edit memory",
            (
                '<textarea name="text" aria-label="Memory" rows="4" required autofocus></textarea>'
                '<button class="primary">Save changes</button>'
            ),
        ),
        (
            "remove",
            "Move memory to Trash?",
            '<p></p><button class="danger">Move to Trash</button>',
        ),
    ]:
        result += dialog(
            action,
            title,
            f"""<form method="post">{token}
            <input type="hidden" name="line"><input type="hidden" name="revision">{body}</form>""",
        )
    return result


def check_row(field: str, key: str, text: str, topic: str, checked: bool) -> str:
    return f"""<label class="choice"><input type="checkbox" name="{field}" value="{esc(key)}" {"checked" if checked else ""}>
       <span>{esc(text)}</span><small>{esc(topic)}</small></label>"""


def import_preview(
    store: PortableStore, csrf: str, topic: str, notes: list[str]
) -> str:
    existing = {f.text.casefold() for f in iter_facts(store.read(topic) or "")}
    rows = "".join(
        check_row("note", n, n, "", True) for n in notes if n.casefold() not in existing
    )
    destination = next(
        (t.topic for t in store.list_topics() if t.slug == slugify(topic)), topic
    )
    if not rows:
        return error_page("These memories already exist in this topic.")
    return layout(
        "Review import",
        f"""<main class="review"><a class="brand" href="/">{icon("logo")}Jottermem</a>
    <h1>Review import</h1><p>Choose what to add to <strong>{esc(destination)}</strong>. Duplicates are hidden.</p>
    <form method="post" action="/import" class="check-form">
    <input type="hidden" name="csrf_token" value="{csrf}"><input type="hidden" name="topic" value="{esc(topic)}">
    <div class="selection">{rows}</div>
    <div class="row"><a href="/">Cancel</a><span class="count"></span><button class="primary">Import memories</button></div>
    </form></main>""",
    )


def starter_form(token: str, name: str, taken: set[str]) -> str:
    return f"""<form id="starter" method="post" action="/profile/start" autocomplete="off" data-taken="{esc(json.dumps(sorted(taken)))}">{token}
    <label>Profile name<input name="name" required maxlength="60" value="{esc(name)}"></label>
    <label>What are you working on?
      <input name="note" maxlength="400" placeholder="I’m learning Python to automate my weekly reports."></label>
    <label>What should the assistant know?
      <input name="note" maxlength="400" placeholder="I know spreadsheets but I’m new to code."></label>
    <label>How should it respond?
      <input name="note" maxlength="400" placeholder="Show a short example, then give me a practice problem."></label>
    <div class="row"><button type="button" id="example">Use example</button>
      <button class="primary">Save profile</button></div>
    <p class="guide">Each answer becomes a memory in a new local topic with the same name.</p>
    </form>"""


def profile_form(
    token: str, uid: str, profile: dict, names: dict, contents: dict
) -> str:
    members = set(profile.get("members", []))
    rows = ""
    for slug, content in contents.items():
        for fact in iter_facts(content):
            key = reference(slug, fact.text)
            rows += check_row("member", key, fact.text, names[slug], key in members)
    if not rows:
        return '<p class="empty">Save a memory first, then build a profile from your notes. <a href="/">Add a memory</a></p>'
    return f"""<form action="/profile/save" method="post" class="check-form">{token}
    <input type="hidden" name="uid" value="{uid}"><input type="hidden" name="version" value="{profile_revision(profile)}">
    <label>Profile name<input name="name" required maxlength="60" value="{esc(profile.get("name", ""))}" placeholder="e.g. Coding"></label>
    <div class="selection">{rows}</div>
    <div class="row"><a href="{("/profiles/" + uid) if uid else "/"}">Cancel</a>
    <span class="count"></span><button class="primary">Save profile</button></div></form>"""


def trash_list(trash: dict, token: str) -> str:
    rows = ""
    for uid, item in sorted(trash.items(), key=lambda p: p[1]["date"], reverse=True):
        topic = esc(item["topic"])
        label = "Topic" if item["kind"] == "topic" else "Memory"
        text = (
            item["content"]
            if item["kind"] == "topic"
            else next(iter_facts(item["content"])).text
        )
        rows += f"""<div class="discard"><small>{label} · {topic} · {esc(item["date"][:10])}</small>
        <p>{esc(text)}</p><form class="actions" action="/restore" method="post">{token}
        <input type="hidden" name="uid" value="{uid}"><button>{icon("undo")}Restore</button>
        <button formaction="/purge" data-purge>Delete forever</button></form></div>"""
    return rows or '<p class="empty">Trash is empty.</p>'


def render(
    store: PortableStore,
    csrf: str,
    path: str,
    params: dict[str, list[str]],
    semantic: SemanticSearch | None = None,
) -> str:
    names = {info.slug: info.topic for info in store.list_topics()}
    library = store.library()
    profiles = library["profiles"]
    pins = set(library["pins"])
    search = path == "/search"
    slug = path.split("/")[-1] if path.startswith("/topic/") else ""
    query = params.get("q", [""])[0].strip() if search else ""
    related = semantic is not None and params.get("related") == ["1"]
    name = names.get(slug, slug or "General")
    token = f"<input type='hidden' name='csrf_token' value='{csrf}'>"
    if slug:
        token += '<input type="hidden" name="scoped" value="1">'
    contents = {
        key: store.read(key) or ""
        for key in names
        if path != "/trash" and (not slug or key == slug)
    }
    active = slug or ("" if path == "/" else path)
    body = (
        sidebar(names, active, query, profiles, semantic is not None, related)
        + '<div class="page">'
        + toolbar()
    )
    title = "Your memories"
    intro = "<p>Save the details you repeat. Copy what you need into any AI chat.</p>"
    main = ""
    members = None
    scores = None
    heading = "Recent memories"
    if path == "/trash":
        title = "Trash"
        intro = (
            "<p>Deleted notes stay in this folder until you delete them forever.</p>"
        )
        main = trash_list(library["trash"], token)
    elif path == "/pinned":
        title = "Pinned"
        intro = "<p>Your go-to memories, ready to reuse.</p>"
        members = pins
        heading = "Pinned memories"
    elif path == "/profiles/start" or (
        path == "/profiles/new"
        and not any(any(iter_facts(c)) for c in contents.values())
    ):
        title = "Build a starter profile"
        intro = "<p>Answer one or more questions. You’ll review what to copy into your chat.</p>"
        taken = set(names) | {slugify(p["name"]) for p in profiles.values()}
        default = "About me"
        number = 1
        while slugify(default) in taken:
            number += 1
            default = f"About me {number}"
        main = starter_form(token, default, taken)
    elif path.startswith("/profiles/"):
        uid = path.split("/")[2]
        if uid == "new":
            uid = ""
        elif uid not in profiles:
            return error_page("This profile no longer exists.")
        profile = profiles.get(uid, {})
        if not uid or path.endswith("/edit"):
            title = "Edit profile" if uid else "New profile"
            intro = "<p>Pick memories from any topic to reuse together.</p>"
            if not uid:
                intro += (
                    '<p><a href="/profiles/start">Start with guided questions</a></p>'
                )
            main = profile_form(token, uid, profile, names, contents)
        else:
            title = profile["name"]
            # Keep the original selection order when copying the profile again.
            scores = {ref: -float(i) for i, ref in enumerate(profile["members"])}
            members = set(scores)
            heading = "Profile memories"
            intro = f"""<p>Choose Copy context to review these memories and paste them into a chat.</p>
            <div class="actions"><a href="{path}/edit">{icon("edit")}Edit profile</a>
            {control("trash", "Remove profile", 'data-open="drop-profile"')}</div>"""
            body += dialog(
                "drop-profile",
                "Remove profile?",
                f"""<form action="/profile/delete" method="post">
            {token}<input type="hidden" name="uid" value="{uid}">
            <input type="hidden" name="version" value="{profile_revision(profile)}">
            <p>Only this selection will be removed. Your memories will stay in their topics.</p>
            <button class="danger">Remove profile</button></form>""",
            )
    elif search:
        title = "Search results"
        intro = f'<p>Results for “{esc(query)}” · <a href="/">Clear search</a></p>'
        heading = "Matches"
        if related and semantic:
            scores = semantic.rank(
                query,
                {
                    reference(s, f.text): f.text
                    for s, c in contents.items()
                    for f in iter_facts(c)
                },
            )
            heading = "Related memories"
    elif slug:
        title = name
        if slug in contents:
            intro = (
                f'<div class="actions"><button data-open="markdown">{icon("file")}Edit Markdown</button>'
                + control("edit", "Rename topic", 'data-open="rename"')
                + control("trash", "Delete topic", 'data-open="delete"')
                + "</div>"
            )
            body += topic_dialogs(slug, name, contents[slug], token)
        else:
            intro = "<p>Save a memory to create this topic.</p>"
    if not main:
        if path == "/" or slug:
            main += composer(token, name)
        entries = (
            render_entries(contents, names, query, pins, members, scores)
            if not search or query
            else ""
        )
        if entries:
            if (
                path == "/"
                and sum(1 for c in contents.values() for _ in iter_facts(c)) == 1
            ):
                main += '<p class="guide next">Next, choose <strong>Copy context</strong> to review your note and paste it into a chat.</p>'
            main += f"""<section><div class="row list-head"><h2>{heading}</h2>
            <button data-open="context">{icon("copy")}Copy context</button></div>{entries}</section>"""
        elif search:
            message = (
                "No matches. Try a different word or topic."
                if query
                else "Enter a search term."
            )
            main += f'<p class="empty">{message} <button id="retry">Search again</button></p>'
        elif path == "/":
            main += f"""<div class="start-links">
                <a href="/profiles/start">{icon("profile")}Build a starter profile</a>
                <button data-open="import">{icon("file")}Import notes</button>
            </div>"""
            main += examples()
        elif path == "/pinned":
            main = '<p class="empty">Select the pin beside a memory to keep it here. <a href="/">See all memories</a></p>'
        elif members is not None:
            main = '<p class="empty">No matching memories. Edit this profile to choose new ones.</p>'
        else:
            main += '<p class="empty">No memories yet. Add one above or open the Markdown file.</p>'
    body += (
        f'<main><div class="hero"><h1>{esc(title)}</h1>{intro}</div>{main}</main></div>'
    )
    body += '<button id="browser-refresh" hidden>Library updated · Refresh</button>'
    code = params.get("notice", [""])[0]
    notice = NOTICES.get(code, "")
    count = params.get("count", [""])[0]
    if code == "imported" and re.fullmatch(r"[0-9]{1,3}", count):
        notice += f" {count} " + ("memory" if count == "1" else "memories")
    undo = params.get("undo", [""])[0]
    if code in ("removed", "deleted") and undo in library["trash"]:
        notice += f'<form action="/restore" method="post">{token}<input type="hidden" name="uid" value="{undo}"><button>Undo</button></form>'
    body += (
        dialogs(store, names, token) + f'<div id="toast" role="status">{notice}</div>'
    )
    return layout(title, body)
