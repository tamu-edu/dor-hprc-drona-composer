import React, { useEffect, useState } from "react";
import {
  DIALOG_ATTR, SCOPES, SHORTCUTS, SHOW_SHORTCUTS_EVENT, isTypingTarget, keysLabel, matchesShortcut,
  useDocumentKeydown,
} from "./shortcuts";

/**
 * The keyboard shortcut overview. Opens on "?" (outside text fields) or the app bar's Shortcuts
 * link (SHOW_SHORTCUTS_EVENT); closes on Esc, ×, or a click outside. It lists SHORTCUTS, so it
 * always shows the keys that actually work.
 */
export default function ShortcutsHelp() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const show = () => setOpen(true);
    document.addEventListener(SHOW_SHORTCUTS_EVENT, show);
    return () => document.removeEventListener(SHOW_SHORTCUTS_EVENT, show);
  }, []);

  // "?" opens it, unless the user is typing or another dialog is open
  useDocumentKeydown((e) => {
    if (open || !matchesShortcut(e, "help") || isTypingTarget(e.target)) return;
    if (document.querySelector(`[${DIALOG_ATTR}]`)) return;
    e.preventDefault();
    setOpen(true);
  });

  // Esc closes it, and only it: capture phase, so the preview's Esc doesn't also minimize
  useDocumentKeydown((e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
  }, open, true);

  if (!open) return null;

  return (
    <div className="drona-shortcuts-overlay" {...{ [DIALOG_ATTR]: "" }} onClick={() => setOpen(false)}>
      <div
        className="drona-shortcuts-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drona-shortcuts-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drona-shortcuts-header">
          <h5 id="drona-shortcuts-title">Keyboard shortcuts</h5>
          <button type="button" className="drona-shortcuts-close" onClick={() => setOpen(false)} aria-label="Close">×</button>
        </div>
        <div className="drona-shortcuts-body">
          {SCOPES.map((scope) => (
            <section key={scope}>
              <h6 className="drona-shortcuts-scope">{scope === "Everywhere" ? "Everywhere" : `In the ${scope.toLowerCase()}`}</h6>
              {SHORTCUTS.filter((s) => s.scope === scope).map((s) => (
                <div className="drona-shortcuts-row" key={s.id}>
                  <span>{s.label}</span>
                  <kbd className="composer-shortcut">{keysLabel(s.keys)}</kbd>
                </div>
              ))}
            </section>
          ))}
          <p className="drona-shortcuts-foot">Press ? anywhere outside a text field to open this list.</p>
        </div>
      </div>
    </div>
  );
}
