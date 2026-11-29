import React from "react";

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");

// The key that, with Enter, generates from anywhere in the form
export const shortcutLabel = () => (isMac() ? "⌘+Enter" : "Ctrl+Enter");

// True for the Generate shortcut: Ctrl+Enter (⌘+Enter on a Mac)
export const isGenerateShortcut = (e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;

/**
 * The bar under the form: "N required fields missing" (a click jumps to the first one) and the
 * Generate button with its keyboard shortcut. A component of its own, so it can move into the app
 * bar later without changes.
 *
 * @param {string} label - Generate button text (buttonLabels.preview)
 * @param {Function} onGenerate
 * @param {Array<{name: string, label: string}>} missing - visible required fields that are empty
 * @param {Function} onJumpToMissing - called with the first missing field
 */
export default function GenerateBar({ label, onGenerate, missing = [], onJumpToMissing }) {
  const count = missing.length;
  const names = missing.map((field) => field.label || field.name).join(", ");
  const shortcut = shortcutLabel();

  return (
    <div className="composer-actions">
      <div className="composer-missing-slot">
        {count > 0 && (
          <button
            type="button"
            className="composer-missing"
            onClick={() => onJumpToMissing && onJumpToMissing(missing[0])}
            title={`Still empty: ${names}. Click to go to the first one.`}
          >
            <span className="composer-missing-dot" aria-hidden="true" />
            {count === 1 ? "1 required field missing" : `${count} required fields missing`}
          </button>
        )}
      </div>
      <div className="composer-generate-group">
        <span className="composer-shortcut" aria-hidden="true">{shortcut}</span>
        <button
          type="button"
          id="job-preview-button"
          className="btn composer-generate-button"
          onClick={onGenerate}
          title={`${label} (${shortcut})`}
          aria-keyshortcuts="Control+Enter Meta+Enter"
        >
          {label}
          <span className="composer-generate-arrow" aria-hidden="true">&rarr;</span>
        </button>
      </div>
    </div>
  );
}
