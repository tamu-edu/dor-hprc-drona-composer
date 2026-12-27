# Driver scripts

- `engine.py`, `utils.py`: turn an environment's form values into the driver and job scripts.
- `drona_guard.py`: runs a script within resource limits. The rest of this page is about the guard.

# The guard

Retriever scripts run on the web node, which all users share. The guard makes sure one script can't take more than
its share. How to switch it on and change the limits is in the website docs, *Installation → config.yml*
(`guard_enabled`, `retriever_limits`).

## What it does

1. It starts the script in its own session, on `cores` randomly chosen cores.
2. Five times per second it adds up the CPU time and memory of the script and everything it started.
3. Over a limit, it freezes all those processes (so nothing new starts), kills them, and reports the reason.
4. When the script ends normally, it also stops what the script left in the background.

| Limit | How it is measured | Over the limit |
|---|---|---|
| `run_time` | Clock time | Stopped |
| `cpu_time` | All processes together, also those that have ended | Stopped |
| `memory_mb` | Memory in use by all processes together, without program files. Memory that forked processes share counts once | Stopped |
| `cores` | CPU affinity | The processes share the cores |
| `address_space_mb` | Reserved memory, per process (`RLIMIT_AS`); a safety net for a script that fills memory between two checks | The program gets an out-of-memory error |
| `output_mb` | Standard and error output together, counted by the web worker that reads it, so also without the guard | Stopped |

## Detached processes

A process that detaches itself (`setsid`, `nohup`, double fork) normally escapes when its script is killed. The guard
is a *child subreaper* (`prctl(PR_SET_CHILD_SUBREAPER)`): Linux hands such processes to the guard, so they still count
and are still stopped. This needs no root, cgroups or other setup.

A PID namespace would be stricter, but `ssh` refuses to run inside one ("Bad owner or permissions on
/etc/ssh/ssh_config.d/..."), and some retrievers use ssh.

## How it is started

`views/guard.py` runs the retrievers and has two ways to start the guard:

- **A copy of the app process** (`fork`), the normal way: about 6 ms per call.
- **A separate program**, about 30 ms per call, most of it starting Python. Used when the app has more than one thread:
  a copied process has the locks of the other threads but not the threads that release them, so it could hang.

As a program it also works by hand, with Python 3.6 or newer and nothing else:

```bash
python3 drona_guard.py --run-time 10 --memory-mb 512 -- bash my-retriever.sh
```

Its exit code is the script's own (128+n for signal n), 124 when the guard stopped it, 125 when it could not start.

If the guard itself fails, the web worker stops waiting 2 seconds after the run time, and kills the script.

## Drivers: report-only

Driver scripts run with the guard too, but only to measure them (`--report-only 1`): no limits are set, nothing is
stopped, and what a driver leaves in the background stays. Only a request to stop the run (`/ws-kill-job/<id>`, or
SIGTERM to the guard) ends the driver and everything it started: SIGTERM first, SIGKILL after 2 seconds. The limits to compare with are `DRIVER_LIMITS` in
`views/guard.py`: 600 s of run time, 60 s of CPU time and 1024 MB of memory.

The guard adds JSON lines to `logs/driver_usage`: one when a driver ends (`"kind": "end"`), and one when it reaches 80%
of a limit (`near`) or goes over it (`over`). Over a limit, the user also sees a warning below the driver's output. `memory_mb` is the highest value so far. To see what would be stopped:

```bash
grep '"over"' logs/driver_usage
```

In a system-wide install this file has to exist and be writable by all users, like the other logs (`setup.sh` creates
it). If it can't be written, the driver runs without the guard.

When drivers get real limits, don't use `RLIMIT_*` for them: by default Slurm gives a job the limits of the shell that
submits it.

## Where a stop shows up

- For the user: in the bar above the form, with the limit; the script's path is under "Details".
- For the admin or environment author: one JSON line per failure in `logs/retriever_errors`, with time, user, script,
  parameters, duration and reason. `kind` is `timeout`, `cpu_time` or `memory_mb` for a stop by a limit.

## What it does not cover

- It guards against scripts that run away, not against a user who wants to get around it: the guard runs as the user.
- If the guard itself is killed with `kill -9`, the script ends, but a detached process can live on.
- A process that hangs on storage can't be killed until the storage answers. The web worker doesn't wait for it.
- No limit yet on how many retrievers run at the same time.
- Without Linux (a local install on macOS), only the run time and the output are limited.

Tests: `tests/test_guard.py` (both ways to start it) and `tests/test_retriever_timeout.py` (without the guard).
