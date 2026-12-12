/**
 * @name Module
 * @description A module selection component: pick a toolchain, search its modules and add them. One row
 * (toolchain, search, Add); a click on a suggestion or Enter adds it; ↑/↓ move through the suggestions and
 * Esc closes them. A name that is not in the toolchain's module list is not added silently: an inline
 * message offers "Add anyway" (for modules from your own module path, or a database that is behind).
 * The selected modules are badges with a × and load in the order shown; the toolchain is shown as the
 * first badge. Changing the toolchain removes the selected modules (they belong to the old toolchain).
 * The environment creator must set `module_db_root` to a directory the OOD host can read; Drona has no default for it.
 * A toolchain value is the toolchain's module name, e.g. `foss/2024a`, and `""` means no toolchain. Its database is
 * `<module_db_root>/<value>.sqlite3`, e.g. `foss/2024a.sqlite3`; the default (no toolchain) is `modules.sqlite3`.
 * The first module a user adds is preceded by the chosen toolchain, so `foss/2024a` is loaded before it.
 * Without a toolchains list, the dropdown shows the non-empty databases found under `module_db_root`, so each
 * cluster offers what its OOD host has; if the directory is missing, the dropdown is empty. Older values such as
 * `modules-foss/2024a` and `modules`, and databases in `modules-foss/` directories, still work.
 * The Generic environment's `configuration/README` describes how to build the databases with
 * `generate_modules_db.py`. The shared `drona_module_picker.json` component has no `module_db_root`
 * either: an environment that uses it sets the key next to its `$ref`.
 *
 * @example
 * // Module selection; toolchains are listed from the databases under module_db_root
 * {
 *   "type": "module",
 *   "name": "moduleList",
 *   "label": "Module",
 *   "value": "gcc/9.3.0 openmpi/4.0.5",
 *   "module_db_root": "/path/readable/by/ood/modules",
 *   "toolchainName": "toolchain",
 *   "help": "Search and select software modules for your environment"
 * }
 *
 * @example
 * // Pinned toolchain list (value = toolchain module name, "" = none)
 * {
 *   "type": "module",
 *   "name": "moduleList",
 *   "module_db_root": "/path/readable/by/ood/modules",
 *   "toolchains": [
 *     { "label": "No toolchain (default)", "value": "" },
 *     { "label": "foss/2024a", "value": "foss/2024a" }
 *   ]
 * }
 *
 * @property {string} name - Input field name, used for form submission
 * @property {string} [label] - Display label for the field
 * @property {string} [value] - Default/initial value as space-separated list of modules
 * @property {Array} [toolchains] - Toolchain options, each with value (the toolchain module name, "" for none) and
 *   an optional label (defaults to the value). Omit it to list the toolchains that have a database under
 *   module_db_root; set it to pin a fixed list.
 * @property {string} [toolchainName="toolchain"] - Name for the toolchain select input
 * @property {string} [help] - Help text displayed below the input
 * @property {string} module_db_root - Directory that holds the module databases. Set by the environment creator; no default.
 */

import React, { useEffect, useRef, useState } from "react";
import FormElementWrapper from "../utils/FormElementWrapper";

// A toolchain value is the toolchain's module name ("foss/2024a"); "" = none.
// Older schemas used "modules-foss/2024a" and "modules"; read those the same way.
const LEGACY_TOOLCHAIN_PREFIX = "modules-";
const SEARCH_DELAY_MS = 300;

function toolchainModule(value) {
  const v = (value || "").trim();
  if (v === "modules") return "";
  return v.startsWith(LEGACY_TOOLCHAIN_PREFIX) ? v.slice(LEGACY_TOOLCHAIN_PREFIX.length) : v;
}

const splitModules = (value) => (value || "").trim().split(/\s+/).filter(Boolean);

// The form value: the toolchain module first (only once a module is added), then the modules in order
function formValue(toolchain, modules) {
  if (modules.length === 0) return "";
  const tc = toolchainModule(toolchain);
  return (tc ? [tc, ...modules] : modules).join(" ");
}

// A saved value (Recreate, defaults) back into toolchain + modules: a leading toolchain module that is
// in the list selects that toolchain
function parseValue(value, toolchains) {
  const tokens = splitModules(value);
  const match = tokens.length > 0 && toolchains.find((tc) => toolchainModule(tc.value) && toolchainModule(tc.value) === tokens[0]);
  return match ? { toolchain: match.value, modules: tokens.slice(1) } : { toolchain: null, modules: tokens };
}

let idCounter = 0;

function Module(props) {
  const moduleDbRoot = props.module_db_root || "";
  const hasStaticToolchains = Array.isArray(props.toolchains) && props.toolchains.length > 0;
  const [toolchains, setToolchains] = useState(hasStaticToolchains ? props.toolchains : []);
  const [toolchain, setToolchain] = useState("");
  const [modules, setModules] = useState(() => splitModules(props.value));
  const [searchTerm, setSearchTerm] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [active, setActive] = useState(-1);
  // {text, unlisted?}: a name that is not in the list (with "Add anyway") or what a toolchain change removed
  const [notice, setNotice] = useState(null);

  const inputRef = useRef(null);
  const rootRef = useRef(null);
  const timerRef = useRef(null);
  const abortRef = useRef(null);
  const lastValueRef = useRef(props.value || "");
  const [listId] = useState(() => `module-suggestions-${++idCounter}`);

  // Toolchains: the schema's fixed list, or the databases found under module_db_root
  useEffect(() => {
    if (hasStaticToolchains) {
      setToolchains(props.toolchains);
      return undefined;
    }
    let cancelled = false;
    let url = `${document.dashboard_url}/jobs/composer/modules/toolchains`;
    if (moduleDbRoot) url += `?module_db_root=${encodeURIComponent(moduleDbRoot)}`;
    fetch(url)
      .then((response) => response.json())
      .then((data) => { if (!cancelled) setToolchains(data.data || []); })
      .catch((error) => {
        console.error("Error fetching toolchains:", error);
        if (!cancelled) setToolchains([]);
      });
    return () => { cancelled = true; };
  }, [hasStaticToolchains, props.toolchains, moduleDbRoot]);

  // A value from outside (initial value, Recreate) into toolchain + modules, again once the toolchains
  // are known; our own changes come back as the same value and are skipped. One effect, so the
  // toolchain from the value isn't overwritten by the "first in the list" fallback.
  const parsedToolchainsRef = useRef(null);
  useEffect(() => {
    const value = props.value || "";
    if (value === lastValueRef.current && parsedToolchainsRef.current === toolchains) return;
    lastValueRef.current = value;
    parsedToolchainsRef.current = toolchains;
    const parsed = parseValue(value, toolchains);
    setModules(parsed.modules);
    setToolchain((current) => {
      if (parsed.toolchain !== null) return parsed.toolchain;
      if (toolchains.length === 0 || toolchains.some((tc) => tc.value === current)) return current;
      return toolchains[0].value;
    });
  }, [props.value, toolchains]);

  useEffect(() => {
    const onDocMouseDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      clearTimeout(timerRef.current);
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  function commit(nextToolchain, nextModules) {
    setModules(nextModules);
    const value = formValue(nextToolchain, nextModules);
    lastValueRef.current = value;
    if (props.onChange) props.onChange(props.index, value);
  }

  async function search(query, tc = toolchain) {
    if (abortRef.current) abortRef.current.abort();
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    abortRef.current = controller;
    let url = `${document.dashboard_url}/jobs/composer/modules?query=${encodeURIComponent(query)}&toolchain=${encodeURIComponent(tc)}`;
    if (moduleDbRoot) url += `&module_db_root=${encodeURIComponent(moduleDbRoot)}`;
    const response = await fetch(url, controller ? { signal: controller.signal } : undefined);
    const data = await response.json();
    return data.data || [];
  }

  function handleInputChange(e) {
    const query = e.target.value;
    setSearchTerm(query);
    setNotice(null);
    setActive(-1);
    clearTimeout(timerRef.current);
    if (!query.trim()) {
      setSuggestions([]);
      setIsOpen(false);
      setIsLoading(false);
      return;
    }
    setIsOpen(true);
    setIsLoading(true);
    timerRef.current = setTimeout(async () => {
      try {
        setSuggestions(await search(query.trim()));
      } catch (error) {
        if (error && error.name === "AbortError") return;
        console.error("Error fetching suggestions:", error);
        setSuggestions([]);
      }
      setIsLoading(false);
    }, SEARCH_DELAY_MS);
  }

  function resetSearch() {
    clearTimeout(timerRef.current);
    setSearchTerm("");
    setSuggestions([]);
    setIsOpen(false);
    setIsLoading(false);
    setActive(-1);
    if (inputRef.current) inputRef.current.focus();
  }

  function addModule(name) {
    const module = (name || "").trim();
    if (!module) return;
    if (modules.includes(module)) {
      setNotice({ text: `${module} is already added.` });
    } else {
      commit(toolchain, [...modules, module]);
      setNotice(null);
    }
    resetSearch();
  }

  // Add: a suggestion as is; a typed name only if the toolchain has it, else offer "Add anyway"
  async function handleAdd() {
    const term = searchTerm.trim();
    if (!term) return;
    if (active >= 0 && suggestions[active]) {
      addModule(suggestions[active]);
      return;
    }
    let listed = suggestions.includes(term);
    if (!listed) {
      try {
        listed = (await search(term)).includes(term);
      } catch (error) {
        listed = false;
      }
    }
    if (listed) {
      addModule(term);
    } else {
      setIsOpen(false);
      setNotice({ text: `No module ${term} in ${toolchainLabel(toolchain)}.`, unlisted: term });
    }
  }

  function handleKeyDown(e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!isOpen || suggestions.length === 0) return;
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + suggestions.length) % suggestions.length);
    } else if (e.key === "Escape") {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
        setActive(-1);
      }
    } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
      // Enter adds; Ctrl/⌘+Enter goes on to the form (Generate)
      e.preventDefault();
      e.stopPropagation();
      handleAdd();
    }
  }

  function toolchainLabel(value) {
    const tc = toolchains.find((t) => t.value === value);
    return (tc && tc.label) || toolchainModule(value) || "the default modules";
  }

  // The modules belong to the old toolchain, so a change removes them
  function handleToolchain(event) {
    const next = event.target.value;
    setToolchain(next);
    if (modules.length > 0) {
      setNotice({ text: `Toolchain changed: removed ${modules.join(", ")}.` });
      commit(next, []);
    } else {
      setNotice(null);
    }
    resetSearch();
  }

  const toolchainBadge = modules.length > 0 ? toolchainModule(toolchain) : "";
  const value = formValue(toolchain, modules);
  const placeholder = toolchainModule(toolchain) ? `Search ${toolchainModule(toolchain)} modules…` : "Search modules…";
  const showList = isOpen && searchTerm.trim() !== "";

  return (
    <FormElementWrapper labelOnTop={props.labelOnTop} name={props.name} label={props.label} help={props.help}>
      <div className="module-widget" ref={rootRef}>
        <div className="input-group module-search-row">
          {toolchains.length > 0 && (
            <select
              name={props.toolchainName}
              className="custom-select module-toolchain"
              onChange={handleToolchain}
              value={toolchain}
              aria-label="Toolchain"
              title="Toolchain: decides which modules the search finds"
            >
              {toolchains.map((tc) => (
                <option key={tc.value} value={tc.value}>{tc.label || tc.value || "No toolchain (default)"}</option>
              ))}
            </select>
          )}
          <input
            ref={inputRef}
            className="form-control"
            value={searchTerm}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            autoComplete="off"
            placeholder={placeholder}
            role="combobox"
            aria-label="Search modules"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          />
          <div className="input-group-append">
            <button type="button" className="btn btn-primary maroon-button module-add" onClick={handleAdd} disabled={!searchTerm.trim()}>
              Add
            </button>
          </div>
          {showList && (
            <div id={listId} role="listbox" className="module-suggestions" aria-label="Matching modules">
              {isLoading && suggestions.length === 0 && <div className="module-suggestion-status">Searching…</div>}
              {!isLoading && suggestions.length === 0 && <div className="module-suggestion-status">No matching modules</div>}
              {suggestions.map((suggestion, index) => (
                <div
                  key={suggestion}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className={"module-suggestion" + (index === active ? " active" : "")}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addModule(suggestion)}
                  onMouseEnter={() => setActive(index)}
                >
                  {suggestion}
                </div>
              ))}
            </div>
          )}
        </div>

        {notice && (
          <div className="module-notice" role="status">
            {notice.text}
            {notice.unlisted && (
              <>
                {" "}
                <button type="button" className="btn btn-link btn-sm module-notice-action" onClick={() => addModule(notice.unlisted)}>
                  Add anyway
                </button>
              </>
            )}
          </div>
        )}

        <input type="hidden" name={props.name} value={value} />

        {modules.length > 0 && (
          <div className="module-badges">
            {toolchainBadge && (
              <span className="module-badge module-badge-toolchain" title="Loaded first; change it with the toolchain dropdown">
                {toolchainBadge} <span className="module-badge-kind">toolchain</span>
              </span>
            )}
            {modules.map((module) => (
              <span key={module} className="module-badge">
                {module}
                <button
                  type="button"
                  className="module-badge-remove"
                  onClick={() => commit(toolchain, modules.filter((m) => m !== module))}
                  aria-label={`Remove ${module}`}
                  title={`Remove ${module}`}
                >
                  ×
                </button>
              </span>
            ))}
            <span className="module-order-hint">Loaded in this order.</span>
          </div>
        )}
      </div>
    </FormElementWrapper>
  );
}

export default Module;
