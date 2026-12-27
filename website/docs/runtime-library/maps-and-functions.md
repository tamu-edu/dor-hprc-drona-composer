---
title: Map References and Functions
---

# Map References and Functions

A form part collects values; a map entry turns them into something the job scripts and drivers can use. The library has both halves: shared `map.json` entries, the Python functions they call, and the command drivers use to submit jobs.

## Map References

A map reference is a small JSON file in `runtime_support/maps/`, in the same format as `map.json`. An environment includes it with the reserved `$include` key:

```json
{
  "$include": ["drona_slurm_params", "drona_cancel_jobs"]
}
```

Its entries then work as if they were written in the environment's own `map.json`. Each one reads fixed field names, so include the [form part](./form-parts.md) that goes with it; a missing field becomes an empty value, without an error.

| Reference | Keys it adds | Form fields it reads | Use it with |
|---|---|---|---|
| `drona_slurm_params` | `TASKS`, `NODES`, `CPUS`, `MEM`, `TIME`, `PARTITION`, `EXTRA`, checked against the cluster | `drona_nodes`, `drona_tasks`, `drona_cpus`, `drona_memory`, `drona_gpu`, `drona_numgpu`, `drona_walltime`, `drona_account`, `drona_extra_slurm` | the resources part |
| `drona_cancel_jobs` | `CANCEL`: the commands that cancel the chosen jobs | `drona_create_manage_mode`, `drona_cancel_jobs`, `drona_info_jobs` | the jobs cards with cancel, and the job IDs lookup |
| `drona_cpu_monitor` | `CPU_MONITOR_START`, `CPU_MONITOR_STOP`: lines for the job script | `drona_cpu_monitor`: empty = off, else the sample interval in seconds (an old "yes" means 10 s) | the resource monitoring part, and the CPU chart on the Manage page |
| `drona_gpu_monitor_nvml` | `GPU_MONITOR_START`, `GPU_MONITOR_STOP`: lines for the job script (NVIDIA GPUs) | `drona_gpu`, `drona_gpu_monitor`: empty = off, else the sample interval in seconds | the resource monitoring part, and the GPU chart |
| `drona_pvc_monitor` | `PVC_MONITOR_START`, `PVC_MONITOR_STOP`: lines for the job script (Intel PVC) | `drona_gpu`, `drona_pvc_monitor`: empty = off, else the sample interval in seconds (at least 10) | the resource monitoring part with PVC, and the GPU chart |
| `drona_storage_monitor` | `STORAGE_MONITOR_START`, `STORAGE_MONITOR_STOP`: lines for the job script | `drona_storage_monitor`: empty = off, else seconds between checks (60, 120, 300 or 600) | the storage monitor part, and the storage results in the Job Resources card |

Put the keys in your job script or driver as placeholders, for example `[MEM]` or `[CPU_MONITOR_START]`. The rules for merging, key clashes and placeholders inside values are in [Map Files](../environments/map#shared-mappings-with-include).

## Functions

The functions behind these entries live in `runtime_support/drona_runtime_utils/` (the Slurm ones in `runtime_support/schedulers/slurm/params.py`). Every environment's `map.json` can call them directly, without copying them into its own `utils.py`:

```json
"MANAGE": "!retrieve_workflow_actions($drona_create_manage_mode, $drona_delete_workflow, $drona_delete_files, $drona_create_manage_allworkflows, $drona_job_dir)"
```

| Function | Returns |
|---|---|
| `retrieve_slurm_params(...)` | Nothing; adds the Slurm placeholders through `drona_add_mapping`, after the [cluster profile](./site-tailoring.md#cluster-profiles) has checked the values |
| `retrieve_slurm_params_training(...)` | The same, for the resources part with reservation choices |
| `drona_cluster_name()` | The current cluster's name, lowercase |
| `cluster_max_cores()` | Cores per node of the current cluster, or nothing if unknown |
| `retrieve_workflow_actions(...)` | The commands for the action chosen in the [workflow actions](./form-parts.md#workflow-actions) part, or a command that prints `No action taken.` |
| `retrieve_cancel_jobs(...)` | The commands that cancel the chosen jobs |
| `retrieve_cpu_monitor_start/stop(...)` | The lines that start and stop the CPU monitor, and the monitor itself as a hidden file of the workflow |
| `retrieve_gpu_monitor_start_nvml(...)`, `retrieve_gpu_monitor_stop(...)` | The same for the NVIDIA GPU monitor |
| `retrieve_pvc_monitor_start(...)`, `retrieve_pvc_monitor_stop(...)` | The same for the Intel PVC monitor; nothing when the accelerator is not `pvc` |
| `retrieve_server_start(name, command)`, `retrieve_server_stop(name)` | The lines that start a web server (TensorBoard, Jupyter, ...) next to the job's commands and stop it afterwards; see [Web Servers in a Job](#web-servers-in-a-job) |

An environment's own `utils.py` is searched first, so a local function with the same name takes over. Give your own functions distinct names.

The functions that add messages, files and mappings, such as `drona_add_warning` and `drona_add_additional_file`, are part of Drona itself rather than the library; see [Utility Functions](../environments/utils).

### Web Servers in a Job

`retrieve_server_start` and `retrieve_server_stop` run a web server next to the job's own commands and show it on
the Manage page:

```json
"WEB_START": "!retrieve_server_start(tensorboard, 'tensorboard --logdir logs --port $DRONA_SERVER_PORT --bind_all')",
"WEB_STOP": "!retrieve_server_stop(tensorboard)"
```

Put `[WEB_START]` before the commands in the job script and `[WEB_STOP]` after them. The job then runs
`drona_start_server`, which picks a free port, passes it as `$DRONA_SERVER_PORT`, starts the command in its own
process group and records job, node and port in `drona_services/<name>.json` in the job's directory. The server
must listen on that port, on all interfaces (for example `--bind_all` or `0.0.0.0`), so the node proxy can reach it.
`name` may contain letters, digits and `_`.

On the Manage page, a `staticText` shows it with the shared retriever and the
[built-in service template](../frontend/form-components#built-in-template-service-frame):

```json
{
  "type": "staticText",
  "name": "tensorboard_view",
  "isDynamic": true,
  "format": "json",
  "template": "builtin:service-frame",
  "retriever": "drona_service_status.sh",
  "retrieverParams": {
    "NAME": "tensorboard", "TITLE": "TensorBoard", "HEIGHT": "700",
    "JOB_DIR": "$drona_job_dir", "DRONA_WORKFLOW_ID": "$drona_create_manage_allworkflows"
  },
  "refreshInterval": 15,
  "refreshWhile": "!drona_workflow_status.DONE",
  "layout": { "preset": "card", "title": "TENSORBOARD" }
}
```

`HEIGHT: "0"` shows only the "Open in new tab" link.

A job that does not run in the workflow's directory, such as one submitted from a Manage run (which works in
`.drona/runs/<time>/`), sets `DRONA_SERVICES_DIR` to the workflow's directory before `[WEB_START]`, so the record is
written where the Manage page looks:

```bash
export DRONA_SERVICES_DIR=/path/to/the/workflow
```

To show or hide other parts of the page depending on the server, a hidden field can ask the same retriever for one word,
`here` (starting or running), `other` (running, but in another job than `SCOPE`) or `none`:

```json
{
  "type": "hidden", "name": "tb_state", "isDynamic": true, "refreshInterval": "15",
  "retriever": "drona_service_status.sh",
  "retrieverParams": { "NAME": "tensorboard", "JOB_DIR": "$drona_job_dir", "FORMAT": "state", "SCOPE": "$drona_job_scope" }
}
```

Conditions such as `tb_state.here` or `!tb_state.here` then switch between the server view and a start option.
Requires Drona environment API 2.4.

### Empty Arguments

An argument whose `$field` was not part of the submitted form, for example because a `condition` hid it, is passed as an empty string `""`. Such a field looks the same as one the user left empty. Older Drona versions passed `None`, and before that the literal text `"$fieldname"`. A function that must also run on those versions should accept all three, for example `value is None or value == "" or value == "$fieldname"`. This applies only to function arguments: elsewhere in a `map.json` value, an unknown `$field` is left as literal text.

## Submitting Jobs: `drona_wf_driver_sbatch`

Drivers submit their job scripts with the library's submit command:

```bash
$DRONA_RUNTIME_DIR/schedulers/slurm/drona_wf_driver_sbatch first.job second.job
```

It submits the job scripts in order, each one waiting for the previous one to succeed, and prints the job IDs. It also records each job's ID in the workflow's database record, with the label from a `#DRONA label:` line in the job script if there is one. That record is how the Manage page parts find the workflow's jobs. See [Driver](../environments/driver) for writing drivers.
