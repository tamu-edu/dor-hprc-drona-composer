// Links to a workflow in Manage mode: ?environment=<env>&mode=manage&workflow=<drona id>.
//
// Manage mode and the workflow picker are fields of the shared create/manage form
// (runtime_support/forms/drona_create_manage*.json), so these names are that form's field
// names. Environments without that form ignore the parameters: their environment still opens.

export const MODE_FIELD = "drona_create_manage_mode";
export const WORKFLOW_FIELD = "drona_create_manage_allworkflows";

const ENV_PARAM = "environment";
const MODE_PARAM = "mode";
const WORKFLOW_PARAM = "workflow";

// Form values that open Manage with one workflow picked (pending values for the form)
export function manageValues(workflowId, label) {
  const id = String(workflowId);
  return {
    [MODE_FIELD]: "manage",
    [WORKFLOW_FIELD]: { value: id, label: label || id },
  };
}

// The mode Recreate opens for saved form values: the saved one, or "create" when it is Manage or not saved
export function createModeOf(savedForm) {
  const mode = savedForm?.[MODE_FIELD];
  return typeof mode === "string" && mode && mode !== "manage" ? mode : "create";
}

// The mode/workflow a set of form values asks for, as URL parameters: {mode, workflow}
// (both "" for Create, or when the values don't set the mode)
export function manageParamsFromValues(values) {
  if (!values || values[MODE_FIELD] !== "manage") return { mode: "", workflow: "" };
  const wf = values[WORKFLOW_FIELD];
  const id = wf && typeof wf === "object" ? wf.value : wf;
  return { mode: "manage", workflow: id == null ? "" : String(id) };
}

export function readUrlParams(search = window.location.search) {
  const params = new URLSearchParams(search);
  return {
    environment: params.get(ENV_PARAM) || "",
    mode: params.get(MODE_PARAM) || "",
    workflow: params.get(WORKFLOW_PARAM) || "",
  };
}

// Put environment, mode and workflow in the URL. push=true adds a history entry (a new
// environment); otherwise the current entry is replaced (picking a mode or workflow by hand),
// so the Back button doesn't step through every click. Empty values are removed.
export function writeUrlParams({ environment, mode = "", workflow = "" }, { push = false } = {}) {
  const params = new URLSearchParams(window.location.search);
  const set = (key, value) => (value ? params.set(key, value) : params.delete(key));
  set(ENV_PARAM, environment);
  set(MODE_PARAM, environment && mode === "manage" ? mode : "");
  set(WORKFLOW_PARAM, environment && mode === "manage" ? workflow : "");
  const query = params.toString();
  const url = `${window.location.pathname}${query ? "?" + query : ""}`;
  if (url === `${window.location.pathname}${window.location.search}`) return;
  if (push) window.history.pushState({}, "", url);
  else window.history.replaceState({}, "", url);
}

// The link for a workflow in Manage, relative to the current page
export function manageHref(environment, workflowId) {
  const params = new URLSearchParams();
  params.set(ENV_PARAM, environment);
  params.set(MODE_PARAM, "manage");
  params.set(WORKFLOW_PARAM, String(workflowId));
  return `${window.location.pathname}?${params.toString()}`;
}
