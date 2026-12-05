/**
 * T85 — `BaseCell` icon slot: the public `iconPrefix` prop and the module's decoration through the
 * cell context (the prop is kept and the context value wins over it, unchanged precedence).
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { BaseCell } from '@gridforge/react';
import { CellConditionalFormattingContext } from '../../../packages/react/src/components/CellConditionalFormattingContext';

const slot = (c: HTMLElement) => c.querySelector('.gf-cell > span.gf-cf-icon-prefix');

describe('T85 — BaseCell icon slot: prop and context', () => {
  it('prop only, no provider: renders span.gf-cf-icon-prefix > b (M127)', () => {
    const { container } = render(<BaseCell iconPrefix={<b className="prop-icon" />}>x</BaseCell>);
    expect(slot(container)).not.toBeNull();
    expect(slot(container)!.innerHTML).toBe('<b class="prop-icon"></b>');
  });

  it('context decoration.iconPrefix and the prop set: renders the context icon only (M126)', () => {
    const { container } = render(
      <CellConditionalFormattingContext.Provider
        value={{ decoration: { iconPrefix: <i className="ctx-icon" /> }, basicCellClassName: null }}
      >
        <BaseCell iconPrefix={<b className="prop-icon" />}>x</BaseCell>
      </CellConditionalFormattingContext.Provider>
    );
    expect(container.querySelectorAll('span.gf-cf-icon-prefix').length).toBe(1);
    expect(slot(container)!.innerHTML).toBe('<i class="ctx-icon"></i>');
  });

  it('context decoration without iconPrefix: the prop renders', () => {
    const { container } = render(
      <CellConditionalFormattingContext.Provider
        value={{ decoration: { className: 'dec' }, basicCellClassName: null }}
      >
        <BaseCell iconPrefix={<b className="prop-icon" />}>x</BaseCell>
      </CellConditionalFormattingContext.Provider>
    );
    expect(slot(container)!.innerHTML).toBe('<b class="prop-icon"></b>');
  });

  it('no provider and no prop: no span', () => {
    const { container } = render(<BaseCell>x</BaseCell>);
    expect(container.querySelector('.gf-cf-icon-prefix')).toBeNull();
  });

  it('the icon span sits after the underlay and before the content', () => {
    const { container } = render(
      <CellConditionalFormattingContext.Provider
        value={{
          decoration: { underlay: <em className="u" />, iconPrefix: <i /> },
          basicCellClassName: null,
        }}
      >
        <BaseCell>text</BaseCell>
      </CellConditionalFormattingContext.Provider>
    );
    const kids = [...container.querySelector('.gf-cell')!.children].map(
      (e) => `${e.tagName}.${e.className}`
    );
    expect(kids.slice(0, 2)).toEqual(['EM.u', 'SPAN.gf-cf-icon-prefix']);
  });
});
