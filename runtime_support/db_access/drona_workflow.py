#!/usr/bin/env python3
"""Read one workflow's record: its jobs, directory and runtime data.

For environment scripts and retrievers that need a workflow's jobs, so they don't
parse the database record themselves. Read-only. Python 3.6+.

Python (add $DRONA_RUNTIME_DIR/db_access to sys.path first):

    from drona_workflow import workflow_record, workflow_jobs, workflow_job_ids
    jobs = workflow_jobs("34034061387")      # [{"id": "2450270", "label": "MSA (CPU)"}, ...]

Shell:

    python3 "$DRONA_RUNTIME_DIR/db_access/drona_workflow.py" jobs "$WORKFLOW_ID"       # 2450270 2450271
    python3 "$DRONA_RUNTIME_DIR/db_access/drona_workflow.py" jobs-json "$WORKFLOW_ID"  # the job list as JSON
    python3 "$DRONA_RUNTIME_DIR/db_access/drona_workflow.py" location "$WORKFLOW_ID"   # the workflow directory
    python3 "$DRONA_RUNTIME_DIR/db_access/drona_workflow.py" record "$WORKFLOW_ID"     # the whole record as JSON

An unknown workflow gives empty output (exit 0); an unreadable database exits 1.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from drona_db_retriever import get_record  # noqa: E402


def _as_object(value):
    """runtime_meta is stored as JSON text; env_params comes back parsed."""
    if isinstance(value, str):
        try:
            return json.loads(value) if value.strip() else {}
        except ValueError:
            return {}
    return value if value is not None else {}


def workflow_record(wf_id, db_path=None):
    """The workflow's record with runtime_meta and env_params as dicts, or None if there is none."""
    if not wf_id:
        return None
    record = get_record(str(wf_id), db_path=db_path)
    if record is None:
        return None
    record["runtime_meta"] = _as_object(record.get("runtime_meta"))
    record["env_params"] = _as_object(record.get("env_params"))
    return record


def workflow_jobs(wf_id, db_path=None):
    """The workflow's jobs in submission order: [{"id": "<job id>", "label": ...}, ...].
    IDs are strings; other keys of each entry are kept. Empty if unknown."""
    record = workflow_record(wf_id, db_path=db_path)
    if not record:
        return []
    jobs = []
    for entry in record["runtime_meta"].get("jobinfo") or []:
        if isinstance(entry, dict) and entry.get("id") not in (None, ""):
            job = dict(entry)
            job["id"] = str(entry["id"])
            jobs.append(job)
    return jobs


def workflow_job_ids(wf_id, db_path=None):
    """The workflow's job IDs as strings, in submission order."""
    return [job["id"] for job in workflow_jobs(wf_id, db_path=db_path)]


def workflow_location(wf_id, db_path=None):
    """The workflow's directory, or "" if unknown."""
    record = workflow_record(wf_id, db_path=db_path)
    return (record or {}).get("location") or ""


def main(argv):
    commands = ("jobs", "jobs-json", "location", "record")
    if len(argv) != 3 or argv[1] not in commands:
        sys.stderr.write("usage: drona_workflow.py {%s} <workflow id>\n" % "|".join(commands))
        return 2
    command, wf_id = argv[1], argv[2].strip()
    try:
        if command == "jobs":
            print(" ".join(workflow_job_ids(wf_id)))
        elif command == "jobs-json":
            print(json.dumps(workflow_jobs(wf_id)))
        elif command == "location":
            print(workflow_location(wf_id))
        else:
            record = workflow_record(wf_id)
            print(json.dumps(record) if record else "")
    except Exception as e:  # database missing or unreadable
        sys.stderr.write("drona_workflow.py: cannot read workflow %s: %s\n" % (wf_id, e))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
