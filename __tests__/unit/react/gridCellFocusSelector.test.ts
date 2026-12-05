import { describe, it, expect } from 'vitest';

/**
 * Contract for programmatic cell focus: outer td / virtualized host shares data-* with inner
 * `.gf-cell`; focus must target the inner focusable surface (see Grid focusCellDom).
 */
describe('grid cell focus target selector contract', () => {
  it('resolves inner .gf-cell under the data-* host (focusCellDom pattern)', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <table><tbody><tr>
        <td class="gf-table-cell" data-row-index="0" data-column-id="id">
          <div class="gf-cell gf-cell-readonly" tabindex="0" data-row-index="0" data-column-id="id"></div>
        </td>
      </tr></tbody></table>
    `;
    const host = root.querySelector('[data-row-index="0"][data-column-id="id"]');
    const focusTarget = host?.querySelector('.gf-cell') ?? null;
    expect(host?.classList.contains('gf-table-cell')).toBe(true);
    expect(focusTarget?.classList.contains('gf-cell')).toBe(true);
    expect(host).not.toBe(focusTarget);
    expect((focusTarget as HTMLElement).tabIndex).toBe(0);
  });
});
