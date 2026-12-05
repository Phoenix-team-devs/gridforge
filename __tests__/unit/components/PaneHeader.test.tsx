import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { PaneHeader } from '../../../packages/react/src/components/PaneHeader';

describe('PaneHeader', () => {
  it('renders header shell and wraps headerContent in table/thead', () => {
    const columns: any[] = [{ id: 'name', accessorKey: 'name', header: 'Name' }];
    const widths: Record<string, number> = { name: 140 };
    const headerRef = React.createRef<HTMLDivElement>();

    const { container } = render(
      <PaneHeader
        headerRef={headerRef}
        columns={columns}
        widths={widths}
        totalWidth={140}
        headerContent={
          <tr>
            <th data-column-id="name">Name</th>
          </tr>
        }
      />
    );

    const header = container.querySelector('.gf-pane-header') as HTMLDivElement | null;
    expect(header).toBeTruthy();
    expect(headerRef.current).toBe(header);
    const table = container.querySelector('.gf-table.gf-virtualized-header') as HTMLTableElement | null;
    expect(table).toBeTruthy();
    expect(table?.style.width).toBe('140px');
    expect(container.querySelector('th[data-column-id="name"]')?.textContent).toBe('Name');
    // TableColgroup is rendered directly by PaneHeader — verify colgroup is present in DOM
    expect(container.querySelector('colgroup')).toBeTruthy();
  });

  it('renders flex variant with headerContent directly', () => {
    const columns: any[] = [{ id: 'name', accessorKey: 'name', header: 'Name' }];
    const widths: Record<string, number> = { name: 140 };
    const headerRef = React.createRef<HTMLDivElement>();

    const { container } = render(
      <PaneHeader
        headerRef={headerRef}
        columns={columns}
        widths={widths}
        totalWidth={140}
        headerContent={
          <div role="row">
            <div role="columnheader" data-column-id="name">Name</div>
          </div>
        }
        variant="flex"
      />
    );

    const header = container.querySelector('.gf-pane-header') as HTMLDivElement | null;
    expect(header).toBeTruthy();
    // flex variant does not render a table
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('[data-column-id="name"]')?.textContent).toBe('Name');
  });
});
