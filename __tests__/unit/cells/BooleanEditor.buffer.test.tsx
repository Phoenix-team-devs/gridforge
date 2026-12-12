/** An editor remounted mid-session (virtualised row) shows the toggle still in the buffer. */
import React, { createRef } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { BooleanEditor, checkboxBufferToken, checkboxValueFromBuffer } from '../../../packages/react/src/cells/BooleanEditor';
import type { EditorHandle } from '../../../packages/react/src/cells/editorSessions';

afterEach(() => cleanup());

const config = { type: 'checkbox' as const, checkedValue: 'Y', uncheckedValue: 'N' };
const noop = () => {};

describe('BooleanEditor edit buffer', () => {
  it.each([
    // [stored value, buffer, checked]
    ['N', checkboxBufferToken(true), true],
    ['N', checkboxBufferToken(false), false],
    // A remount after unchecking a stored 'Y' keeps the cell unchecked.
    ['Y', checkboxBufferToken(false), false],
    ['Y', checkboxBufferToken(true), true],
    // The untouched start buffer is the stored text, not a toggle.
    ['N', 'Y', false],
    ['N', '', false],
    ['Y', '', true],
  ])('initialises over the stored value %s from buffer %j', (stored, editValue, checked) => {
    const ref = createRef<EditorHandle>();
    const { container } = render(
      <BooleanEditor
        ref={ref}
        value={stored}
        checkboxConfig={config}
        isEditing
        setEditValue={noop}
        onValueChange={noop}
        onBlur={noop}
        onFocusReceived={noop}
        onArmSkipNextBlurSave={noop}
        editorInstanceId={1}
        showValidationError={false}
        errorMessageId="e"
      />
    );
    act(() => ref.current!.initialize({ value: stored, editValue }));
    expect(container.querySelector('input')!.checked).toBe(checked);
  });

  it('maps only the configured values', () => {
    expect(checkboxValueFromBuffer(checkboxBufferToken(true), config)).toEqual({ value: 'Y' });
    expect(checkboxValueFromBuffer(checkboxBufferToken(false), config)).toEqual({ value: 'N' });
    expect(checkboxValueFromBuffer('Y', config)).toBeNull();
  });
});
