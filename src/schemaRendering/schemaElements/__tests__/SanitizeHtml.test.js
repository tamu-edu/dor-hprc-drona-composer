import React from 'react';
import { render } from '@testing-library/react';
import StaticText from '../StaticText';
import DynamicTableBase from '../DynamicTable';
import { FormValuesContext } from '../../FormValuesContext';

jest.mock('../../utils/FormElementWrapper', () => {
  return function MockWrapper({ children }) {
    return <div>{children}</div>;
  };
});

const wrap = (ui) => (
  <FormValuesContext.Provider value={{ values: [], updateValue: () => {}, environment: { env: 'Test', src: '/envs' } }}>
    {ui}
  </FormValuesContext.Provider>
);

const UNSAFE =
  '<p id="dc-x" style="color: red">kept <b>bold</b></p>' +
  '<img src="x" onerror="window.__hit = 1">' +
  '<a href="/pun/sys/files/fs/home" target="_blank" data-drona-set="go">link</a>' +
  '<a href="javascript:alert(1)">js</a>' +
  '<script>window.__hit = 2</script>' +
  '<iframe src="/rnode/c1/6006/"></iframe>' +
  '<button onclick="window.__hit = 3">btn</button>';

afterEach(() => {
  delete document.sanitize_html;
});

describe('allowHtml staticText is cleaned (sanitize_html)', () => {
  it('removes scripts, handlers, iframes and javascript: links by default', () => {
    const { container } = render(wrap(<StaticText name="t" allowHtml value={UNSAFE} />));
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('img').getAttribute('onerror')).toBeNull();
    expect(container.querySelector('button').getAttribute('onclick')).toBeNull();
    const links = container.querySelectorAll('a');
    expect(links[1].getAttribute('href')).toBeNull();
  });

  it('keeps markup, style, id, target and data-drona-* attributes', () => {
    const { container } = render(wrap(<StaticText name="t" allowHtml value={UNSAFE} />));
    const p = container.querySelector('p');
    expect(p.id).toBe('dc-x');
    expect(p.getAttribute('style')).toContain('color');
    expect(container.querySelector('b').textContent).toBe('bold');
    const link = container.querySelector('a');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('data-drona-set')).toBe('go');
  });

  it('shows the HTML unchanged when the site sets sanitize_html: false', () => {
    document.sanitize_html = false;
    const { container } = render(wrap(<StaticText name="t" allowHtml value={UNSAFE} />));
    expect(container.querySelector('iframe')).not.toBeNull();
    expect(container.querySelector('button').getAttribute('onclick')).toBe('window.__hit = 3');
  });

  it('still shows plain text as text without allowHtml', () => {
    const { container } = render(wrap(<StaticText name="t" value="<b>not html</b>" />));
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toContain('<b>not html</b>');
  });
});

describe('dynamicTable html columns are cleaned (sanitize_html)', () => {
  const props = {
    name: 'job',
    label: 'Job',
    index: 0,
    isShown: true,
    setError: jest.fn(),
    onChange: jest.fn(),
    columns: [{ title: 'Name' }, { title: 'State', html: true }],
    options: [{ value: 'j1', label: ['sim', '<b class="ok">RUNNING</b><img src="x" onerror="window.__hit = 4">'] }],
  };
  const table = (p) => wrap(<DynamicTableBase {...p} />);

  it('removes handlers from html cells and keeps the markup', () => {
    const { container } = render(table(props));
    expect(container.querySelector('b.ok').textContent).toBe('RUNNING');
    expect(container.querySelector('img').getAttribute('onerror')).toBeNull();
  });

  it('leaves html cells unchanged when sanitize_html is false', () => {
    document.sanitize_html = false;
    const { container } = render(table(props));
    expect(container.querySelector('img').getAttribute('onerror')).toBe('window.__hit = 4');
  });
});
