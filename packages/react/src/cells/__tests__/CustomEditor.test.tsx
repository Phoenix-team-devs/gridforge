import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { parseValue } from '@gridforge/core';
import { CustomEditor } from '../CustomEditor';

afterEach(() => cleanup());

function setup(parser: ((s: string) => any) | undefined = (s) => parseValue(s, 'number')) {
  const fills: unknown[] = [];
  const changes: unknown[] = [];
  const ref = React.createRef<any>();
  const utils = render(
    <CustomEditor
      ref={ref}
      value={5}
      parser={parser}
      render={({ value, setEditCellValue }) => (
        <input data-testid="in" value={value ?? ''} onChange={(e) => setEditCellValue(e.target.value)} />
      )}
      setEditValue={() => {}}
      onValueChange={(v) => changes.push(v)}
      onCommitToSelection={(v) => {
        fills.push(v);
        return true;
      }}
      onBlur={() => {}}
      onFocusReceived={() => {}}
      onArmSkipNextBlurSave={() => {}}
    />
  );
  const input = utils.getByTestId('in') as HTMLInputElement;
  const type = (text: string) => fireEvent.change(input, { target: { value: text } });
  return { fills, changes, ref, input, type };
}

describe('CustomEditor: text the column parser does not accept', () => {
  it('keeps the cell value for getValue and Enter', () => {
    const g = setup();
    g.type('abc');
    expect(g.ref.current.getValue()).toBe(5);
    fireEvent.keyDown(g.input, { key: 'Enter' });
    expect(g.changes).toEqual([]);
  });

  it('Ctrl/Cmd+Enter fills nothing into the selection', () => {
    const g = setup();
    g.type('abc');
    fireEvent.keyDown(g.input, { key: 'Enter', ctrlKey: true });
    expect(g.fills).toEqual([]);
    expect(g.changes).toEqual([]);
  });

  it('Ctrl/Cmd+Enter still fills a number, and an emptied box fills null', () => {
    const a = setup();
    a.type('12');
    fireEvent.keyDown(a.input, { key: 'Enter', metaKey: true });
    expect(a.fills).toEqual([12]);
    cleanup();
    const b = setup();
    b.type('');
    fireEvent.keyDown(b.input, { key: 'Enter', metaKey: true });
    expect(b.fills).toEqual([null]);
  });

  it('Ctrl/Cmd+Enter without a parser or with a non-string draft does not throw', () => {
    const a = setup(null as any);
    a.type('abc');
    expect(() => fireEvent.keyDown(a.input, { key: 'Enter', ctrlKey: true })).not.toThrow();
    cleanup();
    const b = setup((s: string) => parseValue(s.trim(), 'number'));
    b.ref.current.initialize?.({ value: 7, editValue: undefined });
    expect(() => fireEvent.keyDown(b.input, { key: 'Enter', ctrlKey: true })).not.toThrow();
  });

  it('a value that is not a string is committed as given', () => {
    const g = setup();
    expect(g.ref.current.getValue()).toBe(5);
  });
});
