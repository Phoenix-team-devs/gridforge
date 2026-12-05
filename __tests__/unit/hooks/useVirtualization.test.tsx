/**
 * useVirtualization: row virtualizer only.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { useVirtualization } from '@gridforge/react-core';

function Harness() {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const result = useVirtualization({
    containerRef,
    rowCount: 10,
    config: {
      enabled: true,
      rowHeight: 40,
      headerHeight: 40,
      initialRect: { width: 800, height: 400 },
    },
  });
  return (
    <div
      ref={containerRef}
      style={{ width: 800, height: 400 }}
      data-virtual-rows-length={result.virtualRows.length}
      data-has-scroll-to-row={typeof result.scrollToRowIndex === 'function' ? 'yes' : 'no'}
      data-total-row-size={result.totalRowSize}
    />
  );
}

describe('useVirtualization', () => {
  it('returns row virtualization fields', () => {
    render(<Harness />);
    const el = document.querySelector('[data-virtual-rows-length]') as HTMLElement;
    expect(el).toBeTruthy();
    expect(el.getAttribute('data-has-scroll-to-row')).toBe('yes');
    expect(Number(el.getAttribute('data-total-row-size'))).toBeGreaterThan(0);
  });
});
