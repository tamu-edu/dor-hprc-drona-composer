import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, act } from '@testing-library/react';
import StaticText from '../StaticText';
import { FormValuesContext } from '../../FormValuesContext';
import { renderJsonTemplate, checkTemplate, _clearTemplateCache } from '../../utils/jsonTemplate';

jest.mock('../../utils/FormElementWrapper', () => {
  return function MockWrapper({ children }) {
    return <div>{children}</div>;
  };
});

const JOBS_TEMPLATE = fs.readFileSync(
  path.join(__dirname, '../../../../runtime_support/schedulers/slurm/templates/slurm-jobs-json-template.html'), 'utf8');

const DOWNLOADS_TEMPLATE = fs.readFileSync(
  path.join(__dirname, '../../../../runtime_support/templates/builtin/downloads.html'), 'utf8');

const SERVICE_TEMPLATE = fs.readFileSync(
  path.join(__dirname, '../../../../runtime_support/templates/builtin/service-frame.html'), 'utf8');

const textResponse = (text) => ({ ok: true, text: () => Promise.resolve(text), json: () => Promise.resolve({}) });

const renderInForm = (ui) =>
  render(
    <FormValuesContext.Provider value={{ values: [], updateValue: () => {}, environment: { env: 'Test', src: '/envs' } }}>
      {ui}
    </FormValuesContext.Provider>
  );

const settle = async () => {
  await act(async () => { jest.advanceTimersByTime(500); });
  await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
};

const job = (over = {}) => ({
  id: '101', name: 'train', state: 'RUNNING', group: 'running', bar: 40, pct: '40%',
  used: '00:40:00', limit: '01:40:00', near_limit: false, why: '', ...over,
});

beforeEach(() => {
  jest.useFakeTimers();
  _clearTemplateCache();
  global.document.dashboard_url = 'http://test.com';
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('renderJsonTemplate', () => {
  it('escapes values, so a job name cannot inject HTML', () => {
    const html = renderJsonTemplate('<b>{{name}}</b>', { name: '<img src=x onerror="alert(1)">' });
    expect(html).toBe('<b>&lt;img src=x onerror="alert(1)"&gt;</b>');
  });

  it('removes scripts, event handlers and iframes written in the template', () => {
    const html = renderJsonTemplate(
      '<div onclick="x()">a</div><script>x()</script><iframe src="https://e.org"></iframe><a href="javascript:x()">l</a>', {});
    expect(html).not.toMatch(/onclick|<script|<iframe|javascript:/);
  });

  it('keeps target on links and adds rel=noopener', () => {
    const html = renderJsonTemplate('<a href="https://e.org" target="_blank">l</a>', {});
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('refuses unescaped values, partials and delimiter changes', () => {
    expect(() => checkTemplate('{{{x}}}')).toThrow(/not allowed/);
    expect(() => checkTemplate('{{& x}}')).toThrow(/not allowed/);
    expect(() => checkTemplate('{{> other}}')).toThrow(/not allowed/);
    expect(() => checkTemplate('{{=<% %>=}}')).toThrow(/not allowed/);
  });

  it('throws on invalid JSON', () => {
    expect(() => renderJsonTemplate('{{x}}', 'not json')).toThrow();
  });

  it('renders the runtime jobs template: table, lines view and the overall line', () => {
    const table = renderJsonTemplate(JOBS_TEMPLATE, {
      lines: false, timestamp: '10:00:00',
      jobs: [job({ name: '<b>x</b>', why: 'Waiting for <resources>' })],
    });
    expect(table).toContain('<style>');
    expect(table).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(table).toContain('Waiting for &lt;resources&gt;');
    expect(table).toContain('status-running');
    expect(table).toContain('Updated 10:00:00');

    const lines = renderJsonTemplate(JOBS_TEMPLATE, {
      lines: true, timestamp: '10:00:00',
      overall: { group: 'failed', word: 'Failed', parts: '1 of 2 jobs done · 1 failed' },
      jobs: [job({ near_limit: true }), job({ id: '102', state: 'FAILED', group: 'failed' })],
    });
    expect(lines).toContain('dc-grid');
    expect(lines).toContain('g-failed');
    expect(lines).toContain('near-limit');
    expect(lines).not.toContain('<table');
  });
});

describe('builtin:downloads template', () => {
  it('shows links with size and date, greys files that are not there yet, and the folder link', () => {
    const html = renderJsonTemplate(DOWNLOADS_TEMPLATE, {
      files: [
        { label: 'results.csv', note: 'the table', available: true, size_h: '4 B', mtime_h: '2026-12-15 10:00',
          url: '/app/download?workflow=1&path=results.csv' },
        { label: 'results.zip', note: 'best model', available: false },
      ],
      folder: { label: 'output', note: 'all files', url: '/files/fs/run/output' },
      footnote: 'results.zip is made when the job ends.',
    });
    const div = document.createElement('div');
    div.innerHTML = html;
    const links = div.querySelectorAll('a');
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe('/app/download?workflow=1&path=results.csv');
    expect(links[0].hasAttribute('download')).toBe(true);
    expect(div.textContent).toContain('4 B');
    expect(div.querySelector('.dd-missing').textContent).toContain('not yet');
    expect(links[1].getAttribute('target')).toBe('_blank');
    expect(links[1].getAttribute('rel')).toBe('noopener noreferrer');
    expect(div.textContent).toContain('results.zip is made when the job ends.');
  });

  it('shows the empty text, or a default, when there are no files', () => {
    expect(renderJsonTemplate(DOWNLOADS_TEMPLATE, { files: [], empty: 'Nothing yet' })).toContain('Nothing yet');
    expect(renderJsonTemplate(DOWNLOADS_TEMPLATE, { files: [] })).toContain('Nothing to download yet.');
  });
});

describe('builtin:service-frame template and iframes', () => {
  const ready = { state: 'ready', is_ready: true, title: 'TensorBoard', node: 'c101', job_id: '123',
    url: '/rnode/c101/6006/', frame: true, height: 600 };

  it('keeps the iframe only when iframes are allowed (the service-frame built-in)', () => {
    const allowed = renderJsonTemplate(SERVICE_TEMPLATE, ready, { allowIframe: true });
    expect(allowed).toContain('<iframe');
    expect(allowed).toContain('src="/rnode/c101/6006/"');
    expect(allowed).toContain('sandbox=');
    expect(renderJsonTemplate(SERVICE_TEMPLATE, ready)).not.toContain('<iframe');
  });

  it('drops an iframe src that is not a same-site path, and never keeps srcdoc', () => {
    for (const src of ['https://evil.example/', '//evil.example/', 'javascript:alert(1)', '/\\evil.example']) {
      const html = renderJsonTemplate('<iframe src="{{u}}"></iframe>', { u: src }, { allowIframe: true });
      expect(html).not.toContain('evil');
      expect(html).not.toContain('javascript');
    }
    const doc = renderJsonTemplate('<iframe src="/rnode/a/1/" srcdoc="<script>x()</script>"></iframe>', {}, { allowIframe: true });
    expect(doc).not.toContain('srcdoc');
  });

  it('shows the other states without a frame', () => {
    expect(renderJsonTemplate(SERVICE_TEMPLATE, { title: 'TB', is_starting: true, node: 'c1' }, { allowIframe: true }))
      .toContain('TB is starting');
    expect(renderJsonTemplate(SERVICE_TEMPLATE, { title: 'TB', is_unavailable: true }, { allowIframe: true }))
      .toContain('TB is not available.');
  });
});

describe('data-drona-set buttons', () => {
  it('sets a form value on click, asks first with data-drona-confirm, and ignores bad names', async () => {
    const updateValue = jest.fn();
    global.fetch = jest.fn();
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { container } = render(
      <FormValuesContext.Provider value={{ values: [], updateValue, environment: { env: 'Test', src: '/envs' } }}>
        <StaticText name="t" allowHtml value={'<button id="a" data-drona-set="tbStop" data-drona-value="1">Stop</button>'
          + '<button id="b" data-drona-set="tbStart"><span id="inner">Start</span></button>'
          + '<button id="c" data-drona-set="tbReset" data-drona-confirm="Reset?">Reset</button>'
          + '<button id="d" data-drona-set="bad name">Bad</button>'} />
      </FormValuesContext.Provider>
    );
    await settle();
    updateValue.mockClear();
    container.querySelector('#a').click();
    expect(updateValue).toHaveBeenLastCalledWith('tbStop', '1');
    container.querySelector('#inner').click();
    expect(updateValue.mock.calls[1][0]).toBe('tbStart');
    expect(updateValue.mock.calls[1][1]).toMatch(/^\d+$/);
    container.querySelector('#c').click();
    expect(updateValue).toHaveBeenCalledTimes(2);
    container.querySelector('#c').click();
    expect(updateValue).toHaveBeenLastCalledWith('tbReset', expect.any(String));
    container.querySelector('#d').click();
    expect(updateValue).toHaveBeenCalledTimes(3);
    expect(confirmSpy).toHaveBeenCalledWith('Reset?');
  });
});

describe('StaticText format json', () => {
  it('allows the iframe for builtin:service-frame but not for other templates', async () => {
    const data = JSON.stringify({ state: 'ready', is_ready: true, title: 'TB', node: 'c1', job_id: '1',
      url: '/rnode/c1/6006/', frame: true, height: 300 });
    global.fetch = jest.fn((url) => Promise.resolve(textResponse(url.includes('read_template') ? SERVICE_TEMPLATE : data)));
    const one = renderInForm(<StaticText name="s" isDynamic retrieverPath="r.sh" format="json" template="builtin:service-frame" />);
    await settle();
    await settle();
    expect(one.container.querySelector('iframe')).not.toBeNull();
    _clearTemplateCache();
    const two = renderInForm(<StaticText name="s2" isDynamic retrieverPath="r.sh" format="json" template="my-frame.html" />);
    await settle();
    await settle();
    expect(two.container.querySelector('iframe')).toBeNull();
  });

  it('sends a built-in template name as DRONA_TEMPLATE', async () => {
    global.fetch = jest.fn((url) =>
      Promise.resolve(textResponse(url.includes('read_template') ? DOWNLOADS_TEMPLATE : '{"files":[]}')));
    renderInForm(<StaticText name="t" isDynamic retrieverPath="r.sh" format="json" template="builtin:downloads"
      retrieverParams={{ DRONA_WORKFLOW_ID: 'abc' }} />);
    await settle();
    await settle();
    const call = global.fetch.mock.calls.find(([u]) => u.includes('evaluate_script'));
    expect(decodeURIComponent(call[0])).toContain('DRONA_TEMPLATE="builtin:downloads"');
    expect(decodeURIComponent(call[0])).toContain('DRONA_WORKFLOW_ID="abc"');
  });

  it('fetches the template once and renders retriever JSON with it', async () => {
    global.fetch = jest.fn((url) =>
      Promise.resolve(textResponse(url.includes('read_template') ? '<p>{{state}} {{name}}</p>' : '{"state":"RUNNING","name":"<i>a</i>"}')));
    const { container } = renderInForm(
      <StaticText name="t" isDynamic retrieverPath="r.sh" format="json" template="card.html" />);
    await settle();
    await settle();
    expect(container.querySelector('p').innerHTML).toBe('RUNNING &lt;i&gt;a&lt;/i&gt;');
    const templateCalls = global.fetch.mock.calls.filter(([u]) => u.includes('read_template'));
    expect(templateCalls).toHaveLength(1);
    expect(templateCalls[0][0]).toContain('template=card.html');
    expect(templateCalls[0][0]).toContain('DRONA_ENV_DIR=%2Fenvs%2FTest');
  });

  it('uses an inline template without fetching it', async () => {
    global.fetch = jest.fn(() => Promise.resolve(textResponse('{"n":3}')));
    const { container } = renderInForm(
      <StaticText name="t" isDynamic retrieverPath="r.sh" format="json" template="<span class='n'>{{n}} jobs</span>" />);
    await settle();
    await settle();
    expect(container.querySelector('span.n').textContent).toBe('3 jobs');
    expect(global.fetch.mock.calls.every(([u]) => !u.includes('read_template'))).toBe(true);
  });

  it('renders a static JSON value', async () => {
    global.fetch = jest.fn();
    const { container } = renderInForm(
      <StaticText name="t" format="json" template="<b>{{a}}</b>" value='{"a":"x"}' />);
    await settle();
    expect(container.querySelector('b').textContent).toBe('x');
  });

  it('shows a short note for invalid JSON', async () => {
    global.fetch = jest.fn(() => Promise.resolve(textResponse('<div>old html</div>')));
    renderInForm(<StaticText name="t" isDynamic retrieverPath="r.sh" format="json" template="<b>{{a}}</b>" />);
    await settle();
    await settle();
    expect(screen.getByText('Unable to show this content')).toBeInTheDocument();
  });

  it('does not touch the DOM when a poll returns the same JSON', async () => {
    global.fetch = jest.fn(() => Promise.resolve(textResponse('{"a":"x"}')));
    const { container } = renderInForm(
      <StaticText name="t" isDynamic retrieverPath="r.sh" format="json" template="<b>{{a}}</b>" refreshInterval={5} />);
    await settle();
    await settle();
    const before = container.querySelector('b');
    await act(async () => { jest.advanceTimersByTime(5000); });
    await settle();
    expect(global.fetch.mock.calls.length).toBeGreaterThan(1);
    expect(container.querySelector('b')).toBe(before);
  });
});
