# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- **Breaking:** `useGridContext()` no longer returns `featureViolation` or `setFeatureViolation`, which were internal licence state. Remove any code that reads them; nothing replaces them ([#42](https://github.com/Phoenix-team-devs/gridforge/issues/42)).
- **Breaking:** the grid no longer calls `setConfig` on the object you pass as `config.pluginManager`, only `setLicenseResult`. The unused `setFeatureViolation` member is gone from that option's type ([#42](https://github.com/Phoenix-team-devs/gridforge/issues/42)).
- **Breaking** (Pro): the fields of `useGridContext().licenseVerifyResult` are read-only, and so are the exports `WATERMARK_MESSAGES` and `LicenseVerifyStatus`. Copy an object if you need to change it ([#42](https://github.com/Phoenix-team-devs/gridforge/issues/42)).

### Fixed

- The editing examples in the README now include `config.editing.activation`, so a pasted example lets you edit a cell by double-click, Enter or typing ([#33](https://github.com/Phoenix-team-devs/gridforge/issues/33)).
- With a column already pinned on one side, pinning another on the other side while scrolled down now shows its values at once; it used to stay empty until you scrolled ([#32](https://github.com/Phoenix-team-devs/gridforge/issues/32)).

## [0.12.0] - 2026-12-27

### Added

- PDF export (Pro): `config.export.pdf` also accepts `{ overflow, pageOrder, repeatColumns }`, and `export({ format: 'pdf' })` takes the same keys. `overflow: 'fit'` (default) keeps every column on one page; `'paginate'` continues the rest on the following pages. New types: `PdfExportConfig`, `PdfOverflow`, `PdfPageOrder`.

### Fixed

- Clicking or double-clicking beside the checkbox of a `boolean` cell you are editing keeps the keyboard on the checkbox, so Space still toggles it. It also no longer draws a second, thin ring around the cell ([#20](https://github.com/Phoenix-team-devs/gridforge/issues/20)).
- Clicking empty space or your own text inside an open editor no longer stops Enter, Tab and Escape from working. This covers date cells, `renderEditCell` editors and content you put around `renderDefaultEditor()` ([#20](https://github.com/Phoenix-team-devs/gridforge/issues/20)).
- PDF export (Pro): columns with no width are no longer pushed off the page, and the page footer shows the real page total ([#37](https://github.com/Phoenix-team-devs/gridforge/issues/37)).

## [0.11.0] - 2026-12-22

### Added

- New `exportedRows` option: `'filteredAndSorted'` (default) exports the rows the grid shows, `'all'` exports every row. Set it in `config.export`, in `config.export.csv`, or on one `export()` call ([#27](https://github.com/Phoenix-team-devs/gridforge/issues/27)).

### Changed

- CSV export now leaves out rows hidden by a filter and follows the sort order. To export every row in data order as before, set `exportedRows: 'all'` ([#27](https://github.com/Phoenix-team-devs/gridforge/issues/27)).
- **Breaking:** `rowHeight` and `headerHeight` moved from `config.virtualization` to `config.layout`; the old keys are no longer read. With `textOverflow.header: 'wrap'`, a set `headerHeight` is now exact and longer text is clipped; remove it to let the header grow.
- `role="grid"` and its `aria-*` attributes moved from `.gf-container` to an element inside it. In your own code or tests, select `.gf-container` to read its `data-*` attributes or to find rows and cells: with pinned columns, `role="grid"` holds only the first pane's (this also affects Testing Library's `getByRole('grid')`). With left-pinned columns, read `aria-selected` and `aria-rowindex` from the left pane's row.

### Fixed

- With pinned columns, screen readers now read a row's pinned and unpinned cells as one row. Accessibility checkers no longer report errors for pinned columns or the inline header filters ([#12](https://github.com/Phoenix-team-devs/gridforge/issues/12)).
- VoiceOver (macOS Chrome) can now move up and down a column, with or without pinned columns ([#12](https://github.com/Phoenix-team-devs/gridforge/issues/12)).
- An `export()` call through a ref you saved earlier now writes the current data, not the data from when you saved it.
- A `config.layout.headerHeight` below the theme's header height no longer lets the header overlap the first row.

## [0.10.0] - 2026-12-16

### Changed

- **Breaking:** `@tanstack/react-table` is no longer a peer dependency. The grid has its own table model, and its types keep TanStack Table v8's names (`ColumnDef`, `Row`, `Column`, `Header`, `Table`, `SortingFn`, `SortingState` and others), exported from `@gridforge/react`. Sorting, filtering, column order and header groups work as before. You can remove `@tanstack/react-table` from your app unless your own code imports it.
- **Breaking:** the `row`, `column`, `header` and `table` objects a custom renderer receives now have only what the grid uses: ids, values, `original`, sizes, header groups, sorting, the global filter, column order, and a few helpers such as `row.getLeafRows()`, `column.getIndex()` and `table.getRowCount()`. TanStack's row selection, expansion, grouping, pinning, sizing, visibility, pagination, faceting and column filter methods are gone. They did not change what the grid shows. Calling one now fails to type-check and throws.
- Instead of those methods, read pinning from the `pinned` field of your own column definitions, widths from `column.getSize()`, and filters from `ref.getFilterModel()`. Row selection has no public read API yet.
- Column keys the grid never used (`enableHiding`, `enablePinning`, `filterFn` and similar) are still accepted and ignored.

### Fixed

- Toggling the built-in checkbox editor and then clicking another cell now saves the toggle, like a text edit. It used to restore the old value. Enter, Tab, Escape and a click outside the grid are unchanged.

## [0.9.3] - 2026-12-13

### Fixed

- Pasting into a grid with pinned columns, or with reordered columns, now writes each value into the column it is shown in. Paste used the order the columns were declared in, while copy used the order on screen, so copying whole rows and pasting them back overwrote every cell with its neighbour's value (an emptied number cell, an email lost).

### Changed

- The `starts-with` filter operator is no longer offered on `date`, `datetime` or `time` columns. Use `before`, `after` or `between`. Text and number columns keep it.
- `setFilterModel` drops a `starts-with` condition on such a column; the other conditions still apply. A `defaultOperator` of `starts-with` there falls back to `equals`.

## [0.9.2] - 2026-12-09

### Fixed

- Emptying a `number`, `currency` or `percent` cell now stores `null`. It used to store `0`.
- Text that is not a number (`abc`, `-`) typed, pasted or filled (Pro) into those cells now leaves the cell's value as it was. It used to store `0`.
- Emptying a `date`, `datetime` or `time` cell clears it on Enter, Tab and click away. Text that is not a date or time keeps the value, and a stored value the picker cannot read (for example `"TBD"`) is no longer erased when you leave the editor.
- A time column's custom `format.parse` is now used by the time editor. Emptying a time cell with Enter no longer brings the old time back.
- A number cell that held a number and was emptied still accepts only numbers when you type in it again.

### Changed

- `parseValue(text, 'number' | 'currency' | 'percent')` returns `undefined` for text with no number. A custom `parser` or `format.parse` can return `undefined` to keep the cell's value.
- `minValueValidator` and `maxValueValidator` accept an empty cell. Use `requiredValidator` to refuse one.

## [0.9.1] - 2026-12-06

### Fixed

- The npm page of `@gridforge/react` now links to https://gridforge.dev (`homepage`) and to the new-bug page of this repository (`bugs`). `repository.url` is written as `git+https://...`, the form npm normalises to, so the publish warning no longer appears. The package description no longer contains an en dash.

## [0.9.0] - 2026-12-06

First public release on npm `latest`. `1.0.0` follows the public API freeze.

- The rules of the Pro themes (`excel`, `finance`, `minimal-pro` and their `-dark` variants) are no longer in `@gridforge/react/styles`; `@gridforge/react-pro` adds them to the page with its other styles. No change for a grid in the page's own document with the Pro styles allowed; with server rendering a Pro theme's header typography, borders, radius and shadow apply at hydration (the colours already did).
- `config.navigation.tabExitsGrid` defaults to `true`, so the grid is no keyboard trap (WCAG 2.1.2): Tab on the last cell and Shift+Tab on the first cell leave the grid, also from an open editor after the value is committed (an invalid value keeps the editor open). Inside the grid Tab still moves cell to cell. The edge is where there is no next cell: with `tabEdgeBehavior: 'stay'` Tab leaves at each row end; with `isCellEditable` (and `skipNonEditable`) Tab leaves after the last editable cell, and with no editable cell it leaves from any cell; with `navigation.enabled: false` Tab leaves from any cell when something focusable follows the grid. Set `tabExitsGrid: false` for the previous behaviour (focus stays on the edge cell).
- Keyboard focus fixes around leaving the grid. An edge Tab or Enter in an editor that does not leave the grid closes the editor with focus on the cell, not the page body. In a modal dialog (`<dialog>` opened with `showModal()`, or an `aria-modal="true"` element), Tab and Shift+Tab only move to controls inside it. A non-modal `<dialog open>` is part of the page. A cell focus the grid schedules for the next frame after a click, a virtualized move, a retry, a Pro range reveal or a date editor closed by a scroll no longer takes focus back after it left the grid. Ctrl+Z during an edit with a custom `renderCell` keeps focus on the cell. `iframe`, `summary` and `contenteditable` elements after the grid are Tab targets.
- New `config.editing.changedCells.highlight` (default `true`). `false` hides the changed-cell background only; changed cells are still tracked (`clearChangedCells`, `removeChangedCell`, undo / redo of the marker, `renderCell`'s `isChanged`).
- A checkbox-editor cell whose value is neither `checkedValue` nor `uncheckedValue` (for example formula text `=A1` with formulas not evaluated, or `null` / empty) shows an unticked checkbox, labelled `Unchecked`; it was a half-filled (indeterminate) checkbox labelled `Out of spec: <value>` with `gf-cell-invalid` on its wrapper. Clicking it still commits `checkedValue`.
- A focused body cell is read by a screen reader as a cell with its value instead of "empty group" (VoiceOver, macOS Chrome, measured 2026-12-01). `role="gridcell"`, `aria-colindex` and `aria-selected` moved from the outer cell wrapper to the inner `.gf-cell` that takes DOM focus (built-in, custom `renderCell` and row-checkbox cells); the wrapper has no role. A public cell (`ReadOnlyCell`, `EditableCell`, `BaseCell`) returned from `renderCell` is not a second gridcell and has no `tabIndex` (the custom shell around it takes focus). Every cell wrapper now carries `data-col-index` (0-based visual column), and the first-column left line of the focus ring and of the Pro range uses it instead of `aria-colindex`. Otherwise the focus target, `tabIndex` and classes are unchanged. Code or CSS that selected `[role="gridcell"]` or the wrapper's `aria-colindex` / `aria-selected` now needs the inner `.gf-cell`, the element that carries them. `data-col-index` on the wrapper is an internal attribute for the grid's own styling, not a supported API.
- The row-checkbox cell's inner `.gf-cell` (the element with `role="gridcell"`) carries `data-row-index` and `data-column-id` again, so `[role="gridcell"][data-row-index][data-column-id]` matches the checkbox cell as it did before this change. The wrapper keeps both attributes.

### Changed

- The calendar for the `date`, `datetime` and `time` cell editors and the header filter's date picker (`react-datepicker` and `@floating-ui/react`) now loads on first use from a separate chunk, `calendarLibrary-<hash>.js`, instead of with the grid. No API change and nothing to install or configure. The date input renders and accepts typing before the chunk arrives; the first calendar open in a page may wait for that download, later opens do not. `date-fns`, its locales and the picker stylesheet stay in the first load. If the chunk cannot be loaded, the calendar does not open, typing and commit keep working, and development builds log one warning.
- Turning `config.headerFilter.enabled` off clears a non-empty filter model and fires `onFilterChanged` once.
- Without `@gridforge/react-pro`, `selection.cell: 'multi'` logs one console warning in development builds, once per tab session (`[GridForge] selection.cell 'multi' needs import '@gridforge/react-pro'; using 'single'`), then behaves as `'single'` as before. Production builds log nothing.
- Without `@gridforge/react-pro`, development builds log one console warning per tab session for each of `config.fillHandle`, `onCellsFilled`, `config.contextMenu`, `config.validation.rowValidators`, `config.conditionalFormatting` and `column.aggregation`, for example `[GridForge] config.fillHandle needs import '@gridforge/react-pro'; ignored.` Each logs only when set and not turned off with `enabled: false`. `column.aggregation` logs only while the status bar and its aggregation panels are on. Behaviour is unchanged: they are still ignored. Production builds log nothing.
- The grid's own scroll bars have a see-through track (only the thumb is painted) and are hidden at rest; each bar appears while it scrolls (wheel, keyboard, thumb drag, programmatic scroll), while the pointer is over its 8px strip and while its thumb is held, and fades out about 1s after the last scroll. The thumb stays 4px wide inside the 8px strip in every state. `--gf-scrollbar-track` / `theme.colors.scrollbarTrack` has no visible effect at present (kept for compatibility).
- The grid container (`.gf-container`) uses `box-sizing: border-box`, so a grid sized `width: 100%` / `height: 100%` (or a fixed size) is exactly that size including its 1px border; it was 2px larger, and a clipping parent cut off the last column's right edge and the bottom row.
- A cell whose value holds a line break (`\n` or `\r\n`), opened in the built-in text editor and left without an edit, keeps its stored value on every commit gesture (Enter, Shift+Enter, Tab, Shift+Tab, blur, Escape, a click on another cell, Ctrl/Cmd+Enter); it was written back without its line breaks. Editing such a cell still writes the typed text on one line (the editor is single-line); `renderEditCell` editors are unchanged.
- `MinimalLicenseState.payload.plan` (`@gridforge/react/internal`) narrows from `'basic' | 'pro'` to `'pro'`.
- Custom theme tokens (`theme.tokens`, including via `buildTheme`) are Community and ungated: with `@gridforge/react-pro` installed they no longer record a `theme.customTokens` violation, watermark, warning or announcement on any licence. Every feature-violation announcement now reads `<feature> requires a Pro license`.
- `@gridforge/react` is now the Community package, licensed MIT, and complete on its own. It no longer verifies licence keys, shows a watermark or reports licence violations.
- New package `@gridforge/react-pro`. `import '@gridforge/react-pro'` once, before the first grid renders (it adds its own styles to the page), to add licence verification, the watermark and report-only gates, Excel/PDF export, paste and cut, formulas, format presets, plugins and the Pro themes.
- Moved from `@gridforge/react` to `@gridforge/react-pro`: `useGridForgeLicense`, `WatermarkOverlay`, the enforcement helpers (`getEnforcementResult`, `shouldShowWatermark`, `WATERMARK_MESSAGES`, `warnWatermarkOnce*`, `isDevelopmentOrLocal`), `PluginManager`, `verifyLicense` and the licence types, the `canUse*` / `isProPlan` / `isTeamPlan` predicates, the Pro themes and `resolveLicensedGridTheme`, `resolveFormatPreset` / `resolveFormatPresetsInColumns`.
- Without `@gridforge/react-pro`, `ref.export({ format: 'excel' | 'pdf' })` resolves to `{ success: false, error: '<Format> export requires GridForge Pro' }`, paste and cut do nothing, and formula strings display as stored.
- Added the `@gridforge/react/internal` entry, which `@gridforge/react-pro` builds on. The Pro seam (`registerGridModule`, `GridModule` and its context and result types) is exported only there, not from `@gridforge/react`; `/internal` is not an app API; its only promise is that it matches the `@gridforge/react` version it shipped with.
- The conditional-formatting evaluators (`runRules`, `interpolateColorScale`, `computeDataBarWidth`, `pickIconStep`, `scanColumnDomain`) moved from `@gridforge/core` / `@gridforge/react-core` to `@gridforge/react-pro`, and so did the aggregation engine (`builtinAggregators`, `builtinAggregatorDisplayNames`, `runAggregation`). Their types stay in Community. Without Pro, `config.conditionalFormatting` is inert and the status bar shows no aggregation panels; `getRowClass` / `getCellClass` still apply.
- The header filter's OR across columns and per-column `column.filter.commitMode` need `@gridforge/react-pro`. Without it, a filter model that combines different columns with OR is not applied (the previous filter stays, `onFilterChanged` does not fire), the header UI joins a new column with AND, and `column.filter.commitMode` is ignored (the grid-level `config.headerFilter.commitMode` applies). In development builds each case logs one console warning per tab session that names `import '@gridforge/react-pro'`. `@gridforge/react/internal` adds `hasOrAcrossColumns` and the optional `GridModule` members `acceptsOrAcrossColumns` and `resolveFilterCommitMode`.
- `setFilterModel` no longer keeps a nested group left with no children after its leaves were dropped (unknown column, unknown operator, operator of the wrong type). Before, `and[or[ghost], age gt 30]` was stored as `and[or[], age gt 30]` and hid every row; now it is stored as `and[age gt 30]`.
- Clearing or replacing a column's header filter no longer leaves an empty nested group in the filter model. Before, `and[or[], ...]` could hide every row and `or[and[], ...]` could pass every row; now the remaining conditions decide, and `getFilterModel` / `onFilterChanged` no longer carry the empty group.
- The `.gf-cf-databar` rule and the four aggregation-panel rules moved from `@gridforge/react/styles` to the styles `@gridforge/react-pro` puts on the page itself (no import). Data bars and aggregation panels are no longer in server-rendered HTML: in an app that renders on the server they appear when the page hydrates; in an app that renders only in the browser they look the same, in the page's own document.
- `react-datepicker` and `@floating-ui/react` are no longer `dependencies`: their code is already bundled into `dist` (the built files are byte-identical), so they are `devDependencies` and `npm install @gridforge/react` installs no library. The package ships `THIRD-PARTY-NOTICES.md` with the licence text of the 8 libraries bundled into `dist` (including `date-fns` and `clsx`). A consumer's `npm audit` no longer sees them; updating them is ours.
- Breaking for TypeScript code that builds these props itself: `CellRendererProps.renderDefaultCell` and `CellEditRendererProps.renderDefaultEditor` are required fields, so code that creates these params by hand (for example a test calling its own renderer) must add them. Apps that only receive them from the grid are not affected. They are required, not optional, because the grid always passes them: an optional field would make every renderer write `renderDefaultCell?.()` for a value that is never missing.

### Added

- `GridKeyboardContext` (`@gridforge/react/internal`) gains optional `onFillDown`, `onFillSelection` and `onOpenContextMenu`.
- New `config.accessibility.label`: the grid's accessible name (`aria-label` on the `role="grid"` element), so a screen reader says which grid the user entered. Not set by default.
- `renderCell` gets `renderDefaultCell(options?)` and `renderEditCell` gets `renderDefaultEditor(options?)`: the grid's built-in cell content (formatted text, badge or checkbox) and built-in editor (text and number, date, datetime, time, checkbox) for that cell, with `options.className` added to the root and `options.style` merged over it, to return as is, style or wrap. Apps that do not call them see no change.
- A `renderCell` that calls `renderDefaultCell` keeps the built-in cell (formatting, read-only and changed state, checkbox toggle, editing) and replaces only its content.
- A `renderEditCell` that calls `renderDefaultEditor` keeps the built-in editor's keys, saving, click-away and validation message. On that path `value` follows the typing (what the editor holds now, from the first paint, also for an edit opened by a typed key or Delete; a `Date` or `null` for date editors) and `renderEditCell` runs again on each change; `setEditCellValue` has no effect there. While the typed text is not a full date yet, or does not parse, `value` stays the start value. In Ok/Cancel (apply) mode a calendar pick shows in `value` but is saved only on Ok, so a click-away keeps the old value. Returning `null` after calling it still shows the built-in editor.
- If you call `renderDefaultEditor`, return its result (as is or wrapped) and keep the elements around it the same during the edit, changing only `className` / `style`: a wrapper added or removed by `value` makes React rebuild the editor while the user types. Call each function while the renderer runs, once per render: a second call returns `null`, a later call draws nothing.
- `DefaultCellContentContext` (`@gridforge/react/internal`) is new; grid wiring only.

### Fixed

- Keys pressed while an input method is composing (Japanese, Chinese, Korean) no longer reach the grid's keyboard handler: Enter that confirms a candidate no longer opens an editor, and arrows, Tab and Escape used to choose or cancel a candidate no longer move the focus or cancel an edit.
- The published `@gridforge/react` types no longer contain a `declare module 'jspdf'` block that belongs to the Pro package, and a published-types test now also checks `declare module` and `/// <reference types>` lines.
- Typing and `Delete` / `Backspace` in an `input`, `textarea`, `select` or `contenteditable` element inside a custom `renderCell` cell stay with that control; before, with typing activation they opened the grid editor or cleared the cell. Arrows, `Home` / `End`, `Tab` and `Enter` are still the grid's; `event.stopPropagation()` keeps every key from the grid.
- The row-selection checkboxes have an accessible name (WCAG 4.1.2): the header one reads `Select all rows` and each row one `Select row <first visible data cell text>` (or `Select row number <n>` when that cell is empty or not text). No new config key.
- The month and year dropdowns of the date calendars (cell editor and header filter) have accessible names ("Month", "Year") and are at least 24 px tall (WCAG 4.1.2, 2.5.8).
