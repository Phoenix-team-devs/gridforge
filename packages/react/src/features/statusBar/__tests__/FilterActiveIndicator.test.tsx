/**
 * Dedicated unit tests for `FilterActiveIndicator` after the prop refactor
 * from `columnFilterCount: number` → `filterActive: boolean`
 * (`Grid.tsx` now derives the boolean from
 * `isFilterActive(filterModel)`).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { FilterActiveIndicator } from '../indicators/FilterActiveIndicator';

afterEach(() => {
  cleanup();
});

describe('FilterActiveIndicator — boolean prop contract', () => {
  it('filterActive=false renders nothing (component absent)', () => {
    const { container } = render(<FilterActiveIndicator filterActive={false} />);
    expect(container.firstChild).toBeNull();
  });

  it('filterActive=true renders "Filter active" span with the documented class', () => {
    const { container } = render(<FilterActiveIndicator filterActive={true} />);
    expect(container.textContent).toBe('Filter active');
    expect(
      container.querySelector('.gf-status-bar__indicator--filter-active')
    ).not.toBeNull();
  });
});

describe('FilterActiveIndicator — announce on boolean transition', () => {
  it('announces "Filter active" on false → true', () => {
    const announce = vi.fn();
    const { rerender } = render(
      <FilterActiveIndicator filterActive={false} announce={announce} />
    );
    expect(announce).not.toHaveBeenCalled();
    rerender(<FilterActiveIndicator filterActive={true} announce={announce} />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Filter active', {
      key: 'status-bar-filter-active',
    });
  });

  it('announces "Filter cleared" on true → false', () => {
    const announce = vi.fn();
    const { rerender } = render(
      <FilterActiveIndicator filterActive={true} announce={announce} />
    );
    rerender(<FilterActiveIndicator filterActive={false} announce={announce} />);
    expect(announce).toHaveBeenCalledWith('Filter cleared', {
      key: 'status-bar-filter-active',
    });
  });

  it('does NOT announce when prop value is unchanged across re-renders', () => {
    const announce = vi.fn();
    const { rerender } = render(
      <FilterActiveIndicator filterActive={true} announce={announce} />
    );
    rerender(<FilterActiveIndicator filterActive={true} announce={announce} />);
    rerender(<FilterActiveIndicator filterActive={true} announce={announce} />);
    expect(announce).not.toHaveBeenCalled();
  });

  it('does NOT announce on mount even when filterActive is initially true', () => {
    const announce = vi.fn();
    render(<FilterActiveIndicator filterActive={true} announce={announce} />);
    expect(announce).not.toHaveBeenCalled();
  });
});
