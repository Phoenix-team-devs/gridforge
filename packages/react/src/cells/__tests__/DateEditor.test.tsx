/**
 * Regression tests for `DateEditor` after the locale-format refactor.
 *
 * The refactor removed the latent hard-coded `dateFormat="MM/dd/yyyy"`
 * fallback and replaced it with `resolveDisplayDateFormat` driven by
 * `config.formatting.defaultLocale` + `column.meta.format`. EditorHandle
 * contract and inline-edit-session props are preserved verbatim.
 */
import React, { useRef } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { DateEditor } from '../DateEditor';
import type { EditorHandle } from '../editorSessions';

afterEach(() => {
  cleanup();
});

/* ------------------------------------------------------------------ */
/* dateFormat is now derived from config.formatting.defaultLocale      */
/* ------------------------------------------------------------------ */

describe('DateEditor — locale-derived dateFormat (no hard-coded MM/dd/yyyy)', () => {
  it("en-GB → uses 'dd/MM/yyyy' shape (day-month order, slash separator)", () => {
    const { container } = render(
      <DateEditor
        value={new Date(2026, 4, 25, 0, 0, 0, 0)}
        formatType="date"
        formatOptions={{ type: 'date' }}
        formattingDefaultLocale="en-GB"
        pickerLocaleKey="en-GB"
        pickerUses12Hour={false}
        isEditing
        onValueChange={() => {}}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const input = container.querySelector('input') as HTMLInputElement;
    expect(input).toBeTruthy();
    // British format: day first. The 25th of May renders with '25' before
    // '05' (or '5') and slash separators (en-GB short uses '/').
    const v = input.value;
    expect(v).toMatch(/25.*05|25.*5/);
    expect(v).toContain('/');
    expect(v).not.toContain('.');
  });

  it("de-DE → uses dot-separated date shape (dd.MM.yyyy or dd.MM.yy)", () => {
    const { container } = render(
      <DateEditor
        value={new Date(2026, 4, 25, 0, 0, 0, 0)}
        formatType="date"
        formatOptions={{ type: 'date' }}
        formattingDefaultLocale="de-DE"
        pickerLocaleKey="de-DE"
        pickerUses12Hour={false}
        isEditing
        onValueChange={() => {}}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const input = container.querySelector('input') as HTMLInputElement;
    const v = input.value;
    expect(v).toContain('.');
    expect(v).not.toContain('/');
  });

  it("en-US → still uses slash-separated month-first shape (regression: no UK/DE shape leakage)", () => {
    const { container } = render(
      <DateEditor
        value={new Date(2026, 4, 25, 0, 0, 0, 0)}
        formatType="date"
        formatOptions={{ type: 'date' }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={false}
        isEditing
        onValueChange={() => {}}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const input = container.querySelector('input') as HTMLInputElement;
    const v = input.value;
    expect(v).toContain('/');
    expect(v).not.toContain('.');
    // Month-first: '5' or '05' appears before '25'.
    expect(/^0?5.*25/.test(v)).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* EditorHandle imperative contract preserved                          */
/* ------------------------------------------------------------------ */

describe('DateEditor — EditorHandle imperative contract preserved', () => {
  it('exposes getValue / getAnchorElement / persistSelection / blur / initialize / focusAndSelect', () => {
    function TestHarness(): React.ReactElement {
      const handleRef = useRef<EditorHandle | null>(null);
      return (
        <>
          <DateEditor
            ref={handleRef as unknown as React.RefObject<EditorHandle>}
            value={new Date(2026, 4, 25, 0, 0, 0, 0)}
            formatType="date"
            formatOptions={{ type: 'date' }}
            formattingDefaultLocale="en-US"
            pickerLocaleKey="en-US"
            pickerUses12Hour={false}
            isEditing
            onValueChange={() => {}}
            onArmSkipNextBlurSave={() => {}}
          />
          <button
            type="button"
            data-testid="probe"
            onClick={() => {
              const h = handleRef.current!;
              const value = h.getValue();
              const anchor = h.getAnchorElement();
              // Persist + blur should not throw.
              h.persistSelection();
              h.blur();
              (probe as any).result = { hasValue: value != null, hasAnchor: anchor != null };
            }}
          >
            probe
          </button>
        </>
      );
    }
    const probe: { result?: { hasValue: boolean; hasAnchor: boolean } } = {};
    (probe as any).result = undefined;
    const { getByTestId } = render(<TestHarness />);
    // Click the probe to invoke the handle methods.
    (getByTestId('probe') as HTMLButtonElement).click();
    expect((probe as any).result).toBeDefined();
    expect((probe as any).result.hasValue).toBe(true);
    expect((probe as any).result.hasAnchor).toBe(true);
  });

  it('initialize() does not throw with no syncEditValueRef provided', () => {
    function TestHarness(): React.ReactElement {
      const handleRef = useRef<EditorHandle | null>(null);
      return (
        <>
          <DateEditor
            ref={handleRef as unknown as React.RefObject<EditorHandle>}
            value={new Date(2026, 4, 25)}
            formatType="date"
            formatOptions={{ type: 'date' }}
            formattingDefaultLocale="en-US"
            pickerLocaleKey="en-US"
            pickerUses12Hour={false}
            isEditing
            onValueChange={() => {}}
            onArmSkipNextBlurSave={() => {}}
          />
          <button
            type="button"
            data-testid="run"
            onClick={() => {
              handleRef.current!.initialize({
                editActivationSource: 'pointer',
              } as never);
            }}
          >
            run
          </button>
        </>
      );
    }
    const { getByTestId } = render(<TestHarness />);
    expect(() => (getByTestId('run') as HTMLButtonElement).click()).not.toThrow();
  });
});

/* ------------------------------------------------------------------ */
/* Click-away must reach EditorHost's blur commit.                     */
/*                                                                     */
/* Clicking outside the calendar closes it and drops DOM focus to       */
/* <body>. `onCalendarClose` deliberately does not commit for datetime  */
/* (that formatType commits via Apply), so without a blur hand-off the  */
/* edit session stayed open with nothing focused: the engine's document */
/* keydown handler bails while `isEditing`, and the editor's own        */
/* handler never runs because the input lost focus — the cell went dead */
/* to typing AND to arrows. The wiring is on the wrapper, not           */
/* react-datepicker's `onBlur`, which it only forwards while the        */
/* calendar is already closed.                                          */
/* ------------------------------------------------------------------ */

describe('DateEditor — focus leaving the editor reaches onBlur', () => {
  it.each(['datetime', 'date', 'time'] as const)(
    '%s editor forwards focusout to onBlur so the session can commit and close',
    (formatType) => {
      let blurCount = 0;
      const { container } = render(
        <DateEditor
          value={new Date(2026, 4, 25, 14, 30, 0, 0)}
          formatType={formatType}
          formatOptions={{ type: formatType }}
          formattingDefaultLocale="en-US"
          pickerLocaleKey="en-US"
          pickerUses12Hour={false}
          isEditing
          onValueChange={() => {}}
          onArmSkipNextBlurSave={() => {}}
          onBlur={() => {
            blurCount += 1;
          }}
        />,
      );
      const input = container.querySelector('input') as HTMLInputElement;
      expect(input).toBeTruthy();
      input.focus();

      // Focus leaving for something outside the editor (relatedTarget null is
      // what a click on non-focusable page background produces).
      fireEvent.focusOut(input, { relatedTarget: null });

      expect(blurCount).toBe(1);
    },
  );

  it.each([
    ['null relatedTarget (click on non-focusable background)', null],
  ] as const)(
    'datetime: focus leaving the CALENDAR PORTAL reaches onBlur — %s',
    async (_label, relatedTarget) => {
      // After ↑/↓ moves focus onto a calendar day, focus lives in the portal, outside the
      // wrapper — the wrapper delegate cannot see the subsequent click-away focusout. The
      // portal-level delegate must forward it, or the session gets stuck again.
      let blurCount = 0;
      render(
        <DateEditor
          value={new Date(2026, 4, 25, 14, 30, 0, 0)}
          formatType="datetime"
          formatOptions={{ type: 'datetime' }}
          formattingDefaultLocale="en-US"
          pickerLocaleKey="en-US"
          pickerUses12Hour={false}
          isEditing
          onValueChange={() => {}}
          onArmSkipNextBlurSave={() => {}}
          onBlur={() => {
            blurCount += 1;
          }}
        />,
      );
      const portalRoot = document.getElementById('gf-portal-root') as HTMLElement;
      expect(portalRoot).toBeTruthy();
      const day = document.createElement('div');
      day.className = 'react-datepicker__day';
      day.tabIndex = 0;
      portalRoot.appendChild(day);
      day.focus();

      // Focus moving WITHIN the portal must stay silent (day → day).
      const sibling = document.createElement('div');
      sibling.tabIndex = 0;
      portalRoot.appendChild(sibling);
      day.dispatchEvent(
        new FocusEvent('focusout', { bubbles: true, relatedTarget: sibling }),
      );
      // The delegate defers its verdict one tick (react-datepicker's roving-tabindex node
      // swap fires a transient focusout that only resolves as "still in the portal" a tick
      // later) — so flush the tick before asserting silence.
      await new Promise((r) => setTimeout(r, 1));
      expect(blurCount).toBe(0);

      // Focus genuinely leaving the editor surface must reach onBlur, exactly once.
      // `day.blur()` is jsdom's faithful model of the real click-away: focus moves off the
      // day (activeElement -> <body>) and ONE focusout with a null relatedTarget fires.
      void relatedTarget;
      day.blur();
      await new Promise((r) => setTimeout(r, 1));
      expect(blurCount).toBe(1);
      portalRoot.remove();
    },
  );

  it('reports focus arriving so the host can arm its blur guard', () => {
    let focusReceived = 0;
    const { container } = render(
      <DateEditor
        value={new Date(2026, 4, 25, 14, 30, 0, 0)}
        formatType="datetime"
        formatOptions={{ type: 'datetime' }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={false}
        isEditing
        onValueChange={() => {}}
        onArmSkipNextBlurSave={() => {}}
        onFocusReceived={() => {
          focusReceived += 1;
        }}
      />,
    );
    const input = container.querySelector('input') as HTMLInputElement;
    fireEvent.focusIn(input);
    expect(focusReceived).toBeGreaterThan(0);
  });
});

/* ------------------------------------------------------------------ */
/* Parity with HeaderFilterDatePicker                                  */
/* ------------------------------------------------------------------ */

describe('DateEditor — parity test: picker and editor share format resolution', () => {
  it('picker (HeaderFilterDatePicker) and editor (DateEditor) render the same separator for the same locale', async () => {
    const { HeaderFilterDatePicker } = await import(
      '../../features/headerFilter/HeaderFilterDatePicker'
    );
    // Render both surfaces with the SAME locale + format.
    const editorTree = render(
      <DateEditor
        value={new Date(2026, 4, 25)}
        formatType="date"
        formatOptions={{ type: 'date' }}
        formattingDefaultLocale="de-DE"
        pickerLocaleKey="de-DE"
        pickerUses12Hour={false}
        isEditing
        onValueChange={() => {}}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const editorInput = editorTree.container.querySelector('input') as HTMLInputElement;
    const editorValue = editorInput.value;
    editorTree.unmount();

    const pickerTree = render(
      <HeaderFilterDatePicker
        kind="date"
        value="2026-05-25"
        ariaLabel="filter"
        formatContext={{ defaultLocale: 'de-DE', format: undefined }}
        onCommit={() => {}}
      />,
    );
    const pickerInput = pickerTree.container.querySelector(
      'input.gf-datepicker-input',
    ) as HTMLInputElement;
    const pickerValue = pickerInput.value;
    pickerTree.unmount();

    // Both surfaces share the same locale → same separator family.
    // Specifically: both should contain '.' and neither '/'.
    expect(editorValue).toContain('.');
    expect(editorValue).not.toContain('/');
    expect(pickerValue).toContain('.');
    expect(pickerValue).not.toContain('/');
  });
});

/* ------------------------------------------------------------------ */
/* Date-like editors expose `aria-invalid`                             */
/*                                                                     */
/* `TextEditor` and `BooleanEditor` both wire `aria-invalid` from       */
/* `showValidationError`, but `DateEditor` accepted no validation props */
/* at all, so the attribute was ABSENT on date/datetime/time editors —  */
/* not merely `"false"`. Verified in a real browser: the Age (text)     */
/* editor reported `aria-invalid="false"` while the Birth Date editor   */
/* reported no such attribute, which is how this was reported.          */
/* ------------------------------------------------------------------ */

describe('DateEditor — aria-invalid is exposed', () => {
  function renderWith(formatType: 'date' | 'datetime' | 'time', showValidationError: boolean) {
    const { container } = render(
      <DateEditor
        value={new Date(2026, 4, 25, 14, 30, 0, 0)}
        formatType={formatType}
        formatOptions={{ type: formatType }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={false}
        isEditing
        onValueChange={() => {}}
        onArmSkipNextBlurSave={() => {}}
        ariaLabel="Birth Date"
        showValidationError={showValidationError}
        errorMessageId="err-1"
      />,
    );
    return container.querySelector('input') as HTMLInputElement;
  }

  it.each(['date', 'datetime', 'time'] as const)(
    '%s editor always carries the attribute, so a valid field reads "false" rather than omitting it',
    (formatType) => {
      const input = renderWith(formatType, false);
      expect(input.hasAttribute('aria-invalid')).toBe(true);
      expect(input.getAttribute('aria-invalid')).toBe('false');
    },
  );

  it.each(['date', 'datetime', 'time'] as const)(
    '%s editor reports the invalid state and points at the message',
    (formatType) => {
      const input = renderWith(formatType, true);
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe('err-1');
    },
  );

  it('does not point at a message while valid', () => {
    expect(renderWith('date', false).getAttribute('aria-describedby')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* ↑/↓ with the picker closed keeps the editor in edit.                */
/*                                                                     */
/* Review-requested regression: the arrow branch used to call only     */
/* stopPropagation(), leaving the event's default fate to the          */
/* browser/library — the reported exit path. For datetime with the     */
/* calendar closed the branch now also preventDefault()s, a no-op by   */
/* construction. date/time keep their recorded caret-move behavior     */
/* (this found's hard constraint), which also keeps them in edit.      */
/* ------------------------------------------------------------------ */

describe('DateEditor — ↑/↓ with the picker closed stays in edit', () => {
  const renderEditor = (formatType: 'date' | 'time' | 'datetime') => {
    let commits = 0;
    let blurs = 0;
    const utils = render(
      <DateEditor
        value={new Date(2026, 4, 25, 14, 30, 0, 0)}
        formatType={formatType}
        formatOptions={{ type: formatType }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={false}
        isEditing
        onValueChange={() => {
          commits += 1;
        }}
        onArmSkipNextBlurSave={() => {}}
        onBlur={() => {
          blurs += 1;
        }}
      />,
    );
    const input = utils.container.querySelector('input') as HTMLInputElement;
    input.focus();
    return { utils, input, counts: () => ({ commits, blurs }) };
  };

  it.each(['date', 'time', 'datetime'] as const)(
    '%s: ArrowDown/ArrowUp commit nothing, blur nothing, and leave the input mounted',
    (formatType) => {
      const { utils, input, counts } = renderEditor(formatType);

      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'ArrowUp' });

      expect(counts()).toEqual({ commits: 0, blurs: 0 });
      // The editor is still mounted and still the editing surface.
      expect(utils.container.querySelector('input')).toBe(input);
    },
  );

  it.each(['date', 'time', 'datetime'] as const)(
    '%s: closed-picker arrows are preventDefaulted (they step the segment)',
    (formatType) => {
      // fireEvent returns false when preventDefault was called on the cancelable event.
      const { utils, input } = renderEditor(formatType);
      expect(fireEvent.keyDown(input, { key: 'ArrowDown' })).toBe(false);
      expect(fireEvent.keyDown(input, { key: 'ArrowUp' })).toBe(false);
      utils.unmount();
    },
  );
});

/* ------------------------------------------------------------------ */
/* ↑/↓ with the picker closed STEPS the segment under the caret. Unit  */
/* is derived from the display format string, so the mapping survives  */
/* locale ordering. Stepping is draft-only — commit still happens via  */
/* Enter/Tab/blur.                                                     */
/* ------------------------------------------------------------------ */

describe('DateEditor — ↑/↓ steps the focused segment', () => {
  // Intl separates the meridiem with U+202F (narrow no-break space); normalize whitespace
  // flavors before comparing so the assertions state intent, not codepoints.
  const norm = (v: string) => v.replace(/[\u202f\u00a0]/g, ' ');

  const renderEditor = () => {
    let commits = 0;
    const utils = render(
      <DateEditor
        value={new Date(2024, 0, 10, 14, 30, 0, 0)} // Jan 10 2024, 2:30 PM
        formatType="datetime"
        formatOptions={{ type: 'datetime' }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={true}
        isEditing
        onValueChange={() => {
          commits += 1;
        }}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const input = utils.container.querySelector('input') as HTMLInputElement;
    input.focus();
    return { utils, input, commits: () => commits };
  };

  it('steps the month up and down with natural carry, committing nothing', () => {
    const { input, commits } = renderEditor();
    expect(norm(input.value)).toBe('01/10/2024, 2:30 PM');

    // jsdom resets the selection to the end on every controlled re-render and never runs
    // the rAF reselect, so the segment is re-selected before each press — in the browser
    // the editor's own reselect does this.
    const pressOnMonth = (key: string) => {
      input.setSelectionRange(0, 2);
      fireEvent.keyDown(input, { key });
    };
    pressOnMonth('ArrowUp');
    expect(norm(input.value)).toBe('02/10/2024, 2:30 PM');

    pressOnMonth('ArrowDown');
    pressOnMonth('ArrowDown');
    // Jan - 1 month carries into December of the previous year.
    expect(norm(input.value)).toBe('12/10/2023, 2:30 PM');

    expect(commits()).toBe(0); // draft-only until Enter/Tab/blur
  });

  it('steps the minute with hour carry at :59', () => {
    const { input } = renderEditor();
    const minuteStart = input.value.indexOf(':') + 1;
    input.setSelectionRange(minuteStart, minuteStart + 2);
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // 2:30 -> 2:29
    expect(norm(input.value)).toBe('01/10/2024, 2:29 PM');

    // :00 underflow carries into the hour.
    for (let m = 29; m >= 0; m--) {
      input.setSelectionRange(minuteStart, minuteStart + 2);
      fireEvent.keyDown(input, { key: 'ArrowDown' });
    }
    expect(norm(input.value)).toBe('01/10/2024, 1:59 PM');
  });

  it('toggles the meridiem segment without a date carry', () => {
    const { input } = renderEditor();
    const pressOnMeridiem = () => {
      input.setSelectionRange(input.value.length - 2, input.value.length);
      fireEvent.keyDown(input, { key: 'ArrowUp' });
    };
    pressOnMeridiem();
    expect(norm(input.value)).toBe('01/10/2024, 2:30 AM');
    pressOnMeridiem();
    expect(norm(input.value)).toBe('01/10/2024, 2:30 PM');
  });

  it('the stepped value is what Enter commits', () => {
    let committed: unknown = null;
    const utils = render(
      <DateEditor
        value={new Date(2024, 0, 10, 14, 30, 0, 0)}
        formatType="datetime"
        formatOptions={{ type: 'datetime' }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={true}
        isEditing
        onValueChange={(v) => {
          committed = v;
        }}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const input = utils.container.querySelector('input') as HTMLInputElement;
    input.focus();
    input.setSelectionRange(3, 5); // day segment
    fireEvent.keyDown(input, { key: 'ArrowUp' }); // day 10 -> 11
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(committed).toBeInstanceOf(Date);
    expect((committed as Date).getDate()).toBe(11);
    expect((committed as Date).getMonth()).toBe(0);
  });
});

describe('DateEditor — ↑/↓ after typing reports the stepped value', () => {
  // `renderDefaultEditor`'s live `value` reads `getValue()` inside `syncEditValueRef`; the stepped date must be
  // what that read returns, not the typed draft it replaces.
  it('getValue() inside syncEditValueRef sees the stepped date, not the typed draft', () => {
    const handle = React.createRef<EditorHandle>();
    const seen: Array<[unknown, unknown]> = [];
    const utils = render(
      <DateEditor
        ref={handle}
        value={new Date(2024, 0, 10, 14, 30, 0, 0)}
        formatType="datetime"
        formatOptions={{ type: 'datetime' }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={true}
        isEditing
        syncEditValueRef={(iso) => seen.push([iso, handle.current?.getValue()])}
        onValueChange={() => {}}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const input = utils.container.querySelector('input') as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: '01/15/2024, 2:30 PM' } });
    const typed = seen.length;
    expect((seen[typed - 1][1] as Date).getDate()).toBe(15);
    input.setSelectionRange(3, 5); // day segment
    fireEvent.keyDown(input, { key: 'ArrowUp' }); // day 15 -> 16
    // The sync call the step makes (its argument is the stepped date) reads the stepped date.
    const step = seen.slice(typed).find(([iso]) => typeof iso === 'string' && new Date(iso).getDate() === 16);
    expect(step).toBeDefined();
    expect(step![1]).toBeInstanceOf(Date);
    expect((step![1] as Date).getDate()).toBe(16);
  });
});

/* ------------------------------------------------------------------ */
/* Segment traversal scrolls the segment into view                     */
/*                                                                     */
/* `setSelectionRange` positions the selection but never adjusts       */
/* `scrollLeft`, so in a cell narrower than its rendered value the     */
/* user edited a segment they could not see. Both positioning sites    */
/* (←/→ nav and the ↑/↓ post-step reselect) now call                   */
/* `scrollSegmentIntoView`. jsdom has no layout or canvas, so overflow */
/* is simulated by defining scrollWidth/clientWidth, which drives the  */
/* helper's proportional fallback (browser uses canvas measureText).   */
/* ------------------------------------------------------------------ */

describe('DateEditor — segment traversal scrolls into view', () => {
  const renderOverflowing = () => {
    const utils = render(
      <DateEditor
        value={new Date(2024, 0, 10, 14, 30, 0, 0)} // 01/10/2024, 2:30 PM
        formatType="datetime"
        formatOptions={{ type: 'datetime' }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={true}
        isEditing
        onValueChange={() => {}}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const input = utils.container.querySelector('input') as HTMLInputElement;
    // Simulate a 60px-wide cell holding a 190px-wide value.
    Object.defineProperty(input, 'scrollWidth', { configurable: true, value: 190 });
    Object.defineProperty(input, 'clientWidth', { configurable: true, value: 60 });
    input.scrollLeft = 0;
    input.focus();
    return input;
  };

  it('ArrowRight to the last segment scrolls right; ArrowLeft back to the first scrolls home', () => {
    const input = renderOverflowing();
    // Walk right to the final segment (meridiem) — well past the 60px viewport.
    input.setSelectionRange(0, 2);
    for (let i = 0; i < 6; i++) fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(input.scrollLeft).toBeGreaterThan(100);

    // Walk back to the first segment — scrolls home.
    for (let i = 0; i < 6; i++) fireEvent.keyDown(input, { key: 'ArrowLeft' });
    expect(input.scrollLeft).toBe(0);
  });

  it('the ↑/↓ post-step reselect also scrolls the stepped segment into view', () => {
    const input = renderOverflowing();
    // Step the meridiem (last segment, off-screen at scrollLeft 0). The controlled
    // re-render replaces the value; the layout effect re-selects the segment and now
    // also scrolls it into view.
    input.setSelectionRange(input.value.length - 2, input.value.length);
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input.scrollLeft).toBeGreaterThan(100);
  });

  // The typing moves select the next segment programmatically too,
  // so they must reveal it the same way (typing "45" in the minute left AM/PM hidden).
  it('typing auto-advance, separator jump and a/p reveal the segment they land on', async () => {
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const typeDigit = async (input: HTMLInputElement, ch: string) => {
      const s = input.selectionStart ?? 0;
      const e = input.selectionEnd ?? s;
      if (fireEvent.keyDown(input, { key: ch })) {
        fireEvent.input(input, { target: { value: input.value.slice(0, s) + ch + input.value.slice(e) } });
        input.setSelectionRange(s + 1, s + 1);
      }
      await tick();
    };

    // Auto-advance: a complete minute selects the meridiem.
    const a = renderOverflowing();
    a.setSelectionRange(14, 16); // minute
    await typeDigit(a, '4');
    await typeDigit(a, '5');
    expect([a.selectionStart, a.selectionEnd]).toEqual([17, 19]);
    expect(a.scrollLeft).toBeGreaterThan(100);
    cleanup();

    // Separator jump from the minute to the meridiem.
    const b = renderOverflowing();
    b.setSelectionRange(14, 16);
    fireEvent.keyDown(b, { key: ' ' });
    expect([b.selectionStart, b.selectionEnd]).toEqual([17, 19]);
    expect(b.scrollLeft).toBeGreaterThan(100);
    cleanup();

    // a / p on the meridiem keeps it in view.
    const c = renderOverflowing();
    c.setSelectionRange(17, 19);
    c.scrollLeft = 0;
    fireEvent.keyDown(c, { key: 'a' });
    expect(c.value.replace(/[\u202f\u00a0]/g, ' ')).toMatch(/AM$/);
    expect(c.scrollLeft).toBeGreaterThan(100);
  });

  it('a non-overflowing input never moves', () => {
    const utils = render(
      <DateEditor
        value={new Date(2024, 0, 10, 14, 30, 0, 0)}
        formatType="datetime"
        formatOptions={{ type: 'datetime' }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={true}
        isEditing
        onValueChange={() => {}}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const input = utils.container.querySelector('input') as HTMLInputElement;
    Object.defineProperty(input, 'scrollWidth', { configurable: true, value: 190 });
    Object.defineProperty(input, 'clientWidth', { configurable: true, value: 190 });
    input.scrollLeft = 0;
    input.focus();
    input.setSelectionRange(0, 2);
    for (let i = 0; i < 6; i++) fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(input.scrollLeft).toBe(0);
  });
});

describe('DateEditor — typing activation applies the activating keystroke', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const focusOpts = (source: 'typing' | 'pointer' | 'keyboard') => ({
    sessionKey: null,
    snapshot: undefined,
    hasFocusedThisSession: false,
    editActivationSource: source,
    editingCellVisibleInViewport: true,
    editStartMode: 'select-all' as const,
  });

  const renderWithHandle = (
    formatType: 'date' | 'datetime' | 'time',
    value: Date,
    extraFormat: { dateStyle?: 'medium'; timeStyle?: 'medium'; hour12?: boolean } = {}
  ) => {
    const handle: { current: EditorHandle | null } = { current: null };
    const commits: unknown[] = [];
    const synced: string[] = [];
    const utils = render(
      <DateEditor
        ref={handle as unknown as React.RefObject<EditorHandle>}
        value={value}
        formatType={formatType}
        formatOptions={{ type: formatType, ...extraFormat }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={true}
        isEditing
        syncEditValueRef={(v) => synced.push(v)}
        onValueChange={(v) => commits.push(v)}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const input = utils.container.querySelector('input') as HTMLInputElement;
    // Mirrors EditorHost: initialize() synchronously, focusAndSelect() after mount.
    const open = (source: 'typing' | 'pointer' | 'keyboard', editValue: string) => {
      handle.current!.initialize({ value, editValue });
      handle.current!.focusAndSelect(focusOpts(source));
    };
    // jsdom does not run the browser's default insertion on keydown, so a typed
    // digit is: keydown (our handler may move the selection), then the insertion
    // the browser would perform, then the auto-advance macrotask.
    const typeDigit = async (ch: string) => {
      const notPrevented = fireEvent.keyDown(input, { key: ch });
      if (notPrevented) {
        const start = input.selectionStart ?? 0;
        const end = input.selectionEnd ?? start;
        const next = input.value.slice(0, start) + ch + input.value.slice(end);
        fireEvent.input(input, { target: { value: next } });
        input.setSelectionRange(start + 1, start + 1);
      }
      await tick();
    };
    const sel = () => [input.selectionStart, input.selectionEnd];
    return { input, commits, synced, open, typeDigit, sel, handle };
  };

  it('typing activation: the digit lands in the first segment and auto-advances when decisive', async () => {
    const { input, commits, open, sel } = renderWithHandle('date', new Date(2024, 0, 10));
    expect(input.value).toBe('01/10/2024');
    open('typing', '7');
    expect(input.value).toBe('7/10/2024'); // month replaced, nothing else touched
    expect(sel()).toEqual([2, 4]); // 7 can only be July → day segment selected
    expect(commits).toEqual([]); // draft-only
  });

  it('a whole date typed digit by digit over an existing one comes out clean', async () => {
    const { input, open, typeDigit, sel } = renderWithHandle('date', new Date(1990, 4, 15));
    expect(input.value).toBe('05/15/1990');
    open('typing', '0');
    expect(input.value).toBe('0/15/1990');
    expect(sel()).toEqual([1, 1]); // 0 is not decisive — stays in the month
    await typeDigit('8');
    expect(input.value).toBe('08/15/1990');
    expect(sel()).toEqual([3, 5]); // month complete → day selected
    fireEvent.keyDown(input, { key: '/' }); // separator right after auto-advance: no double skip
    expect(sel()).toEqual([3, 5]);
    await typeDigit('2');
    await typeDigit('0');
    expect(input.value).toBe('08/20/1990');
    expect(sel()).toEqual([6, 10]); // year selected
    await typeDigit('1');
    await typeDigit('9');
    await typeDigit('9');
    await typeDigit('5');
    expect(input.value).toBe('08/20/1995');
  });

  it('selecting one segment (mouse) and typing edits only that segment', async () => {
    const { input, open, typeDigit } = renderWithHandle('date', new Date(1996, 3, 14));
    open('keyboard', '04/14/1996');
    input.setSelectionRange(3, 5); // the user selected "14" with the mouse
    await typeDigit('1');
    expect(input.value).toBe('04/1/1996');
    await typeDigit('5');
    expect(input.value).toBe('04/15/1996');
  });

  it('", " after an auto-advance does not skip the hour; digits and letters on the meridiem are swallowed', async () => {
    const { input, open, typeDigit, sel } = renderWithHandle(
      'datetime',
      new Date(2024, 0, 10, 14, 30)
    );
    open('keyboard', '');
    input.setSelectionRange(6, 10); // year selected (as after the day auto-advanced)
    await typeDigit('2');
    await typeDigit('0');
    await typeDigit('2');
    await typeDigit('4');
    expect(sel()).toEqual([12, 13]); // year complete → hour selected
    fireEvent.keyDown(input, { key: ',' });
    fireEvent.keyDown(input, { key: ' ' });
    expect(sel()).toEqual([12, 13]); // still the hour — the typed ", " was consumed, not a double jump
    await typeDigit('4'); // decisive hour → minute selected
    expect(sel()).toEqual([14, 16]);
    fireEvent.keyDown(input, { key: ':' }); // consumed too
    await typeDigit('1');
    await typeDigit('5');
    expect(sel()).toEqual([17, 19]); // minute complete → meridiem selected
    fireEvent.keyDown(input, { key: ' ' });
    const before = input.value;
    expect(fireEvent.keyDown(input, { key: '5' })).toBe(false); // preventDefault
    expect(fireEvent.keyDown(input, { key: 'm' })).toBe(false);
    expect(input.value).toBe(before);
    fireEvent.keyDown(input, { key: 'a' });
    expect(input.value.replace(/[\u202f\u00a0]/g, ' ')).toBe('01/10/2024, 4:15 AM');
  });

  it('separator keys jump to the next segment; a / p set the meridiem', () => {
    const { input, open, sel } = renderWithHandle('datetime', new Date(2024, 0, 10, 14, 30));
    open('keyboard', '');
    expect(sel()).toEqual([0, 2]);
    expect(fireEvent.keyDown(input, { key: '/' })).toBe(false); // preventDefault
    expect(sel()).toEqual([3, 5]);
    fireEvent.keyDown(input, { key: '/' });
    fireEvent.keyDown(input, { key: ',' });
    fireEvent.keyDown(input, { key: ':' });
    fireEvent.keyDown(input, { key: ' ' }); // now on the meridiem
    fireEvent.keyDown(input, { key: 'a' });
    expect(input.value.replace(/[\u202f\u00a0]/g, ' ')).toBe('01/10/2024, 2:30 AM');
  });

  it('a month-name format (dateStyle medium) keeps free typing: no seed, letters reach the input', () => {
    const { input, open, commits } = renderWithHandle('date', new Date(2024, 0, 10), {
      dateStyle: 'medium',
    });
    const before = input.value;
    expect(before).toMatch(/^Jan/);
    open('typing', '3');
    expect(input.value).toBe(before); // a digit seed would break "Jan 10, 2024"
    expect(fireEvent.keyDown(input, { key: 'F' })).toBe(true); // not swallowed
    fireEvent.input(input, { target: { value: 'Feb 5, 2025' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    const d = commits[0] as Date;
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2025, 1, 5]);
  });

  it('24-hour (HH) and seconds (ss) formats are numeric: the activating digit seeds the first segment', () => {
    const h24 = renderWithHandle('datetime', new Date(2024, 0, 10, 14, 30), { hour12: false });
    expect(h24.input.value).toMatch(/14:30/);
    h24.open('typing', '3');
    expect(h24.input.value).toMatch(/^3\/10\/2024/);
    const secs = renderWithHandle('time', new Date(2024, 0, 10, 14, 30, 5), {
      timeStyle: 'medium',
    });
    expect(secs.input.value).toMatch(/:05/);
    secs.open('typing', '3');
    expect(secs.input.value).toMatch(/^3:30:05/);
  });

  it('Enter commits a finished draft; a half-typed one never commits garbage', () => {
    const a = renderWithHandle('date', new Date(2024, 0, 10));
    a.open('typing', '7');
    fireEvent.keyDown(a.input, { key: 'Enter' });
    expect(a.commits).toHaveLength(1);
    const d = a.commits[0] as Date;
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2024, 6, 10]); // 7/10/2024
    cleanup();

    const b = renderWithHandle('date', new Date(2024, 0, 10));
    b.open('keyboard', '');
    fireEvent.input(b.input, { target: { value: '7' } }); // unparseable draft
    fireEvent.keyDown(b.input, { key: 'Enter' });
    expect(b.commits).toEqual([]); // stays in edit
    const onBlur = b.handle.current!.getValue() as Date;
    expect(onBlur.getMonth()).toBe(0); // click-away hands back the original, not Jul 1 2001
    expect(b.synced[b.synced.length - 1]).toBe(new Date(2024, 0, 10).toISOString()); // engine buffer too
    fireEvent.input(b.input, { target: { value: '' } });
    expect(b.synced[b.synced.length - 1]).toBe(' '); // emptied input stays a deliberate clear (a space: '' is an untouched editor's buffer)
  });

  it('a half-typed time never leaks into the commit, and an emptied time draft clears', () => {
    const orig = new Date(2024, 0, 10, 9, 15);
    const a = renderWithHandle('time', orig);
    a.open('keyboard', '');
    fireEvent.input(a.input, { target: { value: '01/' } });
    expect((a.handle.current!.getValue() as Date).getTime()).toBe(orig.getTime());
    cleanup();

    const b = renderWithHandle('time', orig);
    b.open('keyboard', '');
    fireEvent.input(b.input, { target: { value: '' } });
    expect(b.handle.current!.getValue()).toBeNull();
  });

  it('Enter and Tab on a cell that is already empty commit nothing', () => {
    for (const key of ['Enter', 'Tab']) {
      const a = renderWithHandle('date', null as unknown as Date);
      a.open('keyboard', '');
      fireEvent.input(a.input, { target: { value: '1' } });
      fireEvent.input(a.input, { target: { value: '' } });
      fireEvent.keyDown(a.input, { key });
      expect(a.commits).toEqual([]);
      cleanup();
    }
    const b = renderWithHandle('date', new Date(2024, 0, 10));
    b.open('keyboard', '');
    fireEvent.input(b.input, { target: { value: '' } });
    fireEvent.keyDown(b.input, { key: 'Tab' });
    expect(b.commits).toEqual([null]);
  });

  it('single-digit month/day still parses (7/4/1995), 2-digit year does not', () => {
    const a = renderWithHandle('date', new Date(2024, 0, 10));
    a.open('keyboard', '');
    fireEvent.input(a.input, { target: { value: '7/4/1995' } });
    fireEvent.keyDown(a.input, { key: 'Enter' });
    const d = a.commits[0] as Date;
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([1995, 6, 4]);
    cleanup();

    const b = renderWithHandle('date', new Date(2024, 0, 10));
    b.open('keyboard', '');
    fireEvent.input(b.input, { target: { value: '7/4/95' } });
    fireEvent.keyDown(b.input, { key: 'Enter' });
    expect(b.commits).toEqual([]);
  });

  it('pointer / keyboard activations never consume editValue as a seed', () => {
    for (const source of ['pointer', 'keyboard'] as const) {
      const { input, open } = renderWithHandle('date', new Date(2024, 0, 10));
      open(source, '7');
      expect(input.value).toBe('01/10/2024');
      cleanup();
    }
  });
});

/* ------------------------------------------------------------------ */
/* Ctrl/Cmd+Enter commits into the selection.                          */
/*                                                                     */
/* Plain Enter / Shift+Enter keep committing and navigating. With no   */
/* `onCommitToSelection`, or one returning false, Ctrl/Cmd+Enter is    */
/* exactly plain Enter; when it returns true the editor neither        */
/* commits the cell (no second undo step) nor navigates.               */
/* ------------------------------------------------------------------ */

describe('DateEditor — Ctrl/Cmd+Enter', () => {
  const renderDate = (onCommitToSelection?: (v: unknown) => boolean) => {
    const commits: unknown[] = [];
    const navs: string[] = [];
    const utils = render(
      <DateEditor
        value={new Date(2026, 0, 1, 0, 0, 0, 0)}
        formatType="date"
        formatOptions={{ type: 'date' }}
        formattingDefaultLocale="en-US"
        pickerLocaleKey="en-US"
        pickerUses12Hour={false}
        isEditing
        onValueChange={(v) => commits.push(v)}
        onCommitAndNavigate={(d) => navs.push(d)}
        onCommitToSelection={onCommitToSelection}
        onArmSkipNextBlurSave={() => {}}
      />,
    );
    const input = utils.container.querySelector('input') as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: '01/15/2026' } });
    return { input, commits, navs };
  };
  const day = (v: unknown) => (v instanceof Date ? v.getDate() : v);

  it('plain Enter commits and moves down; Shift+Enter commits and moves up', () => {
    const a = renderDate();
    fireEvent.keyDown(a.input, { key: 'Enter' });
    expect(a.commits.map(day)).toEqual([15]);
    expect(a.navs).toEqual(['down']);
    cleanup();
    const b = renderDate();
    fireEvent.keyDown(b.input, { key: 'Enter', shiftKey: true });
    expect(b.commits.map(day)).toEqual([15]);
    expect(b.navs).toEqual(['up']);
  });

  it.each([
    ['ctrlKey', 'no onCommitToSelection'],
    ['metaKey', 'no onCommitToSelection'],
  ] as const)('%s+Enter with %s behaves exactly like Enter', (mod) => {
    const { input, commits, navs } = renderDate();
    fireEvent.keyDown(input, { key: 'Enter', [mod]: true });
    expect(commits.map(day)).toEqual([15]);
    expect(navs).toEqual(['down']);
  });

  it('Ctrl+Enter with onCommitToSelection returning false behaves exactly like Enter', () => {
    const calls: unknown[] = [];
    const { input, commits, navs } = renderDate((v) => {
      calls.push(v);
      return false;
    });
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(calls.map(day)).toEqual([15]);
    expect(commits.map(day)).toEqual([15]);
    expect(navs).toEqual(['down']);
  });

  it('Cmd+Enter with onCommitToSelection returning true hands the value over and does not commit or navigate', () => {
    const calls: unknown[] = [];
    const { input, commits, navs } = renderDate((v) => {
      calls.push(v);
      return true;
    });
    const notCancelled = fireEvent.keyDown(input, { key: 'Enter', metaKey: true });
    expect(notCancelled).toBe(false);
    expect(calls.map(day)).toEqual([15]);
    expect(commits).toEqual([]);
    expect(navs).toEqual([]);
  });
});
