import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import AppShell from '../AppShell';
import { ModalFooter, IDEHeader } from '../SplitScreenModal';
import { EnvironmentProvider, useEnvironment } from '../environment/EnvironmentContext';
import {
  createModeOf, manageHref, manageParamsFromValues, manageValues, readUrlParams, writeUrlParams,
} from '../environment/manageUrl';

// Links to a workflow in Manage: ?environment=<env>&mode=manage&workflow=<id>

const ENVS = [
  { value: 'Lammps', label: 'Lammps', src: '/u', is_user_env: true },
  { value: 'Generic', label: 'Generic', src: '/s', is_user_env: false },
];

function Pane() {
  const { environment, initialValues } = useEnvironment();
  return (
    <div>
      <div data-testid="pane">{environment.env || 'none'}</div>
      <div data-testid="values">{initialValues ? JSON.stringify(initialValues) : ''}</div>
    </div>
  );
}

const fetchWith = (history) => jest.fn((url) => {
  const u = String(url);
  if (u.includes('/history/')) {
    const id = u.split('/history/')[1];
    return Promise.resolve(history[id]
      ? { ok: true, json: () => Promise.resolve(history[id]) }
      : { ok: false, status: 404, json: () => Promise.resolve({ error: 'Job not found' }) });
  }
  return Promise.resolve({ ok: true, json: () => Promise.resolve({ action: 'ok' }) });
});

beforeEach(() => {
  document.dashboard_url = 'http://t';
  window.CONFIG_STATUS_URL = 'http://t/config_status';
  window.localStorage.removeItem('drona.recentEnvironments');
  global.fetch = fetchWith({ 42: { name: 'lj-melt' } });
});

const renderAt = async (query) => {
  window.history.pushState({}, '', `/app${query}`);
  render(<EnvironmentProvider initialEnvironments={ENVS}><AppShell><Pane /></AppShell></EnvironmentProvider>);
};
const values = () => {
  const text = screen.getByTestId('values').textContent;
  return text ? JSON.parse(text) : null;
};

describe('URL helpers', () => {
  beforeEach(() => window.history.pushState({}, '', '/app?x=1'));

  test('manage values and their URL parameters', () => {
    const v = manageValues(42, 'lj-melt');
    expect(v).toEqual({
      drona_create_manage_mode: 'manage',
      drona_create_manage_allworkflows: { value: '42', label: 'lj-melt' },
    });
    expect(manageParamsFromValues(v)).toEqual({ mode: 'manage', workflow: '42' });
    expect(manageParamsFromValues({ drona_create_manage_mode: 'create', drona_create_manage_allworkflows: '7' }))
      .toEqual({ mode: '', workflow: '' });
    expect(manageParamsFromValues(null)).toEqual({ mode: '', workflow: '' });
  });

  test('write keeps other parameters, drops mode/workflow for Create, replaces by default', () => {
    const length = window.history.length;
    writeUrlParams({ environment: 'Lammps', mode: 'manage', workflow: '42' });
    expect(readUrlParams()).toEqual({ environment: 'Lammps', mode: 'manage', workflow: '42' });
    expect(window.location.search).toContain('x=1');
    writeUrlParams({ environment: 'Lammps', mode: '', workflow: '42' });
    expect(readUrlParams()).toEqual({ environment: 'Lammps', mode: '', workflow: '' });
    expect(window.history.length).toBe(length);
    writeUrlParams({ environment: '' }, { push: true });
    expect(readUrlParams().environment).toBe('');
    expect(window.history.length).toBe(length + 1);
  });

  test('manageHref', () => {
    expect(manageHref('Lammps', 42)).toBe('/app?environment=Lammps&mode=manage&workflow=42');
  });
});

describe('opening a link', () => {
  test('?mode=manage&workflow= opens Manage with the workflow and its name from the database', async () => {
    await renderAt('?environment=Lammps&mode=manage&workflow=42');
    await waitFor(() => expect(screen.getByTestId('pane').textContent).toBe('Lammps'));
    expect(values()).toEqual(manageValues('42', 'lj-melt'));
    expect(readUrlParams()).toEqual({ environment: 'Lammps', mode: 'manage', workflow: '42' });
  });

  test('a workflow that no longer exists opens Manage without one, and leaves it out of the URL', async () => {
    await renderAt('?environment=Lammps&mode=manage&workflow=99');
    await waitFor(() => expect(screen.getByTestId('pane').textContent).toBe('Lammps'));
    expect(values()).toEqual({ drona_create_manage_mode: 'manage' });
    expect(readUrlParams()).toEqual({ environment: 'Lammps', mode: 'manage', workflow: '' });
  });

  test('without mode the environment just opens', async () => {
    await renderAt('?environment=Generic');
    await waitFor(() => expect(screen.getByTestId('pane').textContent).toBe('Generic'));
    expect(values()).toBeNull();
  });

  test('switching to another environment drops mode and workflow from the URL', async () => {
    await renderAt('?environment=Lammps&mode=manage&workflow=42');
    await waitFor(() => expect(values()).not.toBeNull());
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'All environments' })); });
    expect(readUrlParams()).toEqual({ environment: '', mode: '', workflow: '' });
  });
});

describe('Open in Manage after Run: takes the Run button\'s place', () => {
  const styles = { footer: {}, button: { secondary: {} } };
  const run = { label: 'Done ✓', title: '', disabled: true };
  const manageLink = (onOpen, label = 'Open in Manage') => ({ label, href: '/app?environment=Lammps&mode=manage&workflow=42', onOpen });

  test('footer: a plain click opens in this window; the href can be copied or opened in a new tab', () => {
    const onOpen = jest.fn();
    render(<ModalFooter onClose={() => {}} styles={styles} run={run} manageLink={manageLink(onOpen)} />);
    const link = screen.getByRole('link', { name: /Open in Manage/ });
    expect(link.getAttribute('href')).toBe('/app?environment=Lammps&mode=manage&workflow=42');
    expect(screen.queryByRole('button', { name: /Done/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    fireEvent.click(link, { ctrlKey: true });
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(link);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  test('fullscreen header: the same link instead of Run', () => {
    render(<IDEHeader onFullscreen={() => {}} onMinimize={() => {}} onClose={() => {}} title="Preview"
      run={run} manageLink={manageLink(jest.fn())} />);
    expect(screen.getByRole('link', { name: /Open in Manage/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Done/ })).toBeNull();
  });

  test('the page can give the link another text', () => {
    render(<ModalFooter onClose={() => {}} styles={styles} run={run} manageLink={manageLink(jest.fn(), 'Open in My runs')} />);
    expect(screen.getByRole('link', { name: /Open in My runs/ }).title).toMatch(/^Open in My runs/);
    expect(screen.queryByText(/Open in Manage/)).toBeNull();
  });

  test('without a manageLink (no Manage mode, or the run failed) the disabled Run stays', () => {
    render(<ModalFooter onClose={() => {}} styles={styles} run={run} />);
    expect(screen.queryByRole('link', { name: /Open in Manage/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Done/ })).toBeDisabled();
  });
});

test('Recreate opens the saved page, and Create when the saved mode is Manage or missing', () => {
  expect(createModeOf({ drona_create_manage_mode: 'inference' })).toBe('inference');
  expect(createModeOf({ drona_create_manage_mode: 'create' })).toBe('create');
  expect(createModeOf({ drona_create_manage_mode: 'manage' })).toBe('create');
  expect(createModeOf({})).toBe('create');
});
