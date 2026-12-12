import React, { useEffect, useRef, useState } from "react";
import { useEnvironment } from "./EnvironmentContext";
import MarkdownText from "../MarkdownText";
import EnvIconImage from "./EnvIcon";

const nameOf = (env) => env.env || env.value || env.label || "";

function InfoIcon() {
  // Drawn, not the U+24D8 character: that one looks different in every font
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="10" cy="6.2" r="1.1" fill="currentColor" />
      <rect x="9.15" y="8.6" width="1.7" height="6" rx="0.85" fill="currentColor" />
    </svg>
  );
}

// The ⓘ button next to the environment switcher and its About card: name, version and the
// environment's credits (its CREDITS.md, or the old manifest author: line). No description:
// the start page already shows it. Opens over the page; an outside click, Esc or another
// environment closes it.
export default function EnvironmentAbout() {
  const { environments, environment } = useEnvironment();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);

  const current = environments.find((env) => nameOf(env) === environment.env && env.src === environment.src)
    || (environment.env ? environment : null);
  const name = current ? nameOf(current) : "";

  useEffect(() => { setOpen(false); }, [environment.env, environment.src]);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        if (buttonRef.current) buttonRef.current.focus();
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!current) return null;
  const label = `About ${name} and credits`;

  return (
    <div className="env-about" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={"env-about-button" + (open ? " open" : "")}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <InfoIcon />
      </button>

      {open && (
        <div className="env-about-card" role="dialog" aria-label={`About ${name}`}>
          <div className="env-about-head">
            <EnvIconImage env={current} className="env-about-icon" />
            <div className="env-about-title">
              <span className="env-about-name">{name}</span>
              <span className="env-about-meta">
                {current.version && <span className="env-about-version">v{current.version}</span>}
                {current.is_user_env && (
                  <span
                    className="env-about-tag"
                    title="Added by a user (imported or own). Its details come from its own files and were not reviewed for this installation."
                  >
                    User
                  </span>
                )}
              </span>
            </div>
          </div>
          {(current.credits || current.author) && (
            <div className="env-about-credits">
              <div className="env-about-section">Credits</div>
              {current.credits
                ? <MarkdownText text={current.credits} />
                : <p>By {current.author}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
