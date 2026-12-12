import React from 'react';
import { EditorView } from '@codemirror/view';
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
jest.mock('ansi_up', () => ({ AnsiUp: class { ansi_to_html(s) { return s; } } }));

// setupTests.js creates #root, and index.js mounts its own App there on import; load it without
// #root so only the App rendered by this test exists.
let App;
beforeAll(() => {
  document.getElementById('root')?.remove();
  ({ App } = require('../index'));
});

// Full app: environment list -> sidebar; picking one loads its schema into the workflow pane;
// switching drops the old form (never shown with the new environment).

const manageSchema = {
  mode: { type: 'radioGroup', name: 'drona_create_manage_mode', label: 'Mode', value: 'create',
          options: [{ label: 'Create', value: 'create' }, { label: 'Manage', value: 'manage' }] },
  picker: { type: 'dynamicTable', name: 'drona_create_manage_allworkflows', label: 'Select Workflow',
            retriever: 'builtin:db_options', condition: 'drona_create_manage_mode.manage', workflowTarget: true,
            collapseOnSelect: true, collapseRestoredValue: true, hideLabelWhenCollapsed: true },
};

const schemas = {
  Alpha: { alphaField: { type: 'text', name: 'alphaField', label: 'Alpha field' } },
  Beta: { betaField: { type: 'text', name: 'betaField', label: 'Beta field' } },
  Gamma: manageSchema,
  Epsilon: { commands: { type: 'textarea', name: 'commands', label: 'Commands', required: true } },
  Zeta: { cmds: { type: 'codeEditor', name: 'drona_commands', label: 'Commands', required: true } },
  Delta: {
    jobName: { type: 'text', name: 'jobName', label: 'Job name', required: true },
    card: { type: 'collapsibleRowContainer', title: 'RESOURCES', default_state: 'collapsed',
            layout: { preset: 'card', title: 'RESOURCES' },
            elements: { account: { type: 'text', name: 'account', label: 'Account', required: true } } },
  },
};

beforeEach(() => {
  document.dashboard_url = 'http://t';
  document.drona_dir = '/scratch/x/drona_wfe';
  window.CONFIG_STATUS_URL = 'http://t/config_status';
  window.history.pushState({}, '', '/');
  global.fetch = jest.fn((url) => {
    url = String(url);
    const json = (body) => Promise.resolve({ ok: true, headers: { get: () => null }, json: () => Promise.resolve(body) });
    if (url.includes('config_status')) return json({ action: 'ok' });
    if (url.endsWith('/jobs/composer/environments')) {
      return json([{ env: 'Alpha', src: '/sys', is_user_env: false }, { env: 'Beta', src: '/sys', is_user_env: false },
                   { env: 'Gamma', src: '/sys', is_user_env: false }, { env: 'Delta', src: '/sys', is_user_env: false }, { env: 'Epsilon', src: '/sys', is_user_env: false }, { env: 'Zeta', src: '/sys', is_user_env: false }]);
    }
    if (url.includes('/history/recent')) {
      return json([{ drona_id: '42', name: 'run42', environment: 'Gamma', start_time: '2026-11-07T10:00:00', state: 'completed' }]);
    }
    if (url.includes('evaluate_script')) {
      return json([{ value: '41', label: 'run41' }, { value: '42', label: 'run42' }]);
    }
    const m = url.match(/\/schema\/(\w+)/);
    if (m) return json(schemas[m[1]]);
    return json([]);
  });
});

const pick = async (name) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { expanded: false, name: /^(?!About )(?=.*(Alpha|Beta))/ })); });
  await act(async () => { fireEvent.click(within(within(screen.getByRole('listbox')).getByRole('group', { name: 'All environments' })).getByText(name)); });
};

test('picking environments loads each schema into the workflow pane', async () => {
  window.localStorage.removeItem('drona.recentEnvironments');
  render(<App />);
  await waitFor(() => expect(screen.getByText('Available environments')).toBeInTheDocument());

  // first pick from a start-page card, then switch with the menu
  await act(async () => { fireEvent.click(screen.getByText('Alpha', { selector: '.start-card-name' })); });
  await waitFor(() => expect(screen.getByText('Alpha field')).toBeInTheDocument());

  await pick('Beta');
  await waitFor(() => expect(screen.getByText('Beta field')).toBeInTheDocument());
  expect(screen.queryByText('Alpha field')).toBeNull();
  expect(global.fetch).toHaveBeenCalledWith('http://t/jobs/composer/schema/Beta?src=/sys');
});

test('a recent workflow opens its environment in Manage with that workflow picked (real form)', async () => {
  render(<App />);
  await waitFor(() => expect(screen.getByText('run42')).toBeInTheDocument());
  await act(async () => { fireEvent.click(screen.getByText('run42').closest('button')); });
  await waitFor(() => {
    expect(document.querySelector('input[name="drona_create_manage_allworkflows"]')).not.toBeNull();
  });
  await waitFor(() =>
    expect(document.querySelector('input[name="drona_create_manage_allworkflows"]').value).toBe('42'));
  expect(screen.getByLabelText('Manage')).toBeChecked();
  // the shared picker also sends the run target (M2)
  expect(document.querySelector('input[name="drona_target_wf"]').value).toBe('42');
  // folded to the picked workflow, label hidden (as the shared picker is configured)
  await waitFor(() => expect(screen.queryByLabelText('Search table')).toBeNull());
  expect(screen.queryByText('Select Workflow')).toBeNull();
});

test('a recent workflow puts mode and workflow in the URL; Create by hand takes them out', async () => {
  render(<App />);
  await waitFor(() => expect(screen.getByText('run42')).toBeInTheDocument());
  await act(async () => { fireEvent.click(screen.getByText('run42').closest('button')); });
  await waitFor(() =>
    expect(document.querySelector('input[name="drona_create_manage_allworkflows"]')?.value).toBe('42'));
  const params = () => Object.fromEntries(new URLSearchParams(window.location.search));
  await waitFor(() => expect(params()).toEqual({ environment: 'Gamma', mode: 'manage', workflow: '42' }));

  await act(async () => { fireEvent.click(screen.getByLabelText('Create')); });
  await waitFor(() => expect(params()).toEqual({ environment: 'Gamma' }));
});

test('a ?mode=manage&workflow= link opens the real form in Manage with that workflow', async () => {
  const baseFetch = global.fetch;
  global.fetch = jest.fn((url) => (String(url).endsWith('/history/42')
    ? Promise.resolve({ ok: true, json: () => Promise.resolve({ name: 'run42' }) })
    : baseFetch(url)));
  window.history.pushState({}, '', '/?environment=Gamma&mode=manage&workflow=42');
  render(<App />);
  await waitFor(() =>
    expect(document.querySelector('input[name="drona_create_manage_allworkflows"]')?.value).toBe('42'));
  expect(screen.getByLabelText('Manage')).toBeChecked();
  expect(Object.fromEntries(new URLSearchParams(window.location.search)))
    .toEqual({ environment: 'Gamma', mode: 'manage', workflow: '42' });
});

test('Generate bar: counts missing required fields, jumps into a folded card, Ctrl+Enter generates', async () => {
  window.history.pushState({}, '', '/?environment=Delta');
  render(<App />);
  const hint = () => document.querySelector('.composer-missing');
  await waitFor(() => expect(hint()?.textContent).toBe('2 required fields missing· F8'));

  fireEvent.change(document.querySelector('input[name="jobName"]'), { target: { value: 'run1' } });
  await waitFor(() => expect(hint()?.textContent).toBe('1 required field missing· F8'));
  const account = document.querySelector('input[name="account"]');
  expect(account.closest('[style*="display: none"]')).not.toBeNull();   // inside the folded card

  await act(async () => { fireEvent.click(hint()); });
  await waitFor(() => expect(account.closest('[style*="display: none"]')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(account));

  // Ctrl+Enter generates; with a field still empty that shows the required-fields list
  await act(async () => { fireEvent.keyDown(account, { key: 'Enter', ctrlKey: true }); });
  await waitFor(() => expect(screen.getByText(/Account/, { selector: 'li, li *' })).toBeInTheDocument());

  fireEvent.change(account, { target: { value: 'acct1' } });
  await waitFor(() => expect(hint()).toBeNull());
});

test('Ctrl+Enter in a text area generates; a plain Enter stays a new line', async () => {
  window.history.pushState({}, '', '/?environment=Epsilon');
  render(<App />);
  await waitFor(() => expect(document.querySelector('textarea[name="commands"]')).not.toBeNull());
  const box = document.querySelector('textarea[name="commands"]');
  await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }); });
  expect(screen.queryByText(/Commands/, { selector: 'li, li *' })).toBeNull();
  await act(async () => { fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true }); });
  // the box is required and empty, so generating shows the required-fields list
  await waitFor(() => expect(screen.getByText(/Commands/, { selector: 'li, li *' })).toBeInTheDocument());
});

test('codeEditor in the form: counts as required until filled, and its text is in the form data', async () => {
  window.history.pushState({}, '', '/?environment=Zeta');
  render(<App />);
  await waitFor(() => expect(document.querySelector('.composer-missing')?.textContent).toBe('1 required field missing· F8'));
  const view = EditorView.findFromDOM(document.querySelector('.drona-code-editor .cm-editor'));
  await act(async () => { view.dispatch({ changes: { from: 0, insert: 'srun ./a.out' } }); });
  await waitFor(() => expect(document.querySelector('.composer-missing')).toBeNull());
  const form = document.getElementById('slurm-config-form');
  expect(new FormData(form).get('drona_commands')).toBe('srun ./a.out');
});

// Generate & Run (Ctrl+Shift+Enter): the preview request, then the submit request by itself;
// a preview with errors stays open with Run instead
describe('Ctrl+Shift+Enter: generate and run', () => {
  let opened;
  let bodies;
  let previewResponse;
  const realXHR = global.XMLHttpRequest;
  beforeEach(() => {
    opened = [];
    bodies = [];
    window.jQuery = () => ({ modal: () => {} });
    global.XMLHttpRequest = class {
      open(method, url) { this.url = url; opened.push(url); }
      setRequestHeader() {}
      send(body) {
        bodies.push({ url: this.url, body });
        if (this.url.endsWith('/preview')) {
          this.status = 200;
          this.response = previewResponse;
          setTimeout(() => this.onload && this.onload({}), 0);
        }
      }
    };
  });
  afterEach(() => { global.XMLHttpRequest = realXHR; delete window.jQuery; });

  const start = async () => {
    window.history.pushState({}, '', '/?environment=Beta');
    render(<App />);
    await waitFor(() => expect(screen.getByText('Beta field')).toBeInTheDocument());
    const field = document.querySelector('input[name="betaField"]');
    await act(async () => { fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true, shiftKey: true }); });
  };
  const base = { driver: 'echo driver', script: null, additional_files: {}, drona_job_id: '7', location: '/scratch/x/run7' };

  test('runs once the preview has loaded; notes and warnings do not stop it', async () => {
    previewResponse = { ...base, messages: [{ type: 'warning', text: 'location in use' }, { type: 'note', text: 'moved' }] };
    await start();
    await waitFor(() => expect(opened.some((u) => u.endsWith('/jobs/composer/submit'))).toBe(true));
    expect(opened.filter((u) => u.endsWith('/jobs/composer/submit'))).toHaveLength(1);
  });

  test('after the preview is closed, Ctrl+Enter generates again (also with nothing focused)', async () => {
    previewResponse = { ...base, messages: [] };
    window.history.pushState({}, '', '/?environment=Beta');
    render(<App />);
    await waitFor(() => expect(screen.getByText('Beta field')).toBeInTheDocument());
    const previews = () => opened.filter((u) => u.endsWith('/jobs/composer/preview')).length;

    await act(async () => { fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true }); });
    await waitFor(() => expect(previews()).toBe(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument());
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Close' })); });

    await act(async () => { fireEvent.keyDown(document.activeElement || document.body, { key: 'Enter', ctrlKey: true }); });
    await waitFor(() => expect(previews()).toBe(2));
  });

  test('errors stop it: the preview stays open and says why', async () => {
    previewResponse = { ...base, messages: [{ type: 'error', text: 'bad value' }] };
    await start();
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Not run: the preview has errors/));
    expect(opened.some((u) => u.endsWith('/jobs/composer/submit'))).toBe(false);
  });

  test('switching environment with a minimized preview asks first, then closes the preview', async () => {
    previewResponse = { ...base, messages: [] };
    window.history.pushState({}, '', '/?environment=Beta');
    render(<App />);
    await waitFor(() => expect(screen.getByText('Beta field')).toBeInTheDocument());
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true }); });
    await waitFor(() => expect(screen.getAllByTitle(/^Minimize/).length).toBeGreaterThan(0));
    await act(async () => { fireEvent.click(screen.getAllByTitle(/^Minimize/)[0]); });
    expect(screen.getByLabelText(/Open the preview/)).toBeInTheDocument();

    // Stay: nothing changes
    await pick('Alpha');
    expect(screen.getByText('The generated scripts in the preview will be lost.')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stay' })); });
    expect(screen.getByText('Beta field')).toBeInTheDocument();
    expect(screen.getByLabelText(/Open the preview/)).toBeInTheDocument();

    // Discard: Alpha's form, no preview left, and its Generate doesn't reuse Beta's job id
    await pick('Alpha');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Discard' })); });
    await waitFor(() => expect(screen.getByText('Alpha field')).toBeInTheDocument());
    expect(screen.queryByLabelText(/Open the preview/)).toBeNull();
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true }); });
    await waitFor(() => expect(bodies.filter((b) => b.url.endsWith('/preview'))).toHaveLength(2));
    const second = bodies.filter((b) => b.url.endsWith('/preview'))[1].body;
    expect(second.get('env_name')).toBe('Alpha');
    expect(second.get('drona_job_id')).toBeNull();
  });
});

test('switching environment with form changes asks first; Stay keeps the form, Discard switches', async () => {
  window.history.pushState({}, '', '/?environment=Alpha');
  render(<App />);
  await waitFor(() => expect(document.querySelector('input[name="alphaField"]')).not.toBeNull());

  // no changes: no question
  await pick('Beta');
  await waitFor(() => expect(screen.getByText('Beta field')).toBeInTheDocument());
  await pick('Alpha');
  await waitFor(() => expect(document.querySelector('input[name="alphaField"]')).not.toBeNull());

  await act(async () => { fireEvent.change(document.querySelector('input[name="alphaField"]'), { target: { value: 'typed' } }); });
  await pick('Beta');
  expect(screen.getByText('Your changes to this form will be lost.')).toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stay' })); });
  expect(document.querySelector('input[name="alphaField"]').value).toBe('typed');

  // All environments asks too
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /All environments/ })); });
  expect(screen.getByText('Your changes to this form will be lost.')).toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Discard' })); });
  await waitFor(() => expect(screen.getByText('Available environments')).toBeInTheDocument());

  // the form is gone now: picking an environment doesn't ask
  await act(async () => { fireEvent.click(screen.getByText('Beta', { selector: '.start-card-name' })); });
  await waitFor(() => expect(screen.getByText('Beta field')).toBeInTheDocument());
  expect(screen.queryByText(/will be lost/)).toBeNull();
});

test('the browser asks before leaving while the form has changes', async () => {
  window.history.pushState({}, '', '/?environment=Alpha');
  render(<App />);
  await waitFor(() => expect(document.querySelector('input[name="alphaField"]')).not.toBeNull());
  const leave = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(leave()).toBe(false);
  await act(async () => { fireEvent.change(document.querySelector('input[name="alphaField"]'), { target: { value: 'x' } }); });
  await waitFor(() => expect(leave()).toBe(true));
  // back to the default: nothing to lose
  await act(async () => { fireEvent.change(document.querySelector('input[name="alphaField"]'), { target: { value: '' } }); });
  await waitFor(() => expect(leave()).toBe(false));
});
