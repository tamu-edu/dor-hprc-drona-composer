import React, { useRef } from "react";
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
 * @param {Array<{name: string, label: string}>} missing - visible required fields that are empty
 * @param {Function} onJumpToMissing - called with the field to go to
 * @param {boolean} [keysActive=true] - F8 / Shift+F8 work (off while the preview covers the form)
 */
export default function GenerateBar({ label, onGenerate, missing = [], onJumpToMissing, keysActive = true }) {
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
        <button
          type="button"
          id="job-preview-button"
          className="btn composer-generate-button"
          onClick={onGenerate}
          title={`${withShortcut(label, "generate")} · ${shortcutLabel("generateRun")}: generate and run`}
          aria-keyshortcuts={ariaKeys("generate")}
        >
          {label}
          <span className="composer-generate-arrow" aria-hidden="true">&rarr;</span>
        </button>
      </div>
    </div>
  );
}
