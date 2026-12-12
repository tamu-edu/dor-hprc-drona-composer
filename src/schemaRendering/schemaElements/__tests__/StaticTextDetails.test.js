import React from 'react';
import { render, act } from '@testing-library/react';
import StaticText from '../StaticText';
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

const html = (n, setupOpen = false) =>
  `<p>step ${n}</p>` +
  `<details${setupOpen ? ' open' : ''}><summary>Setup</summary>atoms ${n}</details>` +
  `<details><summary>Time breakdown</summary>pair ${n}</details>`;

// jsdom doesn't fire toggle when .open changes; do what the browser does on a click
const userToggle = (el) => {
  act(() => {
    el.open = !el.open;
    el.dispatchEvent(new Event('toggle'));
  });
};

const details = (container, summary) =>
  Array.from(container.querySelectorAll('details')).find((d) => d.querySelector('summary').textContent === summary);

describe('StaticText keeps <details> state across content updates', () => {
  it('keeps a details the user opened open after the HTML is replaced', () => {
    const { container, rerender } = render(wrap(<StaticText name="r" allowHtml value={html(1)} />));
    userToggle(details(container, 'Setup'));
    rerender(wrap(<StaticText name="r" allowHtml value={html(2)} />));
    expect(container.textContent).toContain('step 2');
    expect(details(container, 'Setup').open).toBe(true);
    expect(details(container, 'Time breakdown').open).toBe(false);
  });

  it('keeps a details the user closed closed, even if the new HTML opens it', () => {
    const { container, rerender } = render(wrap(<StaticText name="r" allowHtml value={html(1, true)} />));
    userToggle(details(container, 'Setup'));
    rerender(wrap(<StaticText name="r" allowHtml value={html(2, true)} />));
    expect(details(container, 'Setup').open).toBe(false);
  });

  it('leaves details the user never touched as the HTML has them', () => {
    const { container, rerender } = render(wrap(<StaticText name="r" allowHtml value={html(1)} />));
    rerender(wrap(<StaticText name="r" allowHtml value={html(2, true)} />));
    expect(details(container, 'Setup').open).toBe(true);
  });
});
