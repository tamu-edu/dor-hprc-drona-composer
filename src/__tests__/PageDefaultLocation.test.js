import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
jest.mock('ansi_up', () => ({ AnsiUp: class { ansi_to_html(s) { return s; } } }));

// One form with two pages: "train" has the name/location field, "fetch" has not. The page without it gets
// the defaults, whatever was entered on the other page, and the other page keeps what was entered.

let App;
beforeAll(() => {
  document.getElementById('root')?.remove();
  ({ App } = require('../index'));
});

const RUNS = '/scratch/x/drona_wfe/runs';
const makeSchema = (destination) => ({
  page: { type: 'radioGroup', name: 'page', label: 'Page', value: 'train',
          options: [{ label: 'Train', value: 'train' }, { label: 'Fetch', value: 'fetch' }] },
  card: { type: 'container', condition: 'page.train',
          elements: { destination: { type: 'jobNameLocation', label: 'Job', showName: true, showLocation: true, ...destination } } },
});

let schema;
let previews;
let submits;
let nextId;
const realXHR = global.XMLHttpRequest;

beforeEach(() => {
  schema = makeSchema({});
  previews = [];
  submits = [];
  nextId = 100;
  document.dashboard_url = 'http://t';
  document.drona_dir = '/scratch/x/drona_wfe';
  window.CONFIG_STATUS_URL = 'http://t/config_status';
  window.jQuery = () => ({ modal: () => {} });
  window.history.pushState({}, '', '/?environment=Play');
  global.fetch = jest.fn((url) => {
    url = String(url);
    const json = (body) => Promise.resolve({ ok: true, headers: { get: () => null }, json: () => Promise.resolve(body) });
    if (url.includes('config_status')) return json({ action: 'ok' });
    if (url.endsWith('/jobs/composer/environments')) return json([{ env: 'Play', src: '/sys', is_user_env: false }]);
    if (url.includes('/schema/')) return json(schema);
    return json([]);
  });
  // The preview route in short (views/job_routes.py): id, name and directory
  global.XMLHttpRequest = class {
    open(method, url) { this.url = url; }
    setRequestHeader() {}
    send(body) {
      if (!this.url.endsWith('/preview')) { submits.push(Object.fromEntries(body.entries())); return; }
      const sent = Object.fromEntries(body.entries());
      const old = sent.drona_job_id || '';
      const id = old && !old.endsWith('*') ? old : String(nextId++);
      const name = sent.name || id;
      let location = sent.location;
      if (sent.user_picked_location !== '1') {
        const drop = (part) => { if (part && location.endsWith('/' + part)) location = location.slice(0, -part.length - 1); };
        if (old.endsWith('*')) drop(old.slice(0, -1));
        drop(name);
        location += '/' + name;
      }
      previews.push({ ...sent, result: location });
      this.status = 200;
      this.response = { driver: 'echo', script: null, additional_files: {}, messages: [], drona_job_id: id, name, location };
      setTimeout(() => this.onload && this.onload({}), 0);
    }
  };
});
afterEach(() => { global.XMLHttpRequest = realXHR; delete window.jQuery; });

const open = async () => {
  render(<App />);
  await waitFor(() => expect(screen.getByLabelText('Fetch')).toBeInTheDocument());
  await act(async () => {});
};
const goTo = async (page) => { await act(async () => { fireEvent.click(screen.getByLabelText(page)); }); };
const type = async (name, value) => {
  await act(async () => { fireEvent.change(document.querySelector(`input[name="${name}"]`), { target: { value } }); });
};
const generate = async ({ run = false } = {}) => {
  const n = previews.length;
  await act(async () => { fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true, shiftKey: run }); });
  await waitFor(() => expect(previews).toHaveLength(n + 1));
  if (run) await waitFor(() => expect(submits.length).toBeGreaterThan(0));
  else {
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Close' })); });
  }
  return previews[n];
};

test('a name typed on one page is not used on a page without the field, and is still there afterwards', async () => {
  await open();
  await type('name', 'my-test');
  const before = document.querySelector('input[name="location"]').value;
  await goTo('Fetch');
  const fetched = await generate();
  expect(fetched).toMatchObject({ user_picked_location: '0', location: RUNS, result: `${RUNS}/100` });
  expect(fetched.name).toBeUndefined();

  await goTo('Train');
  expect(document.querySelector('input[name="name"]').value).toBe('my-test');
  expect(document.querySelector('input[name="location"]').value).toBe(before);
  expect((await generate()).result).toBe(`${RUNS}/my-test`);
});

test('automatic directories never end up inside each other', async () => {
  await open();
  expect((await generate()).result).toBe(`${RUNS}/100`);
  await goTo('Fetch');
  expect((await generate()).result).toBe(`${RUNS}/101`);
  expect((await generate()).result).toBe(`${RUNS}/102`);
  await goTo('Train');
  expect((await generate()).result).toBe(`${RUNS}/103`);
});

test('Run submits the default directory of the preview', async () => {
  await open();
  await type('name', 'my-test');
  await goTo('Fetch');
  await generate({ run: true });
  expect(submits[0].location).toBe(`${RUNS}/100`);
});

test('a picked location is not used on a page without the field, and is still there afterwards', async () => {
  await open();
  await type('location', '/scratch/x/picked');
  await goTo('Fetch');
  expect(await generate()).toMatchObject({ user_picked_location: '0', result: `${RUNS}/100` });
  await goTo('Train');
  expect(document.querySelector('input[name="location"]').value).toBe('/scratch/x/picked');
  expect(await generate()).toMatchObject({ user_picked_location: '1', result: '/scratch/x/picked' });
  // also after that page's own preview
  await goTo('Fetch');
  expect(await generate({ run: true })).toMatchObject({ user_picked_location: '0', result: `${RUNS}/102` });
  expect(submits[0].location).toBe(`${RUNS}/102`);
});

test('a name/location element that hides its location input still sets the directory', async () => {
  schema = makeSchema({ showLocation: false, customJobName: 'fixed', customJobLocation: '/scratch/x/special' });
  await open();
  expect(document.querySelector('input[name="location"]')).toBeNull();
  expect((await generate()).result).toBe('/scratch/x/special/fixed');
});
