"""Small native controller for the loopback editor. No system Python required."""

import os
import sys
import threading
import webbrowser
from pathlib import Path

from jottermem.portable.app import serve
from jottermem.portable.mcp_server import DEFAULT_PATH, PATH_ENV


def main():
    testing = sys.argv[1:] == ["--smoke-test"]
    root = Path(os.environ.get(PATH_ENV, DEFAULT_PATH)).expanduser()
    with serve(str(root), port=0, open_browser=False) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        url = f"http://127.0.0.1:{server.server_port}/"
        try:
            if testing:
                from urllib.request import urlopen

                for asset in ("", "app.js", "app.css", "hills.svg", "icons.svg"):
                    with urlopen(url + asset, timeout=10) as response:
                        if not response.read():
                            raise RuntimeError(f"Missing editor resource: {asset}")
                show_controller(url, root, testing=True)
                (root / "smoke-ok").touch()
            else:
                show_controller(url, root)
        finally:
            server.shutdown()
            thread.join()


def show_controller(url, root, *, testing=False):
    import tkinter as tk
    from tkinter import ttk

    window = tk.Tk()
    window.title("Jottermem")
    frame = ttk.Frame(window, padding=24)
    frame.pack(fill="both", expand=True)
    ttk.Label(frame, text="Jottermem", font=("Georgia", 22, "bold")).pack(anchor="w")
    ttk.Label(frame, text="Your editor is running on this computer.").pack(
        anchor="w", pady=(8, 12)
    )
    address = tk.StringVar(value=url)
    ttk.Entry(frame, textvariable=address, state="readonly", width=38).pack(fill="x")
    ttk.Label(frame, text=f"Local folder\n{root}", wraplength=350).pack(
        anchor="w", pady=15
    )
    ttk.Label(frame, text="Close this window to stop the editor.").pack(
        anchor="w", pady=(0, 16)
    )
    buttons = ttk.Frame(frame)
    buttons.pack(fill="x")
    ttk.Button(buttons, text="Quit", command=window.destroy).pack(side="left")
    ttk.Button(buttons, text="Open editor", command=lambda: webbrowser.open(url)).pack(
        side="right"
    )
    window.after(150, window.destroy if testing else lambda: webbrowser.open(url))
    window.mainloop()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        if "--smoke-test" not in sys.argv:
            from tkinter import messagebox

            messagebox.showerror("Cannot start Jottermem", str(exc))
        raise
