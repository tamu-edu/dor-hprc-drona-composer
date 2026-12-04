import React from 'react';
import { render, fireEvent, act } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { indentUnit } from '@codemirror/language';
import CodeEditor from '../CodeEditor';

// codeEditor: the preview's editor as a form field, value in a hidden input

const viewOf = (container) => EditorView.findFromDOM(container.querySelector('.cm-editor'));
const hidden = (container, name = 'cmds') => container.querySelector(`input[type="hidden"][name="${name}"]`);

test('renders the editor with the initial value in the form data', () => {
  const { container } = render(<CodeEditor name="cmds" label="Commands" value={'echo hi\n'} />);
  expect(container.querySelector('.drona-code-editor .cm-editor')).not.toBeNull();
  expect(viewOf(container).state.doc.toString()).toBe('echo hi\n');
  expect(hidden(container).value).toBe('echo hi\n');
});

test('edits update the hidden input and call onChange(index, value)', () => {
  const onChange = jest.fn();
  const { container } = render(<CodeEditor name="cmds" index={3} onChange={onChange} />);
  act(() => {
    const view = viewOf(container);
    view.dispatch({ changes: { from: 0, insert: 'module load GCC\nsrun ./a.out' } });
  });
  expect(hidden(container).value).toBe('module load GCC\nsrun ./a.out');
  expect(onChange).toHaveBeenLastCalledWith(3, 'module load GCC\nsrun ./a.out');
});

test('a new value from the form (Recreate, pending values) replaces the content', () => {
  const { container, rerender } = render(<CodeEditor name="cmds" value="a" />);
  rerender(<CodeEditor name="cmds" value="b" />);
  expect(viewOf(container).state.doc.toString()).toBe('b');
  expect(hidden(container).value).toBe('b');
});

test('Ctrl+Enter inserts nothing and reaches the form; Enter is handled by the editor', () => {
  const onFormKeyDown = jest.fn();
  const { container } = render(
    <div onKeyDown={onFormKeyDown}><CodeEditor name="cmds" value="x" /></div>
  );
  const content = container.querySelector('.cm-content');
  fireEvent.keyDown(content, { key: 'Enter', ctrlKey: true });
  expect(viewOf(container).state.doc.toString()).toBe('x');
  expect(onFormKeyDown).toHaveBeenCalledWith(expect.objectContaining({ key: 'Enter', ctrlKey: true }));
});

test('language sets the indent width: 4 spaces for Python, 2 for bash (also the fallback)', () => {
  const { container: py } = render(<CodeEditor name="p" language="python" value="def f():" />);
  expect(viewOf(py).state.facet(indentUnit)).toBe('    ');
  const { container: sh } = render(<CodeEditor name="s" language="nonsense" value="echo" />);
  expect(viewOf(sh).state.facet(indentUnit)).toBe('  ');
});

test('the placeholder shows while the editor is empty, and goes away once there is text', () => {
  const { container, rerender } = render(<CodeEditor name="cmds" placeholder="Type the commands your job runs" />);
  expect(container.querySelector('.cm-placeholder').textContent).toBe('Type the commands your job runs');
  rerender(<CodeEditor name="cmds" placeholder="Type the commands your job runs" value="echo hi" />);
  expect(container.querySelector('.cm-placeholder')).toBeNull();
});
