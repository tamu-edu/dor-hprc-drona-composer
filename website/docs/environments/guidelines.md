---
sidebar_position: 3
---

# Guidelines: Environments People Can Use

A Drona Environment is only as good as its form. The people who open it are often new to the cluster, or experts
in their science but not in Slurm. This page collects patterns that worked in the environments shipped with Drona
(Generic, LAMMPS, AlphaFold, PyTorch-Lightning and others). None of them needs anything special from Drona: they are
choices in your schema, map and `utils.py`.

## Who Opens Your Environment

| | New users | Domain experts |
|---|---|---|
| Know | Little about the cluster or Drona | Their code (LAMMPS, AlphaFold, PyTorch, …), not Slurm |
| Want | A job that works, without understanding everything | To describe the science; resources should follow from it |
| Look at | The form, top to bottom | The science settings: input, model, task |
| Fear | Breaking something, wasting their allocation | Asking for the wrong resources for the problem size |

A good environment serves both: it works with no input at all, and it speaks the domain's language.

## Make the Default Runnable

The first thing a new user sees should generate and run as it is: an example input selected, valid defaults, a
sensible GPU choice. "Generate, then Run" is the best first lesson, and it shows the user what a working job looks
like before they change anything.

- Ship a small example input with the environment, or point at one the site provides, and select it by default.
- Leave fields empty only when an empty value has a meaning, and say what it is in the help text: "Empty: 2 hours."
- Don't put placeholder commands in a job script (`echo "replace me"`). A default either does real work or nothing.

## Use the Domain's Words

- Order the cards the way a researcher thinks about the problem, science first: for example **TASK · DATA · MODEL ·
  TRAINING**, then **RESOURCES** and **MONITORING**.
- Short UPPERCASE card titles, matching the rest of Drona: "RESOURCES", not "Slurm options".
- Short field labels. Put the detail in the ⓘ help text, not in the label.
- Under a choice whose options need explaining, show **one line** describing the selected option, instead of a long
  tooltip. A `staticText` with a `condition` per option works well.

## Derive Resources Where You Can

Domain experts know their problem size, not how many GPUs it needs. When the form can work out resources from the
science settings, do it, and show the result:

- LAMMPS picks an acceleration strategy (CPU, GPU, Kokkos, …) from the input file and the hardware, and fills in
  the resources from it.
- AlphaFold asks for *full* or *reduced* databases, and from that builds either a CPU job followed by a GPU job, or
  a single GPU job.

Keep **RESOURCES** available to override, folded, with a `summary` that shows what was chosen.

## Fold What Most People Don't Need

- Put advanced options in a **collapsed sub-card** inside the card they belong to, not in a separate "Advanced"
  card at the bottom.
- Give folded cards a `summary` line (`"layout": {"preset": "card", "title": "MODEL", "summary": "$model · $epochs epochs"}`),
  so experts can check the settings without opening anything. See
  [Form Components](../frontend/form-components.md).
- A choice with a single possible value doesn't need a dropdown: `hideWhenSingle` shows it as plain text.
- Filters above a long list (as on the LAMMPS Create page) beat a dropdown with forty entries.

## Check Values Before the Job Does

A typo should fail in the preview, not after an hour in the queue. In `utils.py`:

- Check what you can: file exists and is readable, numbers in a plausible range, options that fit together.
- `drona_add_error` stops Generate with a clear message. `drona_add_warning` lets the user go on, but tells them
  what looks wrong: a learning rate of 5, a run time longer than the partition allows.
- Say what to do, not only what is wrong: "Copy the input to a directory you own and select that copy."

See [Utility Functions](utils.md) for the message functions.

## Use the Shared Parts

The [Drona Runtime Library](../runtime-library/index.md) has ready-made parts: the RESOURCES and MONITORING
cards on Create, and on Manage the JOBS, STATUS, RESOURCES and LOGS cards, the workflow directory and the
workflow actions. Using them means your environment looks and behaves like the others, and gets their fixes for free.
Add your own cards for what only your environment knows: progress, results, plots.

On the Manage page, keep the same order as the other environments: the whole workflow first (Run again, JOBS, your
workflow-wide cards), then the **Job:** picker with the cards for one job (STATUS, your job cards, RESOURCES, LOGS),
then the workflow directory and actions. See [Monitor Workflows](../using-drona/monitoring.md#the-manage-page).

## Keep the Site Out of the Code

An environment should work on another cluster with as few changes as possible:

- Use plain scheduler commands (`sbatch`, `squeue`, `sinfo`), not site-specific wrapper tools. Better still, use
  the shared retrievers, which hide the scheduler.
- Put cluster-specific data (module versions, GPU types, paths to containers or databases) in data files per cluster,
  or in one clearly named variable at the top of a script, never spread through the code.
- When something site-specific is missing, say so and carry on: "The input checker is not installed on this
  cluster", not a stack trace.
- Get the cluster name from Drona (`$DRONA_CLUSTER`, or `drona_cluster_name()` in Python), not from a site tool.

## A Short Checklist

- [ ] Generate → Run works without changing anything.
- [ ] Card titles are short and UPPERCASE; science cards come first.
- [ ] Every field has a short label and an ⓘ help text that says what an empty value means.
- [ ] Advanced options are folded, and folded cards have a summary.
- [ ] Mistakes show up in the preview as errors or warnings, with what to do about them.
- [ ] The Manage page uses the shared cards, in the usual order.
- [ ] No site-specific tools or paths in the code; site data in one place.
