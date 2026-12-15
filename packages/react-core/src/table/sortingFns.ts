/**
 * The built-in sort comparators, copied unchanged from TanStack Table v8.21.3
 * (`table-core/src/sortingFns.ts`) so sorted order stays exactly what it was, quirks included.
 *
 * MIT License, Copyright (c) 2016 Tanner Linsley.
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions: The above copyright notice and this
 * permission notice shall be included in all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
 * NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
 * OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
import type { BuiltInSortingFn, SortingFn } from './types';

export const reSplitAlphaNumeric = /([0-9]+)/gm;

const alphanumeric: SortingFn<any> = (rowA, rowB, columnId) =>
  compareAlphanumeric(
    toString(rowA.getValue(columnId)).toLowerCase(),
    toString(rowB.getValue(columnId)).toLowerCase()
  );

const alphanumericCaseSensitive: SortingFn<any> = (rowA, rowB, columnId) =>
  compareAlphanumeric(toString(rowA.getValue(columnId)), toString(rowB.getValue(columnId)));

const text: SortingFn<any> = (rowA, rowB, columnId) =>
  compareBasic(
    toString(rowA.getValue(columnId)).toLowerCase(),
    toString(rowB.getValue(columnId)).toLowerCase()
  );

const textCaseSensitive: SortingFn<any> = (rowA, rowB, columnId) =>
  compareBasic(toString(rowA.getValue(columnId)), toString(rowB.getValue(columnId)));

const datetime: SortingFn<any> = (rowA, rowB, columnId) => {
  const a = rowA.getValue<Date>(columnId);
  const b = rowB.getValue<Date>(columnId);
  // `>` and `<` handle nullish values and Dates (`===` would compare Date identity).
  return a > b ? 1 : a < b ? -1 : 0;
};

const basic: SortingFn<any> = (rowA, rowB, columnId) =>
  compareBasic(rowA.getValue(columnId), rowB.getValue(columnId));

function compareBasic(a: any, b: any) {
  return a === b ? 0 : a > b ? 1 : -1;
}

function toString(a: any): string {
  if (typeof a === 'number') {
    if (isNaN(a) || a === Infinity || a === -Infinity) return '';
    return String(a);
  }
  if (typeof a === 'string') return a;
  return '';
}

/** Numbers, mixed alphanumeric text, `null`, `undefined` and `Infinity`; slow but inclusive. */
function compareAlphanumeric(aStr: string, bStr: string) {
  // Split on number groups, keep the delimiter, drop empty pieces.
  const a = aStr.split(reSplitAlphaNumeric).filter(Boolean);
  const b = bStr.split(reSplitAlphaNumeric).filter(Boolean);

  while (a.length && b.length) {
    const aa = a.shift()!;
    const bb = b.shift()!;
    const an = parseInt(aa, 10);
    const bn = parseInt(bb, 10);
    // Kept as in the original: the default (string) sort of two numbers decides which is NaN.
    const combo = [an, bn].sort();

    // Both are text.
    if (isNaN(combo[0]!)) {
      if (aa > bb) return 1;
      if (bb > aa) return -1;
      continue;
    }
    // One text, one number.
    if (isNaN(combo[1]!)) return isNaN(an) ? -1 : 1;
    // Both numbers.
    if (an > bn) return 1;
    if (bn > an) return -1;
  }

  return a.length - b.length;
}

export const sortingFns: Record<BuiltInSortingFn, SortingFn<any>> = {
  alphanumeric,
  alphanumericCaseSensitive,
  text,
  textCaseSensitive,
  datetime,
  basic,
};
