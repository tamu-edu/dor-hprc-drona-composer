---
title: Retrievers and Templates
---

# Retrievers and Templates

A [retriever](../environments/retriever-scripts) is a script that supplies live data to a form element: a list of options, a hidden value, or a piece of HTML. The library's Manage page parts are built on the shared retrievers below; you can also name them in your own elements.

For lookups in the workflow database, two built-ins, `builtin:db_lookup` and `builtin:db_options`, replace a script entirely. See [Declarative Built-ins](../environments/retriever-scripts#declarative-built-ins).

## How Drona Finds a Retriever

A form names a retriever by file name only. Drona looks for it in this order:

1. the **environment's own directory**, so an environment can override a shared script
2. `runtime_support/schedulers/<scheduler>/retrievers/`, for scripts that call the scheduler
3. `runtime_support/retrievers/`, for scheduler-neutral scripts

The scheduler is the `scheduler` setting in `config.yml` (default `slurm`), so a form never says which scheduler provides a script.

## Shared Retrievers

The **Returns** column says what kind of element can use it: a *value* for a `hidden` element, *options* for a selection element, *HTML* for a `staticText` element with `allowHtml`, and *JSON* for a `chart`.

### Scheduler-Neutral

| Retriever | Returns | Purpose |
|---|---|---|
| `drona_info_jobdir_html.sh` | HTML | The workflow directory, with a link to the file browser. See [templates](#workflow-directory-template) |
| `drona_info_jobdir.sh` | value | The workflow directory, from the database. The shared part uses `builtin:db_lookup` instead |
| `drona_info_jobs.sh` | value | The workflow's job IDs, from the database. The shared part uses `builtin:db_lookup` instead |
| `drona_cpu_chart_active.sh` | value | `ACTIVE` once the CPU monitor has written data; `OFF` when monitoring was not turned on, else `INACTIVE` |
| `drona_cpu_chart_over.sh` | value | `OVER` when a CPU sample is above 105 % of the job's CPUs on that node (`JOB_DIR`, `RUN_ID`, `NODE`), else `OK`. The shared card uses [`builtin:cpu_over`](../environments/retriever-scripts#builtincpu_over) instead |
| `drona_cpu_chart_data.sh` | JSON | CPU and memory samples per node, for a CPU chart. The shared chart uses [`builtin:monitor_data`](../environments/retriever-scripts#builtinmonitor_data) instead |
| `drona_gpu_chart_active.sh` | value | `ACTIVE` once the GPU monitor has written data; `OFF` when monitoring was not turned on, else `INACTIVE` |
| `drona_gpu_chart_data.sh` | JSON | GPU use and memory samples per node, for a GPU chart. The shared chart uses `builtin:monitor_data` instead. Which file these five read: [monitoring files](../environments/live-charts#monitoring-files) |
| `drona_cache.sh` | — | Not a retriever but a function for your own scripts: see [Sharing a slow command](../environments/retriever-scripts#sharing-a-slow-command) |
| `drona_module_versions.sh` | options | A module's versions for a version dropdown, newest first, with the modules each needs loaded first. Reads `module_versions/<cluster>.json` in the environment, written by an admin with [`generate_module_versions.py`](#admin-scripts). Without that file the dropdown says "Not configured on this cluster" |

### Slurm

| Retriever | Returns | Purpose |
|---|---|---|
| `drona_job_states.sh` | JSON | Status of the selected job (`job`), of the workflow (`workflow`) and of every job (`jobs`), the number of jobs (`count`), and a value that changes when the selected job's nodes do (`nodes`), from one `squeue` call, for a `hidden` element with [`outputs`](../frontend/form-components#hidden) |
| `drona_info_slurmstatus.sh` | value | Status of the selected job: `PENDING`, `RUNNING` or `DONE` |
| `drona_info_workflow_status.sh` | value | Status of the whole workflow, over all its jobs: `PENDING`, `RUNNING` or `DONE` |
| `drona_info_workflow_result.sh` | value | How a finished workflow ended, from one `sacct` call: `FAILED` (a job failed, timed out, ran out of memory or lost its node), else `CANCELLED`, else `COMPLETED`; `UNKNOWN` without accounting records |
| `drona_service_status.sh` | JSON | State of a web server started with `retrieve_server_start` (`NAME`, `JOB_DIR`, optional `TITLE`, `HEIGHT`), for `builtin:service-frame` |
| `drona_cancelable_jobs.sh` | options | The workflow's jobs that can still be cancelled |
| `drona_select_nodes.sh` | options | The nodes of a job |
| `drona_slurm_jobs_json.sh` | JSON | The same job rows as JSON, shown with `slurm-jobs-json-template.html`; used by the JOBS card (`drona_slurm_jobs_panel.json`) |
| `drona_slurm_jobs.sh` | HTML | Job cards (HTML version, used by WorkflowHistory) with ID, name, run time progress and state; `VIEW=lines` shows every job as one compact row |
| `drona_slurm_jobs_table.sh` | HTML | A table of the workflow's jobs with state, elapsed time and nodes |
| `drona_slurm_pending.sh` | HTML | Why a pending job waits, its estimated start and queue position; nothing for a job that is not pending |
| `drona_slurm_outcome.sh` | HTML | How a finished job ended: exit code, failed steps, first error line from its log. Fetch it once, without `refreshInterval` |
| `drona_slurm_logs.sh` | HTML | The last lines of a job's output and error files |
| `drona_slurm_sstat.sh` | HTML | Live usage of a running job |
| `drona_slurm_efficiency.sh` | HTML | CPU and memory efficiency of finished jobs, from one `sacct` call (`VIEW=compact` adds a "Next run" hint; with `JOB_DIR` it also warns when the CPU chart disagrees with the efficiency). The old name `drona_slurm_seff.sh` still works but is deprecated |
| `drona_slurm_processes.sh` | HTML | The user's processes on one node of the job |
| `drona_list_accounts.sh` | options | The Slurm accounts the user can charge on this cluster, from `sacctmgr`, default account first. Used by the Account field of the shared Slurm resources card |
| `drona_slurm_gpu_types.sh` | options | The GPU types of this cluster, from the [site file](../overview/installation#site-files) `slurm_gpu_types.json`; only "None" without that file. Used by the Accelerator field of the shared Slurm resources card. Parameters such as `VENDORS`, `EXCLUDE` and `ANY_LABEL` filter or extend the list; see the top of the script |
| `drona_reservations.sh` | options | Reservations the user can use, active ones first |
| `drona_reservation_gpus.sh` | options | GPUs and partitions on a reservation's nodes |
| `drona_reservation_summary.sh` | HTML | A one-line summary of the reservation choices, with warnings |
| `drona_gpu_availability.sh` | JSON | GPUs free right now per GPU type, from `sinfo`, counting only nodes a job could start on (not reserved, drained or held for waiting jobs, with free CPUs and memory) in the user's partitions. The environment turns it into HTML itself (the LAMMPS Create page does) |

`runtime_support/retrievers/RETRIEVER_FUNCTIONS.md` lists the parameters of each script, and the legacy ones.

## Admin Scripts

`runtime_support/configuration/` holds scripts that an administrator runs by hand, once per cluster, to write an
environment's per-cluster data files. The app never runs them, and their output belongs with the environment, not in
`runtime_support`.

| Script | Writes | Read by |
|---|---|---|
| `generate_module_versions.py MODULE -o <env>/module_versions` | `<env>/module_versions/<cluster>.json` | `drona_module_versions.sh` |

`generate_module_versions.py` asks Lmod (`module spider`) for every version of the module and the modules it needs
loaded first. The cluster name comes from `--cluster`, or else from `cluster_name` in `config.yml`. Run it again after
a version is installed or removed. In the environment, a `dynamicSelect` with `"retriever": "drona_module_versions.sh"`
and `"autoSelect": "first"` lists the versions, and `module load [VERSION]` in the job script loads one.

## HTML Templates

A retriever that returns HTML usually reads a template file, fills in its `{{PLACEHOLDER}}` tokens and prints the result. Scheduler-neutral templates are in `runtime_support/templates/`, the Slurm ones in `runtime_support/schedulers/slurm/templates/`.

Several cards can be on one page at once, so templates follow a few rules:

- **Scope every CSS rule under the card's own container `#id`**, and define colours and spacing as CSS custom properties on that container. Nothing then leaks into another card.
- **The floating title pill is the shared header pattern**: a small badge that overlaps the card's top edge. If the card needs `overflow: hidden`, put it on an inner wrapper, or the title gets clipped.
- **Leave the top-right corner free.** `staticText` puts its refresh button there, above the retrieved content.

### Workflow Directory Template

`drona_info_jobdir_html.sh` shows the directory passed in `JOB_DIR`. Its `WORKDIR_STYLE` parameter chooses the template:

| `WORKDIR_STYLE` | Template | Use it when |
|---|---|---|
| unset (default) | `templates/workdir-template.html` | the card stands alone; the template carries its own label |
| `inline` | `templates/workdir-inline-template.html` | the card sits in a container that already shows the label |

An `HTML_TEMPLATE` parameter overrides either. The two [workflow directory parts](./form-parts.md#workflow-directory) set these for you.

## JSON Templates

A [`staticText` with `"format": "json"`](../frontend/form-components#json-content-and-templates) gets JSON from its
retriever and renders it with a Mustache template in the browser. A template name is looked up in this order:

1. the environment's directory;
2. `runtime_support/schedulers/<scheduler>/templates/` (for example `slurm-jobs-json-template.html`);
3. `runtime_support/templates/`;
4. `builtin:<name>` goes straight to `runtime_support/templates/builtin/<name>.html`.

Only `.html` files are served, and only from inside these directories. Because the environment's directory comes
first, an environment can replace a runtime template with its own file of the same name.

Name a template after its retriever, as for HTML templates: `slurm-jobs-json-template.html` for
`drona_slurm_jobs_json.sh`. Scope CSS under the template's own container, as below.

| Built-in | Data | Shows |
|---|---|---|
| `builtin:downloads` | `files` (path, label, note, ready), `folder`, `empty`, `footnote` | Download links with size and date, "not yet" for missing files, a file browser link for the folder. Needs `DRONA_WORKFLOW_ID` in `retrieverParams` |
| `builtin:service-frame` | `state`, `title`, `job_id`, `node`, `port`, `height`, `note` | A web server running in the job, embedded with an "Open in new tab" link; the server checks job and node and builds the URL (`service_url`). The only template that may contain an iframe. Needs `DRONA_WORKFLOW_ID` |

## Gotchas

These cost real debugging time when they were first hit, and none of them are obvious from a single file:

- **`${VAR:=default}` assigns a default; `${VAR=default}` does not.** Without the colon, bash treats the result as a command to run. A script that defaults `HTML_TEMPLATE` this way runs with an empty variable and no error, and the card stays blank.
- **HTML-escape anything that isn't hardcoded** before it goes into a template. A job name or a line of output containing `<`, `>` or `&` is otherwise parsed as markup and silently disappears.
- **Don't put a variable into a `sed` substitution.** `sed -e "s/{{X}}/$VAR/"` breaks as soon as `$VAR` contains `/`, which even a fallback such as `N/A` does. Use bash substitution instead, which treats the value literally: `CONTENT="${CONTENT//\{\{X\}\}/$VAR}"`.
