---
sidebar_position: 2
---

# Keyboard Shortcuts

Drona's main steps all have keys, so you can fill in a form, generate, check the scripts and run without
reaching for the mouse. On a Mac, use <kbd>⌘</kbd> wherever this page says <kbd>Ctrl</kbd>.

:::tip See them in Drona
Press <kbd>?</kbd> anywhere outside a text field, or click **Shortcuts** in the bar at the top, to see the
list of shortcuts. Buttons also show their keys: next to **Generate**, **Run** and **Open in Manage**, and in the tooltips.
:::

## In the Form

| Keys | What it does |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Enter</kbd> | **Generate** the job files and open the preview. Works from anywhere in the form, including text boxes and code editors. |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd> | **Generate and run**: generate, then run as soon as the preview has loaded. Notes and warnings don't stop it, because they stay visible in the preview. If the preview has errors, it stays open and doesn't run, and the status line says why. The same is in the **▾** menu next to Generate. |
| <kbd>F8</kbd> | Go to the next **missing required field**. Folded cards open to show it. |
| <kbd>Shift</kbd>+<kbd>F8</kbd> | Go to the previous missing required field. |

A plain <kbd>Enter</kbd> never submits the form. In a text box it starts a new line, as usual.

## In the Preview

| Keys | What it does |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Enter</kbd> | **Run** the job. It's the same key as Generate, so <kbd>Ctrl</kbd>+<kbd>Enter</kbd>, a look at the scripts, and <kbd>Ctrl</kbd>+<kbd>Enter</kbd> again takes you from the form to a running job. A preview runs once: while the run is in progress, or after it failed, the key does nothing. |
| <kbd>Ctrl</kbd>+<kbd>Enter</kbd> after a successful run | **Open in Manage**: show the new workflow in Manage mode, for environments that have one. |
| <kbd>Ctrl</kbd>+<kbd>`</kbd> | Show or fold the **output** panel. |
| <kbd>Esc</kbd> | Step back: from fullscreen to the normal window, and from the normal window to **minimized**. Minimizing keeps your edits. Click **Preview** in the bottom right corner to bring the window back. If the editor's search is open, <kbd>Esc</kbd> closes only the search. |
| <kbd>Ctrl</kbd>+<kbd>S</kbd> | Nothing needs saving: your edits stay in the preview, and **Run** writes the files to the job directory. Drona shows a short message instead of the browser's "Save page" dialog. |

Inside the script editors, the usual editor keys work as well: <kbd>Ctrl</kbd>+<kbd>F</kbd> to search,
<kbd>Ctrl</kbd>+<kbd>Z</kbd> to undo, and <kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd> to indent.

## Everywhere

| Keys | What it does |
|---|---|
| <kbd>?</kbd> | Show the list of shortcuts. It works outside text fields; in a text field <kbd>?</kbd> just types a question mark. <kbd>Esc</kbd> closes the list. |

## When Keys Don't Respond

- **A dialog is open.** While a dialog is on top, such as Add file, Required fields or the shortcut list, the
  keys of the view behind it do nothing. Close the dialog first.
- **The browser has the key.** Drona leaves the browser's own keys alone: new tab, close tab, address bar,
  reload, and so on. Some portals and browser extensions take extra keys. If a shortcut does something else
  in your browser, the buttons still do the same thing.
