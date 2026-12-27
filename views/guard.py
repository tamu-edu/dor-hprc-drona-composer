"""Resource limits for the scripts Drona starts: the settings from config.yml, and running a command within them.
machine_driver_scripts/drona_guard.py enforces the limits; machine_driver_scripts/README.md explains how."""
import gc
import locale
import os
import json
import selectors
import signal
import subprocess
import sys
import time
from collections import namedtuple

from machine_driver_scripts import drona_guard

GUARD_SCRIPT = os.path.abspath(drona_guard.__file__)

# The guard needs a moment more than the run time to stop a script and report it.
GUARD_GRACE_SECONDS = 2

# After the kill, wait this long for a script's output pipes to close. They stay open when a process hangs on
# storage (it ignores SIGKILL) or has detached itself; waiting for it would block the web worker.
KILL_GRACE_SECONDS = 2

# Seconds and MB, for the script and everything it starts together; address_space_mb is per process.
RETRIEVER_LIMITS = {
    "run_time": 10,
    "cpu_time": 10,
    "cores": 1,
    "memory_mb": 512,
    "address_space_mb": 4096,
    "output_mb": 50,  # checked here, not by the guard; a viewer with many AlphaFold structures prints over 20 MB
}


# Drivers on the web node. Report-only for now: logs/driver_usage shows what drivers use and which would be stopped.
# When these are enforced, don't use RLIMIT_*: by default Slurm gives a job the limits of the shell that submits it.
DRIVER_LIMITS = {
    "run_time": 600,
    "cpu_time": 60,
    "memory_mb": 1024,
}
DRIVER_USAGE_LOG = os.path.abspath(os.path.join(
    os.path.dirname(os.getenv("LOG_DIRECTORY", "logs/drona_log")), "driver_usage"))


def driver_guard(**tag):
    """Arguments for Python to run a driver with the guard in report-only mode; `tag` is added to each report."""
    options = []
    for name, value in DRIVER_LIMITS.items():
        options += ["--" + name.replace("_", "-"), str(value)]
    return ["-S", "-E", GUARD_SCRIPT, "--report-only", "1", "--tag", json.dumps(tag)] + options


def _positive_int(name, value):
    try:
        number = 0 if isinstance(value, (bool, float)) else int(value)
    except (TypeError, ValueError):
        number = 0
    if number <= 0:
        raise ValueError(f"{name} must be a positive whole number, got {value!r}")
    return number


def resolve_retriever_limits(config):
    """The defaults above, changed by `retriever_limits` in config.yml. The run time can also come from the older
    `retriever_timeout` setting or the DRONA_RETRIEVER_TIMEOUT environment variable. Resolved once at startup; a
    mistake stops the app with an error naming the setting."""
    limits = dict(RETRIEVER_LIMITS)
    if "retriever_timeout" in config:
        limits["run_time"] = _positive_int("retriever_timeout", config["retriever_timeout"])
    elif os.getenv("DRONA_RETRIEVER_TIMEOUT"):
        limits["run_time"] = _positive_int("DRONA_RETRIEVER_TIMEOUT", os.environ["DRONA_RETRIEVER_TIMEOUT"])

    own = config.get("retriever_limits") or {}
    if not isinstance(own, dict):
        raise ValueError(f"retriever_limits must be a list of settings such as run_time: 10, got {own!r}")
    for key, value in own.items():
        if key not in limits:
            raise ValueError(f"retriever_limits: unknown setting {key!r}, choose from {', '.join(limits)}")
        limits[key] = _positive_int(f"retriever_limits: {key}", value)
    return limits


def guard_supported():
    """The guard needs Linux; a local install on another system runs without it."""
    return sys.platform.startswith("linux")


def guard_options(limits, report_fd):
    options = ["--report-fd", str(report_fd)]
    for name, value in limits.items():
        if name != "output_mb":
            options += ["--" + name.replace("_", "-"), str(value)]
    return options


def single_threaded():
    """A fork copies locks, but not the threads that would release them, so it is only safe with one thread."""
    try:
        return len(os.listdir("/proc/self/task")) == 1
    except OSError:
        return False


class ForkedGuard:
    """The guard as a copy of this process. Much faster than a new Python (about 6 instead of 30 ms)."""

    def __init__(self, command, limits, cwd, env, stdout, stderr, report):
        self.returncode = None
        self.pid = os.fork()
        if self.pid == 0:
            self._run(command, limits, cwd, env, stdout, stderr, report)

    @staticmethod
    def _run(command, limits, cwd, env, stdout, stderr, report):
        code = drona_guard.FAILED
        try:
            gc.disable()  # a collected file object of the app could close one of our files
            os.setsid()
            os.dup2(stdout, 1)
            os.dup2(stderr, 2)
            # Nothing else of the web app may stay open here, such as its connections
            for fd in map(int, os.listdir("/proc/self/fd")):
                if fd > 2 and fd != report:
                    try:
                        os.close(fd)
                    except OSError:
                        pass  # the one that listed the folder
            os.chdir(cwd)
            args = drona_guard.Arguments(guard_options(limits, report) + ["--"] + command)
            args.env = env
            code = drona_guard.guard(args)
        except BaseException as e:
            os.write(2, f"drona_guard: {e}\n".encode())
        finally:
            os._exit(code)

    def poll(self):
        if self.returncode is None:
            pid, status = os.waitpid(self.pid, os.WNOHANG)
            if pid:
                self.returncode = os.waitstatus_to_exitcode(status)
        return self.returncode


def start(command, limits, use_guard, cwd, env, stdout, stderr, report):
    """Start the command in its own process group, with the guard when use_guard is set."""
    if use_guard and single_threaded():
        return ForkedGuard(command, limits, cwd, env, stdout, stderr, report)
    if use_guard:
        # -S -E: no site-packages and no PYTHON* variables; starts faster, and a script's settings can't break it
        command = ([sys.executable or "python3", "-S", "-E", GUARD_SCRIPT] + guard_options(limits, report)
                   + ["--"] + command)
    return subprocess.Popen(command, stdout=stdout, stderr=stderr, cwd=cwd, env=env, start_new_session=True,
                            pass_fds=(report,) if use_guard else ())


# stopped: None, or why: {"limit", "value", "message"}. left_running: a process survived the kill.
Result = namedtuple("Result", "returncode stdout stderr stopped left_running")

_not_ended = []  # killed, but hanging on storage; collected later so that they don't stay as zombies


def run(command, limits, use_guard, cwd, env):
    """Run the command (a list) and return its Result. With use_guard within all limits, otherwise only within
    limits["run_time"] and limits["output_mb"]. Returns a few seconds after the run time at the latest, also when the
    kill fails."""
    _not_ended[:] = [p for p in _not_ended if p.poll() is None]

    pipes = [os.pipe() for _ in range(3)]
    readers = [r for r, _ in pipes]
    try:
        try:
            process = start(command, limits, use_guard, cwd, env, *(w for _, w in pipes))
        finally:
            for _, w in pipes:
                os.close(w)
        output = {fd: bytearray() for fd in readers}
        timeout = limits["run_time"] + (GUARD_GRACE_SECONDS if use_guard else 0)
        max_output = limits["output_mb"] << 20
        stopped, left_running = None, False
        limit = _collect(process, output, time.monotonic() + timeout, max_output)
        if limit:
            value = limits[limit]
            stopped = {"limit": limit, "value": value,
                       "message": f"it printed more than {value} MB of output" if limit == "output_mb"
                                  else drona_guard.reason(limit, value)}
            # Too much output: the guard still works, and then also stops what detached itself
            ask_guard = use_guard and limit == "output_mb"
            for number in (signal.SIGTERM, signal.SIGKILL) if ask_guard else (signal.SIGKILL,):
                try:
                    os.killpg(process.pid, number)
                except ProcessLookupError:
                    pass
                left_running = not _drain(process, output, readers[:2], max_output)
                if not left_running:
                    break
            if process.poll() is None:
                _not_ended.append(process)
        stdout, stderr, report = (bytes(output[fd]) for fd in readers)
        if report:
            stopped = json.loads(report)
        return Result(process.returncode, _text(stdout), _text(stderr), stopped, left_running)
    finally:
        for fd in readers:
            os.close(fd)


def _drain(process, output, readers, max_output):
    """After a kill: wait for the end, without keeping the output. False when a process is still running."""
    deadline = time.monotonic() + KILL_GRACE_SECONDS
    while True:
        for fd in readers:
            output[fd].clear()
        limit = _collect(process, output, deadline, max_output)
        if limit != "output_mb":
            return limit is None


def _collect(process, output, deadline, max_output):
    """Read the pipes until all are closed and the process has ended. Returns None, or the limit that it went over
    first: "run_time" or "output_mb"."""
    with selectors.DefaultSelector() as selector:
        for fd in output:
            selector.register(fd, selectors.EVENT_READ)
        while selector.get_map():
            ready = selector.select(max(0, deadline - time.monotonic()))
            for key, _ in ready:
                data = os.read(key.fd, 65536)
                if data:
                    output[key.fd] += data
                    if sum(map(len, output.values())) > max_output:
                        return "output_mb"
                else:
                    selector.unregister(key.fd)
            if time.monotonic() > deadline and selector.get_map():
                return "run_time"
    pause = 0.0005
    while process.poll() is None:  # normally it ends together with its pipes
        if time.monotonic() > deadline:
            return "run_time"
        time.sleep(pause)
        pause = min(pause * 2, 0.05)
    return None


def _text(data):
    """As subprocess does it in text mode, but a wrong byte does not fail the request."""
    text = data.decode(locale.getpreferredencoding(False), errors="replace")
    return text.replace("\r\n", "\n").replace("\r", "\n")
