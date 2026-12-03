import React from 'react';
import { render, screen } from '@testing-library/react';
import MultiPaneTextArea from '../MultiPaneTextArea';
import { DRIVER_PANE_ORDER } from '../previewPaneOrder';

// The editor itself is not under test
jest.mock('@uiw/react-codemirror', () => () => <div data-testid="editor" />);

const driver = { preview_name: 'driver.sh', content: '', name: 'driver', order: DRIVER_PANE_ORDER };

const tabNames = () =>
  screen.getAllByRole('button')
    .map((b) => b.textContent.trim())
    .filter((t) => /\S/.test(t) && !/^[^A-Za-z]+$/.test(t));

const renderPanes = (panes) =>
  render(<MultiPaneTextArea panes={panes} setPanes={() => {}} isDisplayed />);

describe('preview tab order', () => {
  it('puts a numbered file (the job script) before driver.sh', () => {
    renderPanes([
      driver,
      { preview_name: 'notes.txt', content: '', name: 'notes', order: 0 },
      { preview_name: 'Job Script', content: '', name: 'job', order: 1 },
      { preview_name: 'Commands (3)', content: '', name: 'cmds', order: 2 },
      { preview_name: '.drona/helper', content: '', name: 'helper', order: -1 },
    ]);
    expect(tabNames()).toEqual(['Job Script', 'Commands (3)', 'driver.sh', 'notes.txt']);
  });

  it('keeps driver.sh first when no file is numbered', () => {
    renderPanes([
      driver,
      { preview_name: 'Job Script', content: '', name: 'job', order: 0 },
    ]);
    expect(tabNames()).toEqual(['driver.sh', 'Job Script']);
  });

  it('keeps the legacy template.txt before everything', () => {
    renderPanes([
      driver,
      { preview_name: 'template.txt', content: '', name: 'run_command', order: -3 },
      { preview_name: 'Job Script', content: '', name: 'job', order: 1 },
    ]);
    expect(tabNames()).toEqual(['template.txt', 'Job Script', 'driver.sh']);
  });
});
