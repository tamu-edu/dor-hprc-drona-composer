/**
 * @name CodeEditor
 * @description A code input field with syntax highlighting and indentation: the editor of the
 * preview, as a form field. Use it for commands or short scripts that go into the job script.
 * Its value is submitted like any other field, so map.json, Rerun/Recreate and `required` work
 * as usual.
 *
 * Keys: Tab indents (Esc then Tab moves on to the next field), Enter adds a line, Ctrl+Enter
 * (⌘+Enter on a Mac) generates, as everywhere in the form.
 *
 * @example
 * {
 *   "type": "codeEditor",
 *   "name": "drona_commands",
 *   "label": "Commands",
 *   "language": "bash",
 *   "rows": 8,
 *   "placeholder": "Commands your job runs",
 *   "help": "The commands your job runs. You can still edit the job script in the preview."
 * }
 *
 * @property {string} name - Input field name, used for form submission
 * @property {string} [label] - Display label for the field
 * @property {string} [value] - Default/initial value
 * @property {string} [language="bash"] - Highlighting: "bash" (or "shell"), "python", "json", "markdown"
 * @property {number} [rows=6] - Minimum height in lines; the editor grows with its content up to `maxRows`, then scrolls
 * @property {number} [maxRows=24] - Maximum height in lines before it scrolls
 * @property {boolean} [lineNumbers=true] - Show line numbers
 * @property {string} [placeholder] - Text shown while the editor is empty
 * @property {string} [help] - Help text
 */
import React, { useEffect, useMemo, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { EditorView, keymap, placeholder as placeholderExtension } from "@codemirror/view";
import { Prec } from "@codemirror/state";
import FormElementWrapper from "../utils/FormElementWrapper";
import {
  BASIC_SETUP_CONFIG, EDITOR_THEME, EDITOR_THEME_EXTENSION, INDENT_WITH_TAB_KEYMAP,
  fileNameForLanguage, getIndentUnitExtension, getLanguageExtension,
} from "../../editor/codeEditorSetup";

const LINE_HEIGHT_EM = 1.45;

// CodeMirror binds Ctrl/⌘+Enter to "insert blank line". Take it over (doing nothing here), so the
// key event goes on to the form, where it generates.
const FORM_KEYMAP = Prec.highest(keymap.of([{ key: "Mod-Enter", run: () => true }]));

function CodeEditor(props) {
  const [value, setValue] = useState(props.value || "");

  useEffect(() => {
    setValue(props.value || "");
  }, [props.value]);

  const fileName = fileNameForLanguage(props.language);
  const extensions = useMemo(() => {
    const list = [
      ...getLanguageExtension(fileName),
      getIndentUnitExtension(fileName),
      EDITOR_THEME_EXTENSION,
      INDENT_WITH_TAB_KEYMAP,
      FORM_KEYMAP,
      EditorView.lineWrapping,
    ];
    if (props.placeholder) list.push(placeholderExtension(props.placeholder));
    return list;
  }, [fileName, props.placeholder]);

  const basicSetup = useMemo(
    () => ({ ...BASIC_SETUP_CONFIG, lineNumbers: props.lineNumbers !== false, foldGutter: false }),
    [props.lineNumbers]
  );

  const rows = Number(props.rows) > 0 ? Number(props.rows) : 6;
  const maxRows = Math.max(rows, Number(props.maxRows) > 0 ? Number(props.maxRows) : 24);

  function handleChange(next) {
    setValue(next);
    if (props.onChange) props.onChange(props.index, next);
  }

  return (
    <FormElementWrapper
      labelOnTop={props.labelOnTop}
      name={props.name}
      label={props.label}
      help={props.help}
    >
      <div className="drona-code-editor">
        <CodeMirror
          value={value}
          onChange={handleChange}
          theme={EDITOR_THEME}
          extensions={extensions}
          basicSetup={basicSetup}
          minHeight={`${rows * LINE_HEIGHT_EM}em`}
          maxHeight={`${maxRows * LINE_HEIGHT_EM}em`}
          aria-label={props.label || props.name}
        />
      </div>
      {/* The value for the form data (Generate, Run, Recreate) */}
      <input type="hidden" name={props.name} id={props.id} value={value} />
    </FormElementWrapper>
  );
}

export default CodeEditor;
