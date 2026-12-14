// Preview tab order (sorted in MultiPaneTextArea): -3 template.txt (legacy), -1 hidden, then numbered
// files (1, 2, …), then the unnumbered ones (order 0) in the order they were added. driver.sh is order 0
// and always added first, so it leads the unnumbered tabs; an environment puts its job script first
// with drona_add_additional_file(..., preview_order=1).
export const DRIVER_PANE_ORDER = 0;

// How each additional file is shown in the preview, sent along with the submitted files
// ({name: content}) so that a Rerun shows the same tabs.
export const additionalFilesPreview = (panes) =>
  Object.fromEntries(
    (panes || [])
      .filter((pane) => pane.name && pane.name !== "driver" && pane.name !== "run_command")
      .map((pane) => [pane.name, { preview_name: pane.preview_name, preview_order: pane.order }])
  );

// Panes for the additional files of a saved workflow. Workflows saved before the preview info was
// stored have plain strings: their helper files (.drona/...) are hidden, as in the original preview.
export const savedFilePanes = (additionalFiles) =>
  Object.entries(additionalFiles || {}).map(([name, file]) => {
    const saved = file && typeof file === "object" ? file : { content: file };
    return {
      preview_name: saved.preview_name || name,
      content: saved.content || "",
      name,
      order: saved.preview_order ?? (name.startsWith(".drona/") ? -1 : 0),
    };
  });
