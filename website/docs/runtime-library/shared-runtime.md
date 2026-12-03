---
title: Shared Runtime Copy
---

# Shared Runtime Copy

Drona runs on the portal node, and so does its copy of the runtime library (`runtime_support/`). Everything Drona starts itself (forms, retrievers, maps, the driver) finds the library through `DRONA_RUNTIME_DIR`, which Drona sets to that copy.

Some of the library's files are also useful **outside** Drona: run by hand on a login node, or from a job on a compute node. Those nodes usually can't see the portal node's disk. For them, each release ships the files as a separate package that a site unpacks on shared storage. Drona doesn't set anything for this copy: whoever runs a script outside Drona sets `DRONA_RUNTIME_DIR` to it.

This page is for administrators (installing the copy) and for users and environment authors (using it).

## What's in It

The files listed in `runtime_support/SHARED_RUNTIME`, in the same layout as `runtime_support/`:

| Path | What it is |
|---|---|
| `schedulers/slurm/drona_wf_driver_sbatch` | The submit wrapper that drivers call. It submits the job files and records the job ids with the workflow. |
| `db_access/` (without `builtin_retrievers.py`) | Workflow database access, used by the submit wrapper. |
| `job_helpers/` | CPU, GPU and PVC monitors, the NVML sampler, `drona_start_server`. |
| `configuration/` | Admin and environment-author scripts, such as `generate_module_versions.py`. |
| `drona_runtime_paths.py` | A small path helper. |

Plus `SHARED_RUNTIME` and a `VERSION` file.

Forms, maps, `drona_runtime_utils/`, retrievers and templates are **not** in it: they are only used to build forms and generate workflows, which always happens on the portal node.

## Installing It (Administrators)

Each [release](https://github.com/tamu-edu/dor-hprc-drona-composer/releases) has `drona-runtime-<version>.tar.gz` and its `.sha256` file next to the main package. Unpack it on storage that login and compute nodes can read, one folder per version, with a `current` link to the one in use. In the examples on this page, `/path/to/shared/drona-runtime` is a **placeholder**: replace it with the directory your site chooses.

```bash
cd /path/to/shared/drona-runtime                  # placeholder: your shared path
sha256sum -c drona-runtime-2.2.0.tar.gz.sha256
tar -xzf drona-runtime-2.2.0.tar.gz              # creates drona-runtime-2.2.0/
ln -sfn drona-runtime-2.2.0 current
```

Upgrade it together with Drona. Keep the previous version for a while, so anything still using it by its version path keeps working.

From a checkout, without a release, build the same package with:

```bash
scripts/build-shared-runtime.sh <version> [output-dir]
```

Tell your users the path, e.g. in your cluster's Drona documentation.

## Using It (Users and Environment Authors)

Set `DRONA_RUNTIME_DIR` to the shared copy before running a driver or script outside Drona. Your site's Drona documentation gives the actual path; `/path/to/shared/drona-runtime` below is a placeholder.

```bash
export DRONA_RUNTIME_DIR=/path/to/shared/drona-runtime/current

# Rerun a workflow's driver by hand, from the workflow directory
cd /path/to/workflow
bash run.sh

# Run an admin or environment-author script
python3 $DRONA_RUNTIME_DIR/configuration/generate_module_versions.py --cluster aces -o module_versions Matlab
```

A driver rerun this way submits its jobs normally. Without `DRONA_WF_ID` set, the submit wrapper doesn't record the jobs with the workflow, so they don't appear on its Manage page.

Configuration scripts take the cluster from `--cluster`, or else from `DRONA_CLUSTER`.

### In job scripts

A job submitted from Drona inherits Drona's environment, including `DRONA_RUNTIME_DIR`, which there points to the **portal node's** copy. On a compute node that path usually doesn't exist. So a job script must not use `$DRONA_RUNTIME_DIR` unless it sets it to the shared copy first:

```bash
export DRONA_RUNTIME_DIR=/path/to/shared/drona-runtime/current
```

Monitors don't need this: Drona copies them into the workflow's `.drona/` folder when it generates the workflow, and job scripts run them from there.

## Adding a File to the Copy (Developers)

List the file or directory in `runtime_support/SHARED_RUNTIME`, one path per line, relative to `runtime_support/`. Everything listed must:

- use only the Python standard library or plain shell;
- import no `runtime_support` file that isn't also listed;
- run on the oldest Python found on login and compute nodes (3.6 on some clusters).
