# GridForge

[![npm version](https://img.shields.io/npm/v/@gridforge/react)](https://www.npmjs.com/package/@gridforge/react) [![npm downloads](https://img.shields.io/npm/dm/@gridforge/react)](https://www.npmjs.com/package/@gridforge/react) [![licence](https://img.shields.io/npm/l/@gridforge/react)](LICENSE) [![CI](https://github.com/Phoenix-team-devs/gridforge/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Phoenix-team-devs/gridforge/actions/workflows/ci.yml)

A React data grid with Excel-like editing, keyboard navigation and its own row and column
virtualization. The **Community** packages are free, MIT-licensed, and free in production.

```bash
npm install @gridforge/react
```

```tsx
import { GridForge } from '@gridforge/react';
import '@gridforge/react/styles';

const rows = [
  { id: 1, name: 'Ada', role: 'Engineer' },
  { id: 2, name: 'Linus', role: 'Maintainer' },
];

const columns = [
  { id: 'name', accessorKey: 'name', header: 'Name' },
  { id: 'role', accessorKey: 'role', header: 'Role' },
];

export function People() {
  return (
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={(rowIndex, columnId) => rows[rowIndex][columnId as keyof (typeof rows)[number]]}
      onCellChange={(rowIndex, columnId, value) => {
        /* update your own state here */
      }}
    />
  );
}
```

GridForge is a **controlled** grid: your application owns the data, and the grid owns the
interaction. `getCellValue` reads a cell; `onCellChange` tells you about an edit.

## What is in this repository

| Package               | What it is                                                              |
| --------------------- | ----------------------------------------------------------------------- |
| `packages/react`      | `@gridforge/react`, the grid component you install                      |
| `packages/react-core` | the React engine underneath: state, selection, editing, virtualization  |
| `packages/core`       | framework-free pieces: formatting, parsing, validation, filtering       |
| `packages/react-pro`  | `@gridforge/react-pro`, the Pro features, under a commercial licence    |
| `samples`             | runnable examples, one folder each, that install the published packages |

`@gridforge/react-pro` adds the Pro features on top of `@gridforge/react`. The free packages never
need it.

## Building from source

```bash
npm install
npm run build
```

The build writes `packages/react/dist`.

## Issues

Found a bug or have an idea? [Open an issue](https://github.com/Phoenix-team-devs/gridforge/issues). See [CONTRIBUTING.md](CONTRIBUTING.md) for how to send a change.

## Licence

The free packages and the samples are MIT; `@gridforge/react-pro` is under its own commercial
licence. [LICENSE](LICENSE) covers the packages in this repository.
