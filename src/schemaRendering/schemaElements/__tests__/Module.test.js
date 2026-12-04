import React from 'react';
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import Module from '../Module';

// The module picker: toolchain | search | Add on one row; click/Enter adds; only listed modules
// (or "Add anyway"); a toolchain change removes the modules; badges with ×.

const DB = {
  '': ['GCC/13.2.0', 'GCCcore/13.2.0', 'Python/3.12.3'],
  'foss/2024a': ['OpenMPI/5.0.3', 'OpenBLAS/0.3.27'],
};
const TOOLCHAINS = [
  { value: '', label: 'No toolchain (default)' },
  { value: 'foss/2024a', label: 'foss/2024a' },
];

beforeEach(() => {
  jest.useFakeTimers();
  document.dashboard_url = 'http://t';
  global.fetch = jest.fn((url) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith('/modules/toolchains')) {
      return Promise.resolve({ json: () => Promise.resolve({ data: TOOLCHAINS }) });
    }
    const q = u.searchParams.get('query');
    const names = (DB[u.searchParams.get('toolchain')] || []).filter((n) => n.startsWith(q));
    return Promise.resolve({ json: () => Promise.resolve({ data: names }) });
  });
});
afterEach(() => jest.useRealTimers());

const setup = (props = {}) => {
  const onChange = jest.fn();
  const utils = render(<Module name="mods" index={1} module_db_root="/db" onChange={onChange} {...props} />);
  return { ...utils, onChange };
};
const search = () => screen.getByRole('combobox', { name: 'Search modules' });
const hidden = (c) => c.querySelector('input[type="hidden"][name="mods"]');
const type = async (text) => {
  fireEvent.change(search(), { target: { value: text } });
  await act(async () => { jest.advanceTimersByTime(300); });
  await act(async () => {});
};
const badges = (c) => Array.from(c.querySelectorAll('.module-badge:not(.module-badge-toolchain)')).map((b) => b.firstChild.textContent);

test('toolchain, search and Add are on one row, toolchain first', async () => {
  const { container } = setup();
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Toolchain' })).toBeInTheDocument());
  const row = container.querySelector('.module-search-row');
  const kinds = Array.from(row.children).map((el) => el.tagName + (el.className.includes('append') ? '+append' : ''));
  expect(kinds.slice(0, 3)).toEqual(['SELECT', 'INPUT', 'DIV+append']);
});

test('one search request per pause in typing (debounce)', async () => {
  setup();
  await act(async () => {});
  global.fetch.mockClear();
  fireEvent.change(search(), { target: { value: 'G' } });
  fireEvent.change(search(), { target: { value: 'GC' } });
  fireEvent.change(search(), { target: { value: 'GCC' } });
  await act(async () => { jest.advanceTimersByTime(300); });
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(String(global.fetch.mock.calls[0][0])).toContain('query=GCC');
});

test('a click on a suggestion adds it; the box clears; the value has no toolchain without one', async () => {
  const { container, onChange } = setup();
  await act(async () => {});
  await type('GCC');
  expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual(['GCC/13.2.0', 'GCCcore/13.2.0']);
  fireEvent.click(screen.getByRole('option', { name: 'GCC/13.2.0' }));
  expect(badges(container)).toEqual(['GCC/13.2.0']);
  expect(search().value).toBe('');
  expect(hidden(container).value).toBe('GCC/13.2.0');
  expect(onChange).toHaveBeenLastCalledWith(1, 'GCC/13.2.0');
});

test('arrow keys pick a suggestion and Enter adds it; Ctrl+Enter is left to the form', async () => {
  const { container } = setup();
  await act(async () => {});
  await type('GCC');
  fireEvent.keyDown(search(), { key: 'ArrowDown' });
  fireEvent.keyDown(search(), { key: 'ArrowDown' });
  expect(screen.getByRole('option', { name: 'GCCcore/13.2.0' })).toHaveAttribute('aria-selected', 'true');
  await act(async () => { fireEvent.keyDown(search(), { key: 'Enter' }); });
  expect(badges(container)).toEqual(['GCCcore/13.2.0']);

  const onFormKeyDown = jest.fn();
  container.parentElement.addEventListener('keydown', onFormKeyDown);
  fireEvent.keyDown(search(), { key: 'Enter', ctrlKey: true });
  expect(onFormKeyDown).toHaveBeenCalled();
});

test('a typed name that is not listed is not added silently; "Add anyway" adds it', async () => {
  const { container } = setup();
  await act(async () => {});
  await type('GCC/13.2');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })); });
  expect(badges(container)).toEqual([]);
  expect(screen.getByRole('status').textContent).toContain('No module GCC/13.2 in No toolchain (default).');
  fireEvent.click(screen.getByRole('button', { name: 'Add anyway' }));
  expect(badges(container)).toEqual(['GCC/13.2']);
});

test('a typed exact name is checked with the server and added', async () => {
  const { container } = setup();
  await act(async () => {});
  fireEvent.change(search(), { target: { value: 'Python/3.12.3' } });   // Add before the search returns
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })); });
  expect(badges(container)).toEqual(['Python/3.12.3']);
});

test('duplicates are refused; × removes a module', async () => {
  const { container } = setup({ value: 'GCC/13.2.0' });
  await act(async () => {});
  await type('GCC/13.2.0');
  fireEvent.click(screen.getByRole('option', { name: 'GCC/13.2.0' }));
  expect(badges(container)).toEqual(['GCC/13.2.0']);
  expect(screen.getByRole('status').textContent).toBe('GCC/13.2.0 is already added.');
  fireEvent.click(screen.getByRole('button', { name: 'Remove GCC/13.2.0' }));
  expect(badges(container)).toEqual([]);
  expect(hidden(container).value).toBe('');
});

test('with a toolchain: it is the first badge and loads first; changing it removes the modules', async () => {
  const { container, onChange } = setup();
  await act(async () => {});
  fireEvent.change(screen.getByRole('combobox', { name: 'Toolchain' }), { target: { value: 'foss/2024a' } });
  expect(search()).toHaveAttribute('placeholder', 'Search foss/2024a modules…');
  await type('Open');
  fireEvent.click(screen.getByRole('option', { name: 'OpenMPI/5.0.3' }));
  expect(container.querySelector('.module-badge-toolchain').textContent).toContain('foss/2024a');
  expect(hidden(container).value).toBe('foss/2024a OpenMPI/5.0.3');

  fireEvent.change(screen.getByRole('combobox', { name: 'Toolchain' }), { target: { value: '' } });
  expect(badges(container)).toEqual([]);
  expect(hidden(container).value).toBe('');
  expect(onChange).toHaveBeenLastCalledWith(1, '');
  expect(screen.getByRole('status').textContent).toBe('Toolchain changed: removed OpenMPI/5.0.3.');
});

test('a saved value (Recreate) selects its toolchain once the list is known', async () => {
  const { container } = setup({ value: 'foss/2024a OpenMPI/5.0.3 OpenBLAS/0.3.27' });
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Toolchain' }).value).toBe('foss/2024a'));
  expect(badges(container)).toEqual(['OpenMPI/5.0.3', 'OpenBLAS/0.3.27']);
  expect(hidden(container).value).toBe('foss/2024a OpenMPI/5.0.3 OpenBLAS/0.3.27');
});

test('no matches says so', async () => {
  setup();
  await act(async () => {});
  await type('zzz');
  expect(screen.getByText('No matching modules')).toBeInTheDocument();
});
