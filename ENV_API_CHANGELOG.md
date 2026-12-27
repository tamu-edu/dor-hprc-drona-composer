# Drona environment API changelog

`DRONA_ENV_API` (in `views/env_api.py`) is the version of what environments can rely on: map.json syntax,
schema elements and flags, `runtime_support` functions and form components, and driver variables. It is not
the app's release number.

- **Minor** bump: something new environments can use (a new element, schema flag, shared function, or form component).
- **Major** bump: something environments relied on was removed or changed incompatibly.

Bump it in the same change that adds the feature, and add a line here.

An environment declares what it needs with `requires_drona` in its `manifest.yml` and in its `metadata.json`
entry in the environment repo:

```yaml
requires_drona: ">=2.0"        # or ">=2.1,<3"; a bare "2.1" means ">=2.1"
```

Without `requires_drona` an environment is treated as compatible. Drona refuses to import an environment whose
requirement doesn't match, shows it disabled in the Import dialog, and shows a warning when an already
installed environment is opened.

## 2.5

Added:

- `builtin:monitor_data`: the samples of the CPU or accelerator monitor of a job, for charts, without starting a script.
  The shared CPU and GPU charts use it. `drona_cpu_chart_data.sh` and `drona_gpu_chart_data.sh` still work.
- `retrievers/drona_cache.sh`: `drona_cached <seconds> <command> [args]` for retriever scripts, to share the output of a
  command between elements. The statuses, the JOBS card and its cancel list use it.
- `outputs` (`hidden`): one retriever that prints a JSON object fills several form fields.
  `drona_hidden_selected_job_status_check` uses it (`drona_job_states.sh`): one request also gives `drona_workflow_status`,
  where the page has that field. New fields of the JOBS card: `drona_job_states` (`123:RUNNING 124:DONE`), `drona_job_count`,
  and `drona_job_nodes`, which changes when the nodes of the selected job do.
- `builtin:cpu_over`: whether a job used more CPU than it was allocated. `drona_cpu_chart_over.sh` still works.
- Storage monitor: map `drona_storage_monitor` (`STORAGE_MONITOR_START`, `STORAGE_MONITOR_STOP`), form part
  `forms/drona_storage_monitor.json` (field `drona_storage_monitor`), and `builtin:storage_issues` plus
  `builtin:monitor_data` with `KIND` `storage` for the Manage page. `drona_job_resources.json` shows its results.

## 2.4

Added:

- `staticText` with `"format": "json"` and a `template` (Mustache, `.html` files; looked up in the environment, the
  scheduler's and `runtime_support`'s `templates/`). The output is sanitized. The JOBS panel uses it.
- Built-in templates `builtin:downloads` (download links checked and built by the server, limited to the run
  directory) and `builtin:service-frame` (a web server running in a job; the server checks job and node and builds
  the URL from the `service_url` setting).
- Buttons with `data-drona-set` / `data-drona-value` / `data-drona-confirm` in `allowHtml` and JSON cards set a form value.
- `retrieve_server_start(name, command)` / `retrieve_server_stop(name)` (job helper `drona_start_server`, retriever
  `drona_service_status.sh`). `DRONA_SERVICES_DIR` sets where the server's record is written (default: the job's
  directory); `drona_service_status.sh` with `FORMAT=state` (and optional `SCOPE`) prints `here`, `other` or `none`.
- Scheduler function `job_nodes(job_id)`.

## 2.3

Added:

- Workflow result: hidden form part `drona_hidden_workflow_result_check` (`drona_info_status.json`) with retriever
  `drona_info_workflow_result.sh` sets `drona_workflow_result` to `COMPLETED`, `FAILED`, `CANCELLED` or `UNKNOWN` once
  `drona_workflow_status` is `DONE`. The JOBS panel (`drona_slurmPanel`) includes it. `drona_workflow_status` keeps
  its values, so existing conditions on `DONE` still work.
- `db_access/drona_workflow.py`: a workflow's jobs, directory or record, from the shell (`jobs`, `jobs-json`,
  `location`, `record`) or Python (`workflow_jobs`, `workflow_job_ids`, `workflow_location`, `workflow_record`).
- Account field of the shared Slurm resources card from plain Slurm (`drona_list_accounts.sh`): environments no
  longer ship their own `list_accounts`.
- GPU dropdowns from the site's GPU list (`drona_slurm_gpu_types.sh`, filtered per environment with
  `retrieverParams`): environments no longer ship their own `retrieve_gpus`.
- `defaultPaths` (`picker`): a shortcut whose folder does not exist on this cluster is left out, so environments
  can list site-specific folders.

An environment that relies on any of these needs `requires_drona: ">=2.3"`.

## 2.2

Added:

- `manage` in `buttonLabels`: text of the button that opens the workflow in Manage after a successful run, or
  `false` for no button. Left out: "Open in Manage". An older Drona ignores it.

- Intel PVC monitoring: form card `drona_monitoring_pvc.json`, map reference `drona_pvc_monitor`, functions
  `retrieve_pvc_monitor_start/stop`. An environment that uses them needs `requires_drona: ">=2.2"`.
- `allowCreateDir` (`picker`): `"true"` adds a **New folder** button to the browser. Off by default. An older Drona
  ignores it.

## 2.1

Added:

- `resetAfterSubmit` (any form field): after a successful run the field goes back to its schema default, so
  an action (e.g. Delete) and its checkboxes aren't left set for the next Generate. Set on the action select and
  the delete checkboxes of `runtime_support/forms/drona_manage_actions.json`.

- `module` element: one row (toolchain, search, Add); click/Enter adds; unlisted names need "Add anyway";
  × on badges; the toolchain is a badge; changing the toolchain removes the selected modules. Same props
  and form value as before.
- `codeEditor` form element: the preview's editor (syntax highlighting, indentation) as a form field,
  with `language`, `rows`, `maxRows`, `lineNumbers`, `placeholder`. Its value is submitted like a `textarea`.
- Shared resource labels: Tasks, Nodes, CPUs per task, Accelerator, Number of accelerators, Memory (total),
  Run time, Account, Extra Slurm options (were "Number of tasks", "Use Accelerator", "#GPUs", "TOTAL Memory", …),
  with one-sentence help texts; "Insert commands from a file" / "Upload input files" in `drona_import_upload.json`.
  Field names are unchanged. An environment that sets its own `label` keeps it.
- Generate shows a note with the memory and run time a job gets when those fields are empty
  (`retrieve_slurm_params`, from the values the cluster profile computes).
- Card `summary` (folded collapsible containers): a ` · ` part is now left out when **any** of its
  `$field` references is empty (was: when all are), so a part can combine fields, e.g.
  `accelerator $drona_numgpu × $drona_gpu`. No existing summary combined fields in one part.
- Shared cards: `drona_slurmCollapse` (`drona_slurm_resources.json`) is now a `card` titled RESOURCES with a
  summary line (was the plain SLURM OPTIONS header), and `drona_monitoringCollapse` has a summary line.
  An environment that sets its own `layout` on them replaces the shared one, summary included.
- `CREDITS.md` in an environment's directory: markdown credits shown in the environment's About card
  (ⓘ next to the environment switcher), under its icon, name and `version`. HTML and images are not
  rendered, only `https://` links are links. Without the file, a legacy manifest `author:` line is shown
  as "By …". Older Drona ignores the file, so it needs no `requires_drona`.
- Pending job card: `forms/drona_info_pending.json` (`drona_pending_section`) with
  `schedulers/slurm/retrievers/drona_slurm_pending.sh` (why the job waits, estimated start, queue
  position, priority factors, overlapping maintenance reservations).
- Finished job card: `forms/drona_info_outcome.json` (`drona_outcome_section`) with
  `schedulers/slurm/retrievers/drona_slurm_outcome.sh` (how the job ended, exit code, failed steps,
  first error line, blocked workflow jobs).
- Both Slurm jobs cards (`drona_slurm_jobs_panel.json`, `drona_slurm_jobs_table.json`) show a one-line
  reason under pending and unsuccessful jobs and refresh every 60 s while the workflow isn't done.
- Card `tone: "danger"` (any `card` layout): red border, left edge and title pill, for destructive actions.
  Older Drona ignores it (a normal card).
- `autoSelect: "active"` (dynamic choice elements): select the first running option (option `state`), else the
  first pending one, else the last one. The shared job list (`builtin:db_job_options` with `state: "true"`)
  carries the state.
- `drona_slurm_jobs.sh`: a running job above 90 % of its time limit shows its run time and bar in amber (with a
  tooltip); below 1 % of the time limit the run time shows "< 1%" (was 0%); with `VIEW=lines` and
  several jobs an overall line comes first ("Running · 1 of 2 jobs done · 1 pending").
- `hideWhenSingle: "hide"` on `dynamicRadioGroup`: with one option nothing is shown (its layout frame and title
  included), the value is still selected and submitted. `true` keeps the read-only box.
- `drona_slurm_jobs.sh` with `SINGLE_LINE=yes`: with exactly one job, one line instead of the table. `VIEW=lines`:
  every job as one compact row, aligned in a grid (used by the new JOBS card).
- `drona_slurm_efficiency.sh`: job efficiency from one `sacct` call for all jobs, no seff (same output and params;
  multi-job `JOBIDS` now works). `drona_slurm_seff.sh` is kept as a **deprecated** wrapper; it goes in 3.0.
  The shared forms name the new script.
- `drona_slurm_seff.sh` with `VIEW=compact`: a "Next run" line with smaller requests for successful jobs.
- Monitoring: `drona_cpu_monitor` and `drona_gpu_monitor` (`forms/drona_monitoring.json`) are dropdowns: Off (`""`,
  the default) or a sample interval of 5, 10, 30 or 60 s. `retrieve_cpu_monitor_start(monitor, interval=None)` and
  `retrieve_gpu_monitor_start_nvml(gpu, monitor, interval=None)` take the field's value: a number is the
  interval, `""` or an unset `$name` is off, and an old checkbox value ("yes", "Yes") means on at `interval` or
  10 s, so workflows and environments with the old checkboxes keep working.
- CPU monitor samples carry `ncpu` (the job's CPUs on that node) and `job` (the Slurm job ID); `cpu` is no longer
  capped at 100. `retrievers/drona_cpu_chart_over.sh` (`JOB_DIR`, `NODE`) says OVER when a sample is above 105 %.
  `drona_slurm_efficiency.sh` takes an optional `JOB_DIR`: in the compact view it notes when the monitor's average
  and Slurm's CPU efficiency differ by more than 10 points.
- `chart` element: a series can have a `tooltip` template with `{key}` placeholders, e.g.
  `"{cpu}% · {cores_used} of {ncpu} cores"`.
- `retrievers/drona_module_versions.sh`: version dropdown options from `<env>/module_versions/<cluster>.json`,
  written by an admin with `runtime_support/configuration/generate_module_versions.py` (admin scripts live in
  `runtime_support/configuration/`).
- `schedulers/slurm/retrievers/drona_gpu_availability.sh`: GPU types, GPUs per node and free GPUs from plain
  `sinfo`, as JSON.
- Shared runtime copy: the files listed in `runtime_support/SHARED_RUNTIME` (job helpers, admin scripts, the sbatch
  driver, `db_access/`) are released as `drona-runtime-<version>.tar.gz`, for job scripts and admin scripts that
  run where the Drona installation isn't visible. Users point `DRONA_RUNTIME_DIR` at it; Drona sets nothing.

Changed:

- `checkbox`: when ticked it sends its schema `value` (else "Yes"), whether or not it starts checked. Before,
  only a checkbox with `"checked": true` sent its `value`; the others sent "Yes". Test a checkbox in a
  `condition` as empty / not empty (`!name.` ticked, `name.` not ticked) and in Python by truthiness, not
  against "Yes". All shared forms do.
- `hidden` with a retriever: trailing whitespace (the script's final newline) is dropped from the value.
- `staticText` with `allowHtml`: a `<details>` the user opened or closed keeps that state when a refresh replaces
  the HTML (matched by `id`, else by its `<summary>` text).
- Preview tabs: `driver.sh` comes after the numbered files (`preview_order` 1, 2, …) instead of first; files
  without a number (0) still follow it. Give the job script `preview_order=1` so the preview opens on it. Older
  Drona shows `driver.sh` first and the job script second.

Removed:

- The pre-2.0 `runtime_support` paths (`form_components/`, `map_references/`, `retriever_scripts/`,
  `html_templates/`), `runtime_support/aliases.json`, the `driver_scripts/drona_wf_driver_sbatch`
  symlink and `legacy/` (`drona_info_nodeutil.json`, the utilization panels, `drona_select_wf`,
  `drona_slurm_nodeutil.sh`, `drona_slurm_cgroups.sh`). Use the 2.0 paths; drona-v2 environments
  already do. Environments still on the old paths need `requires_drona: "<2.1"`.

## 2.0

First versioned API, introduced in Drona 2.0.0. Environments written for it need at least:

- `runtime_support`: `$DRONA_RUNTIME_DIR` / `$DRONA_ENV_DIR` in schema `$ref`s, shared form components
  (`forms/*.json`), map fragments (`maps/`), shared retriever scripts (`retrievers/`,
  `schedulers/slurm/retrievers/`), `drona_runtime_utils`, and the submit tool
  `schedulers/slurm/drona_wf_driver_sbatch` (with `#DRONA label:` stage labels). The pre-2.0 paths
  (`form_components/`, `map_references/`, `retriever_scripts/`, `html_templates/`,
  `driver_scripts/drona_wf_driver_sbatch`) still resolve through `runtime_support/aliases.json`
  (removed in 2.1). See `runtime_support/CATALOG.md`.
- map.json `$include` and order-independent `[KEY]` substitution
- built-in retrievers (`builtin:db_lookup`, `builtin:db_options`, `builtin:db_job_options`)
- elements: `dynamicTable`, `chart` (incl. `enableZoom`), collapsible card layout, layout frame and shared choice options
- retriever polling (`refreshInterval`), the retriever timeout, and paused retrievers in collapsed containers
- hidden additional files (`preview_order: -1`)
- shared workflow manage actions (rerun/recreate/cancel), job/node scope pickers, CPU/GPU monitoring
- runs on an existing workflow: reserved field `drona_target_wf` (schema flag `"workflowTarget": true`),
  no new record, script in `<wfdir>/.drona/runs/<timestamp>/`, run started in the workflow directory,
  `DRONA_WF_NAME` and `DRONA_RUN_DIR`, jobinfo append in `drona_wf_driver_sbatch`. Env code that deletes
  `$DRONA_WF_ID` as manage self-cleanup must skip it when `DRONA_RUN_DIR` is set.

Environments from before 2.0 (no `requires_drona`) keep working.
