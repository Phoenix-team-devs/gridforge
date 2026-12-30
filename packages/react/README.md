# GridForge

Excel-like data grid for React with inline editing, row and column virtualization, copy, and full keyboard support. Controlled data via `rows`, `getCellValue`, and `onCellChange`.

<!-- Optional: demo screenshot or GIF can be added here later -->

> **Community and Pro.** `@gridforge/react` is the complete Community grid (MIT, free in production). Features marked
> — under Community in the table below come from the commercial add-on `@gridforge/react-pro`: add `import '@gridforge/react-pro'` once,
> before the first grid renders (see its [README](../react-pro/README.md)).

## Why GridForge?

GridForge is built for React applications that need spreadsheet-like interaction without giving up control over data flow.

It is a **controlled grid**: you keep ownership of your rows and update logic through `getCellValue` and `onCellChange`, while GridForge provides the interaction layer — inline editing, keyboard navigation, cell selection and (with `@gridforge/react-pro`) range selection, Excel-compatible clipboard, and row virtualization. State stays in your application; the grid stays predictable.

## Choose GridForge when…

- You want Excel-like editing and keyboard behavior in a React app.
- You need predictable controlled-state integration that fits existing React data flow.
- You render large datasets and need row virtualization out of the box.
- You want extensibility for theming, custom cell and header renderers, and licensed Pro features (formulas, Excel/PDF export, plugin system).

## Features

Pro includes everything in Community. Details for the Pro features are in the
[Pro README](../react-pro/README.md).

| Feature | Community | Pro |
|---|:---:|:---:|
| Controlled data grid — rows, `getCellValue`, `onCellChange` | ✅ | ✅ |
| Inline editing — click, double-click, Enter or typing to start; date, time, checkbox and text editors | ✅ | ✅ |
| Cell validation — live feedback and commit-time checks | ✅ | ✅ |
| Formatting — number, currency, percent, date, time, boolean, custom `display` / `parse` | ✅ | ✅ |
| Custom cell and header renderers | ✅ | ✅ |
| Cell focus and single selection | ✅ | ✅ |
| Checkbox row selection — single or multi | ✅ | ✅ |
| Copy — Excel-compatible TSV | ✅ | ✅ |
| Keyboard navigation — arrows, Tab, Enter, Escape, typing | ✅ | ✅ |
| Accessibility — WAI-ARIA grid pattern, WCAG 2.1 AA target | ✅ | ✅ |
| Changed-cell tracking | ✅ | ✅ |
| Undo / redo | ✅ | ✅ |
| Row virtualization — automatic for large row counts | ✅ | ✅ |
| Column virtualization — automatic for wide grids | ✅ | ✅ |
| Column layout, resize and autosize | ✅ | ✅ |
| Column reordering — drag or keyboard | ✅ | ✅ |
| Pinned columns — left and right | ✅ | ✅ |
| Sorting — multi-column, custom comparators | ✅ | ✅ |
| Quick filter — one global search box | ✅ | ✅ |
| Header filter — typed operators, custom operators, AND across columns | ✅ | ✅ |
| Theming — built-in themes, `buildTheme`, custom tokens, density | ✅ | ✅ |
| CSV export | ✅ | ✅ |
| Status bar — row count, selection, filter and sort indicators | ✅ | ✅ |
| Conditional formatting: class callbacks — `getRowClass` / `getCellClass` | ✅ | ✅ |
| TypeScript — full typings | ✅ | ✅ |
| Excel and PDF export | — | ✅ |
| Paste and cut | — | ✅ |
| Cell range selection — drag, Shift+click, Shift+Arrow | — | ✅ |
| Fill handle — drag and keyboard fill | — | ✅ |
| Right-click context menu | — | ✅ |
| Header filter: OR across columns, per-column commit mode | — | ✅ |
| Row validation — cross-cell validators | — | ✅ |
| Conditional formatting: rules, color scales, data bars, icon sets | — | ✅ |
| Aggregation — per-column aggregators and status-bar panels | — | ✅ |
| Formulas — `=SUM(A1:A5)` style | — | ✅ |
| Format presets — compact number, accounting and more | — | ✅ |
| Pro themes — `excel`, `finance`, `minimal-pro` and dark variants | — | ✅ |
| Plugin API | — | ✅ |

## Installation

```bash
npm install @gridforge/react
```

## Peer dependencies

```bash
npm install react react-dom
```

GridForge declares `react` `^18.0.0 || ^19.0.0` and `react-dom` `^18.0.0 || ^19.0.0` as peer dependencies. The table model (columns, rows, cells, sorting) and row virtualization are built in, so no TanStack package is required.

The date picker and positioning libraries this package uses (`react-datepicker`, `@floating-ui/react` and what they pull in) are bundled into `dist`, so you install nothing for them. Their licence texts are in [`THIRD-PARTY-NOTICES.md`](./THIRD-PARTY-NOTICES.md), which ships with the package.

## Bundle size

Measured from a real Community-only consumer build (`@gridforge/react-pro` not imported), gzipped. Reproduce with
`npm run build && npm run measure:bundle-size`.

| | gzipped |
|---|---|
| GridForge JS | **132.5 KB** |
| GridForge CSS | **8.9 KB** |
| **Initial load** | **141.4 KB** |
| Calendar chunk (`react-datepicker`, `@floating-ui/react`), loaded on first use | 36.8 KB |

The JS figure is GridForge's own contribution: the consumer bundle is built twice, with and
without the grid, and the difference is reported, so React and React-DOM are not counted.

The calendar of the date, datetime and time editors and of the header filter's date picker loads from its own
chunk the first time a date input is used, so it is not part of the initial load. The script prints it
on its `Lazy chunks` line.

These parts are not in this package. They come with `@gridforge/react-pro`: Excel and PDF export (so `jspdf`,
`html2canvas`, `dompurify` and `xlsx` are not part of this package), the fill handle, the context menu, cell range
selection, row validators, conditional-formatting rules and aggregation, the header filter's OR across columns and
per-column `commitMode`, the Pro themes' styles, and the licence notice and watermark. The `getRowClass` /
`getCellClass` callbacks, the config types and the `--gf-cf-*` theme tokens stay here and run without it.

### Pro options without the Pro package

Without `import '@gridforge/react-pro'`, `config.fillHandle`, `onCellsFilled`, `config.contextMenu`,
`config.validation.rowValidators`, `config.conditionalFormatting` and `column.aggregation` are ignored. In development
builds each one that is set (and not switched off by its own `enabled: false`) logs one console warning per tab session,
for example `[GridForge] config.fillHandle needs import '@gridforge/react-pro'; ignored.` To use them, install
`@gridforge/react-pro` and add `import '@gridforge/react-pro';` once in your app entry (see its
[README](../react-pro/README.md)).

## Quick start

GridForge is controlled: you pass `rows`, `getCellValue`, and `onCellChange`. Use React state and immutable updates in `onCellChange`.

```tsx
import { useState } from 'react';
import { GridForge } from '@gridforge/react';
import '@gridforge/react/styles';

const initialRows = [
  { id: 1, name: 'John Doe', age: 30 },
  { id: 2, name: 'Jane Smith', age: 25 },
];

const columns = [
  { id: 'id', accessorKey: 'id', header: 'ID' },
  { id: 'name', accessorKey: 'name', header: 'Name' },
  { id: 'age', accessorKey: 'age', header: 'Age' },
];

function App() {
  const [rows, setRows] = useState(initialRows);

  const getCellValue = (rowIndex: number, columnId: string) => {
    const row = rows[rowIndex];
    return row ? (row as any)[columnId] : undefined;
  };

  const onCellChange = (rowIndex: number, columnId: string, value: unknown) => {
    setRows(prev => {
      const next = [...prev];
      next[rowIndex] = { ...next[rowIndex], [columnId]: value };
      return next;
    });
  };

  return (
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      onCellChange={onCellChange}
      config={{
        editing: {
          enabled: true,
          mode: 'inline',
          activation: ['double-click', 'enter', 'typing'],
        },
      }}
    />
  );
}
```

Editing is off until you turn it on. The `config.editing` block above enables it and lists the ways a user can start an edit: double-click a cell, press Enter, or just type. Double-click a cell, type, and press Enter to commit; the new value arrives in `onCellChange`. Without `config.editing`, the grid shows your data and ignores edits. See [Editing activation and behavior](#editing-activation-and-behavior) for the other triggers.

## Basic usage

### With editing

Enable editing with `config.editing.enabled: true` and choose how a user starts an edit with `config.editing.activation`. There is no default trigger: with `enabled: true` and no `activation`, no cell ever opens an editor. Optionally restrict which cells are editable with `isCellEditable`.

```tsx
<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  config={{
    editing: {
      enabled: true,
      mode: 'inline',
      activation: ['double-click', 'enter', 'typing'],
    },
  }}
  isCellEditable={(rowIndex, columnId) => columnId === 'age'}
/>
```

### With row virtualization

**Row virtualization is automatic.** The grid turns it on when the row count exceeds
`config.virtualization.rowVirtualizationThreshold` (default **50**). You do not need to opt in:

```tsx
<GridForge rows={largeRows} columns={columns} getCellValue={getCellValue} onCellChange={onCellChange} />
// 10,000 rows -> virtualized. 20 rows -> not virtualized.
```

`enabled` is an **override**, not a switch you must set. An explicit value always wins over the
threshold, in both directions — `enabled: false` keeps every row mounted no matter how many there
are, which is rarely what you want on a large dataset:

```tsx
config={{
  virtualization: {
    // enabled: omitted -> automatic (recommended)
    rowVirtualizationThreshold: 200,  // raise the auto-on point
    overscan: 5,
  },
  layout: { rowHeight: 40 },  // row height applies with or without virtualization
}}
```

> Row virtualization only bounds the **row** axis. The column axis is bounded separately by
> [column virtualization](#column-virtualization-basic), which is automatic too: it turns on once
> the grid has 20 or more scrollable columns.

### With custom theme

```tsx
import { ThemeProvider, basicDarkTheme } from '@gridforge/react';

<ThemeProvider theme={basicDarkTheme}>
  <GridForge
    rows={rows}
    columns={columns}
    getCellValue={getCellValue}
    onCellChange={onCellChange}
  />
</ThemeProvider>
```

### Density (orthogonal to theme)

Density is a separate axis from theme. Each `GridTheme` carries a per-theme 3-level density scale (`compact` / `standard` / `comfortable`) plus a `defaultDensity`. Pick any density on any theme via `config.density`:

```tsx
<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  config={{ theme: 'excel', density: 'compact' }}
/>
```

When `config.density` is unset, the active theme's `defaultDensity` is used. `compact` and `compact-dark` default to `compact`; the other 10 built-in themes default to `standard`. The 3 levels apply uniformly across all 12 built-in themes (rowHeight 32px / 40px / 52px; fontSize 13px / 14px / 15px). Tier-independent — any density works with any theme.

#### Migrating a custom GridTheme to densities

Earlier versions accepted top-level `spacing` and `typography` on `GridTheme`. Those fields have been removed; consumers shipping custom themes must define `densities` (all 3 levels) and `defaultDensity`:

```tsx
import type { GridTheme } from '@gridforge/react';
import { builtInDensities } from '@gridforge/react'; // re-exported from react-core

const myTheme: GridTheme = {
  name: 'my-theme',
  colors: { /* … */ },
  // Quickest preserve-existing-render migration: reuse the built-in 3-level scale.
  densities: builtInDensities,
  defaultDensity: 'standard',
};
```

If you want fully custom spacing per density level, supply your own `densities` object with `compact`, `standard`, and `comfortable` keys; each carries `{ spacing, typography }`. All 3 levels are required.

### Building a theme with `buildTheme` (Basic)

`buildTheme(seed)` is a pure, ungated helper that turns a small seed into a complete `GridTheme` guaranteed to satisfy the runtime guards (`name`, all three `densities` levels, `defaultDensity`, a derived `colors` block) — so you never have to hand-author the full theme shape. It is **free on every tier** (no marker, no license gate), consistent with `createTheme` / `extendTheme` in other libraries.

```tsx
import { buildTheme } from '@gridforge/react'; // re-exported from react-core
import type { BuildThemeSeed } from '@gridforge/react';

const theme = buildTheme({ primary: '#2563eb' });

<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  config={{ theme }}
/>
```

The seed (`BuildThemeSeed`) — only `primary` is required:

| Field | Type | Default | Effect |
|-------|------|---------|--------|
| `primary` | `string` (any CSS color) | — (required) | Drives the focus / selection / editing accent family in the derived `colors`. |
| `neutral` | `string` (any CSS color) | derived from `dark` | Drives surface / border / text neutrals (background, header, scrollbar). |
| `dark` | `boolean` | `false` | Derive a dark palette (selects the neutral baseline + token polarity). |
| `density` | `'compact' \| 'standard' \| 'comfortable'` | `'standard'` | Sets `defaultDensity`; the `densities` scale always carries all three levels. |
| `name` | `string` | `'custom'` | Used as `GridTheme.name`. Avoid Pro built-in ids (`excel` / `finance` / `minimal-pro` and `-dark` variants) — a colliding name routes through the Pro theme gate. |
| `tokens` | `Record<string, string>` | none | Passed through verbatim onto the output's `theme.tokens` (see Custom theme tokens below). A tokenless seed produces a theme with **no** `tokens` field. |

```tsx
// Dark theme, comfortable density, named.
const dark = buildTheme({ primary: '#22d3ee', dark: true, density: 'comfortable', name: 'brand-dark' });
```

The result is a plain object — a `{ ...buildTheme(seed) }` spread fully clones it. Passing `tokens` puts them on the output's `theme.tokens`; tokens emit on every licence and there is no gate (see below).

### Custom theme tokens (`theme.tokens`)

Any `GridTheme` may carry an optional top-level `tokens?: Record<string, string>` field. Each entry emits a `--gf-token-<kebab-name>` CSS custom property on `:root` via `applyThemeVariables`, in a dedicated namespace that can **never** overwrite a built-in `--gf-*` variable.

```tsx
import type { GridTheme } from '@gridforge/react';

const theme: GridTheme = {
  name: 'brand',
  colors: { /* … */ },
  densities: builtInDensities,
  defaultDensity: 'standard',
  tokens: {
    brandAccent: '#ff0066',   // → --gf-token-brand-accent
    'card-radius': '8px',     // → --gf-token-card-radius
    cardShadow: '0 1px 3px rgba(0,0,0,0.2)',
  },
};

// Or via buildTheme:
const built = buildTheme({ primary: '#2563eb', tokens: { brandAccent: '#ff0066' } });
```

- **Values are any CSS value** (color, length, shadow, font, etc.) — not color-restricted.
- **Validation:** a name emits only when it matches `^[A-Za-z][A-Za-z0-9-]*$`; camelCase is normalized to kebab (`brandAccent` → `--gf-token-brand-accent`); invalid names and empty-string values are skipped; an absent or empty `tokens` emits nothing (no synthesized defaults).
- The emitted variables are **referenceable from your own CSS, custom cell renderers, and conditional-formatting style rules** (e.g. a CF rule's raw `style` escape hatch using `var(--gf-token-brand-accent)`).

```css
.my-cell { color: var(--gf-token-brand-accent); border-radius: var(--gf-token-card-radius); }
```

Custom theme tokens are **Community** and ungated: a non-empty `theme.tokens` emits on every licence state, including no key, and records no feature violation, shows no watermark, logs no `console.warn` and makes no screen-reader announcement. The same holds for `buildTheme`.

### With custom cell renderer

```tsx
<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  renderCell={(props) => {
    if (props.columnId === 'status') {
      return <CustomStatusCell {...props} />;
    }
    return null;
  }}
/>
```

### Custom rendering (Basic)

GridForge supports custom rendering of cells and headers using the `renderCell` and `renderHeader` props. These APIs are included in the **Basic** tier.

`renderCell` output is placed inside the grid's cell shell, so it gets the theme cell padding, vertical centring, the column's alignment, the read-only and changed states, and the same focus, range and editing styles as a built-in cell. `renderHeader` output is placed inside the header text slot, so sorting, filtering and resizing keep working.

**Controls inside a custom cell.** Arrows, `Home` / `End`, `Tab` and `Enter` pressed in a control your `renderCell` draws go to the grid, so `Left` / `Right` / `Home` / `End` move the grid focus instead of the caret, and `Enter` opens the grid editor and drops any text the control had not saved. Typing and `Delete` / `Backspace` in an `input` (any type; a checkbox keeps `Space` too), `textarea`, `select` or `contenteditable` element stay with that control and do not open or clear the grid cell. Copy, cut, paste and undo / redo shortcuts in such a control are still the grid's. Call `event.stopPropagation()` in the control's `onKeyDown` to keep every key from the grid (there is no per-column opt-out yet). `Ctrl` / `Cmd` + `Backspace` and `Delete` also stay with the control today, because the check looks at the key and ignores modifiers. A `<button>` in a cell is not covered: its `Space` and `Enter` reach the grid.

Both renderers can also be set per column, on `column.meta.renderCell` and `column.meta.renderEditCell`; a per-column renderer wins over the grid-wide prop.

**Custom editors (`renderEditCell`).** While a cell is being edited, the grid calls `renderEditCell` (per column, else grid-wide) with the edit `value` and `setEditCellValue`, the same names as MUI X. The editor always starts from the cell's value; the key that opened the edit (a typed character, `Enter`, `Delete`, `Backspace`) arrives as `eventKey` (`null` for a double-click), as in AG Grid, and your editor decides what to do with it. Enter saves and moves down, Tab saves and moves right, Escape cancels and a click elsewhere saves, as for a built-in editor; the value goes through the column's parser and validators, and a validation message shows as usual. Call `event.stopPropagation()` in your editor's `onKeyDown` to keep a key from the grid. Return `null` (or set no `renderEditCell`) to use the grid's own editor for that cell: text, number, boolean and date editors with their validation and keys. Your `renderCell` content comes back when the edit ends.

```tsx
columns={[
  {
    id: 'status',
    accessorKey: 'status',
    header: 'Status',
    meta: {
      renderCell: ({ value }) => <span className="pill">{String(value)}</span>,
      renderEditCell: ({ value, setEditCellValue }) => (
        <select autoFocus value={String(value)} onChange={(e) => setEditCellValue(e.target.value)}>
          <option value="active">active</option>
          <option value="pending">pending</option>
        </select>
      ),
    },
  },
]}
```

Inputs you render inside a cell keep your own styling; the grid's input styles apply only to its built-in editors. One exception: an input you put next to `renderDefaultCell` content or around `renderDefaultEditor` (below) is inside the grid's own cell, so the grid's cell input style (no border, transparent background, full width) applies to it too; give it a class and your own styles to override.

**Reusing the built-in cell and editor (`renderDefaultCell`, `renderDefaultEditor`).** To change the grid's own cell or editor a little instead of replacing it, call `renderDefaultCell(options?)` inside `renderCell`, or `renderDefaultEditor(options?)` inside `renderEditCell`. Each returns the built-in content or editor for that cell; `options.className` is added to its root and `options.style` is merged over it. Return it as is, return it with a class, or wrap it in your own element. If you call it, return its result (as is or wrapped): `renderEditCell` that calls `renderDefaultEditor()` and then returns another editor shows that editor without the grid's edit frame, so Enter, Tab, Escape and saving do not work in it.

- With `renderDefaultCell`, the cell stays the grid's built-in cell (formatting, read-only and changed state, checkbox toggle, editing); what your `renderCell` returns replaces only its content.
- With `renderDefaultEditor`, the keys, saving, click-away, calendar and validation message are the built-in editor's, and `value` follows the typing: it is the value the editor holds now, and `renderEditCell` runs again on each change, so a class or style you choose from `value` changes while the user types. It is a `Date` or `null` for date, datetime and time editors, a number for number columns, `true` / `false` or your checkbox values for checkboxes. An edit opened by typing a key or Delete shows that key's value from the first paint; the very first call can still get the stored value as `renderCell` gets it (for example a date string), so accept that too. While the typed text is not a full date yet, or does not parse, `value` stays the start value. `setEditCellValue` has no effect on this path.
- In Ok/Cancel (apply) mode a calendar pick shows in `value` but is saved only on Ok, so a click-away keeps the old value.
- Do not switch between your own editor and the built-in one based on `value`. Once your own editor shows, `value` is your editor's value, and a `renderDefaultEditor` call made because that value changed returns `null`, so the cell shows nothing; and if a later call returns your own editor instead of the built-in one, it starts from the stored value. Decide from something that does not change while the user types, such as the row or the cell's stored value.
- Keep the elements around `renderDefaultEditor()` the same for the whole edit: change only `className` / `style` (through the options or your wrapper's props), never add or remove a wrapper depending on `value`. React rebuilds an element whose parent changes, so the built-in editor would be replaced while the user types: the input loses focus and the typed text is lost. Write `renderDefaultEditor({ className: isBad(value) ? 'bad' : undefined })`, not `isBad(value) ? <span>{renderDefaultEditor()}</span> : renderDefaultEditor()`.
- The column's `validators` are checked live (red frame and message while typing) in the text, number and checkbox editors; the date, datetime and time editors check them when the value is saved.
- The built-in text is a block (`.gf-cell-text`, which truncates with an ellipsis), so a wrapper that puts something beside it should be a flex row, as in the example below.
- Call each one while your renderer runs, once per render. A second call returns `null`, and a call made later (from a child component, or from your own editor) draws nothing.

The example below keeps the built-in date editor and date cell, and marks dates your app does not accept (here: missing or in the future) with a red border on the editor (it follows the typing) and a red mark in the cell. The colours are the grid's own error colours (`--gf-cell-error-border`, `--gf-cell-error-text`), which each theme sets for its background.

```tsx
// `value` is a `Date` while the user types; the cell and the edit's start get the stored value (here a string or a Date).
const isBadDate = (v: unknown) => {
  const d = v instanceof Date ? v : typeof v === 'string' && v !== '' ? new Date(v) : null;
  return d == null || Number.isNaN(d.getTime()) || d > new Date();
};

columns={[
  {
    id: 'startDate',
    accessorKey: 'startDate',
    header: 'Start date',
    meta: {
      format: { type: 'date' },
      // The built-in date editor, with a red border while the date in it is not accepted.
      renderEditCell: ({ value, renderDefaultEditor }) =>
        renderDefaultEditor({
          style: isBadDate(value)
            ? { outline: '2px solid var(--gf-cell-error-border)', outlineOffset: -2 }
            : undefined,
        }),
      // The built-in date cell, with a red mark and red text when the date is not accepted. The wrapper is always
      // there; only its content and styles change with `value`.
      renderCell: ({ value, renderDefaultCell }) => {
        const bad = isBadDate(value);
        return (
          <span
            title={bad ? 'Check this date' : undefined}
            style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}
          >
            {bad && <b role="img" aria-label="Check this date">!</b>}
            {renderDefaultCell({ style: bad ? { color: 'var(--gf-cell-error-text)' } : undefined })}
          </span>
        );
      },
    },
  },
]}
```

```tsx
<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  renderCell={({ value }) => <strong>{String(value ?? '')}</strong>}
  renderHeader={({ column }) => <span>{column.id}</span>}
/>
```

## Plugins (Pro)

A plugin hears cell changes and the start and end of each edit, and can draw cells and headers.
Plugins are a Pro feature: without `import '@gridforge/react-pro'` they do not run.

```tsx
import { useState } from 'react';
import { GridForge, type GridColumn, type GridPlugin } from '@gridforge/react';
import '@gridforge/react-pro';
import '@gridforge/react/styles';

const initialRows = [{ name: 'Ada' }, { name: 'Alan' }];

// `meta.pluginComponents` opts a column in to the plugin's `cell` and `header`.
const columns: GridColumn[] = [
  { id: 'name', accessorKey: 'name', header: 'Name', meta: { pluginComponents: true } },
];

const demo: GridPlugin = {
  name: 'demo',
  hooks: {
    onInit: (config, grid) => console.log('init', config, grid.getSortModel()),
    onCellChange: (rowIndex, columnId, value) => console.log('change', rowIndex, columnId, value),
    onCellEditStart: (rowIndex, columnId) => console.log('edit start', rowIndex, columnId),
    onCellEditEnd: (rowIndex, columnId, value, previousValue) =>
      console.log('edit end', previousValue, value),
    onDestroy: () => console.log('destroy'),
  },
  components: {
    cell: ({ value }) => <strong>{String(value)}</strong>,
    header: ({ column }) => <em>{String(column.id)}</em>,
  },
};

export default function App() {
  const [rows, setRows] = useState(initialRows);

  return (
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(row, columnId) => (rows[row] as any)[columnId]}
      onCellChange={(row, columnId, value) =>
        setRows((prev) => prev.map((r, i) => (i === row ? { ...r, [columnId]: value } : r)))
      }
      config={{
        editing: { enabled: true, mode: 'inline', activation: ['double-click'] },
        plugins: { list: [demo] },
      }}
    />
  );
}
```

To add and remove plugins at runtime, create one `PluginManager` (from `@gridforge/react-pro`)
outside the component, pass it as `config.pluginManager`, and call `manager.register(demo)` or
`manager.unregister('demo')`. The rules (start and stop order, several grids, failing hooks) are in
the `@gridforge/react-pro` README, under "Plugins (Pro)".

## Editability

Editing is controlled by `config.editing.enabled` and `isCellEditable`.

- When `config.editing.enabled` is not `true`, editing is disabled for the entire grid.
- When editing is enabled and `isCellEditable` is not provided, all cells are editable.
- When editing is enabled and `isCellEditable` is provided, only cells for which it returns `true` are editable.

This rule is applied consistently across keyboard editing, double-click, paste, and `ref.startEdit(...)`.

Use `config.editing.enabled: false` to disable editing completely. Use `isCellEditable(rowIndex, columnId, rowRef)` to restrict which cells are editable.

### Editing activation and behavior

- **Activation** — Set `config.editing.activation` to an array of triggers: `'single-click'`, `'double-click'`, `'enter'`, and/or `'typing'`. There is no implicit default: only the triggers you configure can start edit. **`'single-click'`** starts edit on **primary-button mousedown** on the cell (the authoritative pointer path). **`'double-click'`** starts edit from **pointer clicks** (double-click / click-based detection); **focusing** the cell alone (e.g. Tab into the inner cell) **does not** count toward double-click activation. **`'enter'`** and **`'typing'`** apply when the cell is already focused and those triggers are listed.
- **Edit start mode** — `config.editing.editStartMode` is optional; default **`'select-all'`**. Applies on all activation paths (pointer, keyboard, typing). For **text/boolean** editors: `'select-all'` selects the full value; `'caret-end'` places the caret at the end. For **date/datetime/time** editors: `'select-all'` selects the **first segment** (month, hour, etc.) only; `'caret-end'` places the caret after the first segment. Persisted selection for the same edit session (e.g. overlay/virtualized remount) is restored when it matches the current value and is not replaced by `editStartMode`.
- **Same-interaction protection** — The interaction that opens edit (e.g. the click that started edit, or opening the date picker) does not immediately close it. Blur and commit are deferred so the first click or picker open does not trigger an unintended close.
- **Date / datetime / time** — Columns with date, datetime, or time format use a picker in edit mode. A calendar (date/datetime) or clock (time) icon button is rendered inside the active input. **Pointer activation** (click, double-click) opens the picker immediately; **keyboard/Tab activation** keeps it closed — the user opens it via the icon. Arrow keys (`←`/`→`) jump between date/time segments (month → day → year, hour → minute, AM/PM), selecting each segment. Picker UI locale follows `meta.format.locale` and then `config.formatting.defaultLocale` (falls back safely when unsupported). The picker closes on Enter or Tab (commit and navigate; on the grid's last cell Tab could need a second press to leave the grid), Escape (cancel or commit depending on `cancelOnEscape`), or clicking outside (commit). **Commit modes:** `datetime` always shows an **Ok / Cancel** footer — Ok commits, Cancel restores the original value. `date` commits on day-click by default (`config.editing.dateLike.dateCommitMode: 'immediate'`); set `'apply'` to show an Ok / Cancel footer instead. `time` commits on slot-click by default (`config.editing.dateLike.timeCommitMode: 'immediate'`); set `'apply'` to show an Ok / Cancel footer instead.
- **Commit and cancel** — Enter commits the current value and moves focus vertically in the column; `config.navigation.enterEdgeBehavior` controls only what happens at the top/bottom of the column. Tab commits and moves horizontally in the row; `config.navigation.tabEdgeBehavior` controls only what happens at the first/last column of the row. Escape always attempts to exit edit mode: with `config.editing.cancelOnEscape !== false` it cancels and restores the previous value; with `config.editing.cancelOnEscape === false` it attempts commit and exits only if validation passes (otherwise edit mode stays open with validation error). Blur (e.g. clicking another cell) commits; if the value is unchanged, the grid still exits edit mode.
- **Changed tracking on click-away** — Click-away/blur commits use the same commit pipeline as Enter/Tab: when commit succeeds and the value differs, the cell is marked changed.
- **Virtualized editing** — With virtualization enabled, GridForge renders an overlay editor for the active cell, while preserving the same editing semantics (activation, validation, Escape behavior, commit/cancel rules).

## Keyboard shortcuts

Starting edit from the keyboard requires the matching entry in `config.editing.activation` (e.g. `'enter'` for Enter-to-edit, `'typing'` for printable keys). When not editing, other keys still navigate or select as configured.

| Key | Action |
|-----|--------|
| `Enter` | When `'enter'` is in `activation`: start editing on focused editable cell. When already editing, or when the cell is not editable: commit (if applicable) and move down/up in the column; `config.navigation.enterEdgeBehavior` (default `'stay'`) controls column boundaries only. Shift+Enter mirrors in reverse. |
| `Escape` | Exit attempt while editing: cancel when `cancelOnEscape !== false`; commit when `cancelOnEscape === false` (stays editing if commit is invalid). |
| `Tab` / `Shift+Tab` | Next / previous cell in the row; `config.navigation.tabEdgeBehavior` (default `'wrap-next-row'`) controls row ends only. When editing, Tab commits and then moves. Tab walks the cells in visual column order, pinned columns included. At the grid edge Tab / Shift+Tab leave the grid (`config.navigation.tabExitsGrid`, default `true`, WCAG 2.1.2 No Keyboard Trap); `false` keeps focus on the edge cell (Excel/Sheets convention). See "Tab and leaving the grid" below the table. |
| Arrow keys | Navigate cells (behavior at boundaries set by `config.navigation.arrowKeyBehavior`, default: stay). |
| `Home` / `End` | Move focus to first / last column in the current row. |
| `Ctrl+Home` / `Ctrl+End` | Move focus to first cell of the grid (row 0, first column) / last cell (last row, last column). |
| `PageUp` / `PageDown` | Move focus up / down by one viewport's worth of rows. Step is computed from the active scroll container's height divided by the active row height (density-aware). |
| `Shift+Home` / `Shift+End` / `Shift+Ctrl+Home` / `Shift+Ctrl+End` / `Shift+PageUp` / `Shift+PageDown` | When `selection.cell === 'multi'` and `@gridforge/react-pro` is installed, extend the cell range to the navigation target (mirroring `Shift+Arrow` behavior). The anchor stays on the original start cell; the range endpoint moves to the new target. Without the Pro package they move focus like the keys without Shift. |
| `Alt+Right` / `Alt+Left` | Resize the focused cell's column wider / narrower by 8px per keypress. Pointer-target alternative for the narrow drag handle (the visible 8px handle is industry-norm narrow per Excel / ag-Grid / MUI X DataGrid; this keyboard surface satisfies WCAG 2.5.8 (Target Size Minimum) via the "Equivalent" exception). Respects the column's existing `minSize` / `maxSize` bounds and the global `config.columnResize.minWidth` (default 40px). No-op when `config.columnResize.enabled === false`. |
| `Ctrl+Shift+Right` / `Ctrl+Shift+Left` (or `Cmd+Shift+`-prefixed on macOS) | On a focused column header, swap the focused column with the next / previous reorderable column within the same pane. DOM focus follows the moved column. No-op at the first / last reorderable position within the pane (no `preventDefault`); does not cross pane boundaries (use drag for that). Keyboard alternative for the drag gesture, satisfying WCAG 2.5.7 (Single Pointer Gestures, Level AA). No-op when `config.columnReorder.enabled === false` (default) or when the focused column has `reorderable: false`. |
| Printable keys | When `'typing'` is in `activation`, start editing the focused editable cell with the typed character (letters, digits, symbols, space). |
| `Backspace` | Gated by `'typing'` in `activation`. With `'typing'` active and `clearBehavior.backspace = 'clear'` (default): enter edit + clear value. With `'none'`: enter edit + keep current value. Without `'typing'` in activation: no-op. |
| `Delete` | Gated by `'typing'` in `activation`. With `'typing'` active and `clearBehavior.delete = 'clear'` (default): enter edit + clear value. With `'none'`: enter edit + keep current value. Without `'typing'` in activation: no-op. |
| `Ctrl+C` / `Cmd+C` | Copy the active selection as TSV. Precedence: **selected rows > cell range > focused cell** (a cell range exists only with `@gridforge/react-pro`). Multi-row copy emits all visible non-system columns in current visual order for each selected **visible** row, ascending by visible row order — rows hidden by an active filter are never copied; multi-cell range copy emits the rectangular selection; otherwise the focused cell value is copied. The row-select checkbox column is never included in clipboard output. |
| `Ctrl+V` / `Cmd+V` | Paste TSV into the grid starting at the focused cell. **Pro feature**, needs `import '@gridforge/react-pro'` (without it paste does nothing). With Pro installed and no valid Pro license, paste still works; a `clipboard.paste` feature violation is recorded on the grid context, and a once-per-grid-session `console.warn` fires for developer visibility. |
| `Ctrl+X` / `Cmd+X` | Cut: copy the active selection as TSV (same shape as Copy: precedence `selectedRows > rangeSelection > focusedCell`, **visible rows only in ascending visible row order**, visible non-system columns in visual order, display formatters used) and then clear the selection. Under an active header filter the cleared rows stay in place showing empty cells — identical to the unfiltered gesture; the filter re-evaluates on its next commit. **Read-only cells are preserved** — their values appear on the clipboard but `onCellChange` is not called for them. **Pro feature**, needs `import '@gridforge/react-pro'` (without it cut does nothing). With Pro installed and no valid Pro license, cut still works; a `clipboard.cut` feature violation is recorded on the grid context, and a once-per-grid-session `console.warn` fires for developer visibility. |
| `Ctrl+Z` / `Cmd+Z` | Undo the most recent cell-mutating gesture (cell-edit commit, paste, cut, or boolean direct-toggle). One paste / cut / fill gesture is one undo step regardless of cell count. On an empty undo stack: `preventDefault` then no-op (native browser undo is suppressed). **Mid-edit** (an editor is open): cancels the current edit (Escape semantics, `cancelOnEscape: true` outcome) — does NOT pop the undo stack. Press again with no active edit to revert the last committed mutation. See [Undo / Redo (Basic)](#undo--redo-basic). |
| `Ctrl+Shift+Z` / `Cmd+Shift+Z` | Redo the most recently undone mutation. On an empty redo stack: `preventDefault` then no-op. The redo direction does NOT cancel an active edit (only the undo direction does). See [Undo / Redo (Basic)](#undo--redo-basic). |
| `Ctrl+D` / `Cmd+D` | Keyboard fill down (Pro, fill handle; without `@gridforge/react-pro` it fills nothing). A multi-row selection is filled from its top row; a single cell or a single-row selection copies the row directly above (nothing on the first row). While editing it does not fill, but the browser bookmark key (`Cmd+D` on macOS, `Ctrl+D` elsewhere) is blocked so the edit continues. Always `preventDefault`ed on a body cell, so the browser's bookmark shortcut does not fire there. See [Fill handle (Pro)](../react-pro/README.md#fill-handle-pro). |
| `Ctrl+Enter` / `Cmd+Enter` | With a range larger than 1×1: fill the range with the active cell's value; while editing, write the editor's value into every selected cell (one undo step) and close the editor. With no range, with fill off, or without `@gridforge/react-pro`, it behaves as `Enter` (also while editing). See [Fill handle (Pro)](../react-pro/README.md#fill-handle-pro). |
| `Shift+F10` / `ContextMenu` key | Open the cell context menu on the focused cell (Pro), also while editing (as right-click does). Needs `import '@gridforge/react-pro'`; without it the grid does not intercept the key and the browser handles it. See [Right-click context menu (Pro)](../react-pro/README.md#right-click-context-menu-pro). |

**Tab and leaving the grid.** The edge is where there is no next cell: the last cell for Tab and the first cell for Shift+Tab, and each row end with `tabEdgeBehavior: 'stay'`.

- **Leaving at the edge.** With `isCellEditable` (and `navigation.skipNonEditable`, default `true`) Tab skips read-only cells, so it leaves after the last editable cell, and with no editable cell it leaves from any cell, with or without an open editor. With `navigation.enabled: false` Tab leaves from any cell when something focusable follows the grid.
- **From an open editor.** The value is committed first; an invalid value keeps the editor open and focus in the grid. Where an edge Tab or Enter does not leave the grid (`tabExitsGrid: false`, Enter at the top or bottom, nothing to go to), the editor closes and focus stays on the cell.
- **Inside a modal dialog.** Only a modal dialog limits where Tab and Shift+Tab go: they move only to controls inside it. With no control that way:
  - in an `aria-modal="true"` element, focus stays on the cell (the page behind is not inert, so the browser must not take the key);
  - in a `<dialog>` opened with `showModal()`, the browser's own behaviour applies (the page rule; the page behind is inert).

  A non-modal `<dialog open>` is part of the page.
- **Deferred focus.** A focus the grid schedules for the next frame (after a click, a virtualized move, a retry) does not take focus back once it has left the grid for another control. Moving into the grid's own popups (context menu, date picker) does not count as leaving.

**Right-click** on any cell (or `Shift+F10` / the `ContextMenu` key on the focused cell) opens an inline menu with **Cut**, **Copy**, and **Paste** entries by default (Excel/Sheets order). The menu surface itself is **Pro**, report-only enforced, and the whole menu needs `import '@gridforge/react-pro'` (without it a right-click opens the browser's own menu) — see [Right-click context menu (Pro)](../react-pro/README.md#right-click-context-menu-pro) for the `contextMenu` config (enabled toggle, items array, label override, shortcut hint). With Pro installed, clicking **Paste** or **Cut** on Basic records the corresponding `clipboard.paste` / `clipboard.cut` feature violation (independent enforcement, same as Ctrl+V / Ctrl+X). The menu acts on the right-clicked cell — except when the click lands inside an existing rectangular range, in which case the range is preserved and the menu copies/cuts/pastes the range. With Pro, a right-click elsewhere mirrors left-click (clears the range, focuses the right-clicked cell). Checkbox row selection (`selectedRows`) is preserved across the gesture but **does not** drive what the menu copies/cuts — only the keyboard shortcuts above apply the `selectedRows > rangeSelection > focusedCell` precedence.

**Clipboard config:** consumers can disable individual clipboard actions via `config.clipboard`:

```tsx
<GridForge
  // Disable Ctrl+V and remove Paste from the right-click menu (read-only data view).
  config={{ clipboard: { paste: { enabled: false } } }}
  // ...
/>

// Disable both — the right-click menu auto-suppresses (no actionable items).
config={{ clipboard: { copy: { enabled: false }, paste: { enabled: false } } }}
```

Each action defaults to `enabled: true`. Disabling an action makes it a no-op at **both** the keyboard handler (Ctrl+C / Ctrl+V / Ctrl+X) and the right-click menu (item filtered before iteration; the menu and its filter are in `@gridforge/react-pro`, so without it only the keyboard handler applies). The config is **tier-independent** — disabling here does not change tier semantics; the relevant license-violation reporters (e.g. `clipboard.paste`, `clipboard.cut`) fire while the action is enabled.

`config.clipboard.copy.html` (default `true`) controls whether a copy also publishes a `text/html` table alongside the `text/plain` TSV. Set it to `false` to publish plain text only: `config={{ clipboard: { copy: { html: false } } }}`. It applies to Ctrl/Cmd+C, the right-click Copy entry, and Cut.

**Clear keys:** Backspace/Delete share semantics with the `'typing'` activation mode. The two configs are orthogonal — `editing.activation` controls *whether* the keys fire; `clearBehavior` controls *what they do* when firing (clear value or keep value, both entering edit mode).

**Shift+Arrow** extends a rectangular cell range when `selection.cell === 'multi'` and `@gridforge/react-pro` is installed; engine focus stays on the range anchor while the render layer may scroll to the new range edge. Without the Pro package Shift+Arrow moves focus like the arrow key.

**navigation.enabled** — When `false`, the grid does **not** perform **keyboard-driven cell focus moves** (arrows, Tab / Shift+Tab, and Enter-based navigation on non-editable cells, plus Enter/Tab moves **after commit**). It does **not** turn off editing: `config.editing` and `isCellEditable` behave as usual, including **Enter-to-edit** when `'enter'` is listed in `config.editing.activation`.

**Tab capture** — While the grid’s document key handler is active and the cell is **not** editing, **Tab / Shift+Tab call `preventDefault`**. If `navigation.enabled` is `false`, the grid still does not move focus to another cell, but **native browser tabbing is not restored** for that key event.

**Enter (column edge)** — `config.navigation.enterEdgeBehavior` (default `'stay'`): Enter always moves down/up in the current column (when navigation moves are allowed). `'stay'` keeps focus at the first/last row of the column; `'wrap-next-column'` continues at the first/last row of the next/previous column. Shift+Enter mirrors.

**Tab (row edge)** — `config.navigation.tabEdgeBehavior` (default `'wrap-next-row'`): Tab / Shift+Tab always move right/left in the current row (when navigation moves are allowed). `'stay'` keeps focus at the row’s first/last column; `'wrap-next-row'` continues at the first/last column of the next/previous row. Shift+Tab mirrors.

**Arrow key behavior** is configured via `config.navigation.arrowKeyBehavior` (default `'stay'`): at the first/last row or first/last reachable cell in a row, arrow keys either keep focus (`'stay'`) or wrap to the opposite edge of the same row or column (`'wrap'`). Affects arrow keys only; Enter and Tab use their edge options above.

**skipNonEditable** (`config.navigation.skipNonEditable`, default `true`) applies to Tab, Enter, and arrow keys when resolving next/previous targets: when `true`, “first/last reachable” means first/last **editable** cell according to `isCellEditable`. **It only has an effect when `isCellEditable` is provided**; if `isCellEditable` is omitted, traversal does not use that skip logic (see Editability above).

## Accessibility

GridForge follows the [WAI-ARIA Authoring Practices "Data Grid" pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid/). WCAG 2.1 Level AA conformance is the launch target. The accessibility surface ships at **Basic tier** for all consumers — accessibility is correctness, not a tier-gated feature.

### ARIA grid pattern (currently shipped)

The grid element exposes (it is `.gf-unified-scroll`, the scroll container that holds the header and body rows; with pinned columns it is the first pane, see below). The live regions, the status bar, the quick-filter bar and the synthetic scroll bars sit next to it inside `.gf-container`, outside the grid, because a grid may contain only rows:

- `role="grid"` — root grid semantic.
- `aria-label` — the grid's accessible name, from `config.accessibility.label` (for example `{ accessibility: { label: 'Orders' } }`). Absent when not set. WAI-ARIA 1.2 lists an accessible name as required for the `grid` role.
- `aria-rowcount` — total logical row count, including virtualized rows that are not currently in the DOM.
- `aria-colcount` — total visible column count, including the row-checkbox column when row selection is active.
- `aria-multiselectable="true"` when `selection.row === 'multi'` or `selection.cell === 'multi'`; absent otherwise. Without `@gridforge/react-pro` a `'multi'` cell setting behaves as `'single'`, so only `selection.row === 'multi'` sets it.

Each rendered row carries:

- `role="row"`.
- `aria-rowindex={n+1}` (1-indexed per WAI-ARIA spec).
- `aria-selected` reflecting `isRowSelected` when `selection.row` is enabled (`single` or `multi`).

**Pinned columns: one row per logical row.** With pinned columns a row is drawn in up to three panes (left, center, right). Only the first pane's part (left if a column is pinned left, else center) is the `role="row"`, and it is also the pane that carries `role="grid"`. That row lists the other panes' parts of the same row in `aria-owns`; those parts are `role="none"` with an `id` and no `aria-rowindex` / `aria-selected`. So the accessibility tree exposes one row with the cells of all panes (left, then center, then right), and each row is counted once. Header rows and the inline filter row follow the same rule.

Each body cell exposes, on its focusable `.gf-cell` element (the element that takes DOM focus, so a screen reader reads the focused cell as a cell with its value rather than a generic group (VoiceOver on macOS Chrome, 2026-12-01; the column name and position are not spoken on keyboard focus today); built-in cells, custom `renderCell` cells and the row-checkbox cell alike):

- `role="gridcell"` — standardized across virtualized + non-virtualized render paths. The outer cell wrapper and the column slot around it are `role="none"`, so each cell sits directly in its row in the accessibility tree (VoiceOver on macOS Chrome can move up and down a column, with or without pinned columns).
- `aria-colindex={visualIndex+1}` (1-indexed; reflects post-pinning visual order including the row-checkbox column when active).
- `aria-selected` reflecting `isFocused || isInRange` when `selection.cell` is enabled (`single` or `multi`); absent when `selection.cell === 'none'`. The row-checkbox cell is the exception: it renders no `aria-selected` until it has held focus, then `"true"` while focused and `"false"` after; it never reflects a range. On the pooled virtual path (row virtualization) `aria-selected` on a focused cell can read `true`, `false` or be absent after the row pool moves.

Sortable column headers carry `aria-sort` reflecting the active sort direction.

### Row-selection checkbox names

With `selection.row` set to `'single'` or `'multi'`, the checkboxes have an accessible name (WCAG 4.1.2):

- The header select-all checkbox (`'multi'`): `Select all rows`.
- A row checkbox: `Select row <text>`, where `<text>` is the display text of that row's first visible data cell: the first visible data column, left to right as the user sees it (left-pinned columns first, right-pinned last, after any column reorder), not counting the checkbox column. It is formatted the way the cell shows it (the same formatter and format context the cell uses, including `meta.format.display(value, ctx)` with `ctx.row`, `ctx.rowIndex` and `ctx.columnId`). The text is not truncated and follows the row when you sort or filter. Two rows whose first cell has the same text get the same name (known limitation).
- When that cell is empty, not text-like (boolean, object, array, NaN), a formula (any text whose first non-space character is `=`, also in Community, where the cell itself shows that text literally), or its formatter throws or returns something that is not a string or number, the name is `Select row number <n>`, where `<n>` is the row's 1-based position as displayed (so it follows sort and filter, not the data order).

There is no config key; the wording lives in `gridMessages` (`selectAllRows`, `selectRow`, `selectRowNumber`), the shared place for screen-reader text. The Pro-internal `getDisplayValue` (formula results) is applied to the cell and not to this name, so with formulas on a formula first cell also gets the row number. The names are English-only: an app cannot translate them yet, because `config.messages` is a future hook (see below).

### Editor a11y

Text, boolean, and date editor inputs each carry an `aria-label` reflecting the column they're editing — resolved from `column.header` when it's a string, falling back to `column.id` when the header is a `ReactNode` renderer. Screen readers announce "edit text, Email, foo@bar.com" rather than the column-less "edit text, foo@bar.com".

Editor inputs also carry `aria-invalid` and `aria-describedby` linking to a `role="alert"` validation error message when one is present (assertive announcement for active edit errors).

When the user presses Escape to cancel an open editor, DOM focus is restored to the cell wrapper (not `document.body`). Subsequent keyboard navigation continues to work without requiring the user to re-click into the grid. Satisfies WCAG 2.4.3 (Focus Order, Level A).

### Focus visibility

Keyboard focus is visible in every `selection.cell` mode, including `'none'`. When cell selection is enabled (`'single'` / `'multi'`), the focused cell paints the heavy selection chrome (background + border + shadow). When cell selection is disabled, a lighter `:focus-visible` outline (`var(--gf-focus)`, 2px, inset by 2px) tracks keyboard focus only — mouse clicks do not paint it. Satisfies WCAG 2.4.7 (Focus Visible, Level AA).

### Screen-reader announcements

The grid renders two visually-hidden status regions inside the container — one polite (`aria-live="polite"`), one assertive (`role="alert"`) — that announce state changes for screen-reader users. Satisfies WCAG 4.1.3 (Status Messages, Level AA).

The polite region announces:

- **Sort change** — `Sorted by <Column> ascending` / `descending` / `Sort cleared`.
- **Header filter change** — `Filtered <Column> by "<value>", <N> rows` (per-column 200 ms debounce; character-by-character typing collapses to one announcement at the trailing edge).
- **Row selection change** — `<N> rows selected`.
- **Cell range change** (needs `@gridforge/react-pro`; without it no range exists) — `Cell range <rows> by <cols>` for ranges larger than 1×1; single-cell focus is silent. Range extension during keyboard gestures debounces (200 ms key) so arrow-key extend collapses to one trailing-edge announcement.
- **Edit lifecycle** — `Editing <Column>, row <N>` on keyboard-initiated edit start (typing-source starts are silent so they don't interrupt user input mid-keystroke); `Saved <value>` on a commit that changed the value (no-op commits are silent); `Edit cancelled` on Escape.
- **Paste** — `Pasted <N> cells`.
- **Cut** — `Cut <N> cells` (when no read-only cells in the selection); `Cut <N> cells; <M> read-only cells preserved` (when the selection includes read-only cells).
- **Fill** (Pro, needs `@gridforge/react-pro`; drag and keyboard fill alike) — `Filled <N> cells`; `Filled <N> cells; <M> cells skipped` when some target cells are read-only or fail the column parser; `No cells filled; <M> cells skipped` when all are skipped. A cross-pane no-op is silent.

The assertive region announces:

- **License-tier feature violations** — `<Feature> requires a Pro license` for the same set the watermark chip surfaces visually (paste, cut, cell range selection, header filter, right-click menu, row validation). Fires once per session per violation key.
- **Validation errors** during active edit — the existing editor `role="alert"` overlay (separate region) carries the live validation message.

The announcement strings are English-only today; `config.messages?: Partial<GridMessages>` is the documented future hook point for consumer-supplied translations.

## API reference

### GridForge props

| Prop | Type | Description |
|------|------|-------------|
| `rows` | `number \| readonly TRow[]` | Row count or array of row data (controlled) |
| `columns` | `GridColumn<TData>[]` | Column definitions |
| `getCellValue` | `(rowIndex, columnId) => unknown` | Get cell value (required) |
| `onCellChange` | `(rowIndex, columnId, value, rowRef?) => void` | Cell change handler (required) |
| `onSortChanged` | `(newModel: SortModelEntry[], prevModel: SortModelEntry[]) => void` | Fires when the sort model changes — both user gestures and programmatic `setSortModel` writes. Suppressed on initial mount and on structurally-equal no-op transitions. |
| `onColumnOrderChanged` | `(newOrder: string[], prevOrder: string[]) => void` | Fires when the column order changes — both user gestures (drag drop, `Ctrl+Shift+Left`/`Right` keyboard) and programmatic `setColumnOrder` writes. Suppressed on initial mount and on structurally-equal no-op transitions. `newOrder` includes `__gf_row_select__` at its leftmost position when row selection is on. |
| `onCellsFilled` | `(payload: { cells, direction, mode, filledCount, skippedCount, sourceRange, targetRange }) => void` | Fires after a fill-handle gesture commits (Pro; without `@gridforge/react-pro` the prop is accepted and never fires, and development builds log one console warning per tab session unless `config.fillHandle.enabled` is `false`). Fires once per gesture, after the underlying `GridMutation` is dispatched and `onCellChange` has fired per cell. Does NOT fire on ESC/pointercancel or no-op fills. See "Fill handle (Pro)" below. |
| `onQuickFilterChanged` | `(text: string, prevText: string) => void` | Fires when the quick-filter (global search) query changes — user typing via `<QuickFilter />` (post-debounce) or programmatic `setQuickFilterText`. Suppressed on initial mount and on no-op (`text === prevText`) transitions. Distinct from `onFilterChanged` (which never fires for quick-filter changes). Never fires when `config.quickFilter.enabled === false`. See "Quick filter (global search)" above. |
| `config` | `GridConfig<TData>` | Editing, selection, layout, columnResize, columnReorder, sorting, fillHandle, quickFilter, etc. |
| `isCellEditable` | `(rowIndex, columnId, rowRef?) => boolean` | Optional per-cell editability |
| `renderCell` | `(props) => ReactNode` | Custom cell renderer |
| `renderHeader` | `(props) => ReactNode` | Custom header renderer |
| `licenseKey` | `string \| null` | License key for production (see Licensing) |
| `className` | `string` | Optional CSS class |
| `style` | `CSSProperties` | Optional inline styles |

### Column definition (GridColumn)

Each column is a `GridColumn<TData>` (extends `ColumnDef`, which keeps TanStack Table's `ColumnDef` names and fields). The table types are exported from the package, so you can type your own renderers and comparators without TanStack:

```ts
import type { GridColumn, Row, SortingFn } from '@gridforge/react';
```

Commonly used properties:

| Property | Type | Description |
|----------|------|-------------|
| `id` | `string` | Column identifier (used with `getCellValue` / `onCellChange`) |
| `accessorKey` | `string` | Key to read value from row; usually same as `id` for controlled grids |
| `header` | `string \| ReactNode` | Header label or custom header content |
| `meta` | `CellTypeMeta` | `format`, `formatPreset`, etc. (see Formatting) |
| `pinned` | `'left' \| 'right'` | Pin column left or right (see pinned columns; Community (Basic) tier) |
| `sortable` | `boolean` | Per-column sort opt-out (Basic). Default `true` — columns are sortable when `config.sorting.enabled !== false`. Set `sortable: false` to exclude a specific column (e.g., action columns). |
| `sortingFn` | `SortingFn<TData> \| BuiltInSortingFn \| 'gridforgeBoolean'` | Per-column comparator override. Accepts a `SortingFn` (TanStack Table's signature), a built-in key (`'alphanumeric'`, `'basic'`, `'datetime'`, `'text'`, `'textCaseSensitive'`, `'alphanumericCaseSensitive'`), or the GridForge custom key `'gridforgeBoolean'`. When unset, the comparator is auto-resolved from `meta.format.type`. GridForge refines two keys so numbers sort by value: `'alphanumeric'` and `'alphanumericCaseSensitive'` compare two numbers by value (`0.25 < 0.5`, `-10 < -5`); every string, numeric-looking ones included (`'1.10'`, `'0.25'`), sorts as the built-in comparator does, and a negative number sorts after text that starts with a letter, like every other number. |
| `reorderable` | `boolean` | Per-column reorder opt-out (Basic). Default `true` — once `config.columnReorder.enabled` is on, all columns participate. Set `reorderable: false` to block drag and `Ctrl+Shift+Left`/`Right` keyboard moves for this column; the column is still accepted in programmatic `setColumnOrder` payloads (matches `sortable` / `resizable` precedent). The system column `__gf_row_select__` is non-reorderable independent of this flag. |
| `headerFilter` | `boolean` | Activate the header filter for this column. Default `false`. Operator set, default operator, and value-input control are inferred from `meta.format.type`; pair with `column.filter?: ColumnFilterConfig` to override the default operator, restrict the operator dropdown, or change case-sensitivity per column. See "Header filter" below. |
| `filter` | `ColumnFilterConfig` | Per-column refinement of header-filter behavior. Optional. Fields: `defaultOperator?: FilterOperator`, `allowOperators?: readonly FilterOperator[]`, `defaultCaseSensitive?: boolean`, `commitMode?: 'live' \| 'blur'`. Setting `column.filter` without `column.headerFilter: true` still counts as opt-in. `commitMode` needs `@gridforge/react-pro`; without it the grid-level value applies and a development message is logged. With the package, `commitMode` fires the license gate. |
| `size` | `number` | Base width in pixels (used with layout and resize). |
| `minSize` | `number` | Minimum width for resize. |
| `maxSize` | `number` | Maximum width for resize. |

**Typed column example** using the public API:

```tsx
import type { GridColumn } from '@gridforge/react';

type Row = {
  id: number;
  name: string;
  amount: number;
  status: string;
};

const columns: GridColumn<Row>[] = [
  {
    id: 'name',
    accessorKey: 'name',
    header: 'Name',
    sortable: true,
    headerFilter: true,
    size: 180,
    minSize: 120,
  },
  {
    id: 'amount',
    accessorKey: 'amount',
    header: 'Amount',
    sortable: true,
    size: 140,
    maxSize: 240,
    meta: { format: { type: 'currency', currency: 'USD', precision: 2, locale: 'en-US' } },
  },
  {
    id: 'status',
    accessorKey: 'status',
    header: 'Status',
    pinned: 'right',
    size: 140,
  },
];
```

### GridConfig

```ts
config?: {
    editing?: {
    enabled: boolean;
    mode?: 'inline';
      activation?: ('double-click' | 'single-click' | 'enter' | 'typing')[];  // typing = any printable key on focused editable cell
      editStartMode?: 'select-all' | 'caret-end';  // default 'select-all'; typing activation ignores this
    validators?: Validator[];
    cancelOnEscape?: boolean;  // optional, default true
    clearBehavior?: {
      // Both keys gated by 'typing' in `activation`. Without 'typing', both are no-ops.
      backspace?: 'none' | 'clear';  // default 'clear' — enter edit + clear value; 'none' enters edit + keeps value
      delete?: 'none' | 'clear';     // default 'clear' — enter edit + clear value; 'none' enters edit + keeps value
    };
    dateLike?: {
      // datetime always shows Apply/Cancel (hardcoded; no prop to disable).
      dateCommitMode?: 'immediate' | 'apply'; // default 'immediate'
      timeCommitMode?: 'immediate' | 'apply'; // default 'immediate'
    };
    changedCells?: {
      highlight?: boolean;  // default true; false hides only the changed-cell background (cells are still tracked)
    };
  };
  selection?: {
    /** Default: 'single' */
    cell?: 'none' | 'single' | 'multi';
    /** Default: 'none' (checkbox-only; Pro enforced) */
    row?: 'none' | 'single' | 'multi';
  };
  navigation?: {
    enabled?: boolean;   // default true; false disables grid keyboard focus moves (not Enter-to-edit); see Keyboard shortcuts
    skipNonEditable?: boolean;   // default true; applies when isCellEditable is provided; Tab, Enter, arrows
    arrowKeyBehavior?: 'stay' | 'wrap';  // default 'stay'; arrow keys at boundaries
    enterEdgeBehavior?: 'stay' | 'wrap-next-column';  // default 'stay'; Enter vertical, column boundary only
    tabEdgeBehavior?: 'stay' | 'wrap-next-row';  // default 'wrap-next-row'; Tab horizontal, row boundary only
  };
  virtualization?: {
    enabled?: boolean;                     // OMIT to let the grid decide (see below); an explicit value always wins
    rowVirtualizationThreshold?: number;   // default 50 — auto-enable when rowCount exceeds this
    overscan?: number;                     // default 10; rows rendered above and below the visible rows; 0 = none (rows can briefly show the previous row's text while scrolling)
  };
  columnVirtualization?: {
    enabled?: boolean;                // OMIT to let activationColumnCount decide (default); true behaves the same (it does not bypass the threshold); false never windows (absolute opt-out)
    overscan?: number;                // default 6; columns rendered each side of the visible window; out-of-bounds values treated as 0
    activationColumnCount?: number;   // default 20; window is narrowed only when the scrollable (unpinned) column count >= threshold (non-positive values disable the threshold)
  };
  layout?: {
    mode?: 'fit-content' | 'fill-last-column' | 'fill-all-columns' | 'fill-specific-column';
    fillColumnId?: string;  // when mode is 'fill-specific-column'
    rowHeight?: number;     // px, every render path; OMIT to use the theme / density row height
    headerHeight?: number;  // px, every render path; OMIT to let a wrapped header grow to its text; an explicit value is the exact header height (wrapped text beyond it is clipped)
  };
  columnResize?: {
    enabled?: boolean;   // default true; gates drag-resize and Alt+Left/Right keyboard step
    minWidth?: number;  // default 40
    autoSize?: boolean;  // default true; when false, double-click handle and autoSizeColumn/autoSizeColumns ref methods are no-ops (drag-resize and keyboard step remain, gated by `enabled`)
  };
  columnReorder?: {
    enabled?: boolean;   // default FALSE (opt-in at v1); master switch for the drag gesture, the Ctrl+Shift+Left/Right keyboard binding, and the imperative setColumnOrder API
  };
  sorting?: {
    enabled?: boolean;     // default true; master switch — when false, all columns become non-sortable regardless of per-column `sortable`
    multiColumn?: boolean; // default true; when false, shift+click behaves like a plain click (programmatic setSortModel still accepts multi-entry models)
  };
  undoRedo?: {
    enabled?: boolean;  // default true; master switch for the dispatch seam, keyboard bindings (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z), and ref methods (undo/redo/canUndo/canRedo)
    depth?: number;     // default 50; per-direction cap. Negative/zero/non-finite coerced to default; values above 1000 clamped to the soft cap. One paste gesture is one entry regardless of cell count.
  };
  fillHandle?: {
    enabled?: boolean;  // default true; master switch for the drag-to-fill handle (Pro, needs `@gridforge/react-pro`: without it this block is accepted and does nothing, and development builds log one console warning per tab session; explicit `'fillHandle'` license-violation gate). When false, the handle is never rendered and no fill gesture can initiate. The handle renders for any focused cell or active range, independent of `selection.cell` mode. v1 ships Path A (repeat-only); series detection (Path B) is deferred.
  };
  quickFilter?: {
    enabled?: boolean;  // default false (OPT-IN; Basic, ungated) — set `config.quickFilter: { enabled: true }` to activate. While OFF (the default, including when the block is omitted) no filter bar renders, setQuickFilterText/getQuickFilterText + <QuickFilter /> are inert, the predicate passes through, and onQuickFilterChanged never fires. Pro extensions (debounceMs, custom matchers, excludeFromQuickFilter, fuzzy) are planned.
    bar?: boolean;      // default true — when enabled, the grid renders a built-in integrated filter bar (filter icon + `Filter…` placeholder) above the column header. Set false to suppress it and place your own input via <QuickFilter /> / the headless API. No effect when enabled is false.
  };
  /** Pin by column id; merges with per-column `pinned` */
  pinnedColumns?: { left?: string[]; right?: string[] };
  /** Built-in string headers + default ReadOnly/Editable display text only */
  textOverflow?: {
    header?: 'truncate' | 'wrap';  // default truncate
    cell?: 'truncate' | 'wrap';
  };
  formatting?: { defaultLocale?: string };
  accessibility?: {
    label?: string;  // the grid's accessible name (aria-label); omitted when empty or spaces only. WAI-ARIA 1.2 lists an accessible name as required for the `grid` role
  };
  appearance?: {
    showRowHover?: boolean;   // default true
    showCellHover?: boolean;  // default true
    showZebraRows?: boolean; // default false — alternating body cell backgrounds
  };
  /** Built-in strings: basic (default), basic-dark, spreadsheet, spreadsheet-dark, compact, compact-dark */
  theme?: string | GridTheme;
  licenseKey?: string | null;
  // ... other options
}
```

### Ref API

Use a ref to control the grid imperatively:

| Method | Description |
|--------|-------------|
| `focus(rowIndex, columnId)` | Focus a cell |
| `startEdit(rowIndex, columnId)` | Start editing a cell if that cell is editable |
| `cancelEdit()` | Cancel current edit |
| `clearSelection()` | Clear range selection (nothing to clear without `@gridforge/react-pro`) |
| `getSelectedCells()` | Get selected cell positions: the cells of the range, or the focused cell when there is none |
| `getRangeSelection()` | Get current range selection (`null` when there is none, always `null` without `@gridforge/react-pro`) |
| `clearChangedCells()` | Clear the set of cells marked as changed (dirty) |
| `removeChangedCell(rowIndex, columnId)` | Remove one cell from the changed set |
| `scrollToCell(rowIndex, columnId, options?)` | Scroll to a cell |
| `scrollToRow(rowIndex, options?)` | Scroll to a row |
| `scrollToColumn(columnId, options?)` | Scroll to a column |
| `autoSizeColumn(columnId)` | Resize a single column to fit its currently-rendered (visible) content. No-op when `config.columnResize.enabled === false`, when `config.columnResize.autoSize === false`, or when called with the row-selection checkbox column id. |
| `autoSizeColumns(columnIds?)` | Resize many columns to fit their currently-rendered content. With no argument, every visible non-system column is autosized (the row-selection checkbox column is skipped). Pass an array of column ids to limit the set. No-op when `config.columnResize.enabled === false` or when `config.columnResize.autoSize === false`. |
| `setSortModel(model)` | Programmatically replace the sort model with a `SortModelEntry[]` (`null` / `undefined` is a no-op). Unknown column ids and entries with invalid `direction` values are silently filtered. Multi-entry models are applied regardless of `config.sorting.multiColumn` (that flag gates user gestures only). Fires `onSortChanged` if the resulting model differs structurally from the previous one. |
| `getSortModel()` | Read the current sort model as a fresh, priority-ordered `SortModelEntry[]`. The first entry is the highest-priority sort key; subsequent entries are tie-breakers. |
| `setColumnOrder(order)` | Programmatically replace the column order with a `string[]` of column ids (`null` / `undefined` is a no-op; empty array `[]` resets to the natural column-prop order). Unknown ids and the system column `__gf_row_select__` are silently filtered. Omitted-but-extant ids are appended in their natural array-order positions. Structurally-equal payloads (post-filter) are runtime no-ops. Runtime no-op when `config.columnReorder.enabled === false`. Fires `onColumnOrderChanged` if the resulting order differs structurally from the previous one; clears the active cell range on commit (matches pin/unpin behavior). |
| `getColumnOrder()` | Read the current visible column order as a fresh `string[]` in left-to-right order. Includes `__gf_row_select__` at its leftmost position when row selection is on. When the column order has not been mutated, returns the natural column-prop order with the system column prepended. Never returns `null` / `undefined`. |
| `setFilterModel(tree)` | Programmatically replace the header-filter model with a `FilterExpression` tree. A tree that ORs different columns is Pro. Mirrors `setSortModel`: `null` / `undefined` is a no-op; a no-op when `config.headerFilter.enabled === false`; bare-leaf roots are wrapped as `{ type: 'and', children: [leaf] }`; leaves with an unknown `columnId`, an unregistered `operator`, or an operator not valid for the column's type axis are silently dropped. Fires `onFilterChanged` if the resulting model differs structurally. See "Header filter" below. |
| `getFilterModel()` | Read the current header-filter model as a fresh deep clone of the `FilterExpression` tree. Mutating the return value does not affect internal state. Returns a fresh empty tree (`{ type: 'and', children: [] }`) when the master switch is off; never returns `null` / `undefined`. |
| `setQuickFilterText(text)` | Set the quick-filter (global search) query (Basic, ungated). An empty string (`''`) clears it. The text is stored verbatim — trimming / case-folding happen at match time. No-op when `config.quickFilter.enabled === false`. SEPARATE from `setFilterModel`; never touches the column-filter model. Fires `onQuickFilterChanged` on a committed change. See "Quick filter (global search)" above. |
| `getQuickFilterText()` | Read the current quick-filter query verbatim (Basic, ungated). Returns `''` when no query is active or when `config.quickFilter.enabled === false`. SEPARATE from `getFilterModel`. |
| `undo()` | Undo the most recent cell-mutating gesture (cell-edit, paste, cut, boolean direct-toggle). Returns `true` if a mutation was undone; `false` on empty undo stack or when `config.undoRedo.enabled === false`. Never throws. Replays the recorded `prevValue` for each tuple via `onCellChange` and restores focus to the first affected cell. See [Undo / Redo (Basic)](#undo--redo-basic). |
| `redo()` | Redo the most recently undone mutation. Returns `true` if a mutation was redone; `false` on empty redo stack or when `config.undoRedo.enabled === false`. Never throws. |
| `canUndo()` | Pure read of undo-stack non-emptiness. Returns `false` when `config.undoRedo.enabled === false`. No side effects. Useful for enabling/disabling consumer-side undo buttons. |
| `canRedo()` | Pure read of redo-stack non-emptiness. Returns `false` when `config.undoRedo.enabled === false`. No side effects. |
| `export(options)` | Export the rows the grid shows, in displayed order (`exportedRows: 'all'` for every row in data order). CSV (Basic); Excel/PDF require Pro license. |

Cells are marked as “changed” when their value is committed and differs from the previous value (e.g. after edit or paste). Use `clearChangedCells` or `removeChangedCell` to reset dirty state (e.g. after saving).

The changed cell's background (`.gf-cell-changed`, theme token `cellBackgroundChanged`) is on by default. Set `config.editing.changedCells.highlight: false` to hide it: the class `gf-cell-changed` is then not set on any cell (so your own CSS on that class stops applying too). The cells are still tracked, so `clearChangedCells`, `removeChangedCell`, undo / redo of the marker and the `isChanged` flag passed to `renderCell` work as before, and setting `highlight` back to `true` shows the cells that changed meanwhile.

## Export

Export grid data with the ref API:

```tsx
const gridRef = useRef<GridRef>(null);
// ...
await gridRef.current?.export({ format: 'csv' });
```

The file holds the rows the grid shows: rows hidden by a filter are left out, and rows are written in
the order they are displayed after sorting. With no sort and no filter, every row is written in data order.
After `setFilterModel` or `setSortModel`, call `export` once the grid has re-rendered; a call in the same
handler still writes the previous rows.

To write every row in data order instead, set `exportedRows: 'all'` (the default is `'filteredAndSorted'`).
It can be set at three levels; the most specific one wins:

```tsx
<GridForge
  config={{
    export: {
      exportedRows: 'all', // every format
      csv: { exportedRows: 'filteredAndSorted' }, // overrides it for CSV
    },
  }}
/>

// One call overrides both settings, for example from your own "Export shown rows" button:
await gridRef.current?.export({ format: 'csv', exportedRows: 'filteredAndSorted' });
```

The per-format blocks are `config.export.csv`, `config.export.xlsx` (for `format: 'excel'`) and
`config.export.pdf`. `xlsx` and `pdf` are also the Pro opt-ins: `true` or an object opts the format in,
so `pdf: { exportedRows: 'all' }` enables PDF export as well.

CSV export is built in and needs no opt-in. Excel (`.xlsx`) and PDF export are Pro features (see the
[Pro README](../react-pro/README.md#export-excel-and-pdf-pro)). Without `@gridforge/react-pro`,
`export({ format: 'excel' | 'pdf' })` resolves to `{ success: false, error: 'Excel export requires GridForge Pro' }` (or `PDF`).

The export configuration types (`ExportConfig`, `ExportFormatConfig`, `ExportedRows`, `ExportFormat`, `ExportOptions`, `ExportProgress`, `ExportContext`, `ExportResult`, etc.) are exported from `@gridforge/react`. The concrete exporter classes (`ExportManager`, `CsvExporter`, `ExcelExporter`, `PdfExporter`) are intentionally **not** part of the public API — use the ref method instead. If you need a custom export pipeline that GridForge doesn't support, build it from raw row data outside the grid.

## Formatting

Formatting fundamentals are part of the **Basic** tier. Use a single `meta.format` object: optional `type` (built-in), optional `display` / `parse` (custom), plus locale/precision options. Set `config.formatting.defaultLocale` for inherited locale.

### Basic formats

Set `meta.format` on a column to use built-in formatting and parsing:

| Type       | Description                    | Stored value example |
|-----------|--------------------------------|----------------------|
| `number`  | Locale-aware number            | `1234.5`             |
| `currency`| Locale + ISO currency code     | `99.99`              |
| `percent` | Percent display (0.5 → 50%)    | `0.5` (decimal)      |
| `date`    | Date only                      | `Date` or timestamp  |
| `datetime`| Date and time                  | `Date` or timestamp  |
| `time`    | Time only                      | `Date` or timestamp  |
| `boolean` | Checkbox read/edit for recognized values; raw text if invalid | `true` / `false`     |

Example:

```tsx
const columns = [
  { id: 'amount', accessorKey: 'amount', header: 'Amount', meta: { format: { type: 'number', precision: 2, locale: 'en-US' } } },
  { id: 'rate', accessorKey: 'rate', header: 'Rate', meta: { format: { type: 'percent', locale: 'en-US' } } },
  { id: 'active', accessorKey: 'active', header: 'Active', meta: { format: { type: 'boolean' } } },
];
```

- **Percent**: Stored value is a decimal (e.g. `0.5` for 50%). Display uses `Intl` percent formatting. Parsing divides the entered number by 100 (e.g. user types `50` → stored `0.5`).
- **Boolean**: For **recognized** boolean-like values (`true`/`false`, `1`/`0`, `'true'`/`'false'`/`'1'`/`'0'`/`'yes'`/`'no'`, case-insensitive strings), **read mode** and **edit mode** both use a **checkbox** (`isCellEditable=true` cells toggle directly in normal state; non-editable cells show disabled checkbox). **Null**, **undefined**, and **empty string** show an **unchecked** checkbox. **Unrecognized** values (e.g. `'maybe'`, `2`) show **raw text**—never a checkbox—so bad data stays visible. **Edit mode** commits checked → `true`, unchecked → `false` (nullish/unknown open unchecked). Parser for typed commits and paste accepts only `true`/`false`, `yes`/`no`, `1`/`0` (case insensitive); empty → `null`; invalid → `null`. **Copy** and **export** use the same display pipeline as the grid (`format.type` boolean rules / `format.display` when set).
- **Currency**: If `currency` is omitted, formatting defaults to `USD`.

**`datetime` and `time` hour display** (`meta.format`):

- Omit both `hour12` and `hourCycle` — `Intl` uses the effective locale’s default (e.g. `en-US` often shows 12-hour with AM/PM; `de-DE` typically uses 24-hour).
- `hour12: true` or `false` without `hourCycle` — applies a deterministic cycle: `true` → `h12`, `false` → `h23`.
- `hourCycle: 'h11' | 'h12' | 'h23' | 'h24'` — explicit override; if both `hour12` and `hourCycle` are set, **`hourCycle` wins** for the Intl options (avoid relying on conflicting combinations).

Use `config.formatting.defaultLocale` so columns without a `locale` inherit it:

```tsx
config={{ formatting: { defaultLocale: 'de-DE' } }}
```

Parsing behavior is shared across typed edit commits and paste:

- Built-in parsing for `number` / `currency` uses numeric parsing: empty or whitespace-only input -> `null`; text with no number in it -> `undefined`, which keeps the cell's current value (a custom `format.parse` / column `parser` can return `undefined` for the same effect; on a time column the built-in parser still reads the text)
- An emptied `number` / `currency` / `percent` cell is passed to your validators and `onCellChange` as `null`
- In a column with no `cellType`, `format.type` or `format.parse`, a cell that held a number when it was edited, pasted into or cut stays a number cell after it is emptied: the editor filters letters, the cell is right aligned and typed digits are stored as a number. The grid remembers this per cell, in memory, for its own lifetime; a cell that held text is not affected
- `minValueValidator` / `maxValueValidator` accept an empty cell (`null`); use `requiredValidator` to refuse it
- `percent` parsing divides by 100; empty input -> `null`, text with no number -> `undefined` (keeps the value)
- `boolean` parsing accepts `true/false`, `yes/no`, `1/0`; empty or invalid → `null`
- `date` / `datetime` / `time` parsing uses `Date(...)` conversion (locale-sensitive input strings may vary by environment)

### Custom `format.display` and `format.parse`

Optional hooks on **`meta.format`** (Basic). They receive a small **`FormatContext`** (`rowIndex`, `columnId`, `row`, `column`, `locale`—whichever the grid has at hand). Both the `ColumnFormat` and `FormatContext` types are exported from `@gridforge/react`:

```tsx
import type { ColumnFormat, FormatContext } from '@gridforge/react';

meta: {
  format: {
    type: 'number',
    display: (value, _ctx: FormatContext) =>
      value == null ? '' : String(value).toUpperCase(),
    parse: (input, _ctx: FormatContext) => input?.trim() ?? null,
  } satisfies ColumnFormat,
}
```

**Precedence:** `formatPreset` (merged into `meta.format` at runtime) wins over column `format` fields. Otherwise: **`format.display`** overrides built-in **`format.type`** for display; **`format.parse`** overrides the built-in parser for that type. The same resolved display is used for **cells, copy, and export**; the same resolved parse is used for **edit commit and paste**.

**No-op sessions (custom `format.parse` and built-in parsers):** If the user opens edit and leaves (blur, Enter, Tab) **without changing the editor text**, the grid treats the session as a **no-op**: the stored value is kept, **`onCellChange` is not called**, and the cell is **not** marked changed—even when `format.parse(initialText)` would normalize differently (e.g. case). When the user **does** change the buffer, `format.parse` runs as usual and may commit a normalized value. **Paste** uses the same **meaningful equality** rule as commits (`valuesEqual`): if the parsed pasted value equals the current stored value, **`onCellChange` is skipped** and the cell is **not** marked changed.

### Per-column text alignment

GridForge auto-derives per-cell text alignment from `meta.format.type`:

| `format.type` | Default alignment |
|---|---|
| `'number'` / `'currency'` / `'percent'` | right |
| `'date'` / `'datetime'` / `'time'` | right |
| `'text'` | left |
| anything else (or no `format`) | right |

To override the default, set `meta.align`:

```tsx
const columns = [
  // Center-align a status column even though the auto-derivation would left-align it.
  { id: 'status', accessorKey: 'status', meta: { format: { type: 'text' }, align: 'center' } },

  // Right-align an ID column even though it's text.
  { id: 'id', accessorKey: 'id', meta: { format: { type: 'text' }, align: 'right' } },
];
```

`meta.align` accepts `'left' | 'right' | 'center'` (physical values, LTR-anchored). RTL support and logical aliases (`'start' | 'end'`) are deferred to a future release. The alignment override is also surfaced through CSV / Excel / PDF export.

## Editors

Each column's editor is resolved independently from its data type (`meta.format.type`). When `meta.editor` is set on a column, that editor is used; otherwise GridForge falls back to the default editor for the format type. Read view follows the editor type for the checkbox-or-not decision: editor `'checkbox'` renders a checkbox; everything else renders formatted text via the format's display formatter.

### Default editor by format type

| `meta.format.type` | Default editor |
|---|---|
| `'boolean'` | `'checkbox'` |
| `'date'` / `'datetime'` / `'time'` | matches |
| `'text'`, `'number'`, `'currency'`, `'percent'`, anything else | `'text'` |

### Editor types in this release

- `'text'` — single-line text editor (default for most formats).
- `'date'` / `'datetime'` / `'time'` — calendar/clock pickers (paired with the same format types).
- `'checkbox'` — checkbox read + edit view with configurable `checkedValue` / `uncheckedValue`.

More editor types (`'number'`, `'largeText'`, `'select'`, `'rich-select'`, `'searchable-select'`, etc.) will be added additively.

### Overriding the default editor

`meta.editor` accepts a shorthand string id or a descriptor object:

```tsx
// Shorthand — treat the boolean column as a text input instead of a checkbox.
{ id: 'active', accessorKey: 'active', meta: { format: { type: 'boolean' }, editor: 'text' } }

// Descriptor — checkbox editor on a non-boolean column with custom values.
{
  id: 'status',
  accessorKey: 'status',
  meta: {
    editor: {
      type: 'checkbox',
      checkedValue: 'Y',
      uncheckedValue: 'N',
    },
  },
}
```

### Checkbox config

| Field | Default | Behavior |
|---|---|---|
| `checkedValue` | `true` | Value written to the cell when toggled on. |
| `uncheckedValue` | `false` | Value written to the cell when toggled off. |
| `caseSensitive` | `true` | When both `checkedValue` and the cell value are strings, controls case-folded matching. Has no effect on non-string values. |

**Read view rule.** When the editor is checkbox, the cell ALWAYS renders a checkbox, ticked or not:

- Cell value matches `checkedValue` → render checkbox **CHECKED**.
- Anything else (`uncheckedValue`, or a value out of spec such as formula text `=A1`, including `null` / empty) → render checkbox **UNCHECKED**. There is no third (indeterminate) state.

When the cell is editable, clicking an unticked out-of-spec checkbox commits `checkedValue` (the original value is replaced; `Ctrl+Z` / `Cmd+Z` brings it back), and a subsequent click commits `uncheckedValue`.

Editor wins over `formatPreset: 'badge'` in both states. If you want badge styling to remain visible for some values, don't combine `editor: 'checkbox'` with `formatPreset: 'badge'` on the same column.

Matching is **strict equality** by default. For boolean columns, only literal `true`/`false` match the defaults — values like `1`, `'yes'`, etc. render unticked. To accept multi-representation data, either normalize at the source or set explicit `checkedValue` / `uncheckedValue`:

```tsx
// Accept 'YES'/'NO' (any case) on a string column with checkbox UX.
meta: {
  editor: {
    type: 'checkbox',
    checkedValue: 'YES',
    uncheckedValue: 'NO',
    caseSensitive: false,
  },
}
```

### Writes always emit the configured value

Toggling the checkbox writes `checkedValue` / `uncheckedValue` verbatim. A `'Y'`/`'N'` configured column gets `'Y'` or `'N'` back via `onCellChange` — not the raw boolean.

### Boolean-format columns: built-in validation

Columns with `meta.format.type: 'boolean'` automatically get the built-in `booleanValueValidator` prepended to their column validators. The validator accepts `true`, `false`, `null`, `undefined`; anything else fails with `"Value must be true or false"`.

The boolean parser (`parseValue('aref', 'boolean')`) preserves unrecognized typed input as a string rather than coercing to `null`, so the validator can detect "the user typed garbage on a boolean column" and surface the error. Combined: typing `'yes'` or `'true'` commits as `true` (parser normalizes); typing `'aref'` keeps the editor open with the validation error.

This auto-attach is invisible for the standard checkbox editor (the BooleanEditor only emits `true`/`false`/configured values). It only surfaces when the editor is overridden to text:

```tsx
{ id: 'flag', accessorKey: 'flag', meta: { format: { type: 'boolean' }, editor: 'text' } }
// ↑ user typing must produce true / false / yes / no / 1 / 0 (boolean parser) — anything else fails validation.
```

## Selection

Focus and selection are separate:

- **Focus always exists** for keyboard navigation and editing.
- **Selection** is configurable via `config.selection`.

```ts
selection?: {
  cell?: 'none' | 'single' | 'multi'  // default 'single'; 'multi' is Pro (needs @gridforge/react-pro)
  row?: 'none' | 'single' | 'multi'   // default 'none' (checkbox-only)
}
```

Behavior:

- `cell: 'none'` -> range visuals disabled; focus/navigation/editing still work.
- `cell: 'single'` -> single focused cell (no range).
- `cell: 'multi'` -> rectangular range (Shift+click/drag/Shift+Arrow). **Pro:** needs `import '@gridforge/react-pro'`. Without the package the grid accepts `'multi'` and behaves exactly as with `'single'` (no range; one console warning per tab session in development builds).
- `row: 'none'` -> no checkbox column.
- `row: 'single'` / `row: 'multi'` -> row selection via checkbox column. `row: 'multi'` adds a header select-all checkbox. Both single and multi are available in Basic. The checkboxes are named for screen readers (`Select all rows`, `Select row <first cell text>`); see "ARIA grid pattern".

## Column layout modes

GridForge supports multiple layout strategies:

- Pinned column widths
- Fill last column
- Fill all columns
- Fill specific column
- Fit-content layout

Columns can also be resized interactively via drag handles (Basic tier). Configure with `config.columnResize` (e.g. `enabled`, `minWidth`) and optional column `size`, `minSize`, `maxSize`.

**Column autosize** (Basic tier) fits a column to its currently-rendered content. **Double-click** the column-header resize handle to autosize that column, or call the imperative ref methods `gridRef.current.autoSizeColumn(columnId)` / `gridRef.current.autoSizeColumns(columnIds?)` (omit the argument to autosize every visible non-system column). Measurement is visible-rows-only and runs against the rendered DOM, so custom cell renderers are honored; the cell currently being edited (if any) is skipped. Each pinned pane (left / center / right) is measured independently. Results are clamped against the column's `minSize` / `maxSize` and `config.columnResize.minWidth` and write through the same width channel as drag-resize. Both the double-click trigger and the ref methods are no-ops when `config.columnResize.enabled === false`. Set `config.columnResize.autoSize: false` (default `true`) to opt out of autosize specifically — drag-resize and the `Alt+Left` / `Alt+Right` keyboard step continue to work, gated independently by `config.columnResize.enabled`.

## Fixed (pinned) columns

In API and types, columns are **pinned** using the property name **`pinned`**: set `pinned: 'left'` or `pinned: 'right'` on a `GridColumn`.

You can declare pins in either or both of these ways (they are merged):

1. **Per column** — `pinned: 'left' | 'right'` on the column definition.
2. **Global lists** — `config.pinnedColumns: { left?: string[]; right?: string[] }` with **column ids** (same ids you use with `getCellValue` / `onCellChange`).

```tsx
<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  config={{
    pinnedColumns: { left: ['id', 'name'], right: ['status'] },
    layout: { mode: 'fill-last-column' },
  }}
/>
```

```tsx
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID', size: 72, pinned: 'left' },
  { id: 'name', accessorKey: 'name', header: 'Name', size: 160 },
  // …scrollable columns…
  { id: 'status', accessorKey: 'status', header: 'Status', size: 120, pinned: 'right' },
];
```

**Behavior:** Left-pinned columns stay on the left, right-pinned on the right, while the **middle** section scrolls horizontally when the sum of column widths exceeds the grid viewport. Pins work with **virtualization**, **sorting**, and **layout** modes (`fit-content`, fill modes, etc.); total width still follows `size` and resize like unpinned columns.

## Text overflow (header / cell)

For **built-in** headers (string `header` on the column def) and **default** body cells (`ReadOnlyCell` / `EditableCell` display mode — not custom `renderCell`), GridForge defaults to **single-line truncation** with ellipsis when the column is narrow. Full text is exposed on **`title`** for hover in truncate mode.

These two cells show a value whose first non-space character is `=` (unevaluated formula text) as is, without calling their `formatter` prop, unless `formatOptions.display` is set; then the formatter runs and `display` receives the text. Inside `GridForge` this is how a formula that does not evaluate shows its literal string in a column with a number, currency, percent, date, datetime or time format (not yet in a column with a format preset or in a checkbox column). If you render either cell yourself, outside `GridForge`, with your own `formatter`, a `=…` value is shown as text.

- **Grid default:** `config.textOverflow?: { header?: 'truncate' | 'wrap'; cell?: 'truncate' | 'wrap' }` — omitted keys default to **`truncate`**.
- **Per-column override:** `column.meta.textOverflow` with the same shape; **per-axis** values override `config.textOverflow` for that column.

**Custom `renderCell`**, **custom `renderHeader`** and **`header` as a function** (a header renderer) follow the same setting as built-in text: with `truncate` they stay on one line with an ellipsis, with `wrap` they wrap and the row or header grows to fit (rows above the virtualization threshold do not grow yet). An explicit `config.layout.headerHeight` is the exact header height instead: the header does not grow past it. The ellipsis applies to inline content such as text or a `<span>`; content in its own flex or inline-block box is clipped at the edge instead.

## Sorting (Basic)

Columns are **sortable by default** when the sort feature is enabled (`config.sorting.enabled !== false`, the default). Set `sortable: false` on a column to exclude it from sort (e.g., action columns, checkbox columns). In unformatted columns number values and formula results sort by value (`0.25`, `0.5`); strings keep the natural text order. With formulas on, a formula column sorts by its results; a `sortingFn` function still receives the stored formula text, while a comparator key compares the results. Sorting works with virtualization, pinned columns, custom headers, and the header filter (filter applies first, then sort). Tier-independent — no license gate.

**Edits do not re-sort.** An edit, paste, cut, fill or undo made in the grid keeps the current row order: the edited row stays where it is, even if its new value would sort elsewhere, until the sort is applied again. This matches AG Grid, Handsontable, Google Sheets and Excel. The sort is applied again when:

- the sort changes (a header click, Shift+click or `setSortModel`);
- the header filter or the quick filter changes;
- the number of rows changes;
- your app replaces its data on its own: a new `rows` array, or, when `rows` is a count, a new `getCellValue` function.

The grid tells its own changes from yours by the values: it remembers the cells it wrote, and a data change in which those cells hold the written values (applied at once, after an async save or in a transition) keeps the order. A data change that does not (an edit you rejected, new data, or a value you stored differently from what the grid wrote, such as trimmed text) re-sorts. With `rows` as a count, a new `getCellValue` on every render makes every unrelated re-render of your component re-sort; keep it stable (`useCallback`).

```tsx
const columns = [
  { id: 'name', header: 'Name' },                    // sortable (default)
  { id: 'amount', header: 'Amount' },                // sortable (default)
  { id: 'actions', header: '', sortable: false },    // explicit opt-out
];
```

### Single-column sort

A plain header click cycles `none → asc → desc → none`. Only one column participates at a time; clicking a different sortable header replaces the sort.

### Multi-column sort

**Shift+click** a sortable header to append it to the sort model. The first sorted column is the primary key; subsequent shift-clicked columns are tie-breakers in the order they were added. Shift-clicking a header that is already in the model cycles `asc → desc → remove`. When more than one column participates, a small **priority badge** (`<span class="gf-sort-priority">`) renders inside the existing `.gf-sort-indicator` to show each column's position in the model. Style the badge via the CSS variables `--gf-sort-priority-bg` and `--gf-sort-priority-text` (theme tokens supply the fallback).

```tsx
<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  onSortChanged={(next, prev) => console.log('sort changed', { next, prev })}
/>
```

### Comparators

Each sortable column resolves its comparator from `meta.format.type` by default:

- `string` (or unset): built-in `'alphanumeric'`
- `number` / `currency` / `percent`: built-in `'basic'`
- `date` / `datetime` / `time`: built-in `'datetime'`
- `boolean`: GridForge `'gridforgeBoolean'` (orders `false < true`, with `null` / `undefined` last for deterministic anchoring)

Override the default with **`column.sortingFn`**, which accepts either a `SortingFn<TData>` function, a built-in key (`'alphanumeric'`, `'basic'`, `'datetime'`, `'text'`, `'textCaseSensitive'`, `'alphanumericCaseSensitive'`), or the GridForge custom key `'gridforgeBoolean'`.

```tsx
const columns: GridColumn<Row>[] = [
  { id: 'name', header: 'Name', sortable: true /* alphanumeric */ },
  { id: 'amount', header: 'Amount', sortable: true, meta: { format: { type: 'currency' } } /* basic */ },
  { id: 'createdAt', header: 'Created', sortable: true, meta: { format: { type: 'datetime' } } /* datetime */ },
  { id: 'active', header: 'Active', sortable: true, meta: { format: { type: 'boolean' } } /* gridforgeBoolean */ },
  {
    id: 'priority',
    header: 'Priority',
    sortable: true,
    sortingFn: (a, b, columnId) => {
      const order = ['low', 'medium', 'high'];
      return order.indexOf(a.getValue(columnId) as string) - order.indexOf(b.getValue(columnId) as string);
    },
  },
];
```

### Config: master switch and gesture gate

```tsx
<GridForge
  config={{
    sorting: {
      enabled: true,       // master switch — false disables all sort UI globally
      multiColumn: true,   // gesture gate — false makes shift+click behave like a plain click
    },
  }}
  /* ... */
/>
```

- `config.sorting.enabled === false` makes every column non-sortable regardless of per-column `sortable: true`. The `aria-sort` attribute and the click handler are removed.
- `config.sorting.multiColumn === false` only gates the **shift+click gesture** — programmatic `setSortModel` still accepts multi-entry models.

### Programmatic API

```tsx
const gridRef = useRef<GridRef>(null);

// Apply a multi-column sort regardless of `multiColumn` gesture gate.
gridRef.current?.setSortModel([
  { columnId: 'region', direction: 'asc' },
  { columnId: 'revenue', direction: 'desc' },
]);

// Read the current model in priority order.
const current = gridRef.current?.getSortModel(); // SortModelEntry[]

// Clear the sort.
gridRef.current?.setSortModel([]);
```

`setSortModel` silently filters entries with unknown column ids or invalid `direction` values; `null` / `undefined` is a no-op.

### `onSortChanged` callback

`onSortChanged?(newModel, prevModel)` fires for both user gestures and programmatic writes. It does **not** fire on initial mount, and it does **not** fire for structurally-equal no-op transitions (e.g. setting the same model again). Each entry is `{ columnId: string; direction: 'asc' | 'desc' }`.

## Column reordering (Basic)

Column reordering ships in the **Basic** tier and is **opt-in** at v1 launch: set `config.columnReorder.enabled: true` to activate the drag gesture, the `Ctrl+Shift+Left` / `Ctrl+Shift+Right` keyboard binding, and the imperative `setColumnOrder` API. Default is `false` because reorder mutates layout, clears the active cell range on commit, and may auto-pin / auto-unpin columns when a drag crosses a pinned-pane boundary — opt-in is safer than the sorting default-true precedent.

```tsx
<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  config={{ columnReorder: { enabled: true } }}
  onColumnOrderChanged={(newOrder, prevOrder) => {
    // newOrder / prevOrder are column-id arrays in left-to-right visible order.
    // __gf_row_select__ is included at index 0 when row selection is on.
    console.log('column order changed', { newOrder, prevOrder });
  }}
/>
```

### Drag-to-reorder

Press on a column header, drag at least 5px (the click-vs-drag threshold), and release past another column's midpoint to commit the new order. A body-level ghost overlay (`.gf-drag-overlay`) follows the pointer; a 2px insertion-line drop indicator (`.gf-drop-indicator`) marks the predicted drop position; the source header dims to 50% opacity (`.gf-column-drag-source`). All three classes are public override surfaces.

- **ESC during drag**, **`pointercancel`**, and **`pointerup` outside the grid** all cancel without commit — the source header returns to its original position; `onColumnOrderChanged` does NOT fire; the cell range selection is preserved.
- **Auto-scroll** fires when the pointer comes within 30px of the center pane's left or right edge during a drag; speed is linear with distance from the edge.
- A press-and-release on the header **without** crossing the 5px threshold is treated as a click — the existing sort behavior fires normally and no reorder commits.

### Auto-pin / auto-unpin on cross-pane drop

A drop that crosses a pinned-pane boundary moves the column into the target pane in the same commit as the order change:

- Drop a scrollable column into the left pane → the column is pinned left.
- Drop a left-pinned column into the center pane → the column is unpinned.
- Drop across both pinned panes (left ↔ right) → the column is pinned on the other side.

The drop decides the column's pane over the consumer's pin from either source, `config.pinnedColumns` or `column.pinned`. No prop is changed: the grid keeps the user's choice in internal state and never writes to `config.pinnedColumns` or the column objects. That choice holds across re-renders while the consumer's pins give that column the same pane as at the drop. When a later consumer change (`column.pinned` or the column's `config.pinnedColumns` entry) gives it a different pane, the newest change wins: the column moves to that pane and the drag no longer applies to it. To keep a column in its pane, set `column.reorderable: false` (see below); the column then cannot be dragged.

Pinned membership after the drop is observable via the engine-derived pinned partitioning; `onColumnOrderChanged.newOrder` reflects the new visible sequence. There is no `pinnedBoundary` runtime knob at v1 — auto-pin / auto-unpin is the single semantic. A `'auto-pin' | 'forbid'` knob is planned as a post-launch extension.

### Keyboard reorder (`Ctrl+Shift+Left` / `Ctrl+Shift+Right`)

With a column header focused, `Ctrl+Shift+Right` (or `Cmd+Shift+Right` on macOS) swaps the focused column with the next reorderable column to its right within the same pane; `Ctrl+Shift+Left` mirrors. DOM focus follows the moved column so successive keypresses keep moving it. At the first or last reorderable position within the pane the keypress is a no-op (no commit, no callback, no `preventDefault`). The keyboard binding does NOT cross pane boundaries — use the drag gesture to move a column between scrollable and pinned panes. Satisfies WCAG 2.5.7 (Single Pointer Gestures, Level AA) as the keyboard alternative to the drag gesture.

### Per-column opt-out (`column.reorderable: false`)

```tsx
const columns: GridColumn<Row>[] = [
  { id: 'id', accessorKey: 'id', header: 'ID' },
  // The Email column cannot be drag-moved or keyboard-moved.
  // It IS still accepted in setColumnOrder payloads.
  { id: 'email', accessorKey: 'email', header: 'Email', reorderable: false },
  { id: 'name', accessorKey: 'name', header: 'Name' },
];
```

Default is `true`. Programmatic API is not gated by per-column flags (matches the `sortable` / `resizable` precedent).

### System column

The row-selection checkbox column (`__gf_row_select__`, present when `selection.row` is `'single'` or `'multi'`) is fixed at its natural leftmost position via drag, keyboard, and the programmatic API — it cannot be moved. Passing `__gf_row_select__` inside `setColumnOrder` is silently filtered; the engine pipeline keeps the column at index 0.

### Programmatic API

```tsx
const gridRef = useRef<GridRef>(null);

// Replace the visible order. Unknown ids and __gf_row_select__ are silently
// filtered; omitted-but-extant ids are appended in natural array-order positions.
gridRef.current?.setColumnOrder(['email', 'name', 'id']);

// Empty array resets to the natural column-prop order.
gridRef.current?.setColumnOrder([]);

// null / undefined are runtime no-ops.
gridRef.current?.setColumnOrder(null);

// Read the current order as a fresh array. Includes __gf_row_select__ at
// index 0 when row selection is on.
const current = gridRef.current?.getColumnOrder();
```

- Runtime no-op when `config.columnReorder.enabled === false`.
- Structurally-equal payloads (post-filter) are no-ops — `onColumnOrderChanged` does not fire.
- Every commit clears the active cell range selection (matches today's pin/unpin behavior).

### Post-launch extensions

Multi-column drag (Pro), touch-device drag UX, rich keyboard grab-mode with cross-pane reorder, smooth reorder animation, a separate drag-to-pin gesture, and a `pinnedBoundary?: 'auto-pin' | 'forbid'` runtime knob are deferred. A context-menu "Move column left / right" action and a column tool-panel reorder UI are not available yet; the tool-panel UI will consume this feature's imperative API when it lands.

## Column virtualization (Basic)

Column virtualization renders only the horizontally-visible window of columns (plus a configurable overscan and the column currently in active edit) in both the unified header and every body row. It is **automatic** — on by default once the grid has 20 or more scrollable columns, with nothing to opt in to — and tier-independent.

```tsx
// No config needed: 1,000 columns render only the visible window; 15 columns render in full.
<GridForge
  rows={rows}
  columns={manyColumns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
/>
```

### v1 scope — all four Render Paths

Column virtualization activates on **all four Render Paths** at v1: virtualized rows or non-virtual rows, with or without pinned columns. In pinned scenarios (Paths 1 + 4), column-virt activates on the CENTER pane only — pinned-left and pinned-right panes always render their full subsets directly (typical pinned column counts are small; virtualization overhead would exceed benefit). In Path 1 (virtual rows + pinned columns), the dual-axis pin-island case (active edit at a cell that's scrolled away on both axes) keeps the edited cell mounted via the row-pool's `pinnedRowIndex` slot-stealing AND the column-pool's `pinnedColumnId` island reservation, working independently and composing naturally.

The unified-scroll center header structural migration (`<table class="gf-virtualized-header">` → `<div class="gf-unified-header-row">` wrapping `<DivHeaderRows />`) lands on Paths 2 AND 3 regardless of `enabled` — it is a structural change to the layout primitive, not a virtualization-gated branch. Left/right pinned headers retain their `<table>` primitive.

### Activation

Two gates must both be satisfied for the window to narrow:

1. **Master switch:** `config.columnVirtualization.enabled` is not `false`. Omitting it (the default) hands the decision to the threshold below. `enabled: true` behaves exactly like omitting it — it does **not** bypass the threshold. `enabled: false` is an absolute opt-out: every column renders, however many there are.
2. **Threshold gate:** the **scrollable-subset** column count `>= config.columnVirtualization.activationColumnCount` (default `20`). Pinned columns are excluded from that count, so a 50-column grid with two pinned columns is a 48-column decision. Set the threshold to `0` (or any non-positive value) to disable the gate so the window narrows whenever `enabled` is not `false`.

When either gate is unsatisfied, the column-window computation returns a degenerate full window (`columnWindowStart === 0`, `columnWindowEnd === columnCount`, both spacers `0`) and behavior is observationally identical to the disabled state.

### Configuration

```ts
config?: {
  columnVirtualization?: {
    enabled?: boolean;                // default omitted (auto via activationColumnCount; all four Render Paths); true = same; false = absolute opt-out
    overscan?: number;                // default 6; out-of-bounds values treated as 0
    activationColumnCount?: number;   // default 20; non-positive values disable the threshold
  };
};
```

- **`enabled`** — Master switch, as an override. Omitted (the default) or `true`: the threshold decides, so `config.columnVirtualization` may be omitted entirely and wide grids still window. `false`: the feature is dormant at any column count.
- **`overscan`** — Columns rendered to the left of the visible window's first column and to the right of the visible window's last column. Mirrors the row-virtualization convention. Negative or non-integer values are clamped to `0` by the pure helper.
- **`activationColumnCount`** — Threshold below which the window remains the full degenerate window even when `enabled: true`. Guards against unhelpful work on small grids where the spacer-div overhead would outweigh the perf win.

### Active-edit island reservation

When an inline edit is in progress and the edited column would be scrolled outside the natural visible window, the edited column is rendered as a standalone "island" cell at its **true horizontal position** — not by stretching the window to span every intermediate column. This mirrors the row-pool's `pinnedRowIndex` slot-stealing semantics: the pinned position uses one extra render slot at its true coordinate, regardless of how far the user has scrolled. The editor remains mounted and pixel-correct across horizontal scroll. On commit or cancel, the island is released and the next render returns to the natural-window-only shape.

### Auto-scroll, focus, reorder under virtualization

- **Programmatic focus moves** (`scrollToCell`, `scrollToColumn`, post-commit navigate, `Ctrl+Home`/`End`, arrow keys at the window edge) expand the column window to cover the target before applying focus. DOM focus reliably lands on the target cell.
- **Drag-to-reorder** uses a model-driven hit-test (`unifiedLayout.unifiedColumns` + cumulative column offsets) so the drop indicator positions correctly even when the candidate target column is currently virtualized-out. Auto-scroll near pane edges during drag continues to work — the scroll write triggers a window recompute on the next event.
- **Keyboard reorder** (`Ctrl+Shift+Left` / `Ctrl+Shift+Right`) reads the focused header's column id from the model and is unaffected by virtualization.

### Accessibility

ARIA grid invariants are preserved across enabled / disabled / threshold-not-met states:

- `role="grid"` on the grid element; `role="row"` on each rendered row (with pinned columns, on the first pane's part of the row); `role="columnheader"` on header cells; `role="gridcell"` on body cells.
- `aria-colindex` on each rendered cell is **1-indexed against the full visible-column sequence**, not against the rendered window.
- `aria-colcount` on the grid element is the **total column count**, not the rendered count. Cells outside the window are absent from the DOM but counted by `aria-colcount`.
- `aria-rowindex`, `aria-rowcount`, `aria-sort`, `aria-selected` are unaffected.

Spacer `<div>` elements carry no `role`, no `aria-*`, no `data-row-index`, no `data-column-id`, and `pointer-events: none` — they are width-occupiers only and invisible to assistive tech.

### v1 known quirk — autosize is visible-only

Whenever column virtualization is active — by default, once the grid has 20 or more scrollable columns — `gridRef.current.autoSizeColumns()` and `gridRef.current.autoSizeColumn(columnId)` measure only the currently-rendered window. Columns outside the natural window (and not the active-edit island) are not measured and not resized. Single-column autosize for an out-of-window column is a no-op at v1.

Full-grid autosize with a synthetic full-render is deferred to a later release. Consumers needing full-grid autosize at v1 should either set `config.columnVirtualization.enabled: false` or invoke `autoSizeColumn(columnId)` only on columns currently in the visible window.

### What's not included at v1

- Per-column opt-out (no `column.virtualizable?: boolean`).
- Touch-device horizontal-scroll UX beyond the existing pointer-event synthesis.
- ARIA live-region announcements when the column window shifts.

## Undo / Redo (Basic)

Undo / redo ships in the **Basic** tier and is **on by default** — `Ctrl+Z` / `Cmd+Z` reverts the most recent cell-mutating gesture, `Ctrl+Shift+Z` / `Cmd+Shift+Z` re-applies it. Every gesture (cell-edit commit, paste, cut, boolean direct-toggle) produces exactly one undo entry regardless of how many cells it touched, so a single `Cmd+Z` reverts a 10,000-cell paste in one press (well under 500ms for the full restore). Tier-independent — no license gate, no feature violation.

```tsx
const gridRef = useRef<GridRef>(null);

<GridForge
  ref={gridRef}
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  // Default: { enabled: true, depth: 50 } — no config needed for the default behavior.
/>

// Imperative entry points (same outcome as Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z):
gridRef.current?.undo();      // returns true if a mutation was undone, false on empty stack
gridRef.current?.redo();      // returns true if a mutation was redone, false on empty stack
gridRef.current?.canUndo();   // pure read; true when the undo stack is non-empty
gridRef.current?.canRedo();   // pure read; true when the redo stack is non-empty
```

### Public API

| Method | Description |
|--------|-------------|
| `gridRef.current.undo(): boolean` | Pops the most recent dispatched mutation off the undo stack, replays it in the `prevValue` direction by calling `onCellChange(rowIndex, columnId, prevValue, rowRef)` for each tuple, reverses the dirty marker per the captured `prevDirty` state, and pushes the mutation onto the redo stack. Returns `true` on success, `false` on empty stack (or when `config.undoRedo.enabled === false`). Never throws. |
| `gridRef.current.redo(): boolean` | Pops the most recently undone mutation off the redo stack, replays it in the `nextValue` direction (calling `onCellChange` per tuple and re-applying the dirty marker), and pushes it back onto the undo stack. Returns `true` on success, `false` on empty stack. Never throws. |
| `gridRef.current.canUndo(): boolean` | Pure read of undo-stack non-emptiness. Returns `false` when `config.undoRedo.enabled === false`. No side effects, no stack mutation. |
| `gridRef.current.canRedo(): boolean` | Pure read of redo-stack non-emptiness. Returns `false` when `config.undoRedo.enabled === false`. No side effects. |

### Keyboard shortcuts

- `Ctrl+Z` / `Cmd+Z` → `undo()`.
- `Ctrl+Shift+Z` / `Cmd+Shift+Z` → `redo()`.

Both bindings call `preventDefault` unconditionally (matching the copy / cut / paste pattern), so native browser undo is suppressed inside the grid container even when the stack is empty. Consumer form controls outside `.gf-cell` (`<input>`, `<textarea>`, `<select>`, `contenteditable`) retain native browser undo — the existing early-return in the keyboard handler still fires before the undo branch.

### Coverage scope

Every cell-mutating gesture inside the grid is recorded as a single `GridMutation` envelope and replayed in one step on undo / redo:

- **Cell-edit commits** — Enter / Tab / blur commit, plus direct ref-method commits. Recorded only when validation passes (invalid drafts are excluded).
- **Paste gestures** — one `Cmd+V` (or right-click → Paste) is one undo step, even for 10,000-cell pastes. The single `Cmd+Z` restores every pasted cell in one synchronous replay loop, well under 500ms for the 10K-cell case.
- **Cut gestures** — one `Cmd+X` (or right-click → Cut) over a multi-cell selection is one undo step. Read-only cells that the cut preserved are not in the envelope (they were never mutated) so undo does not touch them.
- **Boolean direct-toggle** — clicking the read-state checkbox on an editable boolean cell, and pressing Space on an editable boolean cell with no editor open, both go through the same dispatch seam as `commitEdit`. Cmd+Z reverts the toggle identically.

### Configuration

`config.undoRedo` controls the master switch and the per-direction stack depth.

```tsx
<GridForge
  // Opt out entirely — ref methods become no-ops returning false, and the
  // keyboard handler is a preventDefault-then-no-op (same shape as the
  // clipboard opt-out pattern).
  config={{ undoRedo: { enabled: false } }}
/>

<GridForge
  // Raise the stack depth. Default is 50 entries per direction. Negative,
  // zero, and non-finite values are coerced to the default; values above
  // the soft cap (1000) are clamped to 1000 to prevent unbounded memory.
  // Disable by setting `enabled: false`, not by setting `depth: 0`.
  config={{ undoRedo: { depth: 200 } }}
/>
```

| Key | Type | Default | Behavior |
|-----|------|---------|----------|
| `config.undoRedo.enabled` | `boolean` | `true` | Master switch. When `false`, the four ref methods return `false` and never invoke `onCellChange`; the keyboard handler calls `preventDefault` then no-ops; the dispatch seam still runs internally but the stack stays unread. |
| `config.undoRedo.depth` | `number` | `50` | Per-direction stack cap (undo and redo are sized independently). One gesture is one entry regardless of cell count. Negative / zero / non-finite values fall back to `50`; values above `1000` are clamped to the soft cap. |

### Mid-edit Cmd+Z behavior

While an editor is open (an active text / date / boolean editor inside `.gf-cell`), `Cmd+Z` **cancels the current edit** — same outcome as Escape with `cancelOnEscape: true`. It does **not** pop the undo stack. Press `Cmd+Z` again with no active edit to revert the last committed mutation. Rationale: the editor host's `<input>` lives inside `.gf-cell`, so without this guard the grid's undo and the input's native text-undo would race; the guard routes mid-edit `Cmd+Z` to `cancelEdit()` and suppresses native text-undo via `preventDefault`. The redo direction (`Cmd+Shift+Z`) is **not** intercepted mid-edit; it pops the redo stack normally.

### Dirty-marker reversibility

Undo also reverses the dirty marker. If a cell was clean (not in `getChangedCells`) before the edit, it becomes clean again after undo; if it was already dirty before, it stays dirty. Redo always re-applies the dirty marker (every tuple becomes dirty again on redo). The invariant is: dirty-marker state after undo equals dirty-marker state before the original mutation.

### Focus restoration

After `undo()` or `redo()` (keyboard or ref method), focus moves to the **gesture anchor** of the replayed mutation:

- **Cell-edit / paste / cut / boolean direct-toggle:** the first cell of the mutation (`cells[0]`) — the edited cell, the paste / cut anchor (top-left of the affected region), or the toggled cell respectively. This is the cell the user was on when they triggered the gesture.
- **Fill:** the **source corner** — the top-left of the source range (the first cell of the user's initial selection). For a 1×1 focused-cell source, this is the focused cell itself. This restores focus to where the user grabbed the fill handle, matching Excel / Sheets convention. For a keyboard fill (`Ctrl/Cmd+D`, `Ctrl/Cmd+Enter`) it is the cell that was focused when the key was pressed.

Both directions (undo and redo) use the same rule. The cell is scrolled into view via the same `scrollToCell` path used by `afterCancelEdit`.

### Opt-out

Set `config.undoRedo.enabled: false` to disable the feature.

- The four ref methods (`undo`, `redo`, `canUndo`, `canRedo`) return `false` and have no side effects.
- The `Cmd+Z` / `Cmd+Shift+Z` keyboard handler still calls `preventDefault` (so native browser undo is suppressed inside the grid container) and then no-ops — the same pattern as `config.clipboard.<action>.enabled: false`.
- Mutations still fire `onCellChange` normally; only the stack-recording and the keyboard / ref-method surfaces are silenced.

### Validation-failed commits are not recorded

A commit attempt that fails validation never reaches `onCellChange` and never enters the undo stack. The "what reaches `onCellChange` is what reaches the undo stack" invariant is preserved. Subsequent successful commits land on top of the previous successful commit; `Cmd+Z` reverts the **last successful** mutation.

### Empty-stack behavior

`undo()` on an empty undo stack returns `false`, does not invoke `onCellChange`, does not move focus, and does not throw. The keyboard binding still calls `preventDefault` (native browser undo is suppressed). `redo()` on an empty redo stack behaves symmetrically.

### Limitations (v1 scope)

- **No persistence across remount.** The stack is per-grid-instance and in-memory only; unmounting and remounting `GridForge` drops the stack.
- **No cross-grid undo coordination.** Two `GridForge` instances on the same page each maintain their own independent stacks; `Cmd+Z` only affects the grid whose container holds keyboard focus.
- **Validation-failed commits excluded.** A commit blocked by `runValidationPipeline` is not pushed onto the stack — undo skips invalid drafts.
- **Best-effort overwrite on consumer-side drift.** If the consumer mutates the underlying row data between the original commit and the undo invocation, undo writes the recorded `prevValue` over the consumer's intervening change. The middleware does not consult the current cell value, does not refuse on drift, and does not diff. Consumers needing drift detection can layer it on top of `onCellChange`.
- **Sort / filter / external row reshuffle.** The undo tuple records the model row index; if the consumer reorders or re-keys rows externally between commit and undo, the recorded index may no longer point at the same logical row. A future Pro feature could introduce row-key-stable tuples.
- **No consumer notification callback.** v1 does not add `onUndo` / `onRedo` props — `onCellChange` fires once per tuple during replay and is the surface consumers already wired against. A future Pro notification hook is deferred.
- **No per-cell paste undo granularity.** One paste gesture is one undo step by design — consumers wanting "Cmd+Z reverts one paste cell at a time" cannot get that from this contract.
- **No `kind: 'batch'` envelope yet.** The `GridMutation` type's discriminated union reserves this variant for future batch editing; it is not in v1. (`kind: 'fill'` has shipped as of 2026-05-15 — see "Fill handle (Pro)" below.)

## Quick filter (global search)

The quick filter is a single global search string that narrows the visible rows to those where the case-insensitive, trimmed query is a substring of **any** column's value. It is **AND-composed** with the header filter inside the same pipeline — a row is visible only if it passes both — and it leaves the column-filter model (`getFilterModel` / `setFilterModel` / `onFilterChanged`) completely untouched. **It is a Basic feature with no license gate**: it behaves identically on Basic and Pro — no violation, no watermark.

The quick filter is **opt-in (OFF by default)**, consistent with GridForge's other opt-in master switches (e.g. `columnReorder`). It is inert until you set `config.quickFilter: { enabled: true }`; `config.quickFilter.enabled` defaults to `false`. While disabled, no filter bar renders, `setQuickFilterText` is a no-op, `getQuickFilterText()` returns `''`, `<QuickFilter />` renders but its commits no-op, and `onQuickFilterChanged` never fires.

### Integrated filter bar (default)

When you enable the quick filter, the grid renders a built-in **integrated filter bar** by default — a static, full-width filter input row directly above the column header, inside the grid (visually part of the table; the header's top corners go square so the bar sits flush). The input has a **filter icon** on the left and the placeholder **`Filter…`** (no label). This is the default UX — no extra wiring required:

```tsx
<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  config={{ quickFilter: { enabled: true } }} // shows the integrated filter bar above the header
/>
```

The bar is render-path-independent — identical under virtual/non-virtual scrolling, with or without pinned columns — and does not horizontally scroll with the body. It drives the same `quickFilterText` state as the ref API and the standalone `<QuickFilter />` (debounced 150 ms), so all three writers stay in sync.

To suppress the integrated bar and place your own input instead, set `bar: false`:

```tsx
config={{ quickFilter: { enabled: true, bar: false } }} // primitive live, no built-in bar
```

`config.quickFilter.bar` defaults to `true` and has no effect while `enabled` is `false`. With `bar: false`, use the standalone `<QuickFilter />` component or the headless API below for custom placement.

Match semantics are **display + raw** per cell: the query is tested against BOTH the formatted display string (`formatValue` via `meta.format`) AND `String(rawValue)`. So a `currency` cell whose raw value is `1200` and which displays `$1,200.00` matches typing `1200` (raw) **or** `1,200` (display). Columns with no `meta.format` (or with a custom `renderCell`, which `formatValue` cannot observe) match on the raw string only. Matching is plain substring — `1300` does not match `$1,200.00` (no numeric / range matching).

### Reference component — `<QuickFilter />` (custom placement)

The integrated filter bar covers most use cases. If you want to place the input yourself (in a toolbar, a different position, or with your own styling), set `config.quickFilter.bar: false` to suppress the built-in bar and render `<QuickFilter />` instead.

`<QuickFilter />` is an unstyled reference input exported from `@gridforge/react`. Pass it the **same** `gridRef` you pass to `<GridForge>`; it drives `gridRef.current.setQuickFilterText(...)` with the debounced query (internal **150 ms** debounce). Mount it anywhere — no provider or context is required. While the ref is unattached (grid not yet mounted), the input is inert.

```tsx
import { useRef } from 'react';
import { GridForge, QuickFilter } from '@gridforge/react';
import type { GridRef } from '@gridforge/react';

function App() {
  const gridRef = useRef<GridRef>(null);

  return (
    <>
      <QuickFilter gridRef={gridRef} placeholder="Filter…" />
      <GridForge
        ref={gridRef}
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        onCellChange={onCellChange}
        config={{ quickFilter: { enabled: true, bar: false } }} // suppress the built-in bar for custom placement
      />
    </>
  );
}
```

`<QuickFilter />` (`QuickFilterProps`) is controlled (`value` + `onValueChange`) or uncontrolled (`defaultValue`); either way the **debounced** query is what reaches the grid. `onValueChange` fires per keystroke (NOT debounced) so a controlled consumer can mirror the displayed text. Props: `gridRef` (required), `placeholder` (default `'Filter…'`), `className` (default `'gf-quick-filter'`), `value`, `onValueChange`, `defaultValue` (default `''`), `aria-label` (default `'Quick filter'`).

### Headless API

You can drive the quick filter directly through the grid ref, without `<QuickFilter />`:

- `gridRef.current.setQuickFilterText(text)` — set the query; an empty string (`''`) clears it. The text is stored verbatim (trimming / case-folding happen at match time). No-op when `config.quickFilter.enabled === false`.
- `gridRef.current.getQuickFilterText()` — read the current query verbatim; returns `''` when none is active or when the feature is disabled. This is SEPARATE from `getFilterModel()`.
- `onQuickFilterChanged?(text, prevText)` prop — fires on every committed query change (user typing post-debounce or programmatic `setQuickFilterText`); suppressed on initial mount and on no-op (`text === prevText`) transitions. It is **distinct from `onFilterChanged`**, which never fires for quick-filter changes.

An active quick filter also feeds the status bar's existing `filterActive` indicator (`isFilterActive(filterModel) || quickFilterActive`) and reuses the "Filter active" / "Filter cleared" screen-reader announcement.

### Config

```tsx
<GridForge
  // ...
  config={{ quickFilter: { enabled: true } }} // opt-in — enabled defaults to false; shows the integrated filter bar
/>
```

`config.quickFilter?: { enabled?: boolean; bar?: boolean }`:

- `enabled` defaults to `false` — the quick filter is **opt-in**, so you must set `config.quickFilter: { enabled: true }` to activate it (omitting the block, or leaving `enabled` unset, keeps it OFF). While disabled (the default), no filter bar renders, `setQuickFilterText` is a no-op, `getQuickFilterText()` returns `''`, `<QuickFilter />` renders but its commits no-op, the quick-filter predicate passes through (the header filter alone decides visibility), and `onQuickFilterChanged` does not fire.
- `bar` defaults to `true` — when `enabled`, the grid renders the built-in integrated filter bar above the column header. Set `bar: false` to suppress it and place your own input via `<QuickFilter />` or the headless API. `bar` has no effect while `enabled` is `false`.

Per-column matchers (`column.quickFilterMatcher`), configurable debounce (`config.quickFilter.debounceMs`), `excludeFromQuickFilter`, and fuzzy matching are planned as Pro extensions and are not part of this Basic feature.

## Header filter

GridForge ships a typed-operator header filter with a `FilterExpression` tree model, two interchangeable UI surfaces (popover and inline floating-filter row), a programmatic API for reading and writing the filter model, and a public operator registry that lets consumers register custom operators. The filter pipeline composes as **filter → sort**; aggregations and the status-bar row-count recompute against the post-filter row set.

```tsx
import { GridForge } from '@gridforge/react';
import type { GridColumn } from '@gridforge/react-core';

const columns: GridColumn<Row>[] = [
  { id: 'name', accessorKey: 'name', header: 'Name', headerFilter: true },
  {
    id: 'amount',
    accessorKey: 'amount',
    header: 'Amount',
    headerFilter: true,
    meta: { format: { type: 'currency', currency: 'USD', precision: 2 } },
  },
  {
    id: 'hireDate',
    accessorKey: 'hireDate',
    header: 'Hire Date',
    headerFilter: true,
    meta: { format: { type: 'date' } },
  },
  {
    id: 'active',
    accessorKey: 'active',
    header: 'Active',
    headerFilter: true,
    meta: { format: { type: 'boolean' } },
  },
];

<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  config={{ headerFilter: { enabled: true, layout: 'popover' } }}
  onFilterChanged={(newModel, prevModel) => console.log(newModel)}
/>
```

### Activation

Two opt-in surfaces:

- **Per-column activation:** `column.headerFilter: true` enables the filter for that column with the type-inferred default operator (text → `contains`; number → `starts-with`; date → `equals`; boolean → `equals`).
- **Per-column refinement:** `column.filter: ColumnFilterConfig` overlays `defaultOperator`, `allowOperators` (subset of the type's set), and `defaultCaseSensitive` on top of the type-inferred defaults. Setting `column.filter` without `column.headerFilter: true` still counts as opt-in.

The global **master switch** is `config.headerFilter.enabled` (default `true`). Setting it to `false` hides all header-filter UI (popover icon and inline row), makes `setFilterModel` / `getFilterModel` no-ops returning the empty tree, and suppresses the license violation even when per-column flags are set. Turning it from `true` to `false` while the stored filter model is not empty (a tree whose leaves have no value yet counts) clears it: every row shows again, `onFilterChanged(emptyTree, previousTree)` fires once, and turning the switch back on starts with no filter.

### Filter model: `FilterExpression` tree

The filter model is a discriminated-union expression tree of group nodes (AND / OR) and filter-leaf nodes:

```ts
type FilterExpression = FilterGroup | FilterLeaf;

interface FilterGroup {
  readonly type: 'and' | 'or';
  readonly children: readonly FilterExpression[];
}

interface FilterLeaf {
  readonly type: 'filter';
  readonly columnId: string;
  readonly operator: FilterOperator;
  readonly value: FilterLeafValue;
  /** Per-leaf override of the global / per-column default. Default false. */
  readonly caseSensitive?: boolean;
}
```

The root is always a group; leaves only appear inside groups. The empty tree `{ type: 'and', children: [] }` is the canonical "no filters active" form. Trees are JSON-serializable (no functions, no symbols) — you can round-trip them through `JSON.stringify` / `JSON.parse` for URL or storage persistence. Cross-column AND/OR composition is expressed by nesting groups, e.g. `(name contains 'foo' AND amount > 100) OR active = true`.

### Operators by column type

The operator set for a column is inferred from `meta.format.type`. The 15 built-in operators surface as 29 per-axis dispatches at v1 (the universal `is-empty` / `is-not-empty` count toward every axis):

| Column type | Operators | Default |
|---|---|---|
| **text** (`meta.format.type` `'string'` or unset/unknown) | `contains`, `not-contains`, `equals`, `not-equals`, `starts-with`, `ends-with`, `is-empty`, `is-not-empty` | `contains` |
| **number** (`'number'` / `'currency'` / `'percent'`) | `equals`, `not-equals`, `gt`, `gte`, `lt`, `lte`, `between`, `starts-with`, `is-empty`, `is-not-empty` | `starts-with` |
| **date** (`'date'` / `'datetime'` / `'time'`) | `equals`, `not-equals`, `before`, `after`, `between`, `is-empty`, `is-not-empty` | `equals` |
| **boolean** (`'boolean'`) | `equals`, `not-equals`, `is-empty`, `is-not-empty` | `equals` |

`between` accepts `[a, b]`-shaped values (number pair or date pair); the evaluator canonicalizes the pair order. `is-empty` / `is-not-empty` ignore the `value` field and are valid for every column type (universal axis).

**Date columns match by local-zone calendar day.** On date columns, the day-granularity operators (`equals` and the `datetime` axis at day granularity) match a cell against the calendar day it **displays in the user's local timezone** — so a filter for a given date matches every cell that shows that date locally, regardless of the underlying `Date` instance's UTC time-of-day. (The `time` axis is timezone-independent.)

`starts-with` on number columns coerces the cell value via `String(n)` (so typing `25` matches `25`, `250`, `2500`; typing `5` does **not** match `-5`). The number default flip from `equals` to `starts-with` pairs with the `commitMode: 'live'` default so that each keystroke produces a monotonically-narrowing row set instead of jumping through disjoint exact-match states. Consumers who want the prior `equals` default per column set `column.filter.defaultOperator: 'equals'`.

The **date axis default is `equals`**, and `starts-with` is not offered on date, datetime or time columns. A `column.filter.defaultOperator: 'starts-with'` on such a column falls back to `equals`, and `setFilterModel` drops a `starts-with` leaf on it. Use `before`, `after` or `between` for ranges.

### Case sensitivity

For text and string-coercible operators, case sensitivity is per-leaf via `caseSensitive?: boolean`, overlaid on a per-column default (`column.filter.defaultCaseSensitive`) and a global default (`config.headerFilter.defaultCaseSensitive`). All three default to `false` (case-insensitive — preserves the legacy `headerFilter: true` substring-match behavior). Operators without a case axis (numeric comparisons, date comparisons, empty-axis operators) ignore the flag.

### Commit cadence: `config.headerFilter.commitMode`

Controls when each header-filter value input commits its value to the filter model. Two values: `'live'` (default — debounced live commit after 250 ms of no keystroke, plus immediate commit on blur or Enter) and `'blur'` (commit on blur or Enter only — no mid-typing commit). Settable grid-wide via `config.headerFilter.commitMode` and per-column via `column.filter.commitMode` (Pro; the grid-wide value is Community, see License gate). The per-column value needs `import '@gridforge/react-pro'`: without it every column uses the grid-wide value and, in development builds, the console shows one warning per tab session. With the package, per-column wins over grid, grid wins over the `'live'` default. The `'blur'` value is recommended for number / date / range columns when partial intermediate values (`1` while typing `1234`, or `2026-05-2X` while typing a date) would produce disorienting mid-typing filter flashes. The boolean `<select>` axis and the date-picker calendar-pick path commit immediately on change regardless of `commitMode`.

### UI surfaces: `config.headerFilter.layout`

Configurable via `config.headerFilter.layout: 'popover' | 'inline' | 'both'` (default `'inline'`):

- **`'popover'`** — a filter-icon button in each header cell opens a `<GridPopover>` containing an operator-selector `<select>`, a value-input control dispatched by operator value-shape, an "Add another condition" button (multi-leaf-per-column composition, AND-composed), and **Apply** / **Clear** buttons.
- **`'inline'`** — an always-visible floating-filter row renders below each header row, sharing the column layout. Each cell contains the operator selector, the value-input control, and a clear button. In pinned-column render paths the row is rendered per pane so it tracks the pinned-column horizontal scroll lock. The inline row shows **one leaf per column** at v1.
- **`'both'`** — both surfaces render and stay in sync against the same filter model.

### Value-input controls

Dispatched per operator + column-type axis. Text, number, boolean, and range-number axes use native HTML controls; the four date-axis branches render a custom `<HeaderFilterDatePicker>` whose displayed format derives from `config.formatting.defaultLocale` + `column.meta.format` (same resolution chain the cell formatter uses, so the filter input and the cell display in the same locale/format). Wire shapes are unchanged from the native-input era.

**Date filters accept typed input alongside calendar selection.** The date / datetime / time floating-filter inputs dispatch the raw user-typed string on every keystroke (under `commitMode: 'live'`, debounced 250 ms) or on blur / Enter (under `commitMode: 'blur'`). Calendar-pick commits the canonical wire string immediately on selection.

**Format-aware typed input**: on a `date` or `datetime` column whose cell value is a `Date`, with the default numeric (short) date style and no `format.display` callback, `equals` reads the typed text in the format of the configured locale (US `09/19/1994`, DE `19.09.1994`) and needs the full day, month and year. An ISO date (`1994-09-19`) also works. When the date style shows a month name (for example `'medium'` or `'long'` in `en-US`), only the ISO date matches, and with a `display` callback only the ISO date-time form does.

| Operator value shape | Element | Wire shape |
|---|---|---|
| text / string operators | `<input type="text">` | `string` |
| number operators | `<input type="number">` | `number` |
| `between` (numeric) | two `<input type="number">` side by side | `[number, number]` |
| boolean `equals` | `<select>` with `true` / `false` | `boolean` |
| date operators on `'date'` columns | `<HeaderFilterDatePicker kind="date">` (custom; locale-aware) | `'YYYY-MM-DD' \| null` |
| date operators on `'datetime'` columns | `<HeaderFilterDatePicker kind="datetime">` (custom; locale-aware; Apply/Cancel footer) | ISO 8601 string `\| null` |
| date operators on `'time'` columns | `<HeaderFilterDatePicker kind="time">` (custom; locale-aware) | `'HH:mm' \| null` |
| `between` (date) | two `<HeaderFilterDatePicker kind="date">` side by side | `[string \| null, string \| null]` |
| `is-empty` / `is-not-empty` | no value input | `null` |

### Programmatic API

`gridRef.current.setFilterModel(tree)` and `gridRef.current.getFilterModel()` mirror the `setSortModel` / `getSortModel` precedent. The change callback `onFilterChanged?(newModel, prevModel)` fires for both user gestures and programmatic writes, and when the master switch is turned off while the stored filter model is not empty (a tree whose leaves have no value yet counts); suppressed on initial mount and on structurally-equal no-op transitions (deep-tree equality via the exported `isFilterExpressionEqual` helper).

```ts
import type { GridRef } from '@gridforge/react';
import type { FilterExpression } from '@gridforge/react-core';

const gridRef = useRef<GridRef>(null);

// Programmatic OR on one column.
gridRef.current?.setFilterModel({
  type: 'or',
  children: [
    { type: 'filter', columnId: 'name', operator: 'contains', value: 'foo' },
    { type: 'filter', columnId: 'name', operator: 'contains', value: 'bar' },
  ],
});

// Read a fresh deep clone (mutating the return value does NOT affect internal state).
const current: FilterExpression = gridRef.current!.getFilterModel();

// Clear all filters.
gridRef.current?.setFilterModel({ type: 'and', children: [] });
```

OR across different columns (for example `name` OR `amount`) needs `import '@gridforge/react-pro'`. Without it such a
model is not applied: the previous filter stays, `onFilterChanged` does not fire, and in development builds the console
shows one warning per tab session. The header UI then joins a new column with AND.

**Write-validation rules (silent-drop, mirroring `setSortModel`):**

- `null` / `undefined` → no-op.
- `config.headerFilter.enabled === false` → no-op (master-switch-off). Turning the switch off clears the stored filter model first, so there is nothing left to clear.
- Bare-leaf root → silently wrapped as `{ type: 'and', children: [leaf] }`.
- Leaf with an unknown `columnId` → silently dropped from its parent group.
- Leaf with an unregistered `operator` (not built-in, not registered via `defineOperator`) → silently dropped.
- **Leaf whose `operator` is not valid for the column's type axis** (e.g. `gt` on a text column, `contains` on a number column) → silently dropped. Universal-axis operators (`is-empty`, `is-not-empty`) are accepted for every column.
- A nested group left with no children by these drops is dropped as well, at any depth. The root keeps its type when it becomes empty.
- After these drops, a tree that combines different columns with OR is refused whole without `@gridforge/react-pro` (the previous filter is kept; one development warning). The check runs on the cleaned tree, so a leaf dropped above cannot make a model refused.

`getFilterModel()` always returns a fresh deep clone — never `null` / `undefined`. With the master switch off it returns a fresh empty tree.

### Custom operators (`@gridforge/core` public API)

Consumers register custom operators via the public `operatorRegistry` surface. Custom operators integrate with the type-aware popover / inline UI automatically: their `appliesToTypes` field controls which column-type dropdowns expose them, and `valueInputKind` drives the value-input dispatcher.

```ts
import { defineOperator } from '@gridforge/react-core';
// (also re-exported from `@gridforge/core` for non-React consumers).

defineOperator({
  key: 'matches-no-spaces',
  label: 'Matches (no spaces)',
  appliesToTypes: ['text'],
  valueInputKind: 'text',
  caseSensitive: true,
  ignoresValue: false,
  isValueEmpty: (v) => v == null || (typeof v === 'string' && v.length === 0),
  applies: (cellValue, leafValue, { caseSensitive }) => {
    const stripped = String(cellValue ?? '').replace(/\s+/g, '');
    const needle = String(leafValue ?? '').replace(/\s+/g, '');
    const a = caseSensitive ? stripped : stripped.toLowerCase();
    const b = caseSensitive ? needle : needle.toLowerCase();
    return a === b;
  },
});
```

Companion readers:

- `getOperatorDefinition(key): OperatorDefinition | undefined`
- `listOperators(): readonly OperatorDefinition[]`
- `operatorRegistry: { define, get, list }` — the same surface bundled as an object.

`defineOperator` throws if the `key` collides with an already-registered operator (built-in or previously-registered custom). Key strings become public from first registration.

### Filter pipeline composition

The filter runs **before** sort (matches Excel, ag-Grid and SQL, where `WHERE` runs before `ORDER BY`). When row grouping ships, the order will be **filter → group → sort within groups**. Aggregations (see "Aggregation (Pro)" above) consume `table.getRowModel().rows` — the post-filter row set — so values recompute when the filter changes; sort does not change the row set and aggregation values are unchanged.

### Status bar integration

The status-bar `filterActive` indicator (rendered when `config.statusBar.indicators.filterActive !== false`) is wired to `isFilterActive(filterModel)`, the pure helper exported from `@gridforge/react-core`. The indicator is active when the tree contains at least one leaf whose `value` is non-empty for the operator's semantics, or whose operator is in the empty axis (`is-empty` / `is-not-empty` — these always count as active). Polite SR announcements fire on `0 → ≥1` and `≥1 → 0` transitions.

### Pro exceptions

The header filter is Community. Two parts need `import '@gridforge/react-pro'`: a filter model that combines different columns with OR, and a per-column `column.filter.commitMode`. Without the package, a model that combines different columns with OR is not applied (the previous filter stays and `onFilterChanged` does not fire), the header UI joins a new column with AND, and `column.filter.commitMode` is ignored (the grid-level `config.headerFilter.commitMode` applies). In development builds this logs one console warning per tab session. Everything else in this section is Community.

### Accessibility

- **Popover trigger button:** `aria-haspopup="dialog"` + `aria-expanded` reflecting open state.
- **Popover:** `role="dialog"` + `aria-label`; ESC and click-outside dismiss; first focusable child receives focus on open; focus returns to the trigger on close.
- **Inline floating-row inputs:** labelled per column.
- **Screen-reader announcements** flow through the existing polite live region via `gridMessages`. Per-operator phrasing examples: `"Filtered Name contains 'foo', 12 rows"`, `"Filtered Amount greater than 100, 30 rows"`, `"Filtered Amount between 10 and 100, 50 rows"`, `"Filtered Description is empty, 8 rows"`. `gridMessages.filterPopoverOpened` / `filterPopoverClosed` announce popover open/close per column.

## Conditional formatting

`getRowClass` and `getCellClass` are top-level props on `<GridForge>`: they add your own CSS classes to rows and cells.
Declarative rules, color scales, data bars and icon sets are Pro features (see the
[Pro README](../react-pro/README.md#conditional-formatting-pro-parts)). Without `@gridforge/react-pro`,
`config.conditionalFormatting` has no effect; in development builds a config with rules logs one console warning per tab session.

### Basic class callbacks

`getRowClass(row, rowIndex)` and `getCellClass(row, column, value)` are **top-level props** on `<GridForge>` (not under `config.conditionalFormatting`). Each returns `string | string[] | null | undefined`. The callbacks are an explicit, documented one-off carve-out from operating-principles §4 (which otherwise requires features to nest under `config.<feature-namespace>`): a render-time function prop is structurally not configuration data, and the §4 conformance applies to the Pro `config.conditionalFormatting` block instead.

```tsx
import type { GridColumn } from '@gridforge/react';

const columns: GridColumn<Row>[] = [
  { id: 'name', accessorKey: 'name', header: 'Name' },
  { id: 'amount', accessorKey: 'amount', header: 'Amount', meta: { format: { type: 'currency' } } },
];

<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  getRowClass={(row, rowIndex) => row.archived ? 'is-archived' : null}
  getCellClass={(row, column, value) => {
    if (column.id === 'amount' && typeof value === 'number' && value < 0) {
      return 'is-negative';
    }
    return null;
  }}
/>
```

**Return-value semantics.** `string` is applied verbatim; `string[]` is joined with spaces (falsy entries dropped); `null` / `undefined` / `''` add no class. The `column` parameter on `getCellClass` is the full `GridColumn<TData>` object (matching the `getCellValue` precedent — consumers can read `column.meta.format.type`, `column.aggregation`, etc.).

**Memoization.** Both callbacks participate in the row renderer's React.memo comparator. Wrap your callbacks in `useCallback` to keep row memos stable across renders — a fresh closure identity invalidates every row's memo every render. Under fast scroll, pool-renderer slot reassignment re-evaluates the callback for the newly-assigned row (no stale class strings leak across slots).

**Composition.** Consumer-supplied classes append AFTER the grid's existing interaction-state classes (`gf-cell`, `gf-cell-focused`, `gf-cell-in-range`, `gf-cell-editing`, `gf-cell-invalid`) and any per-column static class (`column.className`). The grid's interaction-state CSS continues to win for focus-ring / editing chrome via selector specificity.

## Status bar

A default-on horizontal bar below the grid body, displaying status indicators on the left (Basic, no license gate) and aggregation panels on the right (Pro — see "Aggregation" above).

```tsx
<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  config={{
    statusBar: {
      enabled: true,                  // master switch — default true
      indicators: {
        rowCount: true,               // "8 rows" — default true
        selectedCount: true,          // "3 rows selected" / "5 cells selected" (cells: with @gridforge/react-pro) — default true
        filterActive: true,           // "Filter active" — default true
        sortActive: true,             // "Sort active (2 columns)" — default true
        pageIndicator: true,          // RESERVED at v1 — no visible element
      },
      aggregationPanels: true,        // default true; setting false hides panels but keeps the engine gate
    },
  }}
/>
```

### Indicators (Basic)

Each indicator renders only when its underlying state is non-empty.

| Indicator | Renders when | Text |
|---|---|---|
| `rowCount` | always | `"N rows"` (or `"Showing N of M rows"` when filtered) |
| `selectedCount` | row selection or a cell range non-empty | `"K rows selected"` / `"K cells selected"` — row selection wins precedence when both are active; a cell range (so `"K cells selected"`) exists only with `@gridforge/react-pro` |
| `filterActive` | `columnFilters.length > 0` | `"Filter active"` |
| `sortActive` | `sorting.length > 0` | `"Sort active (1 column)"` / `"Sort active (N columns)"` |
| `pageIndicator` | RESERVED at v1 | none — accepted for forward compatibility with pagination; no visible element regardless of value |

Polite screen-reader announcements fire on `0 → ≥1` and `≥1 → 0` transitions for filter and sort (e.g. `Filter active` / `Filter cleared`). Indicators are tier-independent — no license gate.

### Master switch and opt-out

- `config.statusBar.enabled: false` — bar element is absent from the DOM. No indicators evaluate; no aggregation panels evaluate. The engine's `'aggregation'` license gate is independent and still fires.
- `config.statusBar.indicators.<key>: false` — suppresses that one indicator unconditionally; bar still renders (empty until other state activates).
- `config.statusBar.aggregationPanels: false` — no aggregation panels render even if `column.aggregation` is set. The engine gate is still independent.

### Accessibility

The bar exposes `role="region"` with `aria-label="gf-status-bar"`, so screen readers surface it as a landmark and consumers can target it via standard a11y queries. Indicator text uses live regions per the global screen-reader status region; aggregation values do not announce.

## Validation

GridForge runs **synchronous** validation with:

- **Live feedback while typing** (error appears/clears as the current typed value changes)
- **Commit-time enforcement** (invalid commits are blocked)

Invalid Enter/Tab commit attempts keep editing open and suppress navigation. Invalid click-away cancels the edit (reverts) and moves focus to the clicked cell.

Validation UI uses invalid cell chrome plus an anchored overlay message in both non-virtualized and virtualized modes.

Validation runs in this order:

- Column validators (`column.validators`)
- Global editing validators (`config.editing.validators`)
- Row validators (`config.validation.rowValidators`), **Pro**: they run only with `import '@gridforge/react-pro'`; without it they are ignored, and development builds log one console warning per tab session for a non-empty `rowValidators` array.

### Validator signature

The `Validator`, `RowValidator`, and `ValidationContext` types are exported from `@gridforge/react`:

```ts
import type { Validator, RowValidator, ValidationContext } from '@gridforge/react';

type Validator = (value: unknown, context: ValidationContext) => boolean | string;

type ValidationContext = {
  rowIndex: number;
  columnId: string;
  row: any;     // candidate row (includes the committed edit)
  column: any;  // the column definition for columnId (GridColumn in React packages)
};

type RowValidator = (row: any, context: ValidationContext) => boolean | string;
```

- Return `true` to pass
- Return `false` to fail with a default message
- Return a `string` to fail with that message

Use `Validator` for cell-level validation (`column.validators` or `config.editing.validators`); use `RowValidator` for cross-cell row-level validation (`config.validation.rowValidators`, Pro: runs only with `@gridforge/react-pro` installed; without it, it is ignored).

```tsx
import { numberValidator, minValueValidator, maxValueValidator } from '@gridforge/react';

<GridForge
  rows={rows}
  columns={columns}
  getCellValue={getCellValue}
  onCellChange={onCellChange}
  config={{
    editing: {
      enabled: true,
      validators: [
        numberValidator,
        minValueValidator(0),
        maxValueValidator(1000),
      ],
    },
    validation: {
      showTooltips: true, // default true
      // Pro (needs import '@gridforge/react-pro'; without it ignored, with one development warning):
      // rowValidators: [(row, ctx) => true | 'message'],
    },
  }}
/>
```

`validation.showTooltips` controls whether the active invalid editing cell gets the validation message as its native `title` tooltip. The overlay validation message remains the primary visible feedback.

## Styling

### Public CSS surface and naming-lock (SemVer commitment)

Every public GridForge CSS surface — theme tokens, class names, brand-token DOM `id`s, and `data-*` attributes — uses the `gf-` prefix. This prefix is part of GridForge's v1 SemVer-major public surface: renaming or removing a `gf-`-prefixed token, class, `id`, or `data-*` attribute requires a major release. The rule a consumer can rely on at v1 is: **all GridForge public CSS surfaces use the `gf-` prefix**. There is no separate internal-only namespace at v1.

Built-in cells use distinct classes for interaction state: **`gf-cell-focused`** (active cell), **`gf-cell-in-range`** (range selection), **`gf-cell-editing`**, **`gf-cell-invalid`**, **`gf-cell-readonly`**, and **`gf-cell-changed`** (display mode). Default fills for readonly/changed are **CSS-only** (not inline `backgroundColor`) so **`config.appearance` hovers** can paint. Body hovers are on **`.gf-cell`** inside **`.gf-table-wrapper`**: row hover tints **non-pointer** cells in a hovered row; the pointer cell uses a separate cell-hover rule (both respect `config.appearance` and exclude editing, focus, and range). Avoid putting **`backgroundColor` in `config.styles.cell`** if you need appearance hovers to show.

GridForge exposes theme values through global **`--gf-*`** CSS custom properties. The active theme from `config.theme` (`GridTheme`), the built-in `ThemeProvider`, and direct CSS overrides all converge on the same variable names. Keys on `GridTheme.colors` (and spacing/typography) map to those names with camelCase → kebab-case and a `--gf-` prefix (e.g. `cellBackground` → `--gf-cell-background`).

### Built-in themes (`config.theme`)

**Themes** define the overall visual language (colors, spacing, typography) via `GridTheme` and `--gf-*` variables.

**Basic tier** (Community, free, no licence key; preset objects and resolution live in `@gridforge/react-core` and are re-exported from `@gridforge/react`):

| Theme id | Role |
|----------|------|
| `basic` | Default neutral baseline; easiest to customize with tokens |
| `basic-dark` | Dark variant of basic |
| `spreadsheet` | Slate-forward grid, cohesive blue focus/edit/range, relaxed column header typography |
| `spreadsheet-dark` | Dark slate sheet; blue-aligned focus, range, and editing chrome |
| `compact` | Denser rows/padding for admin-style UIs |
| `compact-dark` | Dark compact |

**Pro themes** (`excel`, `finance`, `minimal-pro` and their `-dark` variants) come with `@gridforge/react-pro` (see the [Pro README](../react-pro/README.md#built-in-themes-the-pro-tier-text)). Without it, those ids resolve to `basic`.

Unknown theme strings resolve to **`basic`** via the Basic resolver (Pro ids are handled only in the commercial `GridForge` / `LicenseGridProvider` path).

**`ThemeProvider`** resolves only the Community built-in strings; to use anything else, pass a full **`GridTheme`** object.

### Appearance (`config.appearance`)

**Appearance** is **visual**: optional **`config.appearance`** toggles **zebra rows** and **hover paints** via **`data-*`** on **`.gf-container`** and CSS on **`.gf-cell`** under **`.gf-table-wrapper`**. **`styleNonce`** is its one non-visual field: it only sets the CSP nonce on the `<style>` element that `@gridforge/react-pro` adds to the page. It does **not** change **`config.editing.activation`**, selection, virtualization, or keyboard behavior.

| Option | Values | Default | Notes |
|--------|--------|---------|--------|
| `showRowHover` | `boolean` | `true` | `false` disables the row-hover band rules. |
| `showCellHover` | `boolean` | `true` | `false` disables pointer-cell hover tint. With row hover on and cell hover off, the whole row uses the row-band color. |
| `showZebraRows` | `boolean` | `false` | Alternating odd-row body cells use **`cellBackgroundZebraAlternate`**. |
| `styleNonce` | `string` | unset | CSP nonce put on the `<style data-gridforge-css>` element that `@gridforge/react-pro` adds to the page ([Pro README, Styles](../react-pro/README.md#styles)). The first grid on a page sets it; in development or on localhost a later grid with a different nonce logs one warning and the first stays. Without `@gridforge/react-pro` nothing reads it. |

The container exposes **`data-gf-theme`** (resolved `GridTheme.name`, e.g. `spreadsheet`), **`data-show-row-hover`**, **`data-show-cell-hover`**, and **`data-show-zebra-rows`** (`"true"` \| `"false"`). **Spreadsheet** and **Pro** built-ins use the theme name for small scoped header refinements only (no extra config).

### Theme token reference (by namespace)

The primary lookup for theme customization is by token namespace. Every token below is a CSS custom property consumers may set in any cascade context (`:root`, an ancestor selector, or `config.theme`). Defaults shown are the literal fallbacks emitted in `packages/react/src/styles/base.css` when the variable is unset.

#### Header tokens

| CSS variable | `GridTheme.colors` field | Default |
|---|---|---|
| `--gf-header-background` | `headerBackground` | `#f8fafc` |
| `--gf-header-text` | `headerText` | `#374151` |
| `--gf-header-height` | (derived from `densities[level].spacing.headerHeight`) | `40px` |
| `--gf-header-border` | `headerBorder` | falls back to `--gf-cell-border`, then `#e5e7eb` |

#### Cell / body tokens

| CSS variable | `GridTheme.colors` field | Default |
|---|---|---|
| `--gf-cell-background` | `cellBackground` | `#ffffff` |
| `--gf-cell-background-hover` | `cellBackgroundHover` | `#f8fafc` (per-rule fallback) |
| `--gf-cell-background-zebra-alternate` | `cellBackgroundZebraAlternate` | falls back to `--gf-cell-background` |
| `--gf-cell-background-selected` | `cellBackgroundSelected` | `#dbeafe` |
| `--gf-cell-background-editing` | `cellBackgroundEditing` | `#ffffff` |
| `--gf-cell-background-changed` | `cellBackgroundChanged` | (no literal — token must be set or inherited) |
| `--gf-cell-readonly-bg` | `cellReadonlyBg` | `#f1f5f9` |
| `--gf-cell-row-hover-band` | `cellRowHoverBand` | falls back to `--gf-row-background-hover` then `--gf-cell-background-hover` then `#f8fafc` |
| `--gf-cell-pointer-hover` | `cellPointerHover` | falls back to `--gf-cell-background-hover` then `#f1f5f9` |

#### Row tokens

| CSS variable | `GridTheme.colors` field | Default |
|---|---|---|
| `--gf-row-background-hover` | `rowBackgroundHover` | falls back to `--gf-cell-background-hover` |
| `--gf-row-background-selected` | `rowBackgroundSelected` | falls back to `--gf-cell-background-selected` |
| `--gf-row-background-selected-hover` | `rowBackgroundSelectedHover` | falls back to `--gf-row-background-selected` |

#### Border tokens

`--gf-cell-border` is the **de facto generic border token** for the grid. It is consumed by the container border, the unified-header separator, body row dividers, the non-virtual `<table>` body cell borders, the pinned-edge dividers, the badge / date-picker / filter input chrome, and is the bottom of the fallback chain for both `--gf-header-border` and `--gf-cell-border-range`.

| CSS variable | `GridTheme.colors` field | Default |
|---|---|---|
| `--gf-cell-border` | `cellBorder` | `#e5e7eb` (sometimes `#e2e8f0` / `#f1f5f9` per rule) |
| `--gf-cell-border-focus` | `cellBorderFocus` | `#3b82f6` |
| `--gf-cell-border-range` | `cellBorderRange` | falls back to `--gf-cell-border-focus` then `#60a5fa` |
| `--gf-cell-border-editing` | `cellBorderEditing` | `#10b981` |
| `--gf-cell-error-border` | `cellErrorBorder` | `#dc2626` |
| `--gf-header-border` | `headerBorder` | falls back to `--gf-cell-border` then `#e5e7eb` |

#### Text tokens

| CSS variable | `GridTheme.colors` field | Default |
|---|---|---|
| `--gf-text` | `text` | `#374151` |
| `--gf-text-secondary` | `textSecondary` | `#94a3b8` |
| `--gf-cell-error-text` | `cellErrorText` | `#dc2626` |
| `--gf-focus` | `focus` | `#3b82f6` |
| `--gf-edit` | `edit` | `#10b981` |
| `--gf-selection-checkbox-accent` | `selectionCheckboxAccent` | falls back to `--gf-cell-border-focus` then `#3b82f6` |

#### Typography / spacing (per-density)

These tokens are emitted from the active `densities[level]` scale (`densities.compact` / `densities.standard` / `densities.comfortable`), resolved via `config.density ?? theme.defaultDensity`.

| CSS variable | Source field | Default |
|---|---|---|
| `--gf-cell-padding` | `densities[level].spacing.cellPadding` | `8px 12px` (body), `0 12px` (header) |
| `--gf-row-height` | `densities[level].spacing.rowHeight` | `40px` |
| `--gf-header-height` | `densities[level].spacing.headerHeight` | `40px` |
| `--gf-font-size` | `densities[level].typography.fontSize` | `14px` |
| `--gf-font-family` | `densities[level].typography.fontFamily` | `inherit` |
| `--gf-font-weight` | `densities[level].typography.fontWeight` | `400` |

#### Scrollbar tokens

| CSS variable | `GridTheme.colors` field | Default |
|---|---|---|
| `--gf-scrollbar-track` | `scrollbarTrack` | `#f1f5f9` |
| `--gf-scrollbar-thumb` | `scrollbarThumb` | `#cbd5e1` |
| `--gf-scrollbar-thumb-hover` | `scrollbarThumbHover` | `#94a3b8` |

The grid's own scroll bars (the vertical bar at the right edge and the horizontal bar at the bottom) are overlays with a see-through track: only the thumb is painted, so `--gf-scrollbar-track` (`scrollbarTrack`) has no visible effect at present. They are hidden at rest, appear while the grid scrolls (wheel, keyboard, dragging the thumb, or a programmatic scroll), while the pointer is over their 8px strip and while the thumb is held, but not when the pointer crosses them during a range or fill-handle drag; they fade out about 1s after the last scroll.

#### Watermark tokens (consumer-overridable)

| CSS variable | Default |
|---|---|
| `--gf-watermark-bg` | `transparent` (no veil) |
| `--gf-watermark-logo-size` | `24px` |
| `--gf-watermark-logo-opacity` | `0.5` |
| `--gf-watermark-text` | the theme's `--gf-text-secondary` (fallback `#94a3b8`) |

The Pro watermark is one line of text with the logo beside it, centred in the area below the header row,
drawn at 50% opacity in the theme's secondary text colour, so it follows light and dark themes.

### Border-token semantics

- **`--gf-cell-border` is the generic border token.** It is referenced in ~20 CSS rules across `base.css` — container border, sticky header bottom, body row separators, non-virtual `<table>` cell borders, pinned-edge dividers, badge / date-picker chrome, range-border fallback. Overriding `--gf-cell-border` retones every grid border at once.
- **`--gf-header-border` is optional.** When unset, header bottom and right borders inherit `--gf-cell-border`. Set it to give headers a distinct border treatment without affecting body cells.
- **`--gf-cell-border-range` falls back to `--gf-cell-border-focus`.** Range selection borders inherit the focus color when an explicit range token is not provided.
- **Border widths are CSS-level literals today, not tokenized.** Widths (`1px`, `2px`, `3px` across ~25 declarations) are not exposed as variables in v1. Consumers needing custom widths must override the class rules directly. Tokenizing border widths and adding a generic `--gf-border-color` / `--gf-border-width` is planned.

### Interaction state class reference

For lookup by interaction state — class selector, CSS variable, and `GridTheme.colors` field per state — use this table.

| Interaction state | Class / selector | CSS variable(s) | `GridTheme.colors` field(s) |
|-------------------|------------------|-----------------|----------------------------|
| Row hover (body) | `.gf-table-row:hover .gf-cell` (siblings when cell hover on; full row when cell hover off), scoped under `.gf-table-wrapper` + `data-show-row-hover` | `--gf-cell-row-hover-band` → `--gf-cell-background-hover` | `cellRowHoverBand`, `cellBackgroundHover` |
| Cell hover (pointer) | `.gf-table-wrapper .gf-cell:hover` (when not editing / focused / in-range / readonly / changed) + `data-show-cell-hover` | `--gf-cell-pointer-hover` → `--gf-cell-background-hover` | `cellPointerHover`, `cellBackgroundHover` |
| Zebra rows | `.gf-row-odd .gf-cell` when `data-show-zebra-rows='true'` | `--gf-cell-background-zebra-alternate` | `cellBackgroundZebraAlternate` |
| Selected range | `.gf-cell-in-range` | `--gf-cell-background-selected`, `--gf-cell-border-range` → `--gf-cell-border-focus` | `cellBackgroundSelected`, `cellBorderRange` (optional); `cellBorderFocus` |
| Active / focused cell | `.gf-cell-focused`, `.gf-cell:focus-within` | `--gf-cell-background-selected`, `--gf-cell-border-focus`, `--gf-focus` | `cellBackgroundSelected`, `cellBorderFocus`, `focus` |
| Editing | `.gf-cell.gf-cell-editing` | `--gf-cell-background-editing`, `--gf-cell-border-editing`, `--gf-edit` | `cellBackgroundEditing`, `cellBorderEditing`, `edit` |
| Invalid editing | `.gf-cell.gf-cell-editing.gf-cell-invalid` | `--gf-cell-background-editing`, `--gf-cell-error-border` | `cellBackgroundEditing`, `cellErrorBorder` |
| Read-only body cell | `.gf-cell.gf-cell-readonly` | `--gf-cell-readonly-bg` | — |
| Changed (not editing; off with `config.editing.changedCells.highlight: false`) | `.gf-cell.gf-cell-changed` (not `.gf-cell-editing`) | `--gf-cell-background-changed` | `cellBackgroundChanged` |
| Validation message (inline) | (error text in `EditableCell`) | `--gf-cell-error-text` | `cellErrorText` |

**Shared fallbacks (CSS):** Range borders use `var(--gf-cell-border-range, var(--gf-cell-border-focus, …))` when unset. Row/cell hovers fall back to `--gf-cell-background-hover` when band/pointer tokens are unset.

### CSS classes you can target

Every class below is part of GridForge's v1 SemVer-major public surface; consumer stylesheets may key off these names.

**Container and structural classes:**

| Class | Purpose |
|---|---|
| `.gf-container` | Outer grid container; carries `data-gf-theme` and the appearance `data-show-*` attributes |
| `.gf-table-wrapper` | Inner viewport wrapper; scope under which body hover rules apply |
| `.gf-table-row` | Body row (virtual + non-virtual paths) |
| `.gf-row-odd` / `.gf-row-even` | Alternating row markers; zebra rule keys off `.gf-row-odd` when `data-show-zebra-rows='true'` |
| `.gf-cell` | Body cell — primary hook for body styling |
| `.gf-table-cell` | Non-virtual `<table>` body cell variant |
| `.gf-row-selected` | Applied to selected rows (`selection.row` enabled) |

**Interaction-state classes** (typed as `InteractionStateClass` at `packages/react-core/src/types.ts:221-227`; six literal members):

| Class | Applies when |
|---|---|
| `.gf-cell-focused` | Active focused cell |
| `.gf-cell-editing` | Cell is in edit mode |
| `.gf-cell-in-range` | Cell is part of a multi-cell range selection |
| `.gf-cell-changed` | Cell value was committed via edit (display mode only — never combined with `.gf-cell-editing`; not set when `config.editing.changedCells.highlight` is `false`) |
| `.gf-cell-readonly` | Cell is non-editable |
| `.gf-cell-invalid` | Editing buffer fails validation |

Hover is encoded via the `data-cell-pointer-hovered='true'` attribute (not a class), for virtualization performance.

**Header classes:**

| Class | Purpose |
|---|---|
| `.gf-header-cell` | Header cell — bottom/right borders use `--gf-header-border` chain |
| `.gf-header-cell-sortable` | Sortable header (cursor + click affordance) |
| `.gf-header-cell-pinned-left` / `.gf-header-cell-pinned-right` | Pinned-column header variants |
| `.gf-header-content` | Inner flex container for header content |
| `.gf-header-text` | Default header label slot (built-in headers only) |
| `.gf-header-text--truncate` / `.gf-header-text--wrap` | Header text overflow modes |
| `.gf-header-filter-input` | Per-column filter input within header cell |
| `.gf-sort-indicator` | Asc/desc indicator glyph |
| `.gf-sort-priority` | Priority badge inside `.gf-sort-indicator`; renders only when more than one column participates in the sort. Themed via `--gf-sort-priority-bg` / `--gf-sort-priority-text` (theme-token fallbacks). |
| `.gf-column-resize-handle` | Drag-resize handle (8px wide) |

**Pinned-column classes:**

| Class | Purpose |
|---|---|
| `.gf-cell-pinned-left` / `.gf-cell-pinned-right` | Pinned body cells |
| `.gf-cell-pinned-left-edge` / `.gf-cell-pinned-right-edge` | Edge cells in the pinned set; carry the divider rules |

**Column-reorder classes:**

| Class | Purpose |
|---|---|
| `.gf-drag-overlay` | Body-level portal ghost preview that follows the pointer during a column-reorder drag |
| `.gf-drag-overlay-content` | Inner content slot inside the overlay (carries the source header label snapshot) |
| `.gf-drop-indicator` | 2px insertion-line element marking the predicted drop position during a reorder drag |
| `.gf-column-drag-source` | Marker class applied to the source `<th>` / `<div role="columnheader">` while a reorder drag is in progress (default theme dims to 50% opacity) |

**Watermark and a11y classes:**

| Class | Purpose |
|---|---|
| `.gf-watermark-overlay` | Watermark container (commercial enforcement surface) |
| `.gf-watermark-logo` | Watermark logo |
| `.gf-watermark-pattern` / `.gf-watermark-pattern-line` | Watermark text (one line) |
| `.gf-sr-status` | Screen-reader live status region (visually hidden) |

### Worked examples

Override body / selection state tokens:

```css
:root {
  --gf-cell-background: #ffffff;
  --gf-cell-border: #e2e8f0;
  --gf-cell-background-hover: #f8fafc;
  --gf-cell-row-hover-band: #f1f5f9;
  --gf-cell-pointer-hover: #e2e8f0;
  --gf-cell-background-zebra-alternate: #f8fafc;
  --gf-row-background-hover: #f1f5f9;
  --gf-cell-background-selected: #dbeafe;
  --gf-cell-border-range: #60a5fa;
  --gf-cell-border-focus: #3b82f6;
  --gf-focus: #3b82f6;
  --gf-cell-background-editing: #ffffff;
  --gf-cell-border-editing: #10b981;
  --gf-edit: #10b981;
  --gf-cell-error-border: #dc2626;
  --gf-cell-error-text: #dc2626;
}
```

Header-only customization (body cells unaffected):

```css
:root {
  --gf-header-background: #1e293b;
  --gf-header-text: #e2e8f0;
  --gf-header-border: #0f172a;  /* falls back to --gf-cell-border if unset */
  --gf-header-height: 48px;
}
```

Or pass `config.theme` / use `ThemeProvider` with a built-in string or exports such as `basicTheme`, `basicDarkTheme`, `spreadsheetTheme`, `compactDarkTheme`, etc. from `@gridforge/react`.

## License

`@gridforge/react` is licensed MIT (see the LICENSE file) and is free in production with no
licence key. `@gridforge/react-pro` is
commercial software under its own licence and needs a valid licence key for production use.
See https://gridforge.dev for licensing information.

## Contributing

For contribution or partnership inquiries, please contact Phoenix Devs.
