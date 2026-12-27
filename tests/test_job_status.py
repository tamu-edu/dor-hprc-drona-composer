"""drona_info_slurmstatus.sh, drona_info_workflow_status.sh, drona_job_states.sh, the JOBS card
drona_slurm_jobs_json.sh and its cancel list drona_cancelable_jobs.sh (one shared squeue call), and retrievers/drona_cache.sh. squeue is replaced by a fake that counts its calls and prints $ROWS."""
import json
import os
import subprocess
import tempfile
import unittest

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_RUNTIME = os.path.join(_ROOT, "runtime_support")
_RETRIEVERS = os.path.join(_RUNTIME, "schedulers", "slurm", "retrievers")
_JOB = os.path.join(_RETRIEVERS, "drona_info_slurmstatus.sh")
_WORKFLOW = os.path.join(_RETRIEVERS, "drona_info_workflow_status.sh")
_STATES = os.path.join(_RETRIEVERS, "drona_job_states.sh")
_CARD = os.path.join(_RETRIEVERS, "drona_slurm_jobs_json.sh")
_CANCEL = os.path.join(_RETRIEVERS, "drona_cancelable_jobs.sh")
_NODES = os.path.join(_RETRIEVERS, "drona_select_nodes.sh")

_FAKE_SQUEUE = r'''#!/bin/bash
echo "$*" >> "$CALLS"
sleep "${SLOW:-0}"
[[ -n "$ERROR" ]] && { echo "slurm_load_jobs error: $ERROR" >&2; exit 1; }
printf '%b' "$ROWS"
'''


class _Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name
        self.calls_file = os.path.join(self.dir, "calls")
        fake = os.path.join(self.dir, "squeue")
        with open(fake, "w") as f:
            f.write(_FAKE_SQUEUE)
        os.chmod(fake, 0o755)
        self.env = {"PATH": self.dir + ":/usr/bin:/bin", "DRONA_RUNTIME_DIR": _RUNTIME, "CALLS": self.calls_file,
                    "DRONA_CACHE_DIR": os.path.join(self.dir, "cache")}

    def start(self, args, **params):
        return subprocess.Popen(["bash"] + args, env=dict(self.env, **params), stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, universal_newlines=True)

    def run_(self, args, **params):
        process = self.start(args, **params)
        out, err = process.communicate(timeout=20)
        return process.returncode, out.strip(), err

    def calls(self):
        if not os.path.exists(self.calls_file):
            return []
        with open(self.calls_file) as f:
            return f.read().splitlines()


class JobStatusTest(_Base):
    def test_one_call_for_job_and_workflow(self):
        rows = "1|PENDING\\n2|RUNNING\\n"
        self.assertEqual(self.run_([_WORKFLOW], JOBS="1 2 3", ROWS=rows)[1], "RUNNING")
        for job, status in (("1", "PENDING"), ("2", "RUNNING"), ("3", "DONE"), ("", "PENDING")):
            self.assertEqual(self.run_([_JOB], JOBS="1 2 3", JOBID=job, ROWS=rows)[1], status)
        self.assertEqual(len(self.calls()), 1)
        self.assertIn("-j 1,2,3", self.calls()[0])

    def test_one_call_when_both_ask_at_the_same_time(self):
        params = dict(JOBS="1", JOBID="1", ROWS="1|RUNNING\\n", SLOW="0.5")
        both = [self.start([script], **params) for script in (_JOB, _WORKFLOW)]
        self.assertEqual([p.communicate(timeout=20)[0].strip() for p in both], ["RUNNING", "RUNNING"])
        self.assertEqual(len(self.calls()), 1)

    def test_job_arrays(self):
        rows = "12_[5-9%2]|PENDING\\n12_4|RUNNING\\n123|PENDING\\n"
        for job, status in (("12", "RUNNING"), ("123", "PENDING"), ("12_4", "RUNNING"), ("12_7", "PENDING")):
            self.assertEqual(self.run_([_JOB], JOBS="12 12_4 12_7 123", JOBID=job, ROWS=rows)[1], status, job)

    def test_starting_and_ending_jobs_are_not_done(self):
        for state in ("CONFIGURING", "COMPLETING", "SUSPENDED"):
            for script in (_JOB, _WORKFLOW):
                self.env["DRONA_CACHE_DIR"] = os.path.join(self.dir, state)
                self.assertEqual(self.run_([script], JOBS="1", ROWS="1|%s\\n" % state)[1], "RUNNING")

    def test_unknown_job_is_done(self):
        for script in (_JOB, _WORKFLOW):
            code, out, _ = self.run_([script], JOBS="1", ERROR="Invalid job id specified")
            self.assertEqual((code, out), (0, "DONE"))
        self.assertEqual(len(self.calls()), 1)

    def test_squeue_failure_fails_and_is_not_kept(self):
        for script in (_JOB, _WORKFLOW):
            code, out, err = self.run_([script], JOBS="1 2", ERROR="Unable to contact slurm controller")
            self.assertEqual((code, out), (1, ""))
            self.assertIn("Unable to contact", err)
        self.assertEqual(self.run_([_JOB], JOBS="1 2", ROWS="1|RUNNING\\n")[1], "RUNNING")

    def test_without_valid_jobs_squeue_is_not_asked(self):
        self.assertEqual(self.run_([_JOB], JOBS="")[:2], (0, ""))
        self.assertEqual(self.run_([_WORKFLOW], JOBS="$x * a;b")[:2], (0, "DONE"))
        self.assertEqual(self.calls(), [])

    def test_job_outside_the_list(self):
        self.assertEqual(self.run_([_JOB], JOBS="1 2", JOBID="9", ROWS="9|RUNNING\\n")[1], "RUNNING")
        self.assertIn("-j 9 ", self.calls()[0])


class JobStatesTest(_Base):
    def user(self):
        return subprocess.check_output(["id", "-un"], universal_newlines=True).strip()

    def states(self, **params):
        code, out, err = self.run_([_STATES], **params)
        self.assertEqual(code, 0, err)
        return json.loads(out)

    def test_all_statuses_from_one_call(self):
        rows = "1|PENDING|0:00\\n2|RUNNING|0:10\\n"
        for job, status in (("1", "PENDING"), ("2", "RUNNING"), ("3", "DONE"), ("", "PENDING")):
            self.assertEqual(self.states(JOBS="1 2 3", JOBID=job, ROWS=rows), {
                "job": status, "workflow": "RUNNING", "jobs": "1:PENDING 2:RUNNING 3:DONE", "count": "3", "nodes": ""})
        self.assertEqual(len(self.calls()), 1)

    def test_same_as_the_single_scripts(self):
        rows = "12_[5-9%2]|PENDING\\n12_4|RUNNING\\n7+0|RUNNING\\n7+1|RUNNING\\n"
        for job in ("12", "12_4", "12_7", "7", "8"):
            got = self.states(JOBS="12 7 8", JOBID=job, ROWS=rows)
            self.assertEqual(got["job"], self.run_([_JOB], JOBS="12 7 8", JOBID=job, ROWS=rows)[1], job)
            self.assertEqual(got["workflow"], self.run_([_WORKFLOW], JOBS="12 7 8", ROWS=rows)[1])
        self.assertEqual(got["jobs"], "12:RUNNING 7:RUNNING 8:DONE")

    def test_nodes_changes_with_the_nodes_of_the_selected_job(self):
        def nodes(job, *rows):
            self.env["DRONA_CACHE_DIR"] = os.path.join(self.dir, "cache%d" % len(self.calls()))
            return self.states(JOBS="8 9", JOBID=job, ROWS="".join(
                "%s|RUNNING|1:00|2:00|None|N/A|(null)|%s|a|b\\n" % row for row in rows))["nodes"]
        one = nodes("8", ("8_1", "n1"), ("9", "n7"))
        self.assertRegex(one, "^[0-9]+$")
        self.assertEqual(one, nodes("8", ("8_1", "n1"), ("8_2", "n1"), ("9", "n8")))   # the same node, another job
        self.assertNotEqual(one, nodes("8", ("8_1", "n1"), ("8_2", "n2")))             # a task on a new node
        self.assertEqual(nodes("8", ("8", ""), ("9", "n7")), "")

    def test_job_of_another_workflow(self):
        got = self.states(JOBS="1 2", JOBID="9", ROWS="9|RUNNING\\n")
        self.assertEqual((got["job"], got["jobs"]), ("RUNNING", "1:DONE 2:DONE"))
        self.assertEqual([c.split(" -o")[0] for c in self.calls()], ["-h -u %s -j 9" % self.user(), "-h -u %s -j 1,2" % self.user()])

    def test_no_jobs(self):
        self.assertEqual(self.states(JOBS="$x"), {"job": "", "workflow": "DONE", "jobs": "", "count": "0", "nodes": ""})
        self.assertEqual(self.calls(), [])

    def test_squeue_failure_fails(self):
        code, out, _ = self.run_([_STATES], JOBS="1 2", JOBID="1", ERROR="Unable to contact slurm controller")
        self.assertEqual((code, out), (1, ""))


class JobsCardTest(_Base):
    ROWS = ("7|RUNNING|55:00|1:00:00|None|N/A|(null)|n1|a|b\\n8_1|RUNNING|1:00|1:00:00|None|N/A|(null)|n[2-3]|array\\n"
            "8_[2-4]|PENDING|0:00|1:00:00|Priority|N/A|(null)||array\\n")

    def setUp(self):
        super().setUp()
        self.sacct_calls = os.path.join(self.dir, "sacct_calls")
        with open(os.path.join(self.dir, "sacct"), "w") as f:
            f.write('#!/bin/bash\necho "$*" >> "%s"\nprintf "%%b" "$SACCT"\n' % self.sacct_calls)
        os.chmod(f.name, 0o755)

    def card(self, **params):
        code, out, err = self.run_([_CARD], **params)
        self.assertEqual(code, 0, err)
        return [(j["id"], j["name"], j["state"], j["used"]) for j in json.loads(out)["jobs"]]

    def test_uses_the_answer_of_the_statuses(self):
        self.run_([_STATES], JOBS="7 8", JOBID="7", ROWS=self.ROWS)
        self.assertEqual(self.card(JOBS="7 8"), [("7", "a|b", "RUNNING", "55:00"), ("8_1", "array", "RUNNING", "1:00")])
        self.assertEqual(len(self.calls()), 1)
        self.assertFalse(os.path.exists(self.sacct_calls))

    def test_one_sacct_call_for_the_finished_jobs(self):
        sacct = "5|00:07:51|2-00:00:00|COMPLETED|0:0|tiny\\n6|00:59:00|01:00:00|FAILED|1:0|x|y\\n"
        self.assertEqual(self.card(JOBS="5 7 6 99", ROWS=self.ROWS, SACCT=sacct), [
            ("5", "tiny", "COMPLETED", "00:07:51"), ("7", "a|b", "RUNNING", "55:00"), ("6", "x|y", "FAILED", "00:59:00")])
        with open(self.sacct_calls) as f:
            calls = f.read().splitlines()
        self.assertEqual(len(calls), 1)
        self.assertIn("-j 5,6,99 ", calls[0])

    def test_accounting_when_squeue_fails(self):
        self.assertEqual(self.card(JOBS="7", ERROR="Unable to contact", SACCT="7|00:55:00|01:00:00|RUNNING|0:0|a\\n"),
                         [("7", "a", "RUNNING", "00:55:00")])

    def test_cancel_list_uses_the_same_answer(self):
        rows = self.ROWS + "9|COMPLETING|1:00|1:00:00|None|N/A|(null)|n1|ending\\n"
        self.card(JOBS="7 8 9 5", ROWS=rows)
        code, out, _ = self.run_([_CANCEL], JOBS="7 8 9 5")
        self.assertEqual((code, json.loads(out)), (0, [{"value": "7", "label": "Cancel 7"}, {"value": "8_1", "label": "Cancel 8_1"}]))
        self.assertEqual(len(self.calls()), 1)

    def test_cancel_list_fails_with_squeue(self):
        self.assertEqual(self.run_([_CANCEL], JOBS="7 8", ERROR="Unable to contact")[:2], (1, ""))
        self.assertEqual(self.run_([_CANCEL], JOBS="7", ERROR="Invalid job id specified")[:2], (0, "[]"))
        self.assertEqual(self.run_([_CANCEL], JOBS="")[:2], (0, "[]"))

    def test_node_shared_by_array_tasks_once(self):
        with open(os.path.join(self.dir, "scontrol"), "w") as f:
            f.write('#!/bin/bash\nshift 2\nprintf "%s\\n" "$@"\n')
        os.chmod(f.name, 0o755)
        out = self.run_([_NODES], JOBID="8", ROWS="n2\\nn1\\nn2\\n")[1]
        self.assertEqual([o["value"] for o in json.loads(out)], ["n2", "n1"])

    def test_no_jobs(self):
        self.assertEqual(self.card(JOBS=""), [])
        self.assertEqual(self.calls(), [])


class CacheTest(_Base):
    def cached(self, seconds, command, **params):
        script = 'source "$DRONA_RUNTIME_DIR/retrievers/drona_cache.sh"; drona_cached %s %s' % (seconds, command)
        return self.run_(["--norc", "-c", script], **params)  # no login files: they change PATH

    def test_kept_until_it_is_too_old(self):
        self.assertEqual(self.cached(10, "squeue a", ROWS="one\\n")[1], "one")
        self.assertEqual(self.cached(10, "squeue a", ROWS="two\\n")[1], "one")
        self.assertEqual(self.cached(0, "squeue a", ROWS="three\\n")[1], "three")

    def test_other_arguments_are_another_entry(self):
        self.cached(10, "squeue 'a b'", ROWS="one\\n")
        self.assertEqual(self.cached(10, "squeue a b", ROWS="two\\n")[1], "two")

    def test_empty_output_is_kept(self):
        self.cached(10, "squeue a", ROWS="")
        self.assertEqual(self.cached(10, "squeue a", ROWS="late\\n")[1], "")

    def test_private_directory(self):
        self.cached(10, "squeue a", ROWS="one\\n")
        self.assertEqual(os.stat(self.env["DRONA_CACHE_DIR"]).st_mode & 0o777, 0o700)

    def test_without_a_usable_directory_the_command_runs(self):
        os.mkdir(os.path.join(self.dir, "other"))
        link = os.path.join(self.dir, "link")
        os.symlink(os.path.join(self.dir, "other"), link)
        for directory in (link, "/proc/none"):
            self.env["DRONA_CACHE_DIR"] = directory
            self.assertEqual(self.cached(10, "squeue a", ROWS="one\\n")[1], "one")
        self.assertEqual(len(self.calls()), 2)
        self.assertEqual(os.listdir(os.path.join(self.dir, "other")), [])


if __name__ == "__main__":
    unittest.main()
