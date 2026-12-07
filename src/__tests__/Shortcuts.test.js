import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import {
  SHORTCUTS, ariaKeys, matchesShortcut, isTypingTarget, keysLabel, showShortcuts,
} from '../shortcuts';
import ShortcutsHelp from '../ShortcutsHelp';
import GenerateBar from '../GenerateBar';
import SplitScreenModal from '../SplitScreenModal';

// Keyboard shortcuts: one list (shortcuts.js) drives the keys, the hints and the "?" overview

const key = (init) => ({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...init });

describe('matchesShortcut', () => {
  test('Ctrl+Enter and ⌘+Enter, without Shift or Alt', () => {
    expect(matchesShortcut(key({ key: 'Enter', ctrlKey: true }), 'run')).toBe(true);
    expect(matchesShortcut(key({ key: 'Enter', metaKey: true }), 'generate')).toBe(true);
    expect(matchesShortcut(key({ key: 'Enter' }), 'run')).toBe(false);
    expect(matchesShortcut(key({ key: 'Enter', ctrlKey: true, shiftKey: true }), 'run')).toBe(false);
    expect(matchesShortcut(key({ key: 'Enter', ctrlKey: true, altKey: true }), 'run')).toBe(false);
  });

  test('F8 and Shift+F8 are told apart', () => {
    expect(matchesShortcut(key({ key: 'F8' }), 'nextMissing')).toBe(true);
    expect(matchesShortcut(key({ key: 'F8', shiftKey: true }), 'nextMissing')).toBe(false);
    expect(matchesShortcut(key({ key: 'F8', shiftKey: true }), 'prevMissing')).toBe(true);
  });

  test('Ctrl+` by key or by code; Esc; ? with or without Shift', () => {
    expect(matchesShortcut(key({ key: '`', ctrlKey: true }), 'output')).toBe(true);
    expect(matchesShortcut(key({ key: 'Dead', code: 'Backquote', ctrlKey: true }), 'output')).toBe(true);
    expect(matchesShortcut(key({ key: 'Escape' }), 'back')).toBe(true);
    expect(matchesShortcut(key({ key: '?', shiftKey: true }), 'help')).toBe(true);
    expect(matchesShortcut(key({ key: '?', ctrlKey: true }), 'help')).toBe(false);
  });

  test('labels and aria values', () => {
    expect(keysLabel('Mod+Enter')).toBe('Ctrl+Enter');
    expect(ariaKeys('run')).toBe('Control+Enter Meta+Enter');
    expect(ariaKeys('back')).toBe('Escape');
    expect(SHORTCUTS.every((s) => s.label && s.scope)).toBe(true);
  });

  test('typing targets', () => {
    const input = document.createElement('input');
    const div = document.createElement('div');
    expect(isTypingTarget(input)).toBe(true);
    expect(isTypingTarget(div)).toBe(false);
  });
});

describe('ShortcutsHelp', () => {
  test('? opens the list, Esc closes it; ? in a text field does nothing', () => {
    render(<><input aria-label="field" /><ShortcutsHelp /></>);
    fireEvent.keyDown(screen.getByLabelText('field'), { key: '?' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.keyDown(document.body, { key: '?' });
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
    expect(screen.getByText('Run the job')).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('the app bar link opens it (showShortcuts)', () => {
    render(<ShortcutsHelp />);
    act(() => showShortcuts());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('GenerateBar F8', () => {
  const missing = [{ name: 'a', label: 'A' }, { name: 'b', label: 'B' }, { name: 'c', label: 'C' }];

  test('F8 steps forward through the missing fields, Shift+F8 back, and wraps', () => {
    const onJump = jest.fn();
    render(<GenerateBar label="Generate" onGenerate={() => {}} missing={missing} onJumpToMissing={onJump} />);
    fireEvent.keyDown(document.body, { key: 'F8' });
    fireEvent.keyDown(document.body, { key: 'F8' });
    fireEvent.keyDown(document.body, { key: 'F8', shiftKey: true });
    fireEvent.keyDown(document.body, { key: 'F8', shiftKey: true });
    fireEvent.keyDown(document.body, { key: 'F8', shiftKey: true });
    expect(onJump.mock.calls.map(([f]) => f.name)).toEqual(['a', 'b', 'a', 'c', 'b']);
    expect(screen.getByText(/· F8/)).toBeInTheDocument();
  });

  test('split button: Generate is the default, ▾ offers Generate & run', () => {
    const onGenerate = jest.fn();
    const onGenerateRun = jest.fn();
    render(<GenerateBar label="Generate" onGenerate={onGenerate} onGenerateRun={onGenerateRun} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate/ }));
    expect(onGenerate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'More ways to generate' }));
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['GenerateCtrl+Enter', 'Generate & runCtrl+Shift+Enter']);
    fireEvent.click(items[1]);
    expect(onGenerateRun).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'More ways to generate' }));
    fireEvent.keyDown(screen.getAllByRole('menuitem')[0], { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('quiet while the preview covers the form', () => {
    const onJump = jest.fn();
    render(<GenerateBar label="Generate" onGenerate={() => {}} missing={missing} onJumpToMissing={onJump} keysActive={false} />);
    fireEvent.keyDown(document.body, { key: 'F8' });
    expect(onJump).not.toHaveBeenCalled();
  });
});

describe('preview keys', () => {
  const renderModal = (props = {}) => render(
    <SplitScreenModal
      isOpen onClose={() => {}} messages={[]} multiPaneRef={{ current: null }}
      panes={[{ preview_name: 'driver.sh', name: 'driver', content: 'echo hi', order: -2 }]} setPanes={() => {}}
      outputLines={[]} htmlOutput="" status={null} submitLabel="Run" {...props}
    />
  );

  test('Ctrl+Enter runs; the Run button shows the keys', () => {
    const onSubmit = jest.fn();
    renderModal({ onSubmit });
    expect(screen.getAllByText('Ctrl+Enter').length).toBeGreaterThan(0);
    fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  test('Ctrl+Enter does nothing once the run has started', () => {
    const onSubmit = jest.fn();
    renderModal({ onSubmit, isSubmitDisabled: true, status: 'running' });
    fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('Ctrl+Enter after a successful run opens the workflow in Manage, once per press', () => {
    const onSubmit = jest.fn();
    const onOpen = jest.fn();
    renderModal({ onSubmit, isSubmitDisabled: true, status: 'completed', manageLink: { href: '/app?mode=manage', onOpen } });
    expect(screen.getByText('Ctrl+Enter')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true, repeat: true });
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('Ctrl+` opens and folds the output', () => {
    renderModal();
    const line = screen.getByRole('button', { name: /the output/ });
    expect(line.getAttribute('aria-expanded')).toBe('false');
    fireEvent.keyDown(document.body, { key: '`', ctrlKey: true });
    expect(screen.getByRole('button', { name: /the output/ }).getAttribute('aria-expanded')).toBe('true');
  });

  test('Esc minimizes the normal view', () => {
    const onMinimize = jest.fn();
    renderModal({ onMinimize });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onMinimize).toHaveBeenCalledTimes(1);
  });

  test('Ctrl+S: no browser dialog, a short message on the status line that goes away', () => {
    jest.useFakeTimers();
    try {
      renderModal();
      const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
      act(() => { document.body.dispatchEvent(event); });
      expect(event.defaultPrevented).toBe(true);
      expect(screen.getByRole('status').textContent).toMatch(/Edits are kept/);
      act(() => { jest.advanceTimersByTime(4000); });
      expect(screen.queryByRole('status')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  test('keys stay quiet while a dialog is open above the preview', () => {
    const onSubmit = jest.fn();
    const onMinimize = jest.fn();
    render(<div data-drona-dialog="" />);
    renderModal({ onSubmit, onMinimize });
    fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onMinimize).not.toHaveBeenCalled();
  });
});

describe('minimized preview', () => {
  test('a "Preview" pill with the run state; a click opens the preview again', () => {
    const onExpand = jest.fn();
    render(
      <SplitScreenModal
        isOpen onClose={() => {}} messages={[]} multiPaneRef={{ current: null }}
        panes={[]} setPanes={() => {}} outputLines={[]} htmlOutput="" status="running"
        forceMinimized onExpand={onExpand}
      />
    );
    const pill = screen.getByRole('button', { name: 'Open the preview (Running…)' });
    expect(pill.textContent).toContain('Preview');
    expect(pill.textContent).not.toContain('JC');
    fireEvent.click(pill);
    expect(onExpand).toHaveBeenCalledTimes(1);
  });
});
