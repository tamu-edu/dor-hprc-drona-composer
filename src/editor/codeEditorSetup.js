// CodeMirror setup shared by the preview editor (MultiPaneTextArea) and the codeEditor form element,
// so both look and behave the same: language by file name, indent width, Tab indents, theme.
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { Prec } from '@codemirror/state';

import { python } from '@codemirror/lang-python';
import { markdown } from '@codemirror/lang-markdown';
import { json } from '@codemirror/lang-json';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { StreamLanguage, indentUnit } from '@codemirror/language';

import { eclipse } from '@uiw/codemirror-theme-eclipse';

export const EDITOR_THEME = eclipse;


// Static language extensions - created once at module load, never recreated per render/keystroke.
const PYTHON_EXTENSION = [python()];
const MARKDOWN_EXTENSION = [markdown()];
const JSON_EXTENSION = [json()];
const SHELL_EXTENSION = [StreamLanguage.define(shell)];

export const isPythonFile = (name) => {
  if (!name) return false;
  const lowerName = name.toLowerCase();
  return lowerName.endsWith('.py') || lowerName.includes('python');
};

export const getLanguageExtension = (name) => {
  if (!name) return SHELL_EXTENSION;

  const lowerName = name.toLowerCase();

  if (isPythonFile(name)) {
    return PYTHON_EXTENSION;
  } else if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown')) {
    return MARKDOWN_EXTENSION;
  } else if (lowerName.endsWith('.json')) {
    return JSON_EXTENSION;
  } else {
    return SHELL_EXTENSION;
  }
};

// PEP 8 wants 4-space indent for Python; keep bash/json/markdown at 2 spaces.
const PYTHON_INDENT_UNIT = indentUnit.of('    ');
const DEFAULT_INDENT_UNIT = indentUnit.of('  ');
export const getIndentUnitExtension = (name) => isPythonFile(name) ? PYTHON_INDENT_UNIT : DEFAULT_INDENT_UNIT;

// CodeMirror 6 deliberately leaves Tab unbound by default (so it can move focus instead of
// getting trapped); wire it to indent/dedent explicitly.
export const INDENT_WITH_TAB_KEYMAP = keymap.of([indentWithTab]);

// CodeMirror binds Ctrl/⌘+Enter to "insert blank line". Take it over (doing nothing in the editor),
// so the key event goes on to Drona's own shortcut: Generate in the form, Run in the preview.
export const MOD_ENTER_PASSTHROUGH_KEYMAP = Prec.highest(keymap.of([
  { key: 'Mod-Enter', run: () => true },
  { key: 'Mod-Shift-Enter', run: () => true },
]));

// Static CodeMirror theme/config - must keep a stable identity across renders, otherwise
// @uiw/react-codemirror reconfigures (and rebuilds autocompletion/history) on every render.
export const EDITOR_THEME_EXTENSION = EditorView.theme({
  "&": {
    caretColor: "#500000"
  },
  ".cm-cursor": {
    borderLeftColor: "#500000 !important",
    borderLeftWidth: "2px"
  },
  ".cm-focused": {
    outline: "2px solid rgba(80, 0, 0, 0.2)"
  },
  ".cm-activeLineGutter": {
    backgroundColor: "rgba(80, 0, 0, 0.08)"
  },
  ".cm-activeLine": {
    backgroundColor: "rgba(80, 0, 0, 0.03)"
  },
  ".cm-editor": {
    fontSize: "var(--drona-text-data)"
  },
  ".cm-gutters": {
    backgroundColor: "#f8f9fa",
    borderRight: "1px solid #dee2e6"
  }
});

// Note: indent width is set per-language via getIndentUnitExtension() in editorExtensions
// below, not here - basicSetup's own `tabSize` option would inject a second, conflicting
// indentUnit extension.
export const BASIC_SETUP_CONFIG = {
  lineNumbers: true,
  highlightActiveLine: false,
  foldGutter: true,
  indentOnInput: true,
  searchKeymap: true,
  autocompletion: true,
  bracketMatching: true,
  syntaxHighlighting: true,
};


// A language name (codeEditor's "language": bash, shell, python, json, markdown) as the file name
// the helpers above expect
export const fileNameForLanguage = (language) => ({
  python: 'code.py', json: 'code.json', markdown: 'code.md', md: 'code.md',
}[String(language || '').toLowerCase()] || 'code.sh');
