// Preview tab order (sorted in MultiPaneTextArea): -3 template.txt (legacy), -1 hidden, then numbered
// files (1, 2, …), then the unnumbered ones (order 0) in the order they were added. driver.sh is order 0
// and always added first, so it leads the unnumbered tabs; an environment puts its job script first
// with drona_add_additional_file(..., preview_order=1).
export const DRIVER_PANE_ORDER = 0;
