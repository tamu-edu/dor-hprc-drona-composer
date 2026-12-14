---
sidebar_position: 3
---

# Monitor Workflows

Submitting a workflow is only the beginning. Researchers want to know whether it is running, whether it is working as intended, and what it produced. On an HPC cluster that usually means logging in to a terminal, checking the queue, reading log files and copying results to a desktop to look at them. Drona's monitoring brings that into the same interface you used to create the workflow, so you can follow your work and act on it without switching tools.

## Manage Mode

Environments that support monitoring offer a **Manage** mode next to **Create**. In Manage mode you pick one of your workflows and the environment shows what it is doing and what it has produced. You can also open a workflow directly from **Recent workflows** on the environments page, or with **Open in Manage**, which takes the place of **Run** after a successful run.

The address bar follows what you pick: for a workflow in Manage mode it ends in `?environment=<environment>&mode=manage&workflow=<id>`. Reload the page, bookmark it or send the link to yourself, and Drona opens the same workflow again. Workflows are personal, so a link only opens a workflow for the person who ran it.

What you see depends on the workflow. The environment's author decides what is useful to show, so it can include:

- **Domain-specific results**: the scores, plots, structures or other artifacts the scientific application produces, presented so you can judge the outcome without downloading files or opening a separate program.
- **Job-specific information**: the state of each job in the workflow, how long it has run, its output and where its files are.
- **General information**: details that aren't specific to the workflow at all, such as resource utilization graphs that show how well the jobs use the CPUs, memory and GPUs they asked for. These help you request the right resources next time.

Manage mode can also offer actions on a workflow, for example to cancel it or to run it again.

![Drona monitoring a workflow](/img/user-guide/monitor.png)

## The Manage Page

Most environments build their Manage page from the same shared parts, so it reads the same way everywhere. From top
to bottom, it goes from the whole workflow to one job, then to the workflow's files and actions:

| Part | What it shows |
|---|---|
| **Run again:** | **Rerun** asks for a name and location and generates the workflow again with the values it was submitted with. If you choose the directory of the original workflow, Drona warns that files there may be overwritten. **Recreate** opens Create with those values filled in, in a new directory (`<name>-2`, `<name>-3`, …), so you can change something first. |
| **JOBS** | Every job of the workflow on one line: its state in colour, how long it has run, its time limit (amber when it gets close) and, once it has ended, how well it used what it asked for. **Cancel** stops a job that is still waiting or running. |
| Environment cards | What the environment itself shows: progress, plots, results. |
| **Job:** | Picks the job that the cards below describe. With one job there is nothing to pick. Some environments call it **Stage:**. |
| **STATUS · JOB** | For a waiting job: why it is waiting, in plain words. For a finished job: how it ended, its exit code, which steps failed and the first error line from its output. |
| **RESOURCES · JOB** | CPU, memory and GPU use of the job: live while it runs, a summary when it has ended, plus CPU and GPU charts per node if monitoring was turned on when it was created. If it wasn't, a line says so. The CPU chart shows the percentage of the cores the job was given (hover for "N of M cores"). An amber note appears when it goes above 100% (the job uses more cores than it asked for, or the count is wrong), and on a finished job when the chart's average differs from the efficiency figure, which comes from Slurm and is the one to trust. |
| **LOGS · JOB** | The end of the job's output and error files. Folded until you open it. |
| **WORKFLOW DIRECTORY** | Where the workflow's files are, with a link to open the directory. |
| **WORKFLOW ACTIONS** | Folded. Inside, the red **REMOVE** card removes the workflow from your history and, if you tick **Also delete files**, deletes its directory. Deleting files can't be undone. |

Environment authors can leave parts out or add their own, so a page may differ from this list. The shared parts
are listed in the [runtime library](../runtime-library/form-parts.md).

## How Monitoring Works Internally

Drona's monitoring relies on its **workflow history database**, which stores metadata that Slurm alone cannot provide such as the Drona environment used, the working directory, and all Slurm job IDs associated with the workflow. This database is populated automatically during job submission via the `drona_wf_driver_sbatch` driver template, which submits batch jobs, captures their IDs, and writes them back to the database record.

When you open Manage mode and select a workflow, Drona follows this pipeline:

```mermaid
flowchart LR
    A[Retrieve Workflow] --> B[Retrieve associated Job IDs]
    A --> C[Get workflow info]
    B --> D[Get job info]
    B --> E[Get performance metrics]
    C --> F[Render in Drona form]
    D --> F
    E --> F
```

For more details on the database schema, querying, or how `drona_wf_driver_sbatch` records job IDs, see the [Workflow History Database](../environments/database) page. For the complete list of the retriever functions that power the job monitoring, refer to [Retriever Scripts](../environments/retriever-scripts) page.

