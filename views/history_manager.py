import os
import sqlite3
import uuid
import json
from datetime import datetime
from pathlib import Path
from .utils import get_drona_dir


class JobHistoryManager:
    def __init__(self):
        self.db_path = None
        dd = get_drona_dir()
        if not dd or not dd.get("ok"):
            # no config yet
            return
            
        drona_dir = dd.get("drona_dir")
        if not drona_dir:
            return

        base_dir = Path(drona_dir) / "jobs"
        try:
            Path(base_dir).mkdir(parents=True, exist_ok=True)
            self.db_path = os.path.join(base_dir, 'job_history.db')
            self._ensure_database()
        except PermissionError:
            self.db_path = None

    def _ensure_database(self):
        """Create database and tables if they don't exist."""
        if not self.db_path:
            return
        try:
            with sqlite3.connect(self.db_path) as conn:
                conn.execute("PRAGMA foreign_keys = ON")
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS job_history (
                        drona_id     TEXT PRIMARY KEY,
                        name         TEXT,
                        environment  TEXT NOT NULL,
                        location     TEXT,
                        runtime_meta TEXT NOT NULL DEFAULT '',
                        start_time   TEXT,
                        status       TEXT,
                        env_params   TEXT NOT NULL
                    )
                """)
                conn.execute("""
                    CREATE INDEX IF NOT EXISTS idx_job_history_environment 
                    ON job_history(environment)
                """)
                conn.execute("""
                    CREATE INDEX IF NOT EXISTS idx_job_history_start_time 
                    ON job_history(start_time)
                """)
                conn.commit()
        except (sqlite3.Error, PermissionError):
            pass

    def job_exists(self, job_id):
        """True when a workflow record with this drona id exists. False when there is no
        database (nothing can clash then) or it can't be read."""
        if not self.db_path or not job_id:
            return False
        try:
            with sqlite3.connect(self.db_path) as conn:
                row = conn.execute(
                    "SELECT 1 FROM job_history WHERE drona_id = ?", (str(job_id),)
                ).fetchone()
                return row is not None
        except (sqlite3.Error, PermissionError):
            return False

    def get_record(self, job_id):
        """Core columns of a workflow record ({"drona_id", "name", "location"}), or None
        when there is no such record or the database can't be read."""
        if not self.db_path or not job_id:
            return None
        try:
            with sqlite3.connect(self.db_path) as conn:
                row = conn.execute(
                    "SELECT drona_id, name, location FROM job_history WHERE drona_id = ?",
                    (str(job_id),)
                ).fetchone()
        except (sqlite3.Error, PermissionError):
            return None
        if row is None:
            return None
        return {"drona_id": str(row[0]), "name": row[1] or "", "location": row[2] or ""}

    def workflow_at_location(self, location, exclude_id=None):
        """Drona id of a workflow record whose directory is location (compared after
        normalizing, and through symlinks), other than exclude_id; None if there is none."""
        if not self.db_path or not location:
            return None

        def forms(path):
            path = os.path.normpath(os.path.expanduser(str(path)))
            return {path, os.path.realpath(path)}

        wanted = forms(location)
        try:
            with sqlite3.connect(self.db_path) as conn:
                rows = conn.execute(
                    "SELECT drona_id, location FROM job_history WHERE location IS NOT NULL AND location != ''"
                ).fetchall()
        except (sqlite3.Error, PermissionError):
            return None
        for drona_id, row_location in rows:
            if exclude_id is not None and str(drona_id) == str(exclude_id):
                continue
            if forms(row_location) & wanted:
                return str(drona_id)
        return None

    def get_job(self, job_id):
        if not self.db_path:
            return None
        try:
            with sqlite3.connect(self.db_path) as conn:
                conn.row_factory = sqlite3.Row
                cursor = conn.execute(
                    "SELECT * FROM job_history WHERE drona_id = ?",
                    (str(job_id),)
                )
                row = cursor.fetchone()
                
                if row:
                    # Parse env_params and return it as the job
                    env_params = json.loads(row['env_params'])
                    return env_params
                return None
        except (sqlite3.Error, PermissionError, json.JSONDecodeError):
            return None

    def transform_form_data(self, form_data, location):
        transformed = {}
        pairs = {}
        for key, value in form_data.items():
            if key.endswith('_label'):
                base_key = key[:-6]
                if base_key not in pairs:
                    pairs[base_key] = {}
                pairs[base_key]['label'] = value
            else:
                if key not in pairs:
                    pairs[key] = {}
                pairs[key]['value'] = value
        for key, pair in pairs.items():
            if 'value' in pair and 'label' in pair:
                transformed[key] = {
                    'value': pair['value'],
                    'label': pair['label']
                }
            else:
                transformed[key] = form_data[key]

        for key, value in transformed.items():
            if not isinstance(value, str):
                continue
            try:
                value = json.loads(value)
                print(key, value, isinstance(value, list))
                if isinstance(value, list) and all(isinstance(item, dict) and 'filename' in item and 'filepath' in item for item in value):
                    transformed[key] = [
                        {
                        **item,
                        'filepath': os.path.join(location, item['filename'])
                        }
                        for item in value
                ]
            except json.JSONDecodeError:
                continue
        return transformed

    def save_job(self, job_data, files, generated_files, job_id=None):
        timestamp = datetime.now().isoformat()
        user = os.getenv('USER')
        if job_id is None:
            job_id = str(int(uuid.uuid4().int & 0xFFFFFFFFF))
        else:
            job_id = str(job_id)

        job_data = dict(job_data)
        # Keep each file's tab name and order (-1 = hidden) with it, so a rerun shows the same tabs
        files_preview = json.loads(job_data.pop('additional_files_preview', None) or '{}')
        additional_files = {
            name: {'content': content, **files_preview[name]} if name in files_preview else content
            for name, content in json.loads(job_data.get('additional_files', '{}')).items()
        }

        form_data = self.transform_form_data(job_data, job_data.get('location'))
        # A rerun sends the saved files, not the form: keep the form values of the run it came from,
        # so lists of runs can show them and Recreate can fill in the form.
        if job_data.get('original_job_id'):
            original = self.get_job(job_data['original_job_id']) or {}
            form_data = {**(original.get('form_data') or {}), **form_data}
        
        job_record = {
            'job_id': job_id,
            'name': job_data.get('name'),
            'location': job_data.get('location'),
            'runtime': job_data.get('runtime'),
            'env_dir': job_data.get('env_dir'),
            'timestamp': timestamp,
            'uploaded_files': [f.filename for f in files.getlist('files[]')],
            'generated_files': {
                'bash_script': generated_files.get('bash_script'),
                'driver_script': generated_files.get('driver_script')
            },
            'script': job_data.get('run_command'),
            'driver': job_data.get('driver'),
            'additional_files': additional_files,
            'form_data': form_data
        }

        if not self.db_path:
            return False

        # Extract environment for the database column
        runtime = job_data.get('runtime')
        if isinstance(runtime, dict):
            environment = runtime.get('value') or runtime.get('label') or 'unknown'
        else:
            environment = str(runtime or 'unknown')

        try:
            with sqlite3.connect(self.db_path) as conn:
                conn.execute("PRAGMA foreign_keys = ON")
                conn.execute("""
                    INSERT INTO job_history 
                    (drona_id, name, environment, location, runtime_meta, start_time, status, env_params)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    job_id,
                    job_data.get('name'),
                    environment,
                    job_data.get('location'),
                    '',  # runtime_meta initially empty string
                    timestamp,
                    None,  # status is None by default
                    json.dumps(job_record)
                ))
                conn.commit()
                return job_record
        except (sqlite3.Error, PermissionError):
            return False

    def get_recent(self, limit=8, environments=None):
        """The newest workflows, light: [{"drona_id", "name", "environment", "location",
        "start_time", "job_ids"}], newest first. job_ids come from runtime_meta.jobinfo.
        environments: only workflows of these environment names (None = all)."""
        if not self.db_path:
            return []
        where, args = "", []
        if environments is not None:
            names = sorted(set(environments))
            if not names:
                return []
            where = " WHERE environment IN (%s)" % ",".join("?" * len(names))
            args = names
        try:
            with sqlite3.connect(self.db_path) as conn:
                rows = conn.execute(
                    "SELECT drona_id, name, environment, location, start_time, runtime_meta "
                    "FROM job_history" + where + " ORDER BY start_time DESC LIMIT ?",
                    args + [int(limit)]
                ).fetchall()
        except (sqlite3.Error, PermissionError):
            return []
        recent = []
        for drona_id, name, environment, location, start_time, runtime_meta in rows:
            try:
                meta = json.loads(runtime_meta) if runtime_meta else {}
            except (ValueError, TypeError):
                meta = {}
            jobinfo = meta.get("jobinfo") if isinstance(meta, dict) else None
            job_ids = [str(j["id"]) for j in (jobinfo or []) if isinstance(j, dict) and j.get("id") is not None]
            recent.append({
                "drona_id": str(drona_id), "name": name or str(drona_id), "environment": environment or "",
                "location": location or "", "start_time": start_time or "", "job_ids": job_ids,
            })
        return recent

    def get_user_history(self):
        if not self.db_path:
            return []
        try:
            with sqlite3.connect(self.db_path) as conn:
                conn.row_factory = sqlite3.Row
                cursor = conn.execute(
                    "SELECT * FROM job_history ORDER BY start_time DESC"
                )
                rows = cursor.fetchall()
                
                history = []
                for row in rows:
                    # Parse and return just the env_params (job_record)
                    env_params = json.loads(row['env_params'])
                    history.append(env_params)
                
                return history
        except (sqlite3.Error, PermissionError, json.JSONDecodeError):
            return []
