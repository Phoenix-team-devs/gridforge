import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridConfig } from '@gridforge/react';

// A wrapped header grows to its text, unless `config.layout.headerHeight` is set: an
// explicit value is the exact header height, on all four render paths and in every pane.

type Row = { id: number; name: string };
const rows: Row[] = Array.from({ length: 3 }, (_, i) => ({ id: i + 1, name: `Row ${i + 1}` }));
const getCellValue = (i: number, c: string) => rows[i]?.[c as keyof Row];

// 26 characters: three 20px lines in the jsdom model below, so the wrapped header wants 60px.
const LABEL = 'Name of the customer acct.';
const LINE = 20;

const columns = (pinned: boolean): GridColumn<Row>[] => [
  {
    id: 'id',
    accessorKey: 'id',
    header: 'ID',
    size: 60,
    ...(pinned ? { pinned: 'left' as const } : {}),
  },
  { id: 'name', accessorKey: 'name', header: LABEL, size: 100 },
  {
    id: 'tail',
    accessorKey: 'name',
    header: 'Tail',
    size: 60,
    ...(pinned ? { pinned: 'right' as const } : {}),
  },
];

const paths = [
  { name: 'Path 1 (pinned, virtual)', pinned: true, virtual: true },
  { name: 'Path 2 (unpinned, virtual)', pinned: false, virtual: true },
  { name: 'Path 3 (unpinned, non-virtual)', pinned: false, virtual: false },
  { name: 'Path 4 (pinned, non-virtual)', pinned: true, virtual: false },
];

/** Height of the title row that holds the given column's header cell (div row or pinned `tr`). */
function titleRowHeight(container: HTMLElement, columnId: string): number {
  const cell = container.querySelector<HTMLElement>(
    `.gf-header-cell[data-column-id="${columnId}"]`
  )!;
  return parseFloat(cell.closest<HTMLElement>('.gf-header-title-row')!.style.height);
}

describe('explicit layout.headerHeight against a wrapped header', () => {
  let original: PropertyDescriptor | undefined;

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly cb: ResizeObserverCallback) {}
        observe(el: Element) {
          // Browsers report every new target once, right after `observe`.
          queueMicrotask(() =>
            act(() => this.cb([{ target: el } as ResizeObserverEntry], this as never))
          );
        }
        unobserve() {}
        disconnect() {}
      }
    );
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      fn(0);
      return 0;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    // jsdom has no layout: a wrapped header label reports one 20px line per started 10 characters.
    original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('gf-header-text--wrap')
          ? Math.ceil((this.textContent ?? '').length / 10) * LINE
          : 0;
      },
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    // jsdom defines `scrollHeight` on `Element.prototype`, so there is usually no own descriptor here:
    // remove the stub instead of leaving it on `HTMLElement.prototype`.
    if (original) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', original);
    else delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight;
  });

  async function mount(cols: GridColumn<Row>[], config: GridConfig<Row>) {
    const view = render(
      <GridForge
        rows={rows}
        columns={cols}
        getCellValue={getCellValue}
        onCellChange={() => {}}
        config={config}
      />
    );
    // Let the observers report, as they do before the next frame in a browser.
    await act(async () => {});
    return view.container;
  }

  const wrapConfig = (virtual: boolean, headerHeight?: number): GridConfig<Row> => ({
    textOverflow: { header: 'wrap' },
    virtualization: { enabled: virtual },
    ...(headerHeight === undefined ? {} : { layout: { headerHeight } }),
  });

  // Every pane's title row: the pinned panes must agree with the centre.
  const ids = (pinned: boolean) => (pinned ? ['id', 'name', 'tail'] : ['name']);

  it.each(paths)(
    '$name: without headerHeight the header grows to the wrapped text',
    async ({ pinned, virtual }) => {
      const c = await mount(columns(pinned), wrapConfig(virtual));
      for (const id of ids(pinned)) expect(titleRowHeight(c, id)).toBe(60);
    }
  );

  it.each(paths)(
    '$name: a smaller explicit headerHeight wins (no growth)',
    async ({ pinned, virtual }) => {
      const c = await mount(columns(pinned), wrapConfig(virtual, 30));
      for (const id of ids(pinned)) expect(titleRowHeight(c, id)).toBe(30);
    }
  );

  it.each(paths)(
    '$name: a larger explicit headerHeight wins (no shrink to the text)',
    async ({ pinned, virtual }) => {
      const c = await mount(columns(pinned), wrapConfig(virtual, 90));
      for (const id of ids(pinned)) expect(titleRowHeight(c, id)).toBe(90);
    }
  );

  it('a per-column meta.textOverflow.header wrap grows without headerHeight and stays exact with it', async () => {
    const cols = columns(false).map((col) =>
      col.id === 'name' ? { ...col, meta: { textOverflow: { header: 'wrap' as const } } } : col
    );
    const grown = await mount(cols, {});
    expect(titleRowHeight(grown, 'name')).toBe(60);
    cleanup();
    const fixed = await mount(cols, { virtualization: {}, layout: { headerHeight: 30 } });
    expect(titleRowHeight(fixed, 'name')).toBe(30);
  });

  // jsdom applies no stylesheet, so the header cells' CSS floor is checked through the variable
  // base.css reads: an explicit value below the theme height must lower it too, or the cells hang
  // over row 0 (with and without wrap).
  it.each([
    { name: 'wrap', config: wrapConfig(false, 30) },
    { name: 'no wrap', config: { virtualization: {}, layout: { headerHeight: 30 } } },
  ])("$name: an explicit headerHeight is also the header cells' floor", async ({ config }) => {
    const c = await mount(columns(true), config);
    const grid = c.querySelector<HTMLElement>('.gf-container')!;
    expect(grid.style.getPropertyValue('--gf-header-cell-min-height')).toBe('30px');
  });

  it('a consumer styles.container value for the variable still wins', async () => {
    const c = await mount(columns(false), {
      ...wrapConfig(false, 30),
      styles: { container: { ['--gf-header-cell-min-height' as string]: '50px' } },
    });
    const grid = c.querySelector<HTMLElement>('.gf-container')!;
    expect(grid.style.getPropertyValue('--gf-header-cell-min-height')).toBe('50px');
  });

  it('an explicit headerHeight makes the title row clip; unset or negative does not', async () => {
    const read = async (config: GridConfig<Row>) => {
      const c = await mount(columns(true), config);
      return c
        .querySelector<HTMLElement>('.gf-container')!
        .style.getPropertyValue('--gf-header-title-row-overflow');
    };
    expect(await read(wrapConfig(false, 10))).toBe('clip');
    expect(await read(wrapConfig(false))).toBe('initial');
    expect(await read(wrapConfig(false, -5))).toBe('initial');
  });

  it('with an explicit headerHeight the header focus ring is drawn inside the clipped row', async () => {
    const read = async (config: GridConfig<Row>) => {
      const c = await mount(columns(true), config);
      return c
        .querySelector<HTMLElement>('.gf-container')!
        .style.getPropertyValue('--gf-header-cell-focus-offset');
    };
    expect(await read(wrapConfig(false, 30))).toBe('-2px');
    expect(await read(wrapConfig(false))).toBe('initial');
    expect(await read(wrapConfig(false, -5))).toBe('initial');
    const css = readFileSync(
      resolve(__dirname, '../../packages/react/src/styles/base.css'),
      'utf8'
    );
    expect(css).toMatch(
      /:where\(\.gf-header-title-row \.gf-header-cell:focus-visible\) \{[^}]*outline-offset:\s*var\(--gf-header-cell-focus-offset,\s*0px\)/
    );
  });

  it.each(paths)(
    '$name: every title row carries the class base.css clips',
    async ({ pinned, virtual }) => {
      const c = await mount(columns(pinned), wrapConfig(virtual, 10));
      for (const id of ids(pinned)) {
        const row = c
          .querySelector(`.gf-header-cell[data-column-id="${id}"]`)!
          .closest('.gf-header-title-row')!;
        expect(row.classList.contains('gf-header-title-row')).toBe(true);
      }
    }
  );

  it('base.css: the title row reads the overflow variable, visible by default', () => {
    const css = readFileSync(
      resolve(__dirname, '../../packages/react/src/styles/base.css'),
      'utf8'
    );
    const rule = /\n\.gf-header-title-row \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(rule).toMatch(/overflow-y:\s*var\(--gf-header-title-row-overflow,\s*visible\)/);
  });

  it("base.css reads that variable for the header cells' floor, with the theme height as fallback", () => {
    const css = readFileSync(
      resolve(__dirname, '../../packages/react/src/styles/base.css'),
      'utf8'
    );
    const rule = /\.gf-header-cell \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(rule).toMatch(
      /min-height:\s*var\(--gf-header-cell-min-height,\s*var\(--gf-header-height,\s*40px\)\)/
    );
  });

  it('without an explicit headerHeight the variable is reset, so a grid nested in another grid keeps the theme floor', async () => {
    const c = await mount(columns(false), wrapConfig(false));
    const grid = c.querySelector<HTMLElement>('.gf-container')!;
    expect(grid.style.getPropertyValue('--gf-header-cell-min-height')).toBe('initial');
  });

  it('a negative headerHeight does not lower the floor', async () => {
    const c = await mount(columns(false), wrapConfig(false, -5));
    const grid = c.querySelector<HTMLElement>('.gf-container')!;
    expect(grid.style.getPropertyValue('--gf-header-cell-min-height')).toBe('initial');
  });

  it('a headerHeight that is not a finite number is not explicit: the header still grows', async () => {
    const c = await mount(columns(false), wrapConfig(false, Number.NaN));
    expect(titleRowHeight(c, 'name')).toBe(60);
  });
});
