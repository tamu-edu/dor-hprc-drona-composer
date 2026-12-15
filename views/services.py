"""Web servers running in a job, for the built-in staticText template "builtin:service-frame".

The retriever (e.g. drona_service_status.sh) prints data only, never a URL:

    {"state": "ready", "title": "TensorBoard", "job_id": "123", "node": "c101", "port": 6006,
     "height": 600, "note": "..."}

state is one of not_started, starting, ready, ended, unavailable. Environments are not trusted, so for
"ready" the server checks that the job belongs to the workflow and runs on that node, and builds the
URL itself from config "service_url" (default "/rnode/{node}/{port}/", the Open OnDemand node proxy).
Anything that fails a check is shown as "unavailable". Only this template may contain an iframe
(see src/schemaRendering/utils/jsonTemplate.js).

The logic needs no Flask, so it can be tested on its own.
"""
import json
import re

TEMPLATE = "builtin:service-frame"
DEFAULT_SERVICE_URL = "/rnode/{node}/{port}/"
STATES = ("not_started", "starting", "ready", "ended", "unavailable")
TEXT_FIELDS = ("title", "note", "job_id", "node")
NODE_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}")


def _height(value):
    try:
        return max(0, min(2000, int(value)))
    except (TypeError, ValueError):
        return 600


def _port(value):
    try:
        port = int(value)
    except (TypeError, ValueError):
        return None
    return port if 1 <= port <= 65535 else None


def enrich_service(data, job_ids, job_nodes, service_url):
    """The retriever's data, checked; adds "url" (and "frame") only when every check passes.

    job_ids: the workflow's job ids. job_nodes: function job id -> host names. service_url: pattern with
    {node} and {port}, or "" for none."""
    if not isinstance(data, dict):
        data = {}
    out = {k: str(data[k]) for k in TEXT_FIELDS if data.get(k) not in (None, "")}
    out.setdefault("title", "Service")
    state = data.get("state") if data.get("state") in STATES else "unavailable"
    height = _height(data.get("height", 600))

    if state == "ready":
        node, port, job = str(data.get("node", "")), _port(data.get("port")), str(data.get("job_id", ""))
        base_ids = {str(j).split("_")[0] for j in job_ids}
        ok = (service_url and NODE_RE.fullmatch(node) and port
              and job.split("_")[0] in base_ids and node in job_nodes(job))
        if ok:
            out["url"] = service_url.format(node=node, port=port)
            if height:
                out["frame"] = True
                out["height"] = height
        else:
            state = "unavailable"
    out["state"] = state
    out["is_" + state] = True
    return out


def enrich_retriever_output(output, workflow_id, service_url):
    """For the retriever route: JSON text in, checked JSON text out."""
    try:
        data = json.loads(output)
    except (TypeError, ValueError):
        data = {}
    job_ids = []
    if workflow_id:
        from runtime_support.db_access.drona_workflow import workflow_job_ids
        job_ids = workflow_job_ids(str(workflow_id))

    def job_nodes(job_id):
        from runtime_support import drona_scheduler
        return drona_scheduler.current().job_nodes(job_id)

    return json.dumps(enrich_service(data, job_ids, job_nodes, service_url))
