# Retriever Functions Documentation

This document describes the shared retrievers in `runtime_support`, grouped by where they live. A form names a retriever by file name only; the app searches the environment directory, then `schedulers/<scheduler>/retrievers/`, then `retrievers/` (see `../README.md`). Which feature uses which retriever: `../CATALOG.md`.

## Declarative Built-ins

Some retrievers don't need a script at all: set `"retriever"` to `"builtin:<name>"` instead of a script path, and it runs in-process (no subprocess spawn, no script file to maintain). Params still go through `retrieverParams` exactly as with a script.

| Built-in    | Purpose |
|-------------|---------|
| `db_lookup` | Fixed-shape lookup against the `job_history` table (see `db_access/drona_db_retriever.py`), implemented in `db_access/builtin_retrievers.py` |
| `db_options` | `{value, label}` select options from the `job_history` records of one environment, built from `value`/`label` templates (same file) |
| `monitor_data` | CPU, accelerator or storage samples of a job on a node for the `chart` element (`db_access/monitor_data.py`): `KIND` (`cpu`/`accelerator`/`storage`), `JOB_DIR`, `RUN_ID`, `NODE`, `MAX_POINTS` |
| `cpu_over` | `OVER` when a CPU sample is above 105 % of the job's CPUs on the node, else `OK` (`db_access/monitor_data.py`): `JOB_DIR`, `RUN_ID`, `NODE` |
| `storage_issues` | The periods when a job's storage was slow or did not answer, from the storage monitor, for a JSON `staticText` with `storage-issues-template.html`: `JOB_DIR`, `RUN_ID`, `NODE` (empty: all nodes) |

`db_lookup` params:

| Param | Required | Description |
|-------|----------|--------------|
| `id` | one of `id`/`environment` | `drona_id`, single-record mode |
| `environment` | one of `id`/`environment` | environment name, list mode |
| `field` | yes | column to return: `drona_id`, `name`, `environment`, `location`, `runtime_meta`, `start_time`, `status`, `env_params` |
| `key` | no | dotted path into `runtime_meta`/`env_params` (JSON columns only), e.g. `jobinfo.0.id`; a `*` segment plucks a field across a list, e.g. `jobinfo.*.id` |
| `join` | no | join a plucked (`*`) list into one string, e.g. `" "`; requires `key` |
| `limit` | no | max records, `environment` mode only |

`db_options` params (all optional): `environment` (default: the current environment), `value` (template, default `{drona_id}`), `label` (template, default `{name} (drona_id: {drona_id}) submitted on {start_time:10}`), `limit`, `start_time_after`, `start_time_before`. Templates are literal text with `{field}`, `{field:N}` (first N characters) and, for `runtime_meta`/`env_params`, `{field.dotted.key}` placeholders; see `website/docs/environments/retriever-scripts.md` for the full rules. It returns `[]` when there are no records. With an optional `columns` param (an ordered `{header: template}` object, any number of entries) it instead returns `{"columns": [headers], "rows": [{value, label: [cell, ...]}]}`, the table form read by `dynamicTable`; script retrievers can return the same shape.

Three of the shared `forms/` components already use these instead of a script:
- `drona_info_jobdir.json`: `{"id": "$drona_create_manage_allworkflows", "field": "location"}` — replaces `drona_info_jobdir.sh`/`.py`
- `drona_info_jobs.json`: `{"id": "$drona_create_manage_allworkflows", "field": "runtime_meta", "key": "jobinfo.*.id", "join": " "}` — replaces `drona_info_jobs.sh`
- `drona_create_manage.json` (the "Select Workflow" dropdown): `builtin:db_options` with no params — replaces `drona_select_wf.sh`/`.py`

Reach for a builtin when a retriever is *only* a fixed-shape `job_history` lookup with no other logic (file reads, HTML templating, Slurm calls). Anything else - including a lookup that also builds HTML, like `drona_slurm_logs.sh` - stays a script; only the pure-lookup piece of it is a builtin candidate.

## Scheduler-neutral (`retrievers/`)

| Retriever | Returns | Purpose |
|---|---|---|
| drona_info_jobdir.sh (+ .py) | value | Working directory of a workflow from the database (`drona_job_dir`). |
| drona_info_jobdir_html.sh | HTML | Working-directory bar/strip with a Files link; `WORKDIR_STYLE=inline` for a bar frame. Template `templates/workdir(-inline)-template.html`. |
| drona_info_jobs.sh | value | Job IDs of a workflow from the database. Superseded by `builtin:db_lookup` in `drona_info_jobs.json`; kept for environments that call it directly. |
| drona_monitor_files.sh | paths | Not a retriever: the name of the monitoring file, for the chart scripts below. |
| drona_cache.sh | function | Not a retriever: source it for `drona_cached <seconds> <command> [args]`, which shares a command's output between retrievers that ask the same thing within a few seconds. |
| drona_cpu_chart_active.sh | value | `ACTIVE` once the CPU monitor has written a sample (shows the CPU chart); `OFF` when monitoring was not turned on, else `INACTIVE`. |
| drona_cpu_chart_over.sh | value | `OVER` when a CPU sample of `NODE` is above 105 % of the job's CPUs (job uses more cores than allocated, or the CPU count is wrong), else `OK`. Params `JOB_DIR`, `RUN_ID`, `NODE`. The shared card uses `builtin:cpu_over`; a change here belongs there too. |
| drona_cpu_chart_data.sh | JSON | CPU/memory samples for the `chart` element, per node (`drona_monitoring/cpu_<RUN_ID>_<NODE>.jsonl`). The shared chart uses `builtin:monitor_data`; a change here belongs there too. |
| drona_gpu_chart_active.sh | value | `ACTIVE` once the GPU or PVC monitor has written a sample; `OFF` when monitoring was not turned on, else `INACTIVE`. |
| drona_gpu_chart_data.sh | JSON | GPU utilization/memory samples for the `chart` element, per node. The shared chart uses `builtin:monitor_data`; a change here belongs there too. |
| drona_storage_monitor_active.sh | value | `ACTIVE` once the storage monitor has written a sample (shows the storage results); `OFF` when it was not turned on, else `INACTIVE`. |
| drona_module_versions.sh | JSON options | A module's versions for a `dynamicSelect` (newest first): reads `$DRONA_ENV_DIR/module_versions/<cluster>.json`, built by `configuration/generate_module_versions.py`. "Not configured on this cluster" without that file. |

## Slurm (`schedulers/slurm/retrievers/`)

| Retriever | Returns | Purpose |
|---|---|---|
| drona_job_states.sh | JSON | Status of the selected job, of the workflow and of every job, the number of jobs, and a value that changes with the selected job's nodes, from one `squeue` call; for a `hidden` element with `outputs` (`drona_info_status.json`). |
| drona_info_slurmstatus.sh | value | Status of the selected job: PENDING, RUNNING or DONE (`drona_status`). Shares one `squeue` call with `drona_job_states.sh`, the next one, the JOBS card and its cancel list (`schedulers/slurm/drona_job_status.sh`, kept 10 s). |
| drona_info_workflow_status.sh | value | Status of the whole workflow over all its jobs (`drona_workflow_status`). |
| drona_info_workflow_result.sh | value | How a finished workflow ended (`drona_workflow_result`): COMPLETED, FAILED, CANCELLED or UNKNOWN. |
| drona_cancelable_jobs.sh | options | The workflow's jobs that can still be cancelled (cancel checkbox group). |
| drona_select_nodes.sh | options | Nodes of a job (squeue, sacct for finished jobs; scontrol expands the list) for the node picker. |
| drona_slurm_jobs.sh | HTML | Job cards: ID, name, walltime progress, state. Template `slurm-jobs-template.html`. `VIEW=lines`: every job as one compact, aligned row (an overall line first with 2+ jobs); `SINGLE_LINE=yes`: the same, only with exactly one job. A running job above 90 % of its time limit is shown in amber. |
| drona_slurm_jobs_table.sh | HTML | Status line + Job ID / Name / Status / Elapsed / Node(s) table. |
| drona_slurm_logs.sh | HTML | Last lines of `out.<jobid>` / `error.<jobid>` (optional `JOBID`, `LINES`). Template `slurm-logs-template.html`. |
| drona_slurm_sstat.sh | HTML | Live usage of a running job from sstat. Template `slurm-sstat-template.html`. |
| drona_slurm_efficiency.sh | HTML | Efficiency of finished jobs from one `sacct` call for all `JOBIDS` (CPU = TotalCPU / (Elapsed × AllocCPUS), memory = largest step MaxRSS / allocated memory; no seff). Template `slurm-seff-template.html`. `VIEW=compact` adds a "Next run" line (smaller memory/CPU/time requests) for successful jobs, and with `JOB_DIR` a note when the CPU chart's average differs from the efficiency by more than 10 points or its CPU count differs from the job's. |
| drona_slurm_seff.sh | HTML | **Deprecated** old name of `drona_slurm_efficiency.sh` (a wrapper), kept for environments that still name it; removed in ENV API 3.0. |
| drona_slurm_pending.sh | HTML | Why a pending job waits: reason in plain language + hint, estimated start (backfill), queue position among competing jobs in the partition, priority factors (sprio), requested resources, overlapping MAINT reservations. Params `JOBID` (or first of `JOBS`). Empty output when the job is not pending. |
| drona_slurm_outcome.sh | HTML | How a finished job ended: outcome + hint, exit code explained, failed steps, first error line from its own log (first 64 KB + last 1 MB), queue/run time, workflow jobs blocked by it. Params `JOBID` (or first of `JOBS`), `JOBS`. Fetch once. |
| drona_slurm_processes.sh | HTML | The user's processes on one node (srun --overlap inside the job, else ssh). Template `slurm-processes-template.html`. |
| drona_list_accounts.sh | options | Slurm accounts the user can charge on this cluster (`sacctmgr` associations, limited to Slurm's ClusterName), default account first and labelled "(default)". Prints `[]` without Slurm accounting. Used by the Account field of `drona_slurm_resources.json`. |
| drona_reservations.sh | options | Reservations the user can use, active first, then upcoming. |
| drona_gpu_availability.sh | JSON | GPUs free now per GRES type, from `sinfo`: `{"types": [{"type", "nodes", "gpus_per_node", "free": {GPUs free per node: node count}, "stranded"}]}`. Counts usable nodes only (idle/mix, not planned, reserved, drained; with free CPUs and memory) in the user's partitions. Environments render it themselves (LAMMPS `gputable.py`). |
| drona_reservation_gpus.sh | options | Accelerators (incl. MIG slices) and partitions on a reservation's nodes. |
| drona_reservation_summary.sh | HTML | One-line summary of the reservation choices plus warnings. |
