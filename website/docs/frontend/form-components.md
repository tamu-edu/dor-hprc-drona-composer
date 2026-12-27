---
sidebar_position: 2
---

# Form Components

Documentation for all form components in the Drona Composer system. Components are used in JSON schema files by specifying the appropriate `type` field.

## Common Properties

All form components share a set of standard properties that control basic behavior, display, and validation:

### Required Properties
- **`type`** (string) - Determines which component to render (e.g., "text", "select", "checkbox")
- **`name`** (string) - Field identifier used for form submission and value storage

### Standard Properties
- **`label`** (string, optional) - Display label for the field
- **`help`** (string, optional) - Help text displayed below the field
- **`value`** (any, optional) - Default or initial value for the field
- **`resetAfterSubmit`** (boolean, optional) - After a successful run, the field goes back to its default `value` (a checkbox to unchecked). Use it for fields that are *actions*, such as a Manage action select or a "delete files" checkbox, so the next Generate can't repeat the action by accident. A failed run, or closing the preview without running, keeps the value. They don't count as unsaved changes, and the reset also drops the value Drona keeps for them while they are hidden. Settings (resources, modules, …) should not set it. The shared Manage actions form (`drona_manage_actions.json`) sets it on its action and delete fields

### Layout Properties
- **`labelOnTop`** (boolean, optional) - When true, positions label above the input instead of beside it

### Conditional Display
- **`isVisible`** (boolean, optional) - Controls whether the field is displayed (evaluated before rendering)
- **`condition`** (object, optional) - Conditional expression object that determines field visibility based on other field values

### Example with Common Properties
```json
{
  "type": "text",
  "name": "username",
  "label": "User Name",
  "value": "john_doe",
  "help": "Enter your username",
  "labelOnTop": true,
  "isVisible": true
}
```

---

## Choice element styling

`radioGroup`, `dynamicRadioGroup`, `checkboxGroup` and `dynamicCheckboxGroup` share two styling props.

- `style` sets the appearance of each option: `"default"` (standard input and label) or `"button"` (toggle buttons; works for checkboxes as well as radios).
- `layout` sets how the whole group is arranged and framed. It takes a preset name, an object, or an array mixing these:
  - `"inline"` (default), `"list"` (one option per row), `"grid"` (auto-fitting columns), `"boxed"` (border, radius and padding matching the text inputs), `"card"` (rounded card like the Slurm job queue panel: the title is a pill on the top border, with an optional pulsing green dot).
  - A preset with params: `{ "preset": "boxed", "title": "Running jobs" }`. `boxed` accepts `title`; `card` accepts `title` and `dot` (default `true`, set `false` to hide the green dot); `grid` accepts `minWidth` (default `"12rem"`). Unsupported params are ignored with a console warning.
  - A bare CSS object (camelCase keys) applied to the group container: `{ "maxHeight": "220px", "overflowY": "auto" }`. With `card` it applies to the option area inside the card, so the title stays put when the list scrolls.

`container`, `rowContainer` and `staticText` accept the same `layout` prop, limited to `card` and `boxed` (plus a CSS object for the content area); other presets are ignored with a console warning. Without `layout` nothing is drawn around the container. `collapsibleRowContainer` and `collapsibleColContainer` take `layout: "card"` only: the title pill becomes the expand/collapse toggle (a maroon chevron replaces the green dot) and the separate Show/Hide button is dropped. The pill highlights on hover and keyboard focus, and a collapsed card shows a "Click to expand" hint and expands when clicked anywhere on the strip. To hide a whole card, put the `condition` on the container itself, since the card is drawn even if every child is hidden.

`staticText` can also collapse itself: a `card` layout with `"collapsible": true` (and `"collapsed": true` for the initial state, which implies `collapsible`) turns the title pill into the toggle, e.g. `{ "preset": "card", "title": "Job Logs", "collapsible": true, "collapsed": true }`. While collapsed, the element's retriever and polling are held back, as in a collapsible container. These two params apply to `staticText`, `chart` and `dynamicTable` only.

A `card` can set `"tone": "danger"` for destructive actions: a red border, a red left edge and a red title pill (or fold toggle), e.g. `{ "preset": "card", "title": "REMOVE", "tone": "danger", "collapsed": true }`. The shared Manage actions use it for the REMOVE card. Other `tone` values are ignored with a console warning; Drona before 2.1 ignores the param and draws a normal card.

Unknown preset names are ignored with a console warning. Titles and labels are rendered as text, never HTML.

A folded `collapsibleRowContainer` or `collapsibleColContainer` card can show a `summary` instead of the "Click to expand" hint: the current settings in one muted line, so you can check them without opening the card. It uses the same `$fieldName` references, split into parts by ` · `. A part is left out when one of its fields is empty, so `"accelerator $drona_numgpu × $drona_gpu"` disappears when no accelerator is selected; when nothing is left, the hint is shown. Example: `{ "preset": "card", "title": "RESOURCES", "summary": "memory $drona_memory · run time $drona_walltime · account $drona_account" }`. A select field prints its option value. The shared Resources and Monitoring cards come with a summary; an environment that sets its own `layout` on them (which replaces the shared one) should repeat it.

A `title` can reference form fields as `$fieldName`, which is replaced by the field's current value (empty when the field has no value), e.g. `{ "preset": "card", "title": "Resource Usage · Job $jobs" }`. This is the same `$` convention as `retrieverParams`. A `$` not followed by a letter or underscore (such as `$5`) is left as written. This works in every element that takes `layout`.

For `staticText` the frame wraps the whole element, including its loading spinner and refresh button. Use it instead of drawing a card and title pill in the retriever's HTML, so the look stays consistent with other elements:

```json
{
  "type": "staticText",
  "name": "drona_sstat2",
  "useLabel": false,
  "isDynamic": true,
  "allowHtml": true,
  "retriever": "drona_slurm_sstat.sh",
  "retrieverParams": { "JOBID": "$jobs" },
  "layout": { "preset": "card", "title": "Resource Usage · Job $jobs" }
}
```

```json
{
  "type": "dynamicCheckboxGroup",
  "name": "drona_cancel_jobs",
  "label": "Cancel jobs",
  "style": "button",
  "layout": [
    { "preset": "card", "title": "Running jobs" },
    "list",
    { "maxHeight": "220px", "overflowY": "auto" }
  ],
  "retriever": "drona_cancelable_jobs.sh"
}
```

## Component Reference

Each component below supports all common properties listed above, plus component-specific properties.

## AutocompleteSelect

A dynamic search-based dropdown component that fetches options as you type. Uses a retriever script to dynamically search for and display matching options based on user input.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `retriever - Path to the script that fetches search results` (string) - 
- `placeholder` (string, optional) - Placeholder text shown in the input field
- `value` (object, optional) - Default/initial selected option (object with value and label)
- `help` (string, optional) - Help text displayed below the input
- `showAddMore=false` (boolean, optional) - Whether to show an add more button

### Example
```json
// Dynamic search dropdown
{
"type": "autocompleteSelect",
"name": "institution",
"label": "AutocompleteSelect",
"retriever": "retrievers/institution_search.sh",
"placeholder": "Search for an institution...",
"help": "Type at least 2 characters to search for institutions"
}
```

*Source: `src/schemaRendering/schemaElements/AutocompleteSelect.js`*

---

## ButtonLabels

Sets the text of the two workflow buttons, the title of the window that shows the generated scripts, and the button that opens the workflow in Manage after a successful run. Renders nothing. It applies only while it is visible: a `buttonLabels` element inside a mode's container (for example in `manage.schema.json`) changes the labels only in that mode. When several are visible, the most deeply nested one wins; at equal depth the later one wins. Keys left out, and the whole element when there is none, fall back to the defaults: **Generate** / **Run** / **Generated Scripts** / **Open in Manage**.

### Properties
- `preview` (string, optional) - Text of the form button that generates the scripts. Default `Generate`
- `submit` (string, optional) - Text of the button in the generated-scripts window that runs them. Default `Run`
- `title` (string, optional) - Title of the generated-scripts window. Default `Generated Scripts`
- `manage` (string|boolean, optional) - Text of the button that takes the place of Run after a successful run and opens the workflow in Manage; `false` leaves it out. Only for environments with the shared Create/Manage mode field. Default `Open in Manage`
- `condition` (string, optional) - Same as other elements; the labels apply only while it is true

### Examples
#### Example 1
```json
// In manage.schema.json: label the buttons for running actions
{
"type": "buttonLabels",
"preview": "Generate action",
"submit": "Run action",
"title": "Action Preview"
}
```

#### Example 2
```json
// At the top of schema.json: one label for the whole environment
{
"type": "buttonLabels",
"submit": "Submit to Slurm"
}
```

#### Example 3
```json
// On a page whose result shows on the page itself: no "Open in Manage" after the run
{
"type": "buttonLabels",
"submit": "Send",
"manage": false
}
```

*Source: `src/schemaRendering/schemaElements/ButtonLabels.js`*

---

## Chart

A declarative, self-contained live chart backed by Recharts. Polls a retriever script on an interval (like `staticText`) and renders line/bar/area/pie charts from whatever JSON it returns — no JSX or hand-written JS required, every aspect of the chart (type, axes, series, colors) is controlled by plain JSON properties. The retriever may emit a JSON array of samples (replaces the rolling window each poll — the recommended `tail -n <N>` pattern) or a single JSON sample object (appended to an in-memory buffer capped at `maxDataPoints`). Set `series: "auto"` to derive series from whatever keys show up in each sample when the metric set isn't known until runtime (e.g. GPU count varies per job), or pass an explicit array when metric names are fixed and known ahead of time. See [Live Charts](../environments/live-charts) for the full retriever contract, data-format examples, and suggested retriever scripts. A single poll can also be split across multiple side-by-side panels instead of one combined chart — see `panels` (explicit, for grouping semantically different metrics like GPU % vs. memory GB, each with its own y-axis) and `seriesPerPanel` (automatic, for capping how many lines land in one panel when the series count isn't known ahead of time, e.g. `series: "auto"` with a variable GPU count). Both still poll the retriever exactly once per interval regardless of panel count. If both are given, `panels` wins and `seriesPerPanel` is ignored.

### Properties
- `name - Component name` (string) - 
- `label` (string, optional) - Display label
- `labelOnTop=false` (boolean, optional) - Label above vs. beside the chart
- `help` (string, optional) - Help text below the chart
- `chartType="line"` ("line"|"bar"|"area"|"pie", optional) - Chart type. Applies to the single pane, or uniformly to every `seriesPerPanel`-generated panel; ignored for `panels` entries that set their own `chartType`.
- `retriever - Path to the retriever script` (string) - 
- `retrieverParams` (Object, optional) - Params passed to the script, `$fieldName` values are substituted from form state
- `refreshInterval` (number, optional) - Poll interval in seconds. Omit/0 to fetch once on mount only. Paused while the browser tab is hidden; a poll is skipped if the previous one is still running. A failed poll keeps the chart with an inline "Data from ... ago" note, and is listed in the bar above the form after several failures in a row.
- `refreshWhile` (string, optional) - Condition (same syntax as `condition`); polling only runs while it is true, with one final fetch when it turns false, e.g. "!drona_status.DONE"
- `maxDataPoints=120` (number, optional) - Rolling window cap (client-side safety net, applied regardless of what the retriever returns)
- `series="auto"` (string|Array, optional) - "auto" to derive series from sample keys, or an array of `{key, label, color, tooltip}` objects for fixed, known metrics. `tooltip` (optional) is the tooltip text for that series instead of the bare value, with `{key}` placeholders filled from the same sample, e.g. `"{cpu}% · {cores_used} of {ncpu} cores"`; a sample without one of the keys shows the bare value.
- `seriesLabelMap` (Object, optional) - `{key: label}` overrides for auto-derived series labels
- `colors` (string[], optional) - Override the default 8-color sequence used for auto series
- `xAxis` (Object, optional) - `{key="timestamp", label, format, unit}`. `format`: "time"|"date"|"datetime" applies a built-in formatter; `unit`: "s"|"ms" (default "s") for timestamp values.
- `yAxis` (Object, optional) - `{label, min, max}`
- `stacked=false` (boolean, optional) - Stack series (bar/area only)
- `curve="monotone"` (string, optional) - How line/area charts join the points: `"monotone"` (smooth cubic pieces that never overshoot the data), `"linear"` (straight lines), `"step"` / `"stepBefore"` / `"stepAfter"` (staircase), `"natural"` (natural cubic spline, can overshoot) or `"basis"` (B-spline, does not pass through the points). Can also be set per panel and per explicit series (`{key, label, color, curve}`). Unknown values fall back to `"monotone"`.
- `height=300` (number, optional) - Chart height in pixels. Applies per-panel when `panels`/`seriesPerPanel` is used, unless a `panels` entry overrides it.
- `showLegend=true` (boolean, optional) - Show legend when there are 2+ series in a given pane
- `showGrid=true` (boolean, optional) - Show gridlines
- `showTable=false` (boolean, optional) - Show a "view as table" toggle below the chart (accessibility fallback). With `panels`/`seriesPerPanel`, one combined table covers every series across all panels.
- `emptyMessage="No data yet"` (string, optional) - Message shown before the first sample arrives
- `panels` (`Array<Object>`, optional) - Explicit, manual panel split from one shared poll: `{title, series, seriesMatch, seriesLabelMap, colors, chartType, curve, yAxis, stacked, showLegend, showGrid, height}` per panel. `series` is required per panel (usually an explicit `{key,label,color}` array, since the point is hand-grouping known keys by meaning). Omitted per-panel options fall back to the top-level prop of the same name. Takes precedence over `seriesPerPanel` if both are set.
- `seriesPerPanel` (number, optional) - Automatic split: chunks the series derived from the top-level `series` prop (auto or explicit) into groups of this size, one panel per group, in first-seen order. Panel count adjusts as new keys appear in the data. Ignored if `panels` is set.
- `layout` (string | Object | Array, optional) - Frame around the chart: `"card"` or `"boxed"`, e.g. `{ "preset": "card", "title": "CPU · Node $drona_node_scope" }`. It replaces the label. See [Choice element styling](#choice-element-styling)
- `expandable` (boolean, optional, default `false`) - Show an **Expand** button that opens the chart in a large popup. Goes well with a small `height`
- `expandedHeight` (number, optional, default `400`) - Height in pixels of each panel in that popup
- `enableZoom` (boolean | string, optional, default `false`) - Zoom by dragging across the chart: `true`, or a condition such as `"drona_status.DONE"`. Polling stops once it is on. See [Zooming](../environments/live-charts#zooming-enablezoom)
- `zoomRetrieverParams` (Object, optional) - Params merged over `retrieverParams` for the one fetch made when zoom turns on, e.g. `{"MAX_POINTS": 0}` for all data

### Examples
#### Example 1
```json
// Dynamic series line chart — GPU utilization, GPU count unknown ahead of time
{
"type": "chart",
"name": "gpuUtilization",
"label": "GPU Utilization",
"chartType": "line",
"retriever": "retrievers/gpu_utilization_retriever.sh",
"retrieverParams": { "jobId": "$jobId" },
"refreshInterval": 10,
"maxDataPoints": 120,
"xAxis": { "key": "timestamp", "label": "Time", "format": "time" },
"yAxis": { "label": "Utilization (%)", "min": 0, "max": 100 },
"series": "auto",
"help": "Live GPU utilization — one line per GPU reported"
}
```

#### Example 2
```json
// Explicit series — fixed, known metric names
{
"type": "chart",
"name": "trainingMetrics",
"label": "Training Progress",
"chartType": "line",
"retriever": "retrievers/training_log_retriever.sh",
"retrieverParams": { "jobId": "$jobId" },
"refreshInterval": 15,
"maxDataPoints": 200,
"xAxis": { "key": "epoch", "label": "Epoch" },
"series": [
{ "key": "loss", "label": "Loss", "color": "#e34948" },
{ "key": "accuracy", "label": "Accuracy", "color": "#1baf7a" }
]
}
```

#### Example 3
```json
// Stacked bar chart
{
"type": "chart",
"name": "diskIO",
"label": "Disk I/O",
"chartType": "bar",
"stacked": true,
"retriever": "retrievers/disk_io_retriever.sh",
"retrieverParams": { "jobId": "$jobId" },
"refreshInterval": 10,
"xAxis": { "key": "timestamp", "label": "Time", "format": "time" },
"series": [
{ "key": "read", "label": "Read (MB/s)" },
{ "key": "write", "label": "Write (MB/s)" }
]
}
```

#### Example 4
```json
// Pie chart snapshot — dynamic series (per-rank memory, rank count unknown)
{
"type": "chart",
"name": "memoryByRank",
"label": "Memory Usage by Rank",
"chartType": "pie",
"retriever": "retrievers/memory_by_rank_retriever.sh",
"retrieverParams": { "jobId": "$jobId" },
"refreshInterval": 10,
"series": "auto",
"help": "Current memory usage per MPI rank"
}
```

#### Example 5
```json
// Explicit panels — two semantically different metric families, one shared poll,
// each with its own y-axis (count-based splitting can't do this: it groups by
// discovery order, not by what a key means)
{
"type": "chart",
"name": "gpuAndMemory",
"label": "GPU & Memory",
"retriever": "retrievers/gpu_and_memory_retriever.sh",
"refreshInterval": 10,
"xAxis": { "key": "timestamp", "label": "Time", "format": "time" },
"panels": [
{
"title": "GPU Utilization",
"series": [{ "key": "gpu0" }, { "key": "gpu1" }],
"yAxis": { "label": "Utilization (%)", "min": 0, "max": 100 }
},
{
"title": "Memory Usage",
"chartType": "area",
"series": [{ "key": "mem0" }, { "key": "mem1" }],
"yAxis": { "label": "Memory (GB)", "min": 0, "max": 80 }
}
]
}
```

#### Example 6
```json
// seriesPerPanel — series count unknown ahead of time (auto), capped at 2 lines per panel
{
"type": "chart",
"name": "gpuUtilizationSplit",
"label": "GPU Utilization (split)",
"retriever": "retrievers/gpu_utilization_retriever.sh",
"refreshInterval": 10,
"xAxis": { "key": "timestamp", "label": "Time", "format": "time" },
"yAxis": { "label": "Utilization (%)", "min": 0, "max": 100 },
"series": "auto",
"seriesPerPanel": 2
}
```

*Source: `src/schemaRendering/schemaElements/Chart.js`*

---

## Checkbox

A checkbox input component that returns a specified value when checked and an empty string when unchecked. The checkbox value is customizable and defaults to "Yes" if not specified.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `value="Yes"` (string, optional) - Value to return when the checkbox is checked (defaults to "Yes"), whether or not it starts checked
- `checked` (boolean, optional) - Start checked
- `help` (string, optional) - Help text displayed below the input
- `style` (string, optional) - `"button"` draws a toggle button, filled with a check mark when on; the help text becomes its tooltip. Unset keeps the plain checkbox
- `align` (string, optional) - Only with `style: "button"`: `"right"` puts the button at the right edge of its column
- `compact` (boolean, optional) - Only with `style: "button"`: no margin below the button, to line it up with other elements in a row

In a condition, test a checkbox for empty or not: `!name.` while checked, `name.` while not.

### Example
```json
// Basic checkbox input
{
"type": "checkbox",
"name": "agreeToTerms",
"label": "Checkbox",
"value": "Yes",
"help": "Toggle input that returns a value when checked"
}
```

*Source: `src/schemaRendering/schemaElements/Checkbox.js`*

---

## CheckboxGroup

A checkbox group component that allows users to select multiple options from a list of choices. Displays options horizontally with their labels.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `options - Array of option objects, each with value and label properties` (Array) - 
- `value` (Array, optional) - Default/initial selected values
- `style` (string, optional) - Option appearance: "default" or "button" (button-style options)
- `layout` (string | Object | Array, optional) - Group layout: `"inline"` | `"list"` | `"grid"` | `"boxed"` | `"card"`, a preset with params, a CSS object, or an array of these. See [Choice element styling](#choice-element-styling)
- `help` (string, optional) - Help text displayed below the input

### Example
```json
// Checkbox group with multiple options
{
"type": "checkboxGroup",
"name": "features",
"label": "CheckboxGroup",
"options": [
{ "value": "analytics", "label": "Analytics" },
{ "value": "reporting", "label": "Reporting" },
{ "value": "automation", "label": "Automation" }
],
"value": ["analytics", "reporting"],
"help": "Select one or more options"
}
```

*Source: `src/schemaRendering/schemaElements/CheckboxGroup.js`*

---

## CollapsibleRowContainer

A collapsible container component that organizes form fields in a horizontal row. Features a header with a toggle button to show/hide the content, making complex forms more manageable. Each child element is rendered by the FieldRenderer component in a 100% width layout.

While the container is collapsed, the retrievers of the elements inside it do not run: their first fetch and any `refreshInterval` polling wait until the container is opened, and one refresh follows on opening. This applies to every dynamic element, including those in nested containers. The fields stay part of the form, so their values are kept, validated and submitted as usual. An input that gets its value from its own retriever (for example a `dynamicSelect` without a default `value`) is therefore submitted empty if the container is never opened.

### Properties
- `elements - Object of field configuration objects to be rendered in the container` (Object) - 
- `title="Collapsible Row Container"` (string, optional) - Title displayed in the container header
- `default_state="expanded"` (('collapsed'|'expanded'), optional) - Initial visibility state
- `layout` (string | Object, optional) - `"card"` draws a rounded card whose title pill is the toggle (chevron, no separate button); the pill text is the layout `title`, else the `title` prop. Unset keeps the default header and Show/Hide button. See [Choice element styling](#choice-element-styling)

### Example
```json
// Collapsible container with multiple form elements
{
"type": "collapsibleRowContainer",
"title": "Personal Information",
"elements": {
"firstName": {
"type": "text",
"name": "firstName",
"label": "First Name",
"placeholder": "Enter first name"
},
"lastName": {
"type": "text",
"name": "lastName",
"label": "Last Name",
"placeholder": "Enter last name"
},
"email": {
"type": "text",
"name": "email",
"label": "Email Address",
"placeholder": "Enter email address"
}
}
}
```

*Source: `src/schemaRendering/schemaElements/CollapsibleContainer.js`*

---

## Container

A layout component that organizes form fields in a vertical row. It wraps multiple form elements in a responsive grid layout, with each child element rendered by the FieldRenderer component in a row format.

### Properties
- `elements - Array of field configuration objects to be rendered in the row` (Array) - 
- `layout` (string | Object | Array, optional) - Optional frame around the container: `"card"` or `"boxed"`, e.g. `{ "preset": "card", "title": "Job Resources" }`. See [Choice element styling](#choice-element-styling). Unset renders no frame

### Example
```json
// Row with multiple text fields
{
"type": "container",
"elements": {
"element1": {
"type": "text",
"name": "element1",
"label": "Container1",
"placeholder": "Enter text"
},
"element2": {
"type": "text",
"name": "element1",
"label": "Container1",
"placeholder": "Enter text"
},
"element3": {
"type": "text",
"name": "element1",
"label": "Container1",
"placeholder": "Enter text"
}
}
}
```

*Source: `src/schemaRendering/schemaElements/Container.js`*

---

## DragDropContainer

A visual drag-and-drop form builder component that allows users to construct forms by dragging elements from a palette and dropping them into a workspace. Supports reordering elements, editing properties, and removing elements. Built with @dnd-kit for smooth drag-and-drop interactions.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `title="Drag & Drop Builder"` (string, optional) - Title displayed in the builder header
- `availableElements=` (Array, optional) - ] - Array of element type names available in the palette
- `elementTemplates={}` (Object, optional) - Configuration templates for each element type, with label, description, and config
- `allowEdit=true` (boolean, optional) - Whether users can edit element properties after dropping
- `elements={}` (Object|Array, optional) - Initial elements to display in the drop zone
- `value` (string, optional) - JSON string of initial elements (alternative to elements prop)
- `help` (string, optional) - Help text displayed below the builder

### Example
```json
// Basic drag-drop builder with text and number elements
{
"type": "dragDropContainer",
"name": "formBuilder",
"label": "Form Builder",
"title": "Drag & Drop Form Builder",
"availableElements": ["text", "number", "select", "checkbox"],
"elementTemplates": {
"text": {
"label": "Text Input",
"description": "Single line text field",
"config": { "type": "text", "placeholder": "Enter text" }
},
"number": {
"label": "Number Input",
"description": "Numeric input field",
"config": { "type": "number", "min": 0 }
}
},
"allowEdit": true,
"help": "Drag elements from the palette to build your form"
}
```

*Source: `src/schemaRendering/schemaElements/DragDropContainer.js`*

---

## DynamicCheckboxGroup

A checkbox group that dynamically loads its options from a retriever script. Allows multiple selections and automatically refreshes options when dependent form values change. Warns when previously selected options become unavailable and removes invalid selections on user interaction.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `retriever - Path to the script that retrieves checkbox options` (string) - 
- `retrieverParams` (Object, optional) - Parameters passed to the retriever script, values with $ prefix are replaced with form values
- `value` (Array, optional) - Default/initial selected values (array of value strings)
- `options` (Array, optional) - Initial options array, overridden by retriever results
- `pruneMissing` (boolean, optional, default `false`) - Silently drop selected values that are not in the loaded options, without the "no longer available" warning. Meant for action lists such as cancel-jobs
- `style` (string, optional) - Option appearance: "default", "button" or "toggle" (button with a check mark)
- `layout` (string | Object | Array, optional) - Group layout: `"inline"` | `"list"` | `"grid"` | `"boxed"` | `"card"`, a preset with params, a CSS object, or an array of these. See [Choice element styling](#choice-element-styling)
- `help` (string, optional) - Help text displayed below the checkboxes
- `useLabel` (boolean, optional, default `true`) - `false` hides the label row
- `refreshInterval` (number, optional) - Load the options again every this many seconds. Without it they load when the element is shown and when a `$field` in `retrieverParams` changes. Paused while the browser tab is hidden; a failed refresh keeps the current options
- `refreshWhile` (string, optional) - Condition (same syntax as `condition`); periodic refreshing only runs while it is true, with one last refresh when it turns false, e.g. `"!drona_status.DONE"`

### Examples
#### Example 1
```json
// Basic dynamic checkbox group
{
"type": "dynamicCheckboxGroup",
"name": "selectedModules",
"label": "Available Modules",
"retriever": "retrievers/modules_list.sh",
"value": ["module1", "module2"],
"help": "Select one or more modules (options loaded dynamically)"
}
```

#### Example 2
```json
// Dynamic checkbox group with parameters from form values
{
"type": "dynamicCheckboxGroup",
"name": "permissions",
"label": "User Permissions",
"retriever": "retrievers/permissions_by_role.sh",
"retrieverParams": { "role": "$userRole", "environment": "production" },
"help": "Permissions update based on selected role"
}
```

*Source: `src/schemaRendering/schemaElements/DynamicCheckboxGroup.js`*

---

## DynamicRadioGroup

A radio button group that dynamically loads its options from a retriever script. Allows single selection and automatically refreshes options when dependent form values change. Warns when the previously selected option becomes unavailable.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `retriever - Path to the script that retrieves radio options` (string) - 
- `retrieverParams` (Object, optional) - Parameters passed to the retriever script, values with $ prefix are replaced with form values
- `value` (string, optional) - Default/initial selected value
- `options` (Array, optional) - Initial options array, overridden by retriever results
- `style` (string, optional) - Option appearance: "default" or "button" (button-style options)
- `layout` (string | Object | Array, optional) - Group layout: `"inline"` | `"list"` | `"grid"` | `"boxed"` | `"card"`, a preset with params, a CSS object, or an array of these. See [Choice element styling](#choice-element-styling)
- `help` (string, optional) - Help text displayed below the radio buttons
- `autoSelect` (boolean | `"single"` | `"first"` | `"active"`, optional) - When the value is empty or no longer available: select the only option (`true` / `"single"`), the first one (`"first"`), or (`"active"`) the first option whose `state` is running, else the first pending one, else the last one, e.g. a job picker that opens on the job that matters now. A value the user picked is kept
- `hideWhenSingle` (boolean | `"hide"`, optional) - With exactly one option: `true` shows its label in a read-only box ("only option"); `"hide"` shows nothing at all, its `layout` frame and title included (e.g. a `"Job:"` bar for a workflow with one job). Either way the value is selected and submitted
- `hideWhenEmpty` (boolean, optional) - With no options, render nothing and clear the value
- `refreshInterval` (number, optional) - Load the options again every this many seconds. Without it they load when the element is shown and when a `$field` in `retrieverParams` changes. Paused while the browser tab is hidden; a failed refresh keeps the current options
- `refreshWhile` (string, optional) - Condition (same syntax as `condition`); periodic refreshing only runs while it is true, with one last refresh when it turns false, e.g. `"!drona_status.DONE"`

### Examples
#### Example 1
```json
// Basic dynamic radio group
{
"type": "dynamicRadioGroup",
"name": "selectedOption",
"label": "Choose One",
"retriever": "retrievers/options_list.sh",
"value": "option1",
"help": "Select one option (options loaded dynamically)"
}
```

#### Example 2
```json
// Dynamic radio group with parameters from form values
{
"type": "dynamicRadioGroup",
"name": "deployment",
"label": "Deployment Target",
"retriever": "retrievers/deployments_by_env.sh",
"retrieverParams": { "environment": "$selectedEnv" },
"help": "Deployment targets update based on selected environment"
}
```

*Source: `src/schemaRendering/schemaElements/DynamicRadioGroup.js`*

---

## DynamicSelect

A dropdown select component that dynamically loads its options from a retriever script. Handles loading states, unavailable options, and provides visual feedback when selected values become invalid. Supports dynamic parameters from form values.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `retriever - Path to the script that retrieves the select options` (string) - 
- `retrieverParams` (Object, optional) - Parameters passed to the script as environment variables, values with $ prefix will be replaced with form values
- `value` (Object, optional) - Default/initial selected option (object with value and label)
- `options` (Array, optional) - Initial options array, may be overridden by retriever
- `help` (string, optional) - Help text displayed below the input
- `showAddMore=false` (boolean, optional) - Whether to show an add more button
- `refreshInterval` (number, optional) - Load the options again every this many seconds. Without it they load when the element is shown and when a `$field` in `retrieverParams` changes. Paused while the browser tab is hidden; a failed refresh keeps the current options
- `refreshWhile` (string, optional) - Condition (same syntax as `condition`); periodic refreshing only runs while it is true, with one last refresh when it turns false, e.g. `"!drona_status.DONE"`
- `autoSelect` (boolean | `"single"` | `"first"`, optional) - When the value is empty or no longer available: select the only option (`true` / `"single"`) or the first one (`"first"`)
- `hideWhenSingle` (boolean, optional) - With exactly one option, show its label as plain text instead of a dropdown. The value is still selected and submitted

### Examples
#### Example 1
```json
// Dynamic select with options loaded from a retriever
{
"type": "dynamicSelect",
"name": "computeNode",
"label": "DynamicSelect",
"retriever": "retrievers/compute_nodes.sh",
"help": "Select a compute node (options loaded dynamically)"
}
```

#### Example 2
```json
// Dynamic select with parameters from form values
{
"type": "dynamicSelect",
"name": "serverList",
"label": "Available Servers",
"retriever": "retrievers/servers_by_region.sh",
"retrieverParams": { "region": "$selectedRegion", "type": "production" },
"help": "Servers will update based on selected region"
}
```

*Source: `src/schemaRendering/schemaElements/DynamicSelect.js`*

---

## DynamicTable

A table that works like a `dynamicSelect`: its rows come from a retriever script, and clicking a row selects it. The selected value is the row's `value` (with its `label`), so conditions, `$field` references and restored workflows behave exactly as with `dynamicSelect`. Rows can be searched and sorted, which makes it a better fit than a dropdown when each option has several attributes. Like `dynamicSelect` rows are `{ value, label }`, but `label` may be a list with one cell per column, and the retriever may send the column headers along.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `retriever - Path to the script that retrieves the rows` (string) - 
- `retrieverParams` (Object, optional) - Parameters passed to the script as environment variables, values with $ prefix will be replaced with form values
- `columns` (Array, optional) - Header names or objects `{ title?, align?: "left"|"right", sortable?: boolean (default true), width?, html?: boolean }` (`html` cells are cleaned like `allowHtml` cards). When the retriever returns `columns` these refine them by position; otherwise they define the columns (legacy form: objects with `key` read that row key).
- `value` (Object, optional) - Default/initial selected row (object with value and label)
- `options` (Array, optional) - Initial rows, may be overridden by retriever
- `searchable=true` (boolean, optional) - Show a search box that filters rows across all columns
- `searchPlaceholder` (string, optional) - Placeholder text for the search box
- `maxHeight="300px"` (string, optional) - Height at which the table body starts scrolling
- `layout` (string|Object|Array, optional) - Optional frame: "card" (rounded card with a title pill and green dot) or "boxed", e.g. `{ "preset": "card", "title": "Workflows" }`; a CSS object applies to the content area. The title may reference form fields as `$fieldName`. Unset renders no frame.
- `layout.collapsible` / `layout.collapsed` (boolean, optional, card only) - `"collapsible": true` makes the title pill a toggle (chevron before the title) so the card can be folded; `"collapsed": true` sets the initial state to folded and implies `collapsible`. While folded, the retriever and polling are held back. Example: `{ "preset": "card", "title": "Job Logs", "collapsible": true, "collapsed": true }`
- `showRefreshButton` on a card layout puts the button on the top border at the right corner, opposite the title pill
- `useLabel=true` (boolean, optional) - false hides the label row (handy with `layout`, which has its own title)
- `showRefreshButton=false` (boolean, optional) - Show a button next to the search box that re-fetches the rows
- `collapseOnSelect=false` (boolean, optional) - After the user clicks a row, fold the table down to its header and the selected row (a one-line summary if that row is not loaded), with a ← button that brings the table back. Clicking the folded row does the same. Restored values do not collapse the table.
- `collapseRestoredValue=false` (boolean, optional) - With `collapseOnSelect`: a value set from outside (a restored form, or a workflow opened from the start page) folds the table too. A value that is not among the loaded rows leaves the table open.
- `hideLabelWhenCollapsed=false` (boolean, optional) - While the table is folded to the selected row, hide the label; the folded view's column headers still say what the row is.
- `pagination=false` (boolean, optional) - Use pages instead of scrolling
- `emptyMessage="No options available"` (string, optional) - Text shown when there are no rows
- `help` (string, optional) - Help text displayed below the table
- `refreshInterval` (number, optional) - Re-fetch the rows every this many seconds. Omit/0 to fetch only when shown and when a `$field` in `retrieverParams` changes. Paused while the browser tab is hidden; a failed poll keeps the current rows.
- `refreshWhile` (string, optional) - Condition (same syntax as `condition`); polling only runs while it is true, with one final fetch when it turns false

### Examples
#### Example 1
```json
// Retriever output: header names plus rows of { value, label: [one cell per column] }.
// The number of columns is whatever the script returns; cells may be strings, numbers, null.
{
"columns": ["Name", "State", "Elapsed"],
"rows": [
{ "value": "123", "label": ["sim1", "RUNNING", "1:02"] },
{ "value": "124", "label": ["sim2", "PENDING", null] }
]
}
// Clicking a row sets the field to { value: "123", label: ["sim1", "RUNNING", "1:02"] }
```

#### Example 2
```json
// Schema: columns entries refine the retrieved headers by position (widths, alignment, ...)
{
"type": "dynamicTable",
"name": "job",
"retriever": "retrievers/my_jobs.sh",
"columns": [{ "width": "40%" }, {}, { "align": "right" }],
"maxHeight": "250px"
}
```

#### Example 3
```json
// Legacy form: array of { value, label, ...extra keys }; every key except `value` is a column
// retriever output: [{"value":"123","label":"sim1","state":"RUNNING"}]
```

*Source: `src/schemaRendering/schemaElements/DynamicTable.js`*

---

## DynamicViewer

A sandboxed iframe-based viewer component that can load external CDN libraries and execute custom initialization code. Supports dynamic data fetching via retriever scripts.

### Properties
- `name - Component name for form submission` (string) - 
- `retriever` (string, optional) - Path to retriever script for dynamic data
- `retrieverPath` (string, optional) - Alias for retriever
- `retrieverParams` (Object, optional) - Parameters with $fieldName references for dynamic values
- `value - Viewer configuration object` (Object) - 
- `value.title` (string, optional) - Title displayed in card header
- `value.description` (string, optional) - Description shown under title
- `value.cdnLibraries` (string|string[], optional) - CDN URLs to load (must be from approved sources)
- `value.initCode` (string, optional) - JavaScript code to execute in iframe, or a path to a .js file (e.g. "viewers/myViewer.js") whose content will be fetched and used
- `value.data` (Object, optional) - Static data passed to initCode (overridden by retriever)
- `value.height="600px"` (string, optional) - Iframe height
- `value.footer` (string, optional) - Footer text

### Examples
#### Example 1
```json
// Static data viewer
{
"type": "dynamicViewer",
"name": "proteinViewer",
"value": {
"title": "Protein Viewer",
"cdnLibraries": ["https://3dmol.csb.pitt.edu/build/3Dmol-min.js"],
"initCode": "// Use data variable",
"data": { "pdbId": "1CRN" }
}
}
```

#### Example 2
```json
// Dynamic data viewer with retriever
{
"type": "dynamicViewer",
"name": "proteinViewer",
"retriever": "retrievers/fetch_protein.sh",
"retrieverParams": { "proteinId": "$selectedProtein" },
"value": {
"title": "Protein Viewer",
"cdnLibraries": ["https://3dmol.csb.pitt.edu/build/3Dmol-min.js"],
"initCode": "// data variable contains fetched result"
}
}
```

*Source: `src/schemaRendering/schemaElements/DynamicViewer.js`*

---

## Hidden

Executes dynamic scripts without any visual output. Takes no space and displays nothing, but can execute retriever scripts in the background for side effects.

### Properties
- `name - Component name (required but not visible)` (string) - 
- `value` (string, optional) - Static value (used when no retriever is specified)
- `retriever` (string, optional) - Path to the script file to execute (for dynamic execution). Its output is the field value, without trailing whitespace (so `echo h100` gives "h100")
- `retrieverParams` (Object, optional) - Parameters passed to the script as environment variables
- `refreshInterval` (number, optional) - Auto-execution interval in seconds. Paused while the browser tab is hidden; a poll is skipped if the previous one is still running.
- `refreshWhile` (string, optional) - Condition (same syntax as `condition`); periodic refresh only runs while it is true, with one final refresh when it turns false, e.g. "!drona_status.DONE"
- `outputs` (Object, optional) - The retriever prints a JSON object; each entry is a form field and the key of its value (text or number). Fields the form does not have are skipped. A failure leaves all of them as they are. Needs environment API 2.5
- `failureNotice` (string, optional) - Text of a small warning shown while the retriever is failing, e.g. "Job status cannot be updated right now", with the age of the last good value. It replaces the entry in the bar above the form for this element

### Examples
#### Example 1
```json
// Execute a script when form values change
{
"type": "hidden",
"name": "backgroundProcess",
"retriever": "retrievers/update_location.sh",
"retrieverParams": { "jobName": "$name" },
"refreshInterval": 5
}
```

#### Example 2
```json
// Static value execution (no dynamic script)
{
"type": "hidden",
"name": "staticAction",
"value": "some_static_value"
}
```

#### Example 3
```json
// One request that fills several fields: the script prints {"job": "RUNNING", "workflow": "RUNNING"}.
// Every field needs an element of its own, e.g. { "type": "hidden", "name": "drona_workflow_status" }
{
"type": "hidden",
"name": "drona_status",
"retriever": "retrievers/states.sh",
"refreshInterval": 30,
"outputs": { "drona_status": "job", "drona_workflow_status": "workflow" }
}
```

*Source: `src/schemaRendering/schemaElements/Hidden.js`*

---

## JobNameLocation

A composite form component that combines job name input and location picker in a single row layout. Manages both the job name (text input) and working directory location (file picker) with synchronized state. Commonly used in HPC job submission forms. The element is optional: without it, or on a page of the form where its condition hides it, the workflow gets its Drona ID as name and a new directory in the user's runs folder. A name or location entered on another page is not used there, and is kept for when that page is shown again.

### Properties
- `showName=true` (boolean, optional) - Whether to display the job name input field
- `showLocation=true` (boolean, optional) - Whether to display the location picker
- `disableJobNameChange=false` (boolean, optional) - Makes the job name field read-only
- `disableJobLocationChange=false` (boolean, optional) - Makes the location picker read-only
- `customJobName` (string, optional) - Pre-filled job name value
- `customJobLocation` (string, optional) - Pre-filled location path
- `label` (string, optional) - Display label for the entire component
- `pickerLabel="Change"` (string, optional) - Label for the location picker button
- `help` (string, optional) - Help text displayed below the component
- `labelOnTop=true` (boolean, optional) - Whether to position label above the fields

### Examples
#### Example 1
```json
// Basic job name and location picker
{
"type": "jobNameLocation",
"label": "Job Configuration",
"showName": true,
"showLocation": true,
"pickerLabel": "Browse",
"help": "Enter job name and select working directory"
}
```

#### Example 2
```json
// With custom defaults and disabled fields
{
"type": "jobNameLocation",
"label": "Job Settings",
"customJobName": "MyJob",
"customJobLocation": "$HOME/jobs",
"disableJobNameChange": true,
"showLocation": true,
"help": "Job name is fixed, but you can change the location"
}
```

*Source: `src/schemaRendering/schemaElements/JobNameLocation.js`*

---

## Module

A module selection component: pick a toolchain, search its modules and add them. Toolchain, search and Add are on one row; a click on a suggestion or Enter adds it, ↑/↓ move through the suggestions and Esc closes them. A name that isn't in the toolchain's module list is not added silently: an inline message offers **Add anyway** (for modules from your own module path, or a database that is behind). Selected modules are badges with a × and load in the order shown; the toolchain is shown as the first badge. Changing the toolchain removes the selected modules. The form value is unchanged: the toolchain module (once a module is added), then the modules, separated by spaces. The environment creator must set `module_db_root` to a directory the OOD host can read; Drona has no default for it. A toolchain value is the toolchain's module name, e.g. `foss/2024a`, and `""` means no toolchain. Its database is `<module_db_root>/<value>.sqlite3`, e.g. `foss/2024a.sqlite3`; the default (no toolchain) is `modules.sqlite3`. Without a toolchains list, the dropdown shows the non-empty databases found under `module_db_root`, so each cluster offers what its OOD host has; if the directory is missing, the dropdown is empty. Older values such as `modules-foss/2024a` and `modules`, and databases in `modules-foss/` directories, still work. The Generic environment's `configuration/README` describes how to build the databases with `generate_modules_db.py`. The shared `drona_module_picker.json` component has no `module_db_root` either: an environment that uses it sets the key next to its `$ref`.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `value` (string, optional) - Default/initial value as space-separated list of modules
- `toolchains` (Array, optional) - Toolchain options, each with value (the toolchain module name, "" for none) and an optional label (defaults to the value). Omit it to list the toolchains that have a database under module_db_root; set it to pin a fixed list.
- `toolchainName="toolchain"` (string, optional) - Name for the toolchain select input
- `help` (string, optional) - Help text displayed below the input
- `module_db_root` (string) - Directory that holds the module databases. Set by the environment creator; no default.

### Examples
#### Example 1
```json
// Module selection; toolchains are listed from the databases under module_db_root
{
"type": "module",
"name": "moduleList",
"label": "Module",
"value": "gcc/9.3.0 openmpi/4.0.5",
"module_db_root": "/path/readable/by/ood/modules",
"toolchainName": "toolchain",
"help": "Search and select software modules for your environment"
}
```

#### Example 2
```json
// Pinned toolchain list (value = toolchain module name, "" = none)
{
"type": "module",
"name": "moduleList",
"module_db_root": "/path/readable/by/ood/modules",
"toolchains": [
{ "label": "No toolchain (default)", "value": "" },
{ "label": "foss/2024a", "value": "foss/2024a" }
]
}
```

*Source: `src/schemaRendering/schemaElements/Module.js`*

---

## Number

A numeric input field component for collecting numerical values. Supports minimum, maximum, and step value constraints.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `value` (number, optional) - Default/initial value for the input
- `min` (number, optional) - Minimum allowed value
- `max` (number, optional) - Maximum allowed value
- `step=1` (number, optional) - Step value for incrementing/decrementing
- `placeholder` (string, optional) - Placeholder text shown when the field is empty
- `help` (string, optional) - Help text displayed below the input

### Example
```json
// Basic number input
{
"type": "number",
"name": "quantity",
"label": "Number",
"value": 5,
"min": 0,
"max": 100,
"step": 1,
"placeholder": "Enter a number",
"help": "Numeric input with min/max constraints"
}
```

*Source: `src/schemaRendering/schemaElements/Number.js`*

---

## Picker

A file and directory picker component that allows users to browse and select files or directories from both local and remote locations. Features a modal browser interface for navigating directory structures.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `localLabel - Label for the local file browser button` (string) - 
- `remoteLabel` (string, optional) - Label for remote file upload button (if omitted, remote upload option isn't shown)
- `showFiles="false"` (string|boolean, optional) - Whether to show files in directory listings ("true" or "false")
- `allowedFileTypes` (string, optional) - Comma-separated list of file extensions to allow (e.g. "csv,txt,json"); non-matching files are hidden from the browser. Leading dots are optional, matching is case-insensitive, and directories are always shown regardless of this filter.
- `showHidden=true` (string|boolean, optional) - Whether to include dot-prefixed hidden files and directories (e.g. ".git", ".config") in the browser listing ("true" or "false")
- `allowCreateDir=false` (string|boolean, optional) - Whether the browser has a "New folder" button that creates a folder in the directory being browsed ("true" or "false"). The folder is created immediately, not when the workflow runs.
- `multiple=false` (string|boolean, optional) - When true, each browse adds one more file/directory to a list instead of replacing a single value. The submitted value becomes a colon-joined string of the chosen full paths (e.g. "/scratch/a:/scratch/b"), matching shell $PATH-style lists. Single-select behavior (a plain path string) is unchanged when this is left unset.
- `defaultLocation` (string, optional) - Default path to show in the input field
- `defaultPaths` (Object, optional) - Custom paths to show as quick access buttons (key:label, value:path); a path that is not an existing directory on this cluster gets no button
- `useHPCDefaultPaths=true` (boolean, optional) - Whether to use system default paths
- `help` (string, optional) - Help text displayed below the input

### Example
```json
// File/directory picker with both local and remote options
{
"type": "picker",
"name": "outputLocation",
"label": "Picker",
"localLabel": "Browse Directories",
"remoteLabel": "Upload File",
"showFiles": "true",
"allowedFileTypes": "csv,txt,json",
"defaultLocation": "$HOME",
"defaultPaths": {
"HomeCustom": "$HOME"
},
"useHPCDefaultPaths": true,
"help": "Select a file or directory location"
}
```

*Source: `src/schemaRendering/schemaElements/Picker.js`*

---

## RadioGroup

A radio button group component that allows users to select a single option from a list of choices. Displays options horizontally with their labels.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `options - Array of option objects, each with value and label properties` (Array) - 
- `value` (string, optional) - Default/initial selected value
- `style` (string, optional) - Option appearance: "default" or "button" (button-style options)
- `layout` (string | Object | Array, optional) - Group layout: `"inline"` | `"list"` | `"grid"` | `"boxed"` | `"card"`, a preset with params, a CSS object, or an array of these. See [Choice element styling](#choice-element-styling)
- `help` (string, optional) - Help text displayed below the input

### Example
```json
// Radio button group with multiple options
{
"type": "radioGroup",
"name": "priority",
"label": "RadioGroup",
"style": "button",
"options": [
{ "value": "low", "label": "Low" },
{ "value": "medium", "label": "Medium" },
{ "value": "high", "label": "High" }
],
"value": "medium",
"help": "Select one option from multiple choices"
}
```

*Source: `src/schemaRendering/schemaElements/RadioGroup.js`*

---

## RowContainer

A layout component that organizes form fields in a horizontal row. It wraps multiple form elements in a responsive grid layout, with each child element rendered by the FieldRenderer component in a column format.

### Properties
- `elements - Array of field configuration objects to be rendered in the row` (Array) - 
- `layout` (string | Object | Array, optional) - Optional frame around the container: `"card"` or `"boxed"`, e.g. `{ "preset": "card", "title": "Job Resources" }`. See [Choice element styling](#choice-element-styling). Unset renders no frame
- `alignItems` (string, optional) - Vertical alignment of the columns: `"start"`, `"center"` (e.g. for buttons of different heights) or `"end"`

### Example
```json
// Row with multiple text fields
{
"type": "rowContainer",
"elements": {
"element1": {
"type": "text",
"name": "element1",
"label": "rowContainer1",
"placeholder": "Enter text"
},
"element2": {
"type": "text",
"name": "element1",
"label": "rowContainer1",
"placeholder": "Enter text"
},
"element3": {
"type": "text",
"name": "element1",
"label": "rowContainer1",
"placeholder": "Enter text"
}
}
}
```

*Source: `src/schemaRendering/schemaElements/RowContainer.js`*

---

## Select

A dropdown select component based on react-select that provides a customizable selection interface with support for styled options and an optional "add more" button.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `options - Array of option objects, each with value and label properties` (Array) - 
- `value` (Object, optional) - Default/initial selected option (object with value and label)
- `help` (string, optional) - Help text displayed below the input
- `showAddMore=false` (boolean, optional) - Whether to show an add more button
- `useLabel` (boolean, optional, default `true`) - `false` hides the label row
- `compact` (boolean, optional) - Smaller gap below the element
- `width` (string, optional) - CSS width of the dropdown, e.g. `"9rem"`; by default it fills the row

### Example
```json
// Basic dropdown select
{
"type": "select",
"name": "category",
"label": "Select",
"options": [
{ "value": "option1", "label": "Option 1" },
{ "value": "option2", "label": "Option 2" },
{ "value": "option3", "label": "Option 3" }
],
"value": { "value": "option1", "label": "Option 1" },
"help": "Select one option from the dropdown"
}
```

*Source: `src/schemaRendering/schemaElements/Select.js`*

---

## StaticText

Displays static or dynamically fetched text content. Can show plain text or HTML content with options for dynamic content retrieval using script files, auto-refreshing, and manual refresh controls.

### Properties
- `name - Input field name` (string) - 
- `label` (string, optional) - Display label for the field
- `labelOnTop=false` (boolean, optional) - Whether to display label above the content
- `help` (string, optional) - Help text displayed below the content
- `value` (string, optional) - Static text content (used when isDynamic is false)
- `isDynamic=false` (boolean, optional) - Whether content should be fetched from a script retriever
- `retriever` (string, optional) - Path to the script file that will generate dynamic content
- `retrieverParams` (Object, optional) - Parameters passed to the script as environment variables, values with $ prefix will be replaced with form values
- `allowHtml=false` (boolean, optional) - Whether to render content as HTML using dangerouslySetInnerHTML. A `<details>` the user opened or closed keeps that state when a refresh replaces the HTML (matched by `id`, else by its `<summary>` text). The HTML is cleaned like the JSON path (no scripts, event handlers or iframes) unless the site sets [`sanitize_html: false`](../overview/installation)
- `showRefreshButton=false` (boolean, optional) - Whether to show a manual refresh button for dynamic content
- `refreshInterval` (number, optional) - Auto-refresh interval in seconds. Paused while the browser tab is hidden; a poll is skipped if the previous one is still running. A failed poll keeps the previous content with an inline "Data from ... ago" note, and is listed in the bar above the form after several failures in a row.
- `refreshWhile` (string, optional) - Condition (same syntax as `condition`); auto-refresh only runs while it is true, with one final refresh when it turns false, e.g. "!drona_status.DONE"
- `format` (string, optional) - `"json"`: the retriever prints JSON and `template` turns it into HTML. See [JSON content and templates](#json-content-and-templates). Without it the retriever's text or HTML is shown as before
- `template` (string, optional) - With `format: "json"`: a Mustache template, inline or the name of an `.html` file, or `builtin:<name>`
- `isHeading=false` (boolean, optional) - Whether to style the text as a heading with larger, bold font
- `layout` (string | Object | Array, optional) - Optional frame: `"card"` (rounded card with a title pill and green dot) or `"boxed"`, e.g. `{ "preset": "card", "title": "Job Efficiency" }`; a CSS object applies to the content area. The title may reference form fields as `$fieldName`, e.g. `"Resource Usage · Job $jobs"`. See [Choice element styling](#choice-element-styling). Unset renders no frame
- `setError` (function, optional) - Function to handle errors during content fetching

### Examples
#### Example 1
```json
// Basic static text
{
"type": "staticText",
"name": "infoText",
"label": "Information",
"value": "This is some static text",
"help": "Simple static text display"
}
```

#### Example 2
```json
// Dynamic text that fetches from a script retriever
{
"type": "staticText",
"name": "dynamicContent",
"label": "Script Output",
"isDynamic": true,
"retriever": "retrievers/text_retriever.sh",
"retrieverParams": { "id": "$userId" },
"showRefreshButton": true
}
```

#### Example 3
```json
// Dynamic HTML content with auto-refresh
{
"type": "staticText",
"name": "liveHtmlContent",
"label": "Server Status",
"isDynamic": true,
"retriever": "retrievers/server_status.sh",
"allowHtml": true,
"refreshInterval": 30
}
```

### JSON content and templates

With `"format": "json"` the retriever prints only data and a template turns it into HTML in the browser:

```json
{
  "type": "staticText",
  "name": "run_state",
  "isDynamic": true,
  "format": "json",
  "template": "<b>{{state}}</b> · step {{step}} of {{total}}",
  "retriever": "retrievers/run_state.sh",
  "refreshInterval": 30
}
```

```bash
#!/bin/bash
jq -n --arg state "$STATE" --argjson step "$STEP" --argjson total "$TOTAL" \
  '{state: $state, step: $step, total: $total}'
```

- **Template:** inline (any text with `<` or `{{`) for a small card, or the name of an `.html` file. Drona looks for
  the file in the environment's directory, then in the [runtime_support templates](../runtime-library/retrievers-and-templates#json-templates).
  `builtin:<name>` picks a built-in template. The file is fetched once; each poll then sends only the JSON.
- **Mustache syntax:** `{{name}}` shows a value, `{{#list}}…{{/list}}` repeats for each item of a list (or shows
  the block when a value is true), `{{^list}}…{{/list}}` shows it when the list is empty or the value is false.
  Inside a list, `{{name}}` refers to the item's own fields.
- **Values are always HTML-escaped**, so a job name or log line can't inject markup. `{{{name}}}`, `{{& name}}`,
  partials (`{{> name}}`) and delimiter changes are refused. The rendered HTML is also cleaned with DOMPurify: no
  scripts, `on…=` attributes, iframes or `javascript:` links. Links keep `target` and get `rel="noopener noreferrer"`.
- **Put the logic in the retriever.** Mustache has no `if x > 90`: compute a flag such as `"near_limit": true` in
  the script and use `{{#near_limit}}…{{/near_limit}}` in the template. Use classes rather than values inside `style`.
- **Same JSON, no redraw:** when a poll returns the same JSON as the last one, the card is left alone (no flicker,
  opened `<details>` stay open).
- **Errors:** output that isn't JSON, or a template that can't be found, shows "Unable to show this content"; hover
  it for the reason.
- A static `value` may be JSON text too.
- Python: `print(json.dumps({...}))`. Bash: `jq -n` (as above), so quotes and newlines are escaped correctly.

#### Built-in template: downloads

`"template": "builtin:downloads"` shows download links for files in the workflow's directory. The retriever lists
the files; Drona checks them on the server and adds size, date and links:

```json
{
  "type": "staticText",
  "name": "downloads",
  "isDynamic": true,
  "format": "json",
  "template": "builtin:downloads",
  "retriever": "retrievers/downloads.py",
  "retrieverParams": { "DRONA_WORKFLOW_ID": "$drona_create_manage_allworkflows", "LOCATION": "$drona_job_dir" },
  "layout": { "preset": "card", "title": "DOWNLOAD RESULTS" }
}
```

```python
print(json.dumps({
    "files": [{"path": "results.zip", "label": "results.zip", "note": "best model of every prediction", "ready": done},
              {"path": "results.csv", "note": "the table"}],
    "folder": {"path": "output", "note": "all files, one folder per prediction"},
    "empty": "Nothing to download yet.",
    "footnote": "results.zip is made when the job ends."
}))
```

- `path`: relative to the workflow's directory, or absolute inside it. Files outside it (also through a symlink) are
  never shown or served.
- A file that doesn't exist yet, or has `"ready": false`, is shown greyed out with "not yet".
- `label` defaults to the file name; `note`, `empty` and `footnote` are optional.
- `folder` links to the file browser set by `file_app_url` in `config.yml`. Without it there is no folder link.
- `DRONA_WORKFLOW_ID` is required: the server takes the workflow's directory from the workflow database, not from
  the retriever.
- The links go to Drona's own `GET /download` route, so the environment does not depend on Open OnDemand.

#### Built-in template: service-frame

`"template": "builtin:service-frame"` shows a web server that runs in the job (TensorBoard, Jupyter, a dashboard):
"not started yet", "starting", **Running** with an "Open in new tab" link and the page embedded below it, "ended", or
"not available". It is used with the shared `drona_service_status.sh` retriever; see
[Web Servers in a Job](../runtime-library/maps-and-functions#web-servers-in-a-job) for a complete example.

The retriever prints `state`, `title`, `job_id`, `node`, `port`, `height` and an optional `note`, but no URL.
Environments are not trusted, so the server checks that the job belongs to the workflow (`DRONA_WORKFLOW_ID`) and runs
on that node, and builds the URL itself from `service_url` in `config.yml` (default `/rnode/{node}/{port}/`, the
Open OnDemand node proxy; empty: not shown). Anything that fails a check is shown as "not available".

This is the only template whose output may contain an iframe, and only with a path on the same site as its source.
Iframes are removed from every other card.

#### Buttons that set a form value

A button in a card's HTML (any `staticText` with `allowHtml` or `format: "json"`) can set a form field without
inline `onclick`:

```html
<button class="btn btn-sm btn-outline-danger" data-drona-set="tb_stop" data-drona-value="1"
        data-drona-confirm="Stop TensorBoard?">Stop</button>
```

- `data-drona-set`: the field to set (letters, digits, `_`, `.`, `-`); usually a `hidden` field that a retriever or
  `condition` uses.
- `data-drona-value`: the value. Without it the value is the current time, so every click is a change (for a
  "Refresh" or "Restart" trigger).
- `data-drona-confirm`: optional question; nothing is set when the user cancels.

The button only sets the value; what happens then is up to the form.

*Source: `src/schemaRendering/schemaElements/StaticText.js`*

---

## Text

A standard text input field component for collecting single-line text input. Provides form control with label, help text, and placeholder support.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `value` (string, optional) - Default/initial value for the input
- `placeholder` (string, optional) - Placeholder text shown when the field is empty
- `help` (string, optional) - Help text displayed below the input

### Example
```json
// Basic text input
{
"type": "text",
"name": "userName",
"label": "Text",
"value": "defaultValue",
"placeholder": "Enter your text here",
"help": "Standard single-line text input field"
}
```

*Source: `src/schemaRendering/schemaElements/Text.js`*

---

## TextArea

A multi-line text input field component for collecting longer text content. Provides an expandable text area with adjustable number of rows.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `value` (string, optional) - Default/initial value for the input
- `rows=4` (number, optional) - Number of visible text rows
- `placeholder` (string, optional) - Placeholder text shown when the field is empty
- `help` (string, optional) - Help text displayed below the input

### Example
```json
// Basic textarea input
{
"type": "textarea",
"name": "description",
"label": "TextArea",
"value": "This is a default value with multiple lines of text.\nThis is the second line.",
"rows": 6,
"placeholder": "Enter multi-line text here",
"help": "Multi-line text input for longer content"
}
```

*Source: `src/schemaRendering/schemaElements/TextArea.js`*

---

## CodeEditor

A code input field with syntax highlighting and indentation: the editor of the preview, as a form field. Use it for commands or short scripts that go into the job script. Its value is submitted like any other field, so map.json, Rerun/Recreate and `required` work as usual. Tab indents (Esc then Tab moves on to the next field), Enter adds a line, and Ctrl+Enter (⌘+Enter on a Mac) generates, as everywhere in the form.

### Properties
- `name` (string) - Input field name, used for form submission
- `label` (string, optional) - Display label for the field
- `value` (string, optional) - Default/initial value
- `language="bash"` (string, optional) - Highlighting: `"bash"` (or `"shell"`), `"python"`, `"json"`, `"markdown"`; unknown names use bash
- `rows=6` (number, optional) - Minimum height in lines; the editor grows with its content up to `maxRows`, then scrolls
- `maxRows=24` (number, optional) - Maximum height in lines before it scrolls
- `lineNumbers=true` (boolean, optional) - Show line numbers
- `placeholder` (string, optional) - Text shown while the editor is empty
- `help` (string, optional) - Help text

### Example
```json
{
  "type": "codeEditor",
  "name": "drona_commands",
  "label": "Commands",
  "language": "bash",
  "rows": 8,
  "help": "The commands your job runs. You can still edit the job script in the preview."
}
```

*Source: `src/schemaRendering/schemaElements/CodeEditor.js`*

---

## Time

A time duration input component that allows users to specify time periods using separate days, hours, and minutes fields. The component internally converts these values to a combined "hours:minutes" format.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `value` (string, optional) - Default/initial value in format "HH:MM" where HH includes days converted to hours
- `help` (string, optional) - Help text displayed below the input

### Example
```json
// Time duration input with separate day/hour/minute fields
{
"type": "time",
"name": "jobDuration",
"label": "Time",
"value": "36:30",
"help": "Specify a time duration in days, hours, and minutes"
}
```

*Source: `src/schemaRendering/schemaElements/Time.js`*

---

## Unit

A compound input component that combines a numeric value with a unit selector. Useful for inputs like memory size (GB, MB), time duration (hours, minutes), or any quantity that requires both a number and unit.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `value` (string, optional) - Default/initial value in format "numberunit" (e.g., "16GB")
- `units - Array of unit options, each with value and label properties` (Array) - 
- `help` (string, optional) - Help text displayed below the input

### Example
```json
// Memory size input with unit selection
{
"type": "unit",
"name": "memorySize",
"label": "Unit",
"value": "16GB",
"units": [
{ "value": "MB", "label": "MB" },
{ "value": "GB", "label": "GB" },
{ "value": "TB", "label": "TB" }
],
"help": "Select a numeric value with units"
}
```

*Source: `src/schemaRendering/schemaElements/Unit.js`*

---

## Uploader

A file and directory uploader component that allows users to select and upload individual files or entire directories. Displays a list of uploaded files and supports removal of files.

### Properties
- `name - Input field name, used for form submission` (string) - 
- `label` (string, optional) - Display label for the field
- `value` (Array|string, optional) - Default/initial value, can be array of file objects or JSON string
- `multiple=false` (boolean, optional) - Whether multiple file selection is allowed
- `acceptedFileTypes` (Array, optional) - Array of MIME types or file extensions to accept
- `help` (string, optional) - Help text displayed below the input

### Example
```json
// File and directory uploader
{
"type": "uploader",
"name": "dataFiles",
"label": "Uploader",
"multiple": true,
"acceptedFileTypes": ["text/*", "application/json", ".csv"],
"help": "Upload files or directories with support for multiple file selection"
}
```

*Source: `src/schemaRendering/schemaElements/Uploader.js`*

---


