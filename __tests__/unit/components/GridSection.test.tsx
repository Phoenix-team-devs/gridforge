/**
 * GridSection: renders table (colgroup + header) and body (virtualized div or tbody).
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { GridSection } from '@gridforge/react/components/GridSection';

describe('GridSection', () => {
  it('renders table with colgroup, thead, and tbody when not virtualized', () => {
    render(
      <GridSection
        tableWidth={400}
        isVirtualized={false}
        renderColgroup={() => (
          <colgroup>
            <col key="a" style={{ width: 200 }} />
            <col key="b" style={{ width: 200 }} />
          </colgroup>
        )}
        renderHeader={() => (
          <tr>
            <th>A</th>
            <th>B</th>
          </tr>
        )}
        renderBody={() => (
          <tr>
            <td>1</td>
            <td>2</td>
          </tr>
        )}
      />
    );
    const table = document.querySelector('table');
    expect(table).toBeInTheDocument();
    expect(table?.querySelector('colgroup')).toBeInTheDocument();
    expect(table?.querySelector('thead')).toBeInTheDocument();
    expect(table?.querySelector('tbody')).toBeInTheDocument();
    expect(table?.querySelector('.gf-virtualized-body')).not.toBeInTheDocument();
  });

  it('renders table plus virtualized body div when virtualized', () => {
    render(
      <GridSection
        tableWidth={400}
        isVirtualized={true}
        totalRowSize={800}
        renderColgroup={() => <colgroup />}
        renderHeader={() => <tr><th>H</th></tr>}
        renderBody={() => <div role="row">row</div>}
      />
    );
    const table = document.querySelector('table');
    expect(table).toBeInTheDocument();
    expect(table?.classList.contains('gf-virtualized-header')).toBe(true);
    const body = document.querySelector('.gf-virtualized-body');
    expect(body).toBeInTheDocument();
    expect(body).toHaveStyle({ height: '800px' });
    expect(document.querySelector('.gf-virtual-center-shell')).toBeNull();
  });

  it('virtualized mode attaches virtualizedBodyRef to the body container (scroll root is parent responsibility)', () => {
    const bodyRef = React.createRef<HTMLDivElement>();
    render(
      <GridSection
        tableWidth={400}
        isVirtualized={true}
        totalRowSize={400}
        virtualizedBodyRef={bodyRef}
        renderColgroup={() => <colgroup />}
        renderHeader={() => <tr><th>H</th></tr>}
        renderBody={() => <div role="row">row</div>}
      />
    );
    expect(document.querySelector('.gf-virtual-center-shell')).toBeNull();
    expect(bodyRef.current?.classList.contains('gf-virtualized-body')).toBe(true);
    expect(bodyRef.current?.querySelector('[role="row"]')).toBeTruthy();
  });

  it('renders wrapper div when wrapperClassName and wrapperStyle are provided', () => {
    const { container } = render(
      <GridSection
        wrapperClassName="gf-fixed-left-section"
        wrapperStyle={{ width: '100px' }}
        tableWidth={100}
        isVirtualized={false}
        renderColgroup={() => null}
        renderHeader={() => <tr><th>H</th></tr>}
        renderBody={() => <tr><td>X</td></tr>}
      />
    );
    const wrapper = container.querySelector('.gf-fixed-left-section');
    expect(wrapper).toBeInTheDocument();
    expect((wrapper as HTMLElement).style.width).toBe('100px');
  });
});
