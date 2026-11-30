import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { MODE_FIELD, manageParamsFromValues, manageValues, readUrlParams, writeUrlParams } from "./manageUrl";

// Which environments exist and which one is selected. Owned here, outside the workflow pane,
// so the environment sidebar, the header and the workflow pane are separate parts: each reads
// the selection from this context; the workflow pane reacts to a new selection on its own.

const EnvironmentContext = createContext(null);

// Installer setting (env_import_enabled in config.yml, set by layout.html); missing = enabled
export const envImportEnabled = () => document.env_import_enabled !== false;

const EMPTY = { env: "", src: "" };

function toListEntry(env) {
  return {
    value: env.env,
    label: env.env,
    src: env.src,
    is_user_env: env.is_user_env,
    styles: { color: env.is_user_env ? "#3B71CA" : "" },
    icon: env.icon,
    description: env.description || "",
    category: env.category || "",
    version: env.version || "",
    credits: env.credits || "",
    author: env.author || "",
  };
}

// Keep ?environment= (and, for a workflow opened in Manage, &mode=manage&workflow=) in step
// with the selection, so a reload or shared link opens it. An empty name removes them all.
function setEnvironmentInUrl(envName, values = null) {
  writeUrlParams({ environment: envName, ...manageParamsFromValues(values) }, { push: true });
}

// The values a ?mode=manage&workflow=<id> link asks for. The workflow's name comes from the
// workflow database; a workflow that no longer exists opens Manage without one picked.
async function valuesFromUrl({ mode, workflow }) {
  if (mode !== "manage") return null;
  if (!workflow) return { [MODE_FIELD]: "manage" };
  try {
    const response = await fetch(`${document.dashboard_url}/jobs/composer/history/${encodeURIComponent(workflow)}`);
    if (!response.ok) return { [MODE_FIELD]: "manage" };
    const data = await response.json();
    return manageValues(workflow, data && data.name ? data.name : workflow);
  } catch (e) {
    return { [MODE_FIELD]: "manage" };
  }
}

const RECENT_KEY = "drona.recentEnvironments";
const RECENT_MAX = 3;

function readRecent() {
  try {
    const list = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

// Most recently selected environments first, as {env, src}; remembered in this browser only
function rememberRecent(name, src) {
  const next = [{ env: name, src }, ...readRecent().filter((r) => !(r.env === name && r.src === src))].slice(0, RECENT_MAX);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch (e) {
    // storage unavailable: no recent list
  }
  return next;
}

export function EnvironmentProvider({ children, initialEnvironments = null }) {
  const [environments, setEnvironments] = useState(initialEnvironments || []);
  const [environment, setEnvironment] = useState(EMPTY);
  // Bumped on every selection from the list, so the workflow form gets a fresh mount even when
  // the same environment is picked again (fields that fetch once on mount re-run).
  const [envInstanceId, setEnvInstanceId] = useState(0);
  // The import dialog lives in the app shell; anything can open it through openImport().
  const importModalRef = useRef(null);
  const [recent, setRecent] = useState(readRecent);
  // Form values to fill in once the selected environment's form is there (e.g. a recent
  // workflow opens in Manage with that workflow picked). Read by the workflow pane.
  const [initialValues, setInitialValues] = useState(null);
  // Asked before the open form is replaced (another environment, the start page): the workflow
  // pane registers it. guard(proceed) returns true when it takes over (e.g. asks the user first
  // and calls proceed() on "Switch"), false to go ahead now.
  const leaveGuardRef = useRef(null);
  const setLeaveGuard = useCallback((fn) => { leaveGuardRef.current = fn; }, []);
  const guarded = (proceed) => {
    const guard = leaveGuardRef.current;
    if (guard && guard(proceed)) return;
    proceed();
  };

  useEffect(() => {
    if (initialEnvironments) return;
    fetch(document.dashboard_url + "/jobs/composer/environments")
      .then((response) => response.json())
      .then((data) => setEnvironments(data.map(toListEntry)))
      .catch(() => console.error("Error fetching JSON data"));
  }, [initialEnvironments]);

  // Pick an environment. remount=false keeps the form instance (Recreate switches environments
  // itself and then fills the form in). values: form values to apply once the form is there.
  // A new form (remount) asks the leave guard first; confirmed: true skips it.
  const selectEnvironment = useCallback((option, { remount = true, values = null, confirmed = false } = {}) => {
    const apply = () => {
      const name = option.env || option.value || option.label || "";
      setEnvironment({ env: name, src: option.src, icon: option.icon, is_user_env: option.is_user_env });
      setInitialValues(values);
      if (remount) setEnvInstanceId((id) => id + 1);
      if (name) {
        setEnvironmentInUrl(name, values);
        setRecent(rememberRecent(name, option.src));
      }
    };
    if (remount && !confirmed) guarded(apply);
    else apply();
  }, []);

  // No environment selected (the "Drona" home link)
  const clearEnvironment = useCallback(() => {
    guarded(() => {
      setEnvironment(EMPTY);
      setEnvironmentInUrl("");
    });
  }, []);

  // ?environment= on load opens that environment once the list is known; with
  // &mode=manage&workflow=<id> it opens in Manage with that workflow picked. Only once: a later
  // change of the list (an import) must not reopen the link.
  const urlHandled = useRef(false);
  useEffect(() => {
    if (urlHandled.current || environments.length === 0) return;
    urlHandled.current = true;
    const params = readUrlParams();
    if (!params.environment) return;
    const match = environments.find((env) => env.value === params.environment);
    if (!match) return;
    if (params.mode !== "manage") {
      selectEnvironment(match);
      return;
    }
    valuesFromUrl(params).then((values) => selectEnvironment(match, { values }));
  }, [environments]); // eslint-disable-line react-hooks/exhaustive-deps

  const addEnvironment = useCallback((newEnv) => {
    const newName = newEnv.env || newEnv.value || newEnv.label;
    setEnvironments((prev) => {
      const exists = prev.some((env) => (env.env || env.value || env.label) === newName && env.src === newEnv.src);
      if (exists) return prev;
      return [...prev, toListEntry({ env: newName, src: newEnv.src, is_user_env: true, icon: newEnv.icon })];
    });
  }, []);

  const removeEnvironment = useCallback(async (env) => {
    const name = env.env || env.value || env.label;
    if (!env.is_user_env) {
      alert("System environments cannot be removed.");
      return;
    }
    if (!window.confirm(`Remove environment "${name}"? This cannot be undone.`)) return;
    try {
      const response = await fetch(`${document.dashboard_url}/jobs/composer/environment`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ env: name, src: env.src }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || data.details?.error || "Failed to remove environment.");
      }
      setEnvironments((prev) => prev.filter((item) => !((item.env || item.value || item.label) === name && item.src === env.src)));
      setEnvironment((current) => {
        if (current.env === name && current.src === env.src) {
          setEnvironmentInUrl("");
          return EMPTY;
        }
        return current;
      });
    } catch (error) {
      console.error(error);
      alert(error.message || "Failed to remove environment.");
    }
  }, []);

  const openImport = useCallback(() => {
    if (!importModalRef.current) return;
    // eslint-disable-next-line no-undef
    const modal = new bootstrap.Modal(importModalRef.current);
    modal.toggle();
  }, []);

  const value = useMemo(() => ({
    environments,
    environment,
    envInstanceId,
    recent,
    initialValues,
    setLeaveGuard,
    selectEnvironment,
    clearEnvironment,
    addEnvironment,
    removeEnvironment,
    openImport: envImportEnabled() ? openImport : undefined,
    importModalRef,
  }), [environments, environment, envInstanceId, recent, initialValues, setLeaveGuard, selectEnvironment, clearEnvironment, addEnvironment, removeEnvironment, openImport]);

  return <EnvironmentContext.Provider value={value}>{children}</EnvironmentContext.Provider>;
}

export function useEnvironment() {
  const ctx = useContext(EnvironmentContext);
  if (!ctx) throw new Error("useEnvironment must be used inside <EnvironmentProvider>");
  return ctx;
}
