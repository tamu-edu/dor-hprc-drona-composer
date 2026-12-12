import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Picker from '../Picker';
import { GlobalFilesContext } from '../../../GlobalFilesContext';

// allowCreateDir: the New folder button in the picker's browser.

let dirs;
let posts;
const reply = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

beforeEach(() => {
  document.dashboard_url = 'http://t';
  dirs = { '/home/me': ['old'] };
  posts = [];
  global.fetch = jest.fn((url, options = {}) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith('/mainpaths')) return reply(200, { Home: '/home/me' });
    if (u.pathname.endsWith('/create_directory')) {
      const { parent, name } = JSON.parse(options.body);
      posts.push({ parent, name });
      if (dirs[parent].includes(name)) return reply(409, { error: `"${name}" already exists` });
      dirs[parent].push(name);
      dirs[`${parent}/${name}`] = [];
      return reply(201, { path: `${parent}/${name}` });
    }
    const path = u.searchParams.get('path');
    return reply(200, { subdirectories: [...dirs[path]], subfiles: path === '/home/me' ? ['a.txt'] : [], truncated: false });
  });
});

const setup = async (props = {}) => {
  const onChange = jest.fn();
  const onSubmit = jest.fn((e) => e.preventDefault());
  const utils = render(
    <GlobalFilesContext.Provider value={{ globalFiles: [], setGlobalFiles: jest.fn() }}>
      <form onSubmit={onSubmit}>
        <Picker name="out" index={1} label="Out" localLabel="Browse" defaultLocation="" onChange={onChange} {...props} />
      </form>
    </GlobalFilesContext.Provider>
  );
  fireEvent.click(await screen.findByText('Home'));
  await screen.findByText('old');
  return { ...utils, onChange, onSubmit };
};
const nameBox = () => screen.queryByLabelText('New folder name');
const openAndType = (name) => {
  fireEvent.click(screen.getByText('New folder'));
  fireEvent.change(nameBox(), { target: { value: name } });
};

test('no button unless allowCreateDir is true', async () => {
  await setup();
  expect(screen.queryByText('New folder')).toBeNull();
});

test('"false" is off', async () => {
  await setup({ allowCreateDir: 'false' });
  expect(screen.queryByText('New folder')).toBeNull();
});

test('Enter creates the folder and opens it; Select picks it; the parent listing is refreshed', async () => {
  const { onChange } = await setup({ allowCreateDir: 'true' });
  openAndType(' new ');
  // false = preventDefault was called, so Enter doesn't submit the form
  expect(fireEvent.keyDown(nameBox(), { key: 'Enter' })).toBe(false);
  await screen.findByText('Empty directory');
  expect(posts).toEqual([{ parent: '/home/me', name: 'new' }]);
  expect(nameBox()).toBeNull();

  fireEvent.click(screen.getByText('Select'));
  expect(onChange).toHaveBeenLastCalledWith(1, '/home/me/new');

  fireEvent.click(screen.getByText('me'));
  expect(await screen.findByLabelText('Open folder new')).toBeInTheDocument();
});

test('with a file selected the folder goes in the directory of the file', async () => {
  await setup({ allowCreateDir: true, showFiles: 'true' });
  fireEvent.click(screen.getByLabelText('Select file a.txt'));
  openAndType('new');
  fireEvent.click(screen.getByText('Create'));
  await waitFor(() => expect(posts).toEqual([{ parent: '/home/me', name: 'new' }]));
  await screen.findByText('Empty directory');
});

test('an error is shown and the name box stays open', async () => {
  await setup({ allowCreateDir: 'true' });
  openAndType('old');
  fireEvent.click(screen.getByText('Create'));
  expect(await screen.findByText('"old" already exists')).toBeInTheDocument();
  expect(nameBox()).toHaveValue('old');
});

test('Esc closes the name box, not the modal', async () => {
  const { container } = await setup({ allowCreateDir: 'true' });
  const modalKeyDown = jest.fn();
  container.querySelector('.modal').addEventListener('keydown', modalKeyDown);
  openAndType('x');
  fireEvent.keyDown(nameBox(), { key: 'Escape' });
  await waitFor(() => expect(nameBox()).toBeNull());
  expect(modalKeyDown).not.toHaveBeenCalled();
  expect(posts).toEqual([]);
});
