---
title: Form Parts
---

# Form Parts

Each file in `runtime_support/forms/` holds one or more ready-made form elements, each under its own top-level key. Use one with `$ref`:

```json
"destination": {
  "$ref": "$DRONA_RUNTIME_DIR/forms/drona_job_destination.json#/drona_runDestinationFinal"
}
```

A path after `#` can also point inside an element, for example to take just the memory field out of the resources section. Keys next to the `$ref` override the shared values. For how `$ref` works in general, see [Schema Decomposition](../environments/schema#referencing-a-sharedcurated-component-directory).

Many parts set fixed field names, such as `drona_memory` or `drona_job_dir`, that a shared map entry or another part reads. The tables below list the ones you are likely to use. Parts marked **Slurm** rely on Slurm commands and need an equivalent under another scheduler.

## Create Page

| Part | File → key | What it adds |
|---|---|---|
| Create/Manage switch | `drona_create_manage-table.json` → its three containers (whole file) | The **Create** and **Manage** buttons, and in Manage mode a table of the environment's workflows. Loads `schemas/create.schema.json` or `schemas/manage.schema.json` from the environment. Mode in `drona_create_manage_mode`, selected workflow in `drona_create_manage_allworkflows`. `drona_create_manage.json` is the same with a dropdown instead of a table. |
| Job name and location | `drona_job_destination.json` → `drona_runDestinationFinal` | A [`jobNameLocation`](../frontend/form-components#jobnamelocation) element: workflow name and directory, with defaults when left empty. Leave it out of pages where users need not choose, such as a download: they get the same defaults. |
| Resources (**Slurm**) | `drona_slurm_resources.json` → `drona_slurmCollapse` | Nodes, tasks, CPUs, GPU type and count, memory, run time, account and extra options, in a collapsible card titled RESOURCES, with a summary line of the current settings when folded. Pair it with the [`drona_slurm_params`](./maps-and-functions.md#map-references) map entry, which checks the values against the cluster. `drona_ContainerTraining` adds reservation choices. |
| Module picker | `drona_module_picker.json` → `drona_Modules` | Searchable software module selection. Set `module_db_root` next to the `$ref` (see [Module](../frontend/form-components#module)). |
| Resource monitoring | `drona_monitoring.json` → `drona_monitoringCollapse` | Two dropdowns, CPU monitor (`drona_cpu_monitor`) and GPU monitor (`drona_gpu_monitor`), each Off (default, empty value) or a sample interval of 5, 10, 30 or 60 s, in a folded MONITORING card with a summary line. Pair with the monitoring map entries; the Manage page shows the results as charts. |
| Storage monitor | `drona_storage_monitor.json` → `drona_storageMonitorEnable` | One dropdown (`drona_storage_monitor`): Off (default) or a check every 1, 2, 5 or 10 min of how fast the job's filesystems answer (working directory, `$HOME`, `$SCRATCH`, and the paths in the [site file](../overview/installation#site-files) `storage_monitor.json`). Not in the MONITORING card: put it in yours, with the `drona_storage_monitor` map entry and `[STORAGE_MONITOR_START]` / `[STORAGE_MONITOR_STOP]` in the job script. The Job Resources card shows the results |
| Resource monitoring with PVC | `drona_monitoring_pvc.json` → `drona_monitoringCollapse` | The same card plus PVC monitor (`drona_pvc_monitor`), shown when the accelerator is `pvc`. Use it instead of the one above if your jobs can run on Intel PVC |
| Import and upload | `drona_import_upload.json` → `drona_ImportUpload` | A picker to import an existing script from the cluster, and an uploader for files from the user's computer. |

## Manage Page

Most Manage parts start from the workflow selected in the Create/Manage switch. The hidden parts look up facts about it that the visible parts use, so include the hidden ones a visible part needs.

### Looking Up the Workflow

These are [`hidden`](../frontend/form-components#hidden) elements: they don't show anything, but hold a value for the rest of the page.

| Part | File → key | Value |
|---|---|---|
| Job IDs | `drona_info_jobs.json` → `drona_hidden_jobs_check` | The workflow's job IDs, in `drona_info_jobs` |
| Workflow directory | `drona_info_jobdir.json` → `drona_hidden_jobdir_path` | The workflow's directory, in `drona_job_dir` |
| Job status (**Slurm**) | `drona_info_status.json` → `drona_hidden_selected_job_status_check` | `PENDING`, `RUNNING` or `DONE`, in `drona_status` |
| Workflow status (**Slurm**) | `drona_info_status.json` → `drona_hidden_workflow_status_check` | Status over all the workflow's jobs, in `drona_workflow_status` |
| Workflow result (**Slurm**) | `drona_info_status.json` → `drona_hidden_workflow_result_check` | How a finished workflow ended, in `drona_workflow_result`: `COMPLETED`, `FAILED`, `CANCELLED` or `UNKNOWN`. Read once `drona_workflow_status` is `DONE`, which it stays. Already part of the JOBS panel (`drona_slurmPanel`) |

### Showing and Acting on the Workflow

| Part | File → key | What it shows |
|---|---|---|
| Run again | `drona_manage_actions.json` → `drona_runAgainBar` | A bar with **Rerun** and **Recreate**, for the top of the page. See [Run Again](#run-again) |
| Workflow actions | `drona_manage_actions.json` → `drona_workflowActions` | A folded card to remove the workflow from history, optionally with its files, for the bottom of the page. See [Workflow Actions](#workflow-actions) |
| Job and node pickers (**Slurm**) | `drona_scopes.json` → `drona_job_scope`, `drona_node_scope` | Choose one job of the workflow, and one of its nodes, for the cards that show one job or node |
| Workflow directory | `drona_info_jobdir_view.json` → `drona_workingDirectory` or `drona_workingDirectoryBar` | The directory, with a link to the file browser. See [Workflow Directory](#workflow-directory) |
| Jobs table (**Slurm**) | `drona_slurm_jobs_table.json` → `drona_slurmJobsTable` | The workflow's jobs with state, elapsed time and nodes |
| Jobs cards with cancel (**Slurm**) | `drona_slurm_jobs_panel.json` → `drona_slurmPanel` | Job cards with run time progress, and a choice of jobs to cancel. Cancelling needs the [`drona_cancel_jobs`](./maps-and-functions.md#map-references) map entry |
| Pending job (**Slurm**) | `drona_info_pending.json` → `drona_pending_section` | The **STATUS** card of a waiting job: why it waits, estimated start and queue position. Shown while `drona_status` is `PENDING` |
| Finished job (**Slurm**) | `drona_info_outcome.json` → `drona_outcome_section` | The **STATUS** card of a finished job: how it ended, exit code, failed steps and the first error line. Shown when `drona_status` is `DONE` |
| Job resources (**Slurm**) | `drona_job_resources.json` → `drona_job_resources` | Live usage and efficiency of a job, with a node picker, CPU and GPU charts, and the storage monitor's results |
| Live usage (**Slurm**) | `drona_info_sstat.json` → `drona_sstat_section` | Usage of a running job |
| Efficiency (**Slurm**) | `drona_info_seff.json` → `drona_job_summary_section` | CPU and memory efficiency of finished jobs |
| Processes (**Slurm**) | `drona_info_processes.json` → `drona_processes_section` | The user's processes on one node of the job |
| Logs | `drona_info_logs.json` → `drona_logCollapse` | The last lines of the job's output and error files, in tabs |
| CPU chart | `drona_info_cpu_chart.json` → `drona_hidden_cpu_chart_check`, `drona_cpu_chart` | CPU and memory use over time, once the CPU monitor has data |
| GPU chart | `drona_info_gpu_chart.json` → `drona_hidden_gpu_chart_check`, `drona_gpu_chart` | GPU use over time, once the GPU monitor has data |
| Storage results | `drona_info_storage.json` → `drona_hidden_storage_check`, `drona_storage_issues` | One line with the number of checks and the slowest answer, and the periods when storage was slow or did not answer, for all nodes of the job, once the storage monitor has data. Already in the Job Resources card |

### Run Again

`drona_runAgainBar` puts two buttons in a bar, for the selected workflow:

- **Rerun** asks for a name and location, then generates the workflow again with the values it was submitted with. The name starts as the original one, in the user's default runs directory; Drona warns when the location is the original workflow's directory.
- **Recreate** opens the Create form filled in with the workflow's values, with a new directory.

Both work without a driver. Inside, the bar uses the `workflowRerunRecreate` element, which you can also use on its own. The WorkflowHistory environment does: its schema is a [`dynamicTable`](../frontend/form-components#dynamictable) fed by [`builtin:db_options`](../environments/retriever-scripts#builtindb_options) with `environment: "*"`, plus the shared job and status checks and this element. It takes these options:

| Option | Description |
|---|---|
| `workflowField` | name of the field holding the selected workflow ID (default `drona_create_manage_allworkflows`, falling back to `allworkflows` for older environments) |
| `showDelete` | show the **Delete Workflow** button, which calls `DELETE /jobs/composer/history/<id>`; the workflow's record is removed after a confirmation, its working directory is kept |
| `showDisclaimer` | show the notice that links to the workflow's environment |
| `compact` | smaller buttons, for use in a bar |

### Workflow Actions

`drona_workflowActions` is a folded card with a red **REMOVE** card inside. **Remove from history** removes the workflow from Drona's history and keeps its directory; **Also delete files** deletes the directory too, which can't be undone. The removal is carried out when the user clicks **Run**, by the commands from the [`retrieve_workflow_actions`](./maps-and-functions.md#functions) function; the [tutorial](../tutorial/part-3.md#the-manage-driver) shows the driver.

### Workflow Directory

The directory has two looks:

| Key | Look |
|---|---|
| `drona_workingDirectory` | a card of its own, with its own label |
| `drona_workingDirectoryBar` | a slim bar titled "Workflow Directory:", for use between other cards |

Both use the `drona_info_jobdir_html.sh` retriever; its `WORKDIR_STYLE` and `HTML_TEMPLATE` parameters choose the template (see [Retrievers and Templates](./retrievers-and-templates.md)).

## Conventions for Shared Form Files

- **Keep fields that depend on each other in the same file.** `drona_create_manage-table.json` defines the mode switch and the workflow table together, so a change to one can't drift out of sync with the other.
- **Start shared keys and field names with `drona_`**, as the existing files do, so they don't clash with an environment's own.
