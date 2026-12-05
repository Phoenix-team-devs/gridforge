/**
 * Checkbox-column clipboard contract:
 * copy, cut and paste skip checkbox cells. Unit tests for the ClipboardManager paths the
 * record names (Tests 9-12). The cut tests (9, 10, 12) are in
 * `@gridforge/react-pro`'s tests: cut is Pro.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ClipboardManager } from './ClipboardManager';

const CHECKBOX = '__gf_row_select__';

describe('ClipboardManager — row-selection checkbox column', () => {
  let writeTextMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    writeTextMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', {
      clipboard: { writeText: writeTextMock, readText: vi.fn().mockResolvedValue('') },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const columns = [
    { id: 'a', accessorKey: 'a' as const },
    { id: 'b', accessorKey: 'b' as const },
  ];
  const noRows = new Set<number>();

  describe('copy', () => {
    // Test 11: a single-cell copy with
    // checkbox focus is a no-op.
    it('single-cell copy with checkbox focus and no selection is a no-op', async () => {
      const getCellValue = vi.fn().mockReturnValue('should-not-read');
      const result = await new ClipboardManager().copy(
        getCellValue,
        columns,
        null,
        { rowIndex: 0, columnId: CHECKBOX },
        noRows,
        [CHECKBOX, 'a', 'b'],
        undefined,
        { html: false }
      );
      expect(result).toBeNull();
      expect(getCellValue).not.toHaveBeenCalled();
      expect(writeTextMock).not.toHaveBeenCalled();
    });
  });
});
