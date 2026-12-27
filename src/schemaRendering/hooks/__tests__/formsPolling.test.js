// The shared Manage forms stop polling when the answer can't change any more
import cpu from '../../../../runtime_support/forms/drona_info_cpu_chart.json';
import gpu from '../../../../runtime_support/forms/drona_info_gpu_chart.json';
import scopes from '../../../../runtime_support/forms/drona_scopes.json';
import panel from '../../../../runtime_support/forms/drona_slurm_jobs_panel.json';
import table from '../../../../runtime_support/forms/drona_slurm_jobs_table.json';
import status from '../../../../runtime_support/forms/drona_info_status.json';
import { evaluateCondition } from '../../utils/conditionEvaluator';

const polls = (element, values) =>
  !!evaluateCondition(element.refreshWhile, Object.entries(values).map(([name, value]) => ({ name, value })));

test.each([
  ['cpu', cpu.drona_hidden_cpu_chart_check],
  ['gpu', gpu.drona_hidden_gpu_chart_check],
])('%s monitoring check: only while a sample can still come', (kind, check) => {
  const field = `drona_${kind}_monitor_active`;
  expect(check.name).toBe(field);
  expect(polls(check, { [field]: '', drona_status: 'PENDING' })).toBe(true);
  expect(polls(check, { [field]: 'INACTIVE', drona_status: 'RUNNING' })).toBe(true);
  expect(polls(check, { [field]: 'OFF', drona_status: 'RUNNING' })).toBe(false);
  expect(polls(check, { [field]: 'ACTIVE', drona_status: 'RUNNING' })).toBe(false);
  expect(polls(check, { [field]: 'INACTIVE', drona_status: 'DONE' })).toBe(false);
});

test('job picker: until all jobs are done and accounting knows how they ended', () => {
  const picker = scopes.drona_job_scope;
  expect(polls(picker, {})).toBe(true); // page without a workflow status
  expect(polls(picker, { drona_workflow_status: 'RUNNING' })).toBe(true);
  expect(polls(picker, { drona_workflow_status: 'DONE', drona_workflow_result: 'UNKNOWN' })).toBe(true);
  expect(polls(picker, { drona_workflow_status: 'DONE', drona_workflow_result: 'COMPLETED' })).toBe(false);
  // one job: the picker is not shown
  expect(picker.hideWhenSingle).toBe(true);
  expect(polls(picker, { drona_workflow_status: 'RUNNING', drona_job_count: '1' })).toBe(false);
  expect(polls(picker, { drona_workflow_status: 'RUNNING', drona_job_count: '2' })).toBe(true);
});

test('node picker: refreshes when the nodes change; polls until the job is done on a page without that field', () => {
  expect(scopes.drona_node_scope.retrieverParams.JOB_NODES).toBe('$drona_job_nodes');
  expect(polls(scopes.drona_node_scope, { drona_status: 'RUNNING', drona_job_count: '1' })).toBe(false);
  expect(polls(scopes.drona_node_scope, { drona_status: 'RUNNING' })).toBe(true);
  expect(polls(scopes.drona_node_scope, { drona_status: 'DONE' })).toBe(false);
});

test.each([
  ['jobs table', table.drona_slurmJobsTable.elements.drona_slurm_jobs_table],
  ['job picker', scopes.drona_job_scope],
])('%s refreshes with the job status, so they show the same state', (name, element) => {
  const job = status.drona_hidden_selected_job_status_check;
  expect(Object.values(element.retrieverParams)).toContain(`$${job.name}`);
  expect(Number(element.refreshInterval) % Number(job.refreshInterval)).toBe(0);
});

test('JOBS card, cancel list and job picker refresh when any job changes, from the fields of the JOBS card', () => {
  const { outputs } = status.drona_hidden_selected_job_status_check;
  const { elements } = panel.drona_slurmPanel;
  for (const element of [elements.drona_slurm_summary, elements.drona_cancel_jobs, scopes.drona_job_scope]) {
    expect(element.retrieverParams.JOB_STATES).toBe('$drona_job_states');
  }
  // a value only exists for a field that the page has
  const names = Object.values(elements).map((element) => element.name || (element.$ref || '').split('#/')[1]);
  expect(status.drona_hidden_workflow_status_check.name).toBe('drona_workflow_status');
  expect(names).toEqual(expect.arrayContaining(['drona_hidden_workflow_status_check', 'drona_job_states', 'drona_job_count', 'drona_job_nodes']));
  expect(Object.keys(outputs).sort()).toEqual(['drona_job_count', 'drona_job_nodes', 'drona_job_states', 'drona_status', 'drona_workflow_status']);
});

test('one request for both statuses, until all jobs are done', () => {
  const both = status.drona_hidden_selected_job_status_check;
  const workflow = status.drona_hidden_workflow_status_check;
  expect(both.outputs).toMatchObject({ drona_status: 'job', drona_workflow_status: 'workflow' });
  expect(polls(both, { drona_status: 'DONE', drona_workflow_status: 'RUNNING' })).toBe(true);
  expect(polls(both, { drona_status: 'DONE', drona_workflow_status: 'PENDING' })).toBe(true);
  expect(polls(both, { drona_status: 'DONE', drona_workflow_status: 'DONE' })).toBe(false);
  expect(polls(both, { drona_status: 'DONE' })).toBe(false); // page without a workflow status
  // the workflow status asks for itself only when nothing else fills it
  expect(polls(workflow, { drona_workflow_status: 'RUNNING', drona_job_states: '1:RUNNING' })).toBe(false);
  expect(polls(workflow, { drona_workflow_status: 'RUNNING', drona_job_states: '' })).toBe(true);
  expect(polls(workflow, { drona_workflow_status: 'RUNNING' })).toBe(true);
});
