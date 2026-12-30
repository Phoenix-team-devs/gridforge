/** A column may draw its header through `meta[PLUGIN_HEADER_RENDERER]` and keep `header` as its name. */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { PLUGIN_HEADER_RENDERER } from '@gridforge/react-core';
import { GridForge } from '../../Grid';

afterEach(cleanup);

describe('PLUGIN_HEADER_RENDERER', () => {
  it.each([undefined, { left: ['name'] }])('draws the header and keeps the title (pinned: %j)', (pinnedColumns) => {
    const { container, getByTestId } = render(
      <GridForge
        rows={[{ name: 'bella' }]}
        columns={[
          {
            id: 'name',
            accessorKey: 'name',
            header: 'Name',
            meta: { [PLUGIN_HEADER_RENDERER]: () => <b data-testid="drawn">drawn</b> },
          } as any,
        ]}
        getCellValue={() => 'bella'}
        config={{ pinnedColumns }}
      />
    );
    expect(getByTestId('drawn')).toBeTruthy();
    expect(container.querySelector('[title="Name"]')).not.toBeNull();
  });
});
