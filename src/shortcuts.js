// Drona's keyboard shortcuts: one list, read by the key handlers, the button hints and tooltips,
// and the "?" overview (ShortcutsHelp), so what is shown always matches what the keys do.
//
// Key specs: "Mod" is Ctrl (⌘ on a Mac); parts are joined with "+", e.g. "Mod+Enter", "Shift+F8".
import { useEffect, useRef } from "react";

export const isMac = () =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");

export const SHORTCUTS = [
  { id: "generate", keys: "Mod+Enter", scope: "Form", label: "Generate the job files" },
  { id: "generateRun", keys: "Mod+Shift+Enter", scope: "Form", label: "Generate and run (stops if the preview has errors)" },
  { id: "nextMissing", keys: "F8", scope: "Form", label: "Go to the next missing required field" },
  { id: "prevMissing", keys: "Shift+F8", scope: "Form", label: "Go to the previous missing required field" },
  { id: "run", keys: "Mod+Enter", scope: "Preview", label: "Run the job" },
  { id: "openManage", keys: "Mod+Enter", scope: "Preview", label: "After a successful run: open the workflow in Manage" },
  { id: "output", keys: "Mod+`", scope: "Preview", label: "Show or fold the output" },
  { id: "back", keys: "Esc", scope: "Preview", label: "Leave fullscreen; in the normal view, minimize the preview" },
  { id: "save", keys: "Mod+S", scope: "Preview", label: "No save needed: edits are kept, and Run writes the files" },
  { id: "help", keys: "?", scope: "Everywhere", label: "Show this list of shortcuts" },
];

export const SCOPES = ["Form", "Preview", "Everywhere"];

const byId = (id) => {
  const entry = SHORTCUTS.find((s) => s.id === id);
  if (!entry) throw new Error(`Unknown shortcut: ${id}`);
  return entry;
};

const parts = (keys) => (keys === "?" ? ["?"] : keys.split("+"));

// What a user reads: "Ctrl+Enter" or "⌘+Enter"
export const keysLabel = (keys) => parts(keys).map((p) => (p === "Mod" ? (isMac() ? "⌘" : "Ctrl") : p)).join("+");
export const shortcutLabel = (id) => keysLabel(byId(id).keys);

// For aria-keyshortcuts, e.g. "Control+Enter Meta+Enter"
export const ariaKeys = (id) => {
  const ps = parts(byId(id).keys).map((p) => (p === "Esc" ? "Escape" : p));
  return ps.includes("Mod")
    ? ["Control", "Meta"].map((m) => ps.map((p) => (p === "Mod" ? m : p)).join("+")).join(" ")
    : ps.join("+");
};

// "Generate (Ctrl+Enter)"
export const withShortcut = (text, id) => `${text} (${shortcutLabel(id)})`;

const keyMatches = (e, key) => {
  if (key === "Esc") return e.key === "Escape";
  if (key === "`") return e.key === "`" || e.code === "Backquote";
  if (key.length === 1) return typeof e.key === "string" && e.key.toLowerCase() === key.toLowerCase();
  return e.key === key;
};

// True when the key event is this shortcut
export const matchesShortcut = (e, id) => {
  if (e.isComposing) return false;
  const ps = parts(byId(id).keys);
  const key = ps[ps.length - 1];
  const wantMod = ps.includes("Mod");
  if (!!(e.ctrlKey || e.metaKey) !== wantMod || e.altKey) return false;
  // "?" is typed with Shift on most layouts, so Shift isn't checked for it
  if (key !== "?" && !!e.shiftKey !== ps.includes("Shift")) return false;
  return keyMatches(e, key);
};

// True while the user is typing: single-key shortcuts ("?") must not fire then
export const isTypingTarget = (target) => {
  if (!target || !target.closest) return false;
  if (target.isContentEditable) return true;
  return !!target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], .cm-editor");
};

// Dialogs that sit on top of other views carry this attribute. A view's shortcuts stay quiet
// while a dialog is open above it (e.g. Esc must close the dialog, not minimize the preview).
export const DIALOG_ATTR = "data-drona-dialog";
export const dialogOpen = () => typeof document !== "undefined" && !!document.querySelector(`[${DIALOG_ATTR}]`);

// Opens the shortcut overview from anywhere (the app bar link, a docs link)
export const SHOW_SHORTCUTS_EVENT = "drona:shortcuts";
export const showShortcuts = () => document.dispatchEvent(new CustomEvent(SHOW_SHORTCUTS_EVENT));

// A keydown listener on the document while `active`. The handler may change on every render;
// the listener is added once per activation.
export function useDocumentKeydown(handler, active = true, capture = false) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return undefined;
    const listener = (e) => ref.current(e);
    document.addEventListener("keydown", listener, capture);
    return () => document.removeEventListener("keydown", listener, capture);
  }, [active, capture]);
}
