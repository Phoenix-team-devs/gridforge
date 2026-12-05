import { describe, it, expect, afterEach, vi } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { GridForge } from '@gridforge/react';
import type { GridColumn, GridConfig } from '@gridforge/react-core';

/**
 * Keys from a control the app renders inside a custom cell.
 * Typing and Delete / Backspace stay with a text control; navigation keys stay with the grid;
 * `stopPropagation()` keeps every key from the grid.
 */
afterEach(() => cleanup());

type Row = { id: number; name: string };
const rows: Row[] = [
  { id: 1, name: 'A' },
  { id: 2, name: 'B' },
];
const columns: GridColumn<Row>[] = [{ id: 'name', accessorKey: 'name', header: 'Name', size: 120 }];
const getCellValue = (r: number, c: string) => (rows[r] as unknown as Record<string, unknown>)[c];

const CONFIG = {
  editing: { enabled: true, mode: 'inline', activation: ['double-click', 'enter', 'typing'] },
} as const satisfies GridConfig;

const CONTROLS: Record<string, (stop: boolean) => React.ReactElement> = {
  select: (stop) => (
    <select data-testid="app" onKeyDown={(e) => stop && e.stopPropagation()}>
      <option>a</option>
    </select>
  ),
  input: (stop) => <input data-testid="app" onKeyDown={(e) => stop && e.stopPropagation()} />,
  textarea: (stop) => <textarea data-testid="app" onKeyDown={(e) => stop && e.stopPropagation()} />,
};

function setup(control: string, stop = false) {
  const changes: unknown[] = [];
  const view = render(
    <GridForge
      rows={rows}
      columns={columns}
      getCellValue={getCellValue}
      isCellEditable={() => true}
      onCellChange={(...a: unknown[]) => changes.push(a)}
      config={CONFIG}
      renderCell={() => CONTROLS[control]!(stop)}
    />
  );
  const input = view.container.querySelector(
    '[data-row-index="0"][data-column-id="name"] [data-testid="app"]'
  ) as HTMLElement;
  act(() => {
    fireEvent.mouseDown(input, { button: 0, detail: 1 });
    fireEvent.click(input);
    input.focus();
  });
  const press = (key: string, init: Record<string, unknown> = {}) => {
    let notPrevented = true;
    act(() => {
      notPrevented = fireEvent.keyDown(input, { key, ...init });
    });
    return notPrevented;
  };
  const focusedRow = () =>
    view.container
      .querySelector('.gf-cell-focused')
      ?.closest('[data-row-index]')
      ?.getAttribute('data-row-index');
  // The grid editor replaces the app content, so the app control disappears when an edit opens.
  const editOpened = () => !input.isConnected;
  return { press, focusedRow, editOpened, changes };
}

describe('app text control inside a custom cell', () => {
  // Control: without it a grid that never reacts to typing would pass every case below.
  it('a built-in cell with the same config opens its editor on "x"', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        isCellEditable={() => true}
        onCellChange={() => {}}
        config={CONFIG}
      />
    );
    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cell, { button: 0, detail: 1 });
      fireEvent.click(cell);
    });
    act(() => {
      fireEvent.keyDown(cell, { key: 'x' });
    });
    expect(container.querySelector('[data-row-index="0"] input')).toBeTruthy();
  });

  for (const control of Object.keys(CONTROLS)) {
    for (const key of ['x', ' ', 'Delete', 'Backspace']) {
      it(`${control}: "${key}" stays with the control`, () => {
        const g = setup(control);
        expect(g.press(key)).toBe(true);
        expect(g.editOpened()).toBe(false);
        expect(g.changes).toEqual([]);
      });
    }
    it(`${control}: ArrowDown still moves the grid focus`, () => {
      const g = setup(control);
      expect(g.focusedRow()).toBe('0');
      expect(g.press('ArrowDown')).toBe(false);
      expect(g.focusedRow()).toBe('1');
    });
    it(`${control}: stopPropagation() keeps navigation keys too`, () => {
      const g = setup(control, true);
      expect(g.press('ArrowDown')).toBe(true);
      expect(g.focusedRow()).toBe('0');
    });
  }
});

describe("the grid's own checkbox inside custom content is not an app control", () => {
  it('Delete on a read-view checkbox drawn by renderDefaultCell is still handled by the grid', () => {
    const { container } = render(
      <GridForge
        rows={[{ done: true }]}
        columns={[
          {
            id: 'done',
            accessorKey: 'done',
            header: 'Done',
            meta: { format: { type: 'boolean' } },
          },
        ]}
        getCellValue={() => true}
        isCellEditable={() => true}
        onCellChange={() => {}}
        config={CONFIG}
        renderCell={({ renderDefaultCell }: { renderDefaultCell: () => React.ReactNode }) => (
          <div>{renderDefaultCell()}</div>
        )}
      />
    );
    const box = container.querySelector('.gf-cell-boolean-checkbox') as HTMLInputElement;
    const cell = box.closest('.gf-cell') as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cell, { button: 0, detail: 1 });
      fireEvent.click(cell);
    });
    let notPrevented = true;
    act(() => {
      notPrevented = fireEvent.keyDown(box, { key: 'Delete' });
    });
    expect(notPrevented).toBe(false);
  });
});

describe('control next to renderDefaultCell content and contenteditable', () => {
  it('"x" in an app input beside renderDefaultCell content stays with the control', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        isCellEditable={() => true}
        onCellChange={() => {}}
        config={CONFIG}
        renderCell={({ renderDefaultCell }: { renderDefaultCell: () => React.ReactNode }) => (
          <div>
            {renderDefaultCell()}
            <input data-testid="app" />
          </div>
        )}
      />
    );
    const input = container.querySelector('[data-testid="app"]') as HTMLElement;
    act(() => {
      fireEvent.mouseDown(input, { button: 0, detail: 1 });
      fireEvent.click(input);
      input.focus();
    });
    let notPrevented = true;
    act(() => {
      notPrevented = fireEvent.keyDown(input, { key: 'x' });
    });
    expect(notPrevented).toBe(true);
    expect(input.isConnected).toBe(true);
  });

  it('"x" in a contenteditable app element stays with it', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        isCellEditable={() => true}
        onCellChange={() => {}}
        config={CONFIG}
        renderCell={() => <div data-testid="app" contentEditable suppressContentEditableWarning />}
      />
    );
    const el = container.querySelector('[data-testid="app"]') as HTMLElement;
    // jsdom does not implement isContentEditable; a browser does.
    Object.defineProperty(el, 'isContentEditable', { value: true });
    act(() => {
      fireEvent.mouseDown(el, { button: 0, detail: 1 });
      fireEvent.click(el);
    });
    let notPrevented = true;
    act(() => {
      notPrevented = fireEvent.keyDown(el, { key: 'x' });
    });
    expect(notPrevented).toBe(true);
    expect(el.isConnected).toBe(true);
  });
});

describe('the guard applies only inside custom cell content (closest check)', () => {
  // Mutants "closestAny" / "noclosest" (review of 2026-12-01): without the `closest` condition every
  // text control counted as app content and the grid's own editor and checkbox lost their keys.
  it("the grid's own built-in editor input still reaches the editing branch on a typing key", () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        isCellEditable={() => true}
        onCellChange={() => {}}
        config={CONFIG}
      />
    );
    const cell = container.querySelector(
      '[data-row-index="0"][data-column-id="name"] .gf-cell'
    ) as HTMLElement;
    act(() => {
      fireEvent.mouseDown(cell, { button: 0, detail: 1 });
      fireEvent.click(cell);
      fireEvent.doubleClick(cell);
    });
    const editor = container.querySelector('[data-row-index="0"] input') as HTMLInputElement;
    expect(editor).toBeTruthy();
    // `afterKeyWhileEditing` (reveal the editing cell) is the engine's only edit-mode work on a key.
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    raf.mockClear();
    act(() => {
      fireEvent.keyDown(editor, { key: 'x' });
    });
    expect(raf).toHaveBeenCalled();
    raf.mockRestore();
  });

  it('Space on the grid row-selection checkbox (row multi) still toggles the row', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        isCellEditable={() => true}
        onCellChange={() => {}}
        config={{ ...CONFIG, selection: { cell: 'single', row: 'multi' } }}
      />
    );
    const box = container.querySelector(
      '.gf-non-virtual-body .gf-selection-checkbox'
    ) as HTMLInputElement;
    act(() => {
      fireEvent.mouseDown(box, { button: 0, detail: 1 });
      fireEvent.click(box);
    });
    let notPrevented = true;
    act(() => {
      notPrevented = fireEvent.keyDown(box, { key: ' ' });
    });
    // The grid's Space branch calls preventDefault; a swallowed key would leave it untouched.
    expect(notPrevented).toBe(false);
  });
});

describe('Enter, Tab and a non-text input in a custom cell', () => {
  it('Enter in an app input opens the grid editor (current behaviour, Enter stays with the grid)', () => {
    const g = setup('input');
    expect(g.press('Enter')).toBe(false);
    expect(g.editOpened()).toBe(true);
  });

  // Today's behaviour, pinned so a change is deliberate: the caret keys stay with the grid.
  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
    it(`${key} in an app input is the grid's`, () => {
      const g = setup('input');
      expect(g.press(key)).toBe(false);
    });
  }

  it('Tab in an app input moves the grid focus to the next cell', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={[
          { id: 'name', accessorKey: 'name', header: 'Name', size: 120 },
          { id: 'id', accessorKey: 'id', header: 'Id', size: 120 },
        ]}
        getCellValue={(r: number, c: string) => (rows[r] as unknown as Record<string, unknown>)[c]}
        isCellEditable={() => true}
        onCellChange={() => {}}
        config={CONFIG}
        renderCell={({ columnId }: { columnId: string }) =>
          columnId === 'name' ? <input data-testid="app" /> : null
        }
      />
    );
    const input = container.querySelector('[data-testid="app"]') as HTMLElement;
    act(() => {
      fireEvent.mouseDown(input, { button: 0, detail: 1 });
      fireEvent.click(input);
      input.focus();
    });
    let notPrevented = true;
    act(() => {
      notPrevented = fireEvent.keyDown(input, { key: 'Tab' });
    });
    expect(notPrevented).toBe(false);
    expect(
      container
        .querySelector('.gf-cell-focused')
        ?.closest('[data-column-id]')
        ?.getAttribute('data-column-id')
    ).toBe('id');
  });

  // Today's behaviour, pinned: the guard matches on e.key and ignores modifiers, so Ctrl/Cmd+Backspace and
  // Ctrl/Cmd+Delete stay with the control too.
  for (const key of ['Backspace', 'Delete']) {
    for (const mod of ['ctrlKey', 'metaKey']) {
      it(`${mod === 'ctrlKey' ? 'Ctrl' : 'Cmd'}+${key} in an app input stays with the control`, () => {
        const g = setup('input');
        expect(g.press(key, { [mod]: true })).toBe(true);
        expect(g.editOpened()).toBe(false);
      });
    }
  }

  it('Tab in an app input moves the grid and stopPropagation() keeps it from a document listener', () => {
    const runTab = (stop: boolean) => {
      const { container, unmount } = render(
        <GridForge
          rows={rows}
          columns={[
            { id: 'name', accessorKey: 'name', header: 'Name', size: 120 },
            { id: 'id', accessorKey: 'id', header: 'Id', size: 120 },
          ]}
          getCellValue={(r: number, c: string) =>
            (rows[r] as unknown as Record<string, unknown>)[c]
          }
          isCellEditable={() => true}
          onCellChange={() => {}}
          config={CONFIG}
          renderCell={({ columnId }: { columnId: string }) =>
            columnId === 'name' ? (
              <input data-testid="app" onKeyDown={(e) => stop && e.stopPropagation()} />
            ) : null
          }
        />
      );
      const input = container.querySelector('[data-testid="app"]') as HTMLElement;
      act(() => {
        fireEvent.mouseDown(input, { button: 0, detail: 1 });
        fireEvent.click(input);
        input.focus();
      });
      const seen = vi.fn();
      document.addEventListener('keydown', seen);
      act(() => {
        fireEvent.keyDown(input, { key: 'Tab' });
      });
      document.removeEventListener('keydown', seen);
      const col = container
        .querySelector('.gf-cell-focused')
        ?.closest('[data-column-id]')
        ?.getAttribute('data-column-id');
      unmount();
      return { col, reached: seen.mock.calls.length };
    };
    // Control: without stopPropagation the grid moves and the event bubbles to the document.
    expect(runTab(false)).toEqual({ col: 'id', reached: 1 });
    // With stopPropagation the event never reaches the document, and the grid does not move.
    expect(runTab(true)).toEqual({ col: 'name', reached: 0 });
  });

  it('a checkbox input in a custom cell keeps Space, Delete and Backspace', () => {
    const { container } = render(
      <GridForge
        rows={rows}
        columns={columns}
        getCellValue={getCellValue}
        isCellEditable={() => true}
        onCellChange={() => {}}
        config={CONFIG}
        renderCell={() => <input type="checkbox" data-testid="app" />}
      />
    );
    const box = container.querySelector('[data-testid="app"]') as HTMLElement;
    act(() => {
      fireEvent.mouseDown(box, { button: 0, detail: 1 });
      fireEvent.click(box);
      box.focus();
    });
    for (const key of [' ', 'Delete', 'Backspace']) {
      let notPrevented = true;
      act(() => {
        notPrevented = fireEvent.keyDown(box, { key });
      });
      expect(notPrevented).toBe(true);
    }
  });
});
