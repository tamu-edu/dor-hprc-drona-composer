import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import AppShell from '../AppShell';
import { EnvironmentProvider } from '../environment/EnvironmentContext';
import { renderMarkdown } from '../MarkdownText';

// The About button next to the environment switcher: name, version, description and credits
// (CREDITS.md rendered as markdown, or the old manifest author: line).

const ENVS = [
  {
    value: 'LAMMPS', label: 'LAMMPS', src: '/sys', is_user_env: false,
    version: '2.0.0', description: 'Runs LAMMPS jobs.',
    credits: 'Created by **R. Lawrence**. See [the docs](https://example.org/lammps).',
  },
  { value: 'Old', label: 'Old', src: '/sys', is_user_env: false, author: 'A. Author' },
  { value: 'Bare', label: 'Bare', src: '/user', is_user_env: true },
];

beforeEach(() => {
  document.dashboard_url = 'http://t';
  window.CONFIG_STATUS_URL = 'http://t/config_status';
  window.localStorage.removeItem('drona.recentEnvironments');
  global.fetch = jest.fn((url) => {
    if (String(url).includes('config_status')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ action: 'ok' }) });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
});

const renderWith = async (envName) => {
  window.history.pushState({}, '', envName ? `/?environment=${envName}` : '/');
  render(
    <EnvironmentProvider initialEnvironments={ENVS}>
      <AppShell><div /></AppShell>
    </EnvironmentProvider>
  );
  await waitFor(() => expect(document.querySelector('.drona-appbar')).not.toBeNull());
};

const aboutButton = (name) => screen.getByRole('button', { name: `About ${name} and credits` });
const openAbout = async (name) => {
  await waitFor(() => expect(aboutButton(name)).toBeInTheDocument());
  await act(async () => { fireEvent.click(aboutButton(name)); });
  return screen.getByRole('dialog', { name: `About ${name}` });
};

test('no environment open: no About button', async () => {
  await renderWith('');
  expect(document.querySelector('.env-about')).toBeNull();
});

test('shows version and rendered CREDITS.md (not the description); https links open in a new tab', async () => {
  await renderWith('LAMMPS');
  const card = await openAbout('LAMMPS');
  expect(card).toHaveTextContent('v2.0.0');
  expect(card).not.toHaveTextContent('Runs LAMMPS jobs.');
  expect(card.querySelector('strong').textContent).toBe('R. Lawrence');
  const link = card.querySelector('a');
  expect(link.getAttribute('href')).toBe('https://example.org/lammps');
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toBe('noopener noreferrer');
});

test('falls back to the manifest author line, and Esc closes the card', async () => {
  await renderWith('Old');
  const card = await openAbout('Old');
  expect(card).toHaveTextContent('By A. Author');
  await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('no credits: no Credits section; a user environment gets the User badge', async () => {
  await renderWith('Bare');
  const card = await openAbout('Bare');
  expect(card.querySelector('.env-about-credits')).toBeNull();
  expect(card.querySelector('.env-about-tag').textContent).toBe('User');
});

test('system environment: no User badge', async () => {
  await renderWith('LAMMPS');
  const card = await openAbout('LAMMPS');
  expect(card.querySelector('.env-about-tag')).toBeNull();
});

test('outside click closes the card', async () => {
  await renderWith('LAMMPS');
  await openAbout('LAMMPS');
  await act(async () => { fireEvent.mouseDown(document.body); });
  expect(screen.queryByRole('dialog')).toBeNull();
});

describe('renderMarkdown keeps text from others harmless', () => {
  test('raw HTML is shown as text', () => {
    const html = renderMarkdown('<script>alert(1)</script> <img src=x onerror=alert(1)>');
    expect(html).not.toMatch(/<script|<img/);
    expect(html).toContain('&lt;script&gt;');
  });

  test('only https links become links', () => {
    expect(renderMarkdown('[a](javascript:alert(1))')).not.toContain('<a');
    expect(renderMarkdown('[a](http://example.org)')).not.toContain('<a');
    expect(renderMarkdown('[a](mailto:x@example.org)')).not.toContain('<a');
    expect(renderMarkdown('[a](https://example.org)')).toContain('<a href="https://example.org"');
  });

  test('images are not loaded', () => {
    expect(renderMarkdown('![x](https://example.org/t.png)')).not.toContain('<img');
  });
});
