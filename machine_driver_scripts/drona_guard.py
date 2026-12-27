#!/usr/bin/env python3
"""Run a command with resource limits, and stop it and everything it started when it goes over one.

    drona_guard.py --run-time 10 --cpu-time 10 --cores 1 --memory-mb 512 -- bash script.sh

Standalone: standard library only, Python 3.6+, so that it also runs on a login node with the system Python.

The guard adopts every process the command leaves behind (PR_SET_CHILD_SUBREAPER), so a process that detached
itself (setsid, nohup, double fork) still counts and is still stopped. No PID namespace is used: inside one, ssh
refuses the system's configuration files.

Exit code: the command's own (128+n for signal n), 124 when the guard stopped it, 125 when it could not start.
With --report-fd the reason is written there as JSON: {"limit": "memory_mb", "value": 512, "message": "..."}.

With --report-only 1 nothing is limited or stopped. The file descriptor then gets a JSON line when the command reaches
80% of a limit ("near"), goes over it ("over") and ends ("end"), with what it used so far and the fields of --tag.
Going over a limit also gives a warning in the command's output.

It starts for every retriever call, so it avoids imports that are slow to load (argparse, json, random).
"""
import ctypes
import os
import resource
import signal
import sys
import time

STOPPED = 124
FAILED = 125
CHECK_SECONDS = 0.2
NEAR = 0.8  # report-only: part of a limit from which it is reported
STOP_SECONDS = 2  # report-only: time to end by itself after a request to stop
KILL_SECONDS = 1  # how long to wait for killed processes; one that hangs on storage ignores the kill
PR_SET_PDEATHSIG, PR_SET_CHILD_SUBREAPER = 1, 36
END_SIGNALS = {signal.SIGTERM, signal.SIGINT, signal.SIGHUP}
TICKS = os.sysconf("SC_CLK_TCK")
PAGE = os.sysconf("SC_PAGE_SIZE")

OPTIONS = {
    "run_time": "seconds",
    "cpu_time": "seconds, all processes together",
    "cores": "number of cores all processes share",
    "memory_mb": "memory in use, all processes together",
    "address_space_mb": "reserved memory, per process",
    "report_fd": "file descriptor for the reason when a limit stops the command",
    "report_only": "1: stop nothing, only report",
    "tag": "JSON object with fields to add to each report (report-only)",
}

REASONS = {
    "run_time": "it ran longer than {} seconds",
    "cpu_time": "it used more than {} seconds of CPU time",
    "memory_mb": "it used more than {} MB of memory",
}


def reason(limit, value):
    text = REASONS[limit].format(value)
    return text.replace("seconds", "second") if value == 1 else text


def children(pid):
    kids = []
    for tid in os.listdir("/proc/%d/task" % pid):
        with open("/proc/%d/task/%s/children" % (pid, tid)) as f:
            kids += [int(k) for k in f.read().split()]
    return kids


def stat(pid):
    """Fields of /proc/<pid>/stat after the command name: [0] state, [1] parent, [11:15] CPU ticks."""
    with open("/proc/%d/stat" % pid) as f:
        text = f.read()
    return text[text.rindex(")") + 2:].split()


def children_by_scan(pid):
    """For a kernel without the children file: look at every process."""
    kids = []
    for name in os.listdir("/proc"):
        if name.isdigit():
            try:
                if int(stat(int(name))[1]) == pid:
                    kids.append(int(name))
            except (OSError, ValueError):
                pass
    return kids


def find_children():
    try:
        children(os.getpid())
        return children
    except OSError:
        return children_by_scan


def descendants(find):
    """Every process below the guard."""
    todo, found = [os.getpid()], []
    while todo:
        try:
            kids = find(todo.pop())
        except OSError:
            continue  # ended in the meantime
        found += kids
        todo += kids
    return found


def cpu_seconds(pids):
    """CPU time of the running processes and of all that have ended."""
    ended = resource.getrusage(resource.RUSAGE_CHILDREN)
    total = ended.ru_utime + ended.ru_stime
    for pid in pids:
        try:
            total += sum(int(t) for t in stat(pid)[11:15]) / TICKS
        except (OSError, ValueError):
            pass
    return total


def memory_mb(pids, limit):
    """Memory in use, without program files. Memory that forked processes share is first counted for each of
    them, which is quick; only when that is over the limit is it divided over them (Pss)."""
    total = 0
    for pid in pids:
        try:
            with open("/proc/%d/statm" % pid) as f:
                fields = f.read().split()
            total += (int(fields[1]) - int(fields[2])) * PAGE
        except (OSError, ValueError, IndexError):
            pass
    if total <= limit << 20:
        return total >> 20
    shared_out = 0
    for pid in pids:
        try:
            with open("/proc/%d/smaps_rollup" % pid) as f:
                shared_out += next(int(line.split()[1]) for line in f if line.startswith("Pss:")) << 10
        except (OSError, ValueError, StopIteration):
            if not os.path.exists("/proc/self/smaps_rollup"):  # older kernel: keep the first count
                return total >> 20
    return min(total, shared_out) >> 20


def reap(command, status):
    """Collect ended processes; returns the command's wait status once it has ended."""
    while True:
        try:
            pid, ended = os.waitpid(-1, os.WNOHANG)
        except ChildProcessError:
            return status
        if pid == 0:
            return status
        if pid == command:
            status = ended


def kill_all(find, command, status):
    """Stop everything below the guard. Freeze first, so that nothing new is started during the kill."""
    end = time.monotonic() + KILL_SECONDS
    while True:
        status = reap(command, status)
        pids = descendants(find)
        if not pids or time.monotonic() > end:
            return status
        for number in (signal.SIGSTOP, signal.SIGKILL):
            for pid in pids:
                try:
                    os.kill(pid, number)
                except OSError:
                    pass
        time.sleep(0.005)


def start(command, args, libc):
    guard = os.getpid()
    pid = os.fork()
    if pid:
        return pid
    try:
        os.setsid()  # so that `kill 0` in a script does not reach the guard
        if not args.report_only:
            libc.prctl(PR_SET_PDEATHSIG, signal.SIGKILL, 0, 0, 0)
            if os.getppid() != guard:
                os._exit(FAILED)
        for ignored in (signal.SIGPIPE, signal.SIGXFSZ):  # Python ignores these, a script must not
            signal.signal(ignored, signal.SIG_DFL)
        signal.pthread_sigmask(signal.SIG_SETMASK, args.old_mask)
        # Backstops per process; the totals are checked by the guard
        for limit, value in ((resource.RLIMIT_CPU, args.cpu_time and args.cpu_time + 2),
                             (resource.RLIMIT_AS, args.address_space_mb and args.address_space_mb << 20)):
            if value and not args.report_only:
                hard = resource.getrlimit(limit)[1]
                value = value if hard == resource.RLIM_INFINITY else min(value, hard)
                resource.setrlimit(limit, (value, value))
        if args.cores:
            allowed = sorted(os.sched_getaffinity(0))
            first = int.from_bytes(os.urandom(2), "big")  # not always the same cores
            os.sched_setaffinity(0, {allowed[(first + i) % len(allowed)] for i in range(args.cores)})
        os.execvpe(command[0], command, os.environ if args.env is None else args.env)
    except Exception as e:
        os.write(2, ("drona_guard: cannot run %s: %s\n" % (command[0], e)).encode())
    finally:
        os._exit(FAILED)


def over_limit(args, find, started):
    """Name of the limit that is exceeded, or None."""
    if args.run_time and time.monotonic() - started >= args.run_time:
        return "run_time"
    pids = descendants(find)
    if args.cpu_time and cpu_seconds(pids) > args.cpu_time:
        return "cpu_time"
    if args.memory_mb and memory_mb(pids, args.memory_mb) > args.memory_mb:
        return "memory_mb"
    return None


def guard(args):
    if args.report_fd is not None:
        os.set_inheritable(args.report_fd, False)
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) != 0:
        os.write(2, b"drona_guard: this kernel cannot hand detached processes to the guard\n")
        return FAILED
    find = find_children()
    signal.signal(signal.SIGCHLD, signal.SIG_DFL)
    waited_for = END_SIGNALS | {signal.SIGCHLD}
    args.old_mask = signal.pthread_sigmask(signal.SIG_BLOCK, waited_for)
    started = time.monotonic()
    command = start(args.command, args, libc)

    status = None
    while status is None:
        wait = CHECK_SECONDS
        if args.run_time:
            wait = min(wait, max(0, started + args.run_time - time.monotonic()))
        got = signal.sigtimedwait(waited_for, wait)
        if got is not None and got.si_signo in END_SIGNALS:
            kill_all(find, command, status)
            return 128 + got.si_signo
        status = reap(command, status)
        if status is not None:
            break
        limit = over_limit(args, find, started)
        if limit:
            kill_all(find, command, status)
            value = getattr(args, limit)
            if args.report_fd is not None:
                report = '{"limit": "%s", "value": %d, "message": "%s"}' % (limit, value, reason(limit, value))
                os.write(args.report_fd, report.encode())
            return STOPPED

    kill_all(find, command, status)  # what the command left behind
    return 128 + os.WTERMSIG(status) if os.WIFSIGNALED(status) else os.WEXITSTATUS(status)


def watch(args):
    """Report-only: run the command as if there were no guard, and report what it uses."""
    import json  # slow to load, not needed for retrievers

    os.set_inheritable(args.report_fd, False)
    libc = ctypes.CDLL(None, use_errno=True)
    libc.prctl(PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0)  # without it, detached processes are not counted
    signal.signal(signal.SIGCHLD, signal.SIG_DFL)
    waited_for = END_SIGNALS | {signal.SIGCHLD}
    args.old_mask = signal.pthread_sigmask(signal.SIG_BLOCK, waited_for)
    started = time.monotonic()
    command = start(args.command, args, libc)
    find = find_children()
    used = {"run_time": 0, "cpu_time": 0, "memory_mb": 0}
    reported = {}
    warnings = []

    def report(kind, **fields):
        line = {"time": time.strftime("%Y-%m-%d %H:%M:%S"), "kind": kind}
        line.update(json.loads(args.tag or "{}"), **fields)
        line.update({name: round(value, 1) for name, value in used.items()})
        os.write(args.report_fd, (json.dumps(line) + "\n").encode())

    def warn():
        """Below the command's own output, so that a progress bar stays whole."""
        if warnings:
            text = "\n[Drona] Warning: this script %s.\nThis is only a warning, nothing was stopped. Run heavy work in a job.\n"
            os.write(1, (text % " and ".join(warnings)).encode())
            warnings.clear()

    def measure():
        pids = descendants(find)
        used["run_time"] = time.monotonic() - started
        used["cpu_time"] = max(used["cpu_time"], cpu_seconds(pids))
        used["memory_mb"] = max(used["memory_mb"], memory_mb(pids, args.memory_mb or 0))
        for name, value in used.items():
            limit = getattr(args, name)
            kind = limit and ("over" if value > limit else "near" if value >= NEAR * limit else None)
            if kind and reported.get(name) not in (kind, "over"):
                reported[name] = kind
                report(kind, limit=name, value=limit)
                if kind == "over":
                    warnings.append(reason(name, limit)[len("it "):])
        return len(pids)

    def safely(function, *values, **fields):
        try:
            return function(*values, **fields)
        except Exception:
            return None  # a failed measurement must not disturb the command

    status = kill_at = None
    while status is None:
        got = signal.sigtimedwait(waited_for, CHECK_SECONDS)
        if got is not None and got.si_signo in END_SIGNALS and kill_at is None:
            kill_at = time.monotonic() + STOP_SECONDS  # asked to stop: the whole driver, also what detached itself
            for pid in descendants(find):
                try:
                    os.kill(pid, got.si_signo)
                except OSError:
                    pass
        status = reap(command, status)
        left = safely(measure)
        if "over" == reported.get("run_time"):
            safely(warn)  # it may never end
        if kill_at is not None and (status is not None or time.monotonic() > kill_at):
            status = kill_all(find, command, status)
            left = len(descendants(find))
            break
    if kill_at is None:
        safely(warn)
    if status is None:  # hangs on storage
        status = signal.SIGKILL
    code = 128 + os.WTERMSIG(status) if os.WIFSIGNALED(status) else os.WEXITSTATUS(status)
    safely(report, "end", exit_code=code, left_running=left)
    return code


class Arguments:
    """--run-time 10 ... -- command. The web app uses this too, for a guard without a new Python (views/guard.py)."""

    env = None  # the command's environment; None: the guard's own

    def __init__(self, argv):
        for name in OPTIONS:
            setattr(self, name, None)
        argv = list(argv)
        while argv and argv[0] != "--":
            name = argv.pop(0)[2:].replace("-", "_")
            if name not in OPTIONS or not argv or not (name == "tag" or argv[0].isdigit()):
                raise ValueError(name)
            value = argv.pop(0)
            setattr(self, name, value if name == "tag" else int(value))
        self.command = argv[1:]
        if not self.command:
            raise ValueError("no command")
        if self.report_only and self.report_fd is None:
            raise ValueError("report-fd")


def main():
    try:
        args = Arguments(sys.argv[1:])
    except ValueError as e:
        options = "".join("  --%-18s %s\n" % (n.replace("_", "-") + " N", text) for n, text in OPTIONS.items())
        sys.stderr.write("drona_guard: wrong option or missing value: %s\n"
                         "usage: drona_guard.py [options] -- command [arguments]\n%s" % (e, options))
        sys.exit(FAILED)
    sys.exit(watch(args) if args.report_only else guard(args))


if __name__ == "__main__":
    main()
