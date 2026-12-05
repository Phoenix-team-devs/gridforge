import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Regression coverage: the right-most pinned cell lost the right line of
// its focus ring.
//
// `.gf-container` has `width: 100%` and a 1px border. With the default content-box the
// border sat outside that width, so the grid was 2px wider than its parent and a parent
// with `overflow: hidden` clipped the last column's right edge (and the grid's own right
// border). jsdom does not lay out or load external CSS, so — like
// `Grid.zebraCellHoverPrecedence.test.ts` — this asserts the rule in the stylesheet source.

const css = readFileSync(resolve(__dirname, '../../packages/react/src/styles/base.css'), 'utf8');

/** Declarations of the first top-level `.gf-container { … }` rule, comments stripped. */
function containerBlock(): string {
  // Its comments hold `{{ … }}` examples, so cut at the closing brace on its own line.
  const match = css.match(/(?:^|\n)\.gf-container \{\n([\s\S]*?)\n\}/);
  if (!match) throw new Error('no .gf-container rule');
  return match[1].replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('grid container sizing', () => {
  it('keeps its border inside width: 100%', () => {
    const block = containerBlock();
    expect(block).toMatch(/width:\s*100%/);
    expect(block).toMatch(/border:\s*1px/);
    expect(block).toMatch(/box-sizing:\s*border-box/);
  });
});
