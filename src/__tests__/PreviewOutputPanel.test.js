import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import SplitScreenModal from '../SplitScreenModal';
import { shortenMiddle, statusContext, outputTextLines } from '../StreamingPanel';

// The preview's output is a panel under the files: a status line until Run, opened by Run

const DIR = '/scratch/user/someone/drona_composer/runs/lammps-3';

const renderModal = (props = {}) => {
  const all = {
    isOpen: true, onClose: () => {}, messages: [], multiPaneRef: { current: null },
    panes: [{ preview_name: 'driver.sh', name: 'driver', content: 'echo hi', order: -2 }], setPanes: () => {},
    outputLines: [], htmlOutput: '', status: null, runLocation: DIR, ...props,
  };
  const utils = render(<SplitScreenModal {...all} />);
  return { ...utils, update: (next) => utils.rerender(<SplitScreenModal {...all} {...next} />) };
};

const statusLine = () => screen.getByRole('button', { name: /the output/ });

beforeEach(() => window.localStorage.removeItem('drona.previewOutputHeight'));

test('before Run: only the status line, with the Ready pill and where Run writes the files', () => {
  renderModal();
  expect(statusLine()).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByText('Ready')).toBeInTheDocument();
  expect(screen.getByText(/Run writes the files to/).getAttribute('title')).toContain(DIR);
  expect(document.querySelector('.drona-output-panel pre')).toBeNull();
});

test('Run opens the panel and it stays open after the run', () => {
  const { update } = renderModal();
  update({ status: 'submitting' });
  expect(statusLine()).toHaveAttribute('aria-expanded', 'true');
  update({ status: 'running', outputLines: ['line 1', 'line 2'] });
  update({ status: 'completed', outputLines: ['line 1', 'line 2', 'Submitted batch job 7'] });
  expect(statusLine()).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Completed')).toBeInTheDocument();
  expect(screen.getByText('3 lines')).toBeInTheDocument();
});

test('folded by the user it stays folded and shows the last line; a failure opens it again', () => {
  const { update } = renderModal();
  update({ status: 'submitting' });
  fireEvent.click(statusLine());
  update({ status: 'running', outputLines: ['copying', 'Submitted batch job 7'] });
  expect(statusLine()).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByText('2 lines · Submitted batch job 7')).toBeInTheDocument();
  update({ status: 'failed', outputLines: ['copying', 'sbatch: error: invalid partition'] });
  expect(statusLine()).toHaveAttribute('aria-expanded', 'true');
});

test('a new preview (status back to null) starts folded again', () => {
  const { update } = renderModal();
  update({ status: 'completed', outputLines: ['done'] });
  update({ status: 'submitting' });
  expect(statusLine()).toHaveAttribute('aria-expanded', 'true');
  update({ status: null, outputLines: [] });
  expect(statusLine()).toHaveAttribute('aria-expanded', 'false');
});

test('helpers: middle-shortened paths, lines without ANSI codes and blanks, context without a location', () => {
  const short = shortenMiddle(DIR, 30);
  expect(short).toHaveLength(30);
  expect(short).toContain('…');
  expect(short.startsWith('/scratch')).toBe(true);
  expect(short.endsWith('lammps-3')).toBe(true);
  expect(shortenMiddle('/short', 30)).toBe('/short');
  expect(outputTextLines(['\x1b[32mok\x1b[0m', '', '  ', 'two\nthree'])).toEqual(['ok', 'two', 'three']);
  expect(statusContext({ status: null, runLocation: '', lines: [], isOpen: false }).text).toBe('Press Run to submit the job');
});
