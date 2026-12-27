# runtime_support catalog

One row per feature: everything an environment needs to use it, across the directories. Paths are relative
to `runtime_support/`; form keys are used as `"$ref": "$DRONA_RUNTIME_DIR/forms/<file>#/<key>"`, map
fragments as `"$include": ["<name>"]`. Retrievers are found by name (see `README.md`, "Live/dynamic data").

**Slurm** marks features whose pieces live (partly) in `schedulers/slurm/`; under another scheduler they need
that scheduler's equivalent.

## Create page

| Feature | Form (`forms/` file → keys) | Map include → keys | Python (map functions) | Retrievers | Notes |
|---|---|---|---|---|---|
| Create/manage mode switch | `drona_create_manage-table.json` (table picker) or `drona_create_manage.json` → `drona_ManageCreateContainer`, `drona_CreateContainer`, `drona_ManageContainer` | — | — | `builtin:db_options` | Field `drona_create_manage_mode` (create/manage); manage picks `drona_create_manage_allworkflows`. |
| Job destination (name + location) | `drona_job_destination.json` → `drona_runDestinationFinal` | — | — | — | |
| Slurm resources (**Slurm**) | `drona_slurm_resources.json` → `drona_slurmCollapse`, `drona_ContainerTraining` (reservation/training row) | `drona_slurm_params` → `DUMMY` (adds TASKS, NODES, CPUS, MEM, TIME, PARTITION, EXTRA) | `retrieve_slurm_params`, `retrieve_slurm_params_training`, `drona_cluster_name`, `cluster_max_cores` (`schedulers/slurm/params.py`, profiles in `schedulers/slurm/clusters/`) | `drona_list_accounts.sh`, `drona_reservations.sh`, `drona_reservation_gpus.sh`, `drona_reservation_summary.sh`, `drona_slurm_gpu_types.sh` (reads `<site_dir>/<cluster>/slurm_gpu_types.json`, written at Drona setup by `scripts/site/slurm/generate_slurm_gpu_types.py`) | GPU dropdown filters via retrieverParams: `NONE_LABEL`, `NONE_LAST`, `NONE`, `ANY_LABEL`, `VENDORS`, `EXCLUDE`, `COUNTS` (free/waiting labels, 1 s cutoff); `drona_slurm_gpu_types()` gives the same list to Python; the fallback profile takes `--partition`/`--constraint` from it. |
| Module picker | `drona_module_picker.json` → `drona_Modules` | — | — | — | Needs `module_db_root` next to the `$ref`. |
| Import upload | `drona_import_upload.json` → `drona_ImportUpload` | — | — | — | |

## Running inside the job

| Feature | Form | Map include → keys | Python | Job helper (`job_helpers/`) | Manage side |
|---|---|---|---|---|---|
| CPU monitoring | `drona_monitoring.json` → `drona_monitoringCollapse` (field `drona_cpu_monitor`) | `drona_cpu_monitor` → `CPU_MONITOR_START`, `CPU_MONITOR_STOP` | `retrieve_cpu_monitor_start/stop` (`monitoring.py`) | `drona_start_cpu_monitor` → `drona_monitoring/cpu_<run ID>_<node>.jsonl` | CPU chart (below) |
| GPU monitoring (NVIDIA) | same card (field `drona_gpu_monitor`, GPU from `drona_gpu`) | `drona_gpu_monitor_nvml` → `GPU_MONITOR_START`, `GPU_MONITOR_STOP` | `retrieve_gpu_monitor_start_nvml`, `retrieve_gpu_monitor_stop` | `drona_start_gpu_monitor_nvml` + `drona_gpu_nvml_sampler.py` → `drona_monitoring/accelerator_<run ID>_<node>.csv` | GPU chart (below) |
| Storage monitoring | `drona_storage_monitor.json` → `drona_storageMonitorEnable` (field `drona_storage_monitor`; not in the MONITORING card) | `drona_storage_monitor` → `STORAGE_MONITOR_START`, `STORAGE_MONITOR_STOP` | `retrieve_storage_monitor_start/stop` (60, 120, 300 or 600 s between checks) | `drona_start_storage_monitor` → `drona_monitoring/storage_<run ID>_<node>.jsonl` (results shared per user and node for 30 s) | Storage results (below) |
| PVC monitoring (Intel) | `drona_monitoring_pvc.json` → `drona_monitoringCollapse`: the card above plus field `drona_pvc_monitor`, shown for `drona_gpu` = `pvc`; use it instead of that card | `drona_pvc_monitor` → `PVC_MONITOR_START`, `PVC_MONITOR_STOP` | `retrieve_pvc_monitor_start/stop` (at least 10 s between samples) | `drona_start_pvc_monitor` (`xpumcli`) → `drona_monitoring/accelerator_<run ID>_<node>.csv` | GPU chart (below), lines named `pvc0`, ... |

Helpers are attached to the job as hidden additional files under `.drona/` by the map functions.

## Manage page

| Feature | Form (`forms/` file → keys) | Map include | Python | Retrievers (templates) |
|---|---|---|---|---|
| Workflow job IDs (hidden) | `drona_info_jobs.json` → `drona_hidden_jobs_check` (`drona_info_jobs`) | — | — | `builtin:db_lookup` |
| Working directory (hidden + bar) | `drona_info_jobdir.json` → `drona_hidden_jobdir_path` (`drona_job_dir`); `drona_info_jobdir_view.json` → `drona_workingDirectory`, `drona_workingDirectoryBar` | — | — | `builtin:db_lookup`; `drona_info_jobdir_html.sh` (`templates/workdir(-inline)-template.html`) |
| Job / workflow status (hidden) (**Slurm**) | `drona_info_status.json` → `drona_hidden_selected_job_status_check` (`drona_status`; also fills `drona_workflow_status`, `drona_job_states`, `drona_job_count` and `drona_job_nodes` where the page has them), `drona_hidden_workflow_status_check` (`drona_workflow_status`), `drona_hidden_workflow_result_check` (`drona_workflow_result`: COMPLETED/FAILED/CANCELLED/UNKNOWN once DONE) | — | — | `drona_job_states.sh`, `drona_info_workflow_status.sh`, `drona_info_workflow_result.sh` |
| Job + node scope pickers (**Slurm** nodes) | `drona_scopes.json` → `drona_job_scope`, `drona_node_scope` | — | job states via `drona_scheduler` | `builtin:db_job_options` (labels from `#DRONA label:` in job files), `drona_select_nodes.sh` |
| Workflow actions (rerun / recreate / delete) | `drona_manage_actions.json` → `drona_workflowActions` (+ `drona_action_select`, `drona_delete_dir_checkbox`) | (environment map entry) | `retrieve_workflow_actions` (`workflow.py`) | — |
| Cancel jobs (**Slurm**) | `drona_slurm_jobs_panel.json` → `drona_slurmPanel/elements/drona_cancel_jobs` | `drona_cancel_jobs` → `CANCEL` | `retrieve_cancel_jobs` (`cancel.py` → `scheduler.cancel_command`) | `drona_cancelable_jobs.sh` |
| Slurm jobs, card version (**Slurm**) | `drona_slurm_jobs_panel.json` → `drona_slurmPanel` (refresh 54 s and when the status of any job changes, while `drona_workflow_status` is not DONE; includes the workflow status and result) | — | — | `drona_slurm_jobs_json.sh` (JSON, shown with `slurm-jobs-json-template.html`; one-line reason under pending and unsuccessful jobs), `drona_cancelable_jobs.sh` |
| Slurm jobs, table version (**Slurm**) | `drona_slurm_jobs_table.json` → `drona_slurmJobsTable` (refresh 54 s and when `drona_status` changes, while `drona_workflow_status` is not DONE) | — | — | `drona_slurm_jobs_table.sh` (one-line reason under pending and unsuccessful jobs) |
| Job resources card (**Slurm**) | `drona_job_resources.json` → `drona_job_resources` (sstat/seff + node picker + CPU/GPU charts + storage results) | — | — | `drona_slurm_sstat.sh`, `drona_slurm_efficiency.sh` (deprecated old name `drona_slurm_seff.sh`), chart retrievers |
| Pending job: why waiting, start estimate, queue position (**Slurm**) | `drona_info_pending.json` → `drona_pending_section` (shown while `drona_status` is PENDING, refresh 60 s) | — | — | `drona_slurm_pending.sh` (squeue, scontrol, sprio); one-line labels shared with the jobs cards in `schedulers/slurm/drona_job_line.sh` |
| Finished job: how it ended, exit code, failed steps, first error line, timeline, blocked workflow jobs (**Slurm**) | `drona_info_outcome.json` → `drona_outcome_section` (shown when `drona_status` is DONE; fetched once, no refresh) | — | — | `drona_slurm_outcome.sh` (sacct, plus scontrol/sinfo/getent only for the states they explain; log scan bounded to first 64 KB + last 1 MB of the job's own stderr/stdout) |
| Live usage, separate section (**Slurm**) | `drona_info_sstat.json` → `drona_sstat_section` | — | — | `drona_slurm_sstat.sh` (`slurm-sstat-template.html`) |
| Efficiency, separate section (**Slurm**) | `drona_info_seff.json` → `drona_job_summary_section` | — | — | `drona_slurm_efficiency.sh` (`slurm-seff-template.html`) |
| Processes on a node (**Slurm**) | `drona_info_processes.json` → `drona_processes_section` | — | — | `drona_slurm_processes.sh` (`slurm-processes-template.html`) |
| Job logs (out/error files) | `drona_info_logs.json` → `drona_logCollapse` (tabs: `drona_logCollapse/elements/drona_log_tabs`) | — | — | `drona_slurm_logs.sh` (`slurm-logs-template.html`) |
| CPU chart | `drona_info_cpu_chart.json` → `drona_hidden_cpu_chart_check`, `drona_cpu_chart` | — | — | `drona_cpu_chart_active.sh`, `builtin:monitor_data`, `builtin:cpu_over` (note in `drona_job_resources.json`) |
| GPU chart | `drona_info_gpu_chart.json` → `drona_hidden_gpu_chart_check`, `drona_gpu_chart` | — | — | `drona_gpu_chart_active.sh`, `builtin:monitor_data` |
| Storage results | `drona_info_storage.json` → `drona_hidden_storage_check`, `drona_storage_issues` | — | — | `drona_storage_monitor_active.sh`, `builtin:storage_issues` (template `storage-issues-template.html`) |

## Submit

| Feature | File | Notes |
|---|---|---|
| Pipeline submit (**Slurm**) | `schedulers/slurm/drona_wf_driver_sbatch <job files>` | Called from an environment driver. Submits each job file with `afterok` on the previous one, records `jobinfo` (id + `#DRONA label:`) in the workflow record. |
