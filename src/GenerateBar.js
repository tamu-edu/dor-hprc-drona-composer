import React, { useEffect, useRef, useState } from "react";
import { ariaKeys, matchesShortcut, shortcutLabel, useDocumentKeydown, withShortcut } from "./shortcuts";

// True for the Generate shortcut: Ctrl+Enter (⌘+Enter on a Mac)
export const isGenerateShortcut = (e) => matchesShortcut(e, "generate");

/**
 * The bar under the form: "N required fields missing" (a click or F8 jumps to the next one) and
 * the Generate button with its keyboard shortcut. A component of its own, so it can move into
 * the app bar later without changes.
 *
 * @param {string} label - Generate button text (buttonLabels.preview)
 * @param {Function} onGenerate
 * @param {Function} [onGenerateRun] - Generate & run; when given, a ▾ next to Generate offers it
 * @param {Array<{name: string, label: string}>} missing - visible required fields that are empty
 * @param {Function} onJumpToMissing - called with the field to go to
 * @param {boolean} [keysActive=true] - F8 / Shift+F8 work (off while the preview covers the form)
 */
export default function GenerateBar({ label, onGenerate, onGenerateRun, missing = [], onJumpToMissing, keysActive = true }) {
  const count = missing.length;
  const names = missing.map((field) => field.label || field.name).join(", ");
  const generateKeys = shortcutLabel("generate");
  const nextKeys = shortcutLabel("nextMissing");

  // F8 / Shift+F8 step through the missing fields, starting with the first
  const position = useRef(-1);
  // A field that gets filled in leaves the list; step back so F8 doesn't skip the one after it
  const lastCount = useRef(count);
  if (count < lastCount.current) position.current = Math.max(-1, position.current - (lastCount.current - count));
  lastCount.current = count;
  const jump = (step) => {
    if (count === 0 || !onJumpToMissing) return;
    const from = position.current >= count ? -1 : position.current;
    const next = from === -1 && step < 0 ? count - 1 : (from + step + count) % count;
    position.current = next;
    onJumpToMissing(missing[next]);
  };
  useDocumentKeydown((e) => {
    const step = matchesShortcut(e, "nextMissing") ? 1 : matchesShortcut(e, "prevMissing") ? -1 : 0;
    if (!step || count === 0) return;
    e.preventDefault();
    jump(step);
  }, keysActive);

  return (
    <div className="composer-actions">
      <div className="composer-missing-slot">
        {count > 0 && (
          <button
            type="button"
            className="composer-missing"
            onClick={() => { position.current = -1; jump(1); }}
            title={`Still empty: ${names}. Click or press ${nextKeys} to go to the next one (Shift+${nextKeys}: previous).`}
            aria-keyshortcuts={ariaKeys("nextMissing")}
          >
            <span className="composer-missing-dot" aria-hidden="true" />
            {count === 1 ? "1 required field missing" : `${count} required fields missing`}
            <span className="composer-missing-key" aria-hidden="true">· {nextKeys}</span>
          </button>
        )}
      </div>
      <div className="composer-generate-group">
        <span className="composer-shortcut" aria-hidden="true">{generateKeys}</span>
        <div className={"composer-split" + (onGenerateRun ? " has-menu" : "")}>
          <button
            type="button"
            id="job-preview-button"
            className="btn composer-generate-button"
            onClick={onGenerate}
            title={withShortcut(label, "generate")}
            aria-keyshortcuts={ariaKeys("generate")}
          >
            {label}
            <span className="composer-generate-arrow" aria-hidden="true">&rarr;</span>
          </button>
          {onGenerateRun && <GenerateMenu label={label} onGenerate={onGenerate} onGenerateRun={onGenerateRun} />}
        </div>
      </div>
    </div>
  );
}

/**
 * The ▾ part of the Generate button: a small menu with Generate (the default, same as the big
 * button) and Generate & run. Opens upwards (the bar sits at the bottom). ↑/↓ move, Enter picks,
 * Esc or a click outside closes.
 */
function GenerateMenu({ label, onGenerate, onGenerateRun }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (!open) return undefined;
    itemRefs.current[0]?.focus({ preventScroll: true });
    const onDown = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const items = [
    { text: label, keys: shortcutLabel("generate"), run: onGenerate },
    { text: `${label} & run`, keys: shortcutLabel("generateRun"), run: onGenerateRun,
      hint: "Runs as soon as the preview has loaded; stops if it has errors" },
  ];
  const pick = (item) => { setOpen(false); item.run(); };

  const onKeyDown = (e) => {
    if (!open) return;
    const index = itemRefs.current.indexOf(document.activeElement);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      rootRef.current?.querySelector(".composer-split-caret")?.focus({ preventScroll: true });
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      itemRefs.current[(index + step + items.length) % items.length]?.focus({ preventScroll: true });
    }
  };

  return (
    <div className="composer-split-menu-root" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="btn composer-generate-button composer-split-caret"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More ways to generate"
        title="More ways to generate"
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="composer-split-menu" role="menu">
          {items.map((item, i) => (
            <button
              key={item.text}
              type="button"
              role="menuitem"
              className="composer-split-item"
              ref={(el) => { itemRefs.current[i] = el; }}
              title={item.hint}
              onMouseEnter={(e) => e.currentTarget.focus({ preventScroll: true })}
              onClick={() => pick(item)}
            >
              <span>{item.text}</span>
              <kbd className="composer-shortcut">{item.keys}</kbd>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
