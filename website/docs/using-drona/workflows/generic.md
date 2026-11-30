---
sidebar_position: 0
---

# Generic Environment

The Generic Environment is a flexible, customizable environment that allows you to submit arbitrary computational jobs to HPC clusters. Unlike specialized environments tailored to specific applications or frameworks, the Generic Environment provides a streamlined interface for running any job that can be executed via a Bash script on a SLURM-managed cluster.

## Overview

The Generic Environment is ideal for:

- **Custom computational tasks** — Running unique codes or scripts not covered by specialized environments
- **Simple batch jobs** — Executing shell commands, Python scripts, or other executables
- **Prototyping and testing** — Quick iteration on new computational approaches before creating specialized environments
- **One-off analyses** — Running standalone analyses without needing a dedicated environment

## Key Features

The Generic Environment provides a straightforward interface to:

- Upload input files and data to your workflow directory
- Select and load software modules from the HPC environment
- Configure resource allocation (CPU cores, memory, compute time)
- Request GPU accelerators if available on your cluster
- Specify advanced task placement options for parallel jobs
- Define your custom job commands in a Bash script

## Form Fields and Options

When creating a workflow with the Generic Environment, you'll encounter the following sections:

### File Upload

- **Upload input files** — Add local files or directories needed by your job. This is useful for input data, configuration files, or custom scripts. You can upload multiple files and directories at once.

### Module Selection

- **Add modules** — Load software modules required by your job. The module selector provides dynamic search capabilities — simply start typing to filter available software packages. This interactive approach makes it easy to find and select modules without manually typing names, which helps avoid typos and ensures you're using the correct module names available on your cluster. Selected modules appear as blue bubbles that can be easily removed if needed.
- **Toolchain selection** — If available, you can optionally select a specific toolchain to organize your module selections. The available toolchains depend on your cluster's configuration.

### Task Configuration

Basic task settings for controlling parallelism:

- **Tasks** — Specify how many tasks your job uses. For serial jobs, leave this as 1. For MPI-based parallel codes, set this to the number of MPI processes.

### Advanced Task Options

When you check the "Advanced task options" box, additional fields become available:

- **Nodes** — Only use this if running multiple tasks across multiple nodes. This is common for distributed memory parallel codes (e.g., MPI). Leave it empty if you're unsure.
- **CPUs per task** — Set this for hybrid parallel codes that use both MPI and OpenMP. The total CPU cores allocated will be: `#tasks × #cpus_per_task`. For OpenMP-only jobs, set tasks to 1 and cpus_per_task to your desired thread count.

### GPU Configuration

- **Accelerator** and **Number of accelerators** — Select the GPU (or other accelerator) type if your job uses one, and how many. You must configure the appropriate environment in your job script to use it.
- **Number of GPUs** — Specify how many GPU accelerators you need (only relevant if you selected a specific accelerator type).

### Resource Allocation

- **Memory (total)** — Optionally specify the total memory your job needs in GB. Be conservative and request more rather than less. If your job exceeds the requested memory, it will be killed immediately. If not specified, the cluster sets it from the number of cores; Generate then shows the value in a note.
- **Run time** — Optionally specify your estimated job duration. The composer defaults to 2 hours if not provided (Generate shows a note). Jobs exceeding the requested wall time are killed immediately with loss of intermediate results.
- **Account** — Optionally select a different project account than your default. This is useful if you have multiple accounts and want to charge the job to a specific one.
- **Extra Slurm options** — Advanced field for specifying additional SLURM flags (e.g., `--exclusive`, `--reservation=NAME`). Only use this if you're familiar with SLURM options.



## Using the Generic Environment

### Basic Steps

1. **Upload input files** (optional) — If your job needs input files or data, upload them in the "Upload input files" section.

2. **Select modules** (if needed) — Search for and add any software modules your code requires. Choose an appropriate toolchain if necessary.

3. **Configure resources**:
   - Set the number of tasks for parallel jobs
   - If running across multiple nodes or using hybrid parallelism, enable "Advanced task options" and configure nodes and CPUs per task
   - Request GPUs if your job uses accelerators

4. **Set resource limits**:
   - Specify total memory (conservative estimate)
   - Provide expected run time (conservative estimate)
   - Choose an alternate project account if needed

5. **Advanced SLURM options** (optional) — Add extra SLURM flags if you need cluster-specific features like exclusive node access or reservations.

6. **Write your job script** — In the job composer's main editor, write your Bash script with the commands to run. The script will have access to all uploaded files, loaded modules, and specified resources. An imported script that has its own `#SBATCH` lines gets a warning: inside the job Slurm ignores them, so set those options in the **RESOURCES** card.

7. **Generate and Run** — Click **Generate** (or press **Ctrl+Enter**, **⌘+Enter** on a Mac) to see the generated scripts, then **Run** to submit your job to the cluster. While required fields are still empty, the bar next to **Generate** says how many; click it to go to the first one, even inside a folded card. After a successful Run, the **Run** button becomes **Open in Manage**, which shows the new workflow in Manage mode.

### Example Use Cases

**Simple Serial Job:**
- Tasks: 1
- CPUs per task: 1 (default)
- Memory: 4 GB
- Run time: 30 minutes
- Job script: Your Python script, compiled executable, or Bash commands

**Parallel OpenMP Job:**
- Tasks: 1
- Advanced options: CPUs per task = 8
- Memory: 16 GB
- Job script: Your OpenMP-enabled code compiled with threading support

**MPI Parallel Job:**
- Tasks: 16
- Advanced options: Nodes = 2 (distributes 16 tasks across 2 nodes)
- CPUs per task: 1 (default)
- Memory: 32 GB
- Job script: `mpirun` with your MPI-enabled executable

**GPU-Accelerated Job:**
- Tasks: 1
- CPUs per task: 4
- GPU accelerator: Select appropriate type (e.g., NVIDIA A100)
- Number of GPUs: 1 or more
- Memory: 32 GB
- Job script: Your GPU code with environment setup for the selected accelerator
