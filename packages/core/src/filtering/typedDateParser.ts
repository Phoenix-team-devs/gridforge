/**
 * Typed-value-to-ISO partial-date parser + predicate evaluator.
 *
 * Parses a user-typed string against a column's `displayFormat`
 * token (the `date-fns` / `react-datepicker`-compatible token string produced
 * by `resolveDisplayDateFormat`) into a structured partial date predicate
 * that can be applied cheaply against a cell's ISO `YYYY-MM-DD` string.
 *
 * The parser runs ONCE per filter-leaf change (per keystroke), not per row.
 * Per-row work is dominated by `cellValue.toISOString().slice(0, 10)` plus
 * cheap string-slice comparisons (~O(1) per row).
 *
 * Pure-core (no React imports). Governed by the `coreBoundary` constraint.
 *
 * **Token vocabulary** (case-insensitive — `date-fns` uses lowercase
 * `yyyy/MM/dd`, but the examples and consumer-readable docs use uppercase
 * `YYYY/MM/DD`; both are accepted):
 * - `YYYY` / `yyyy` — 4-digit year.
 * - `MM` — zero-padded month (1-12 → `01`-`12`).
 * - `M` — month (1-12).
 * - `DD` / `dd` — zero-padded day (1-31 → `01`-`31`).
 * - `D` / `d` — day (1-31).
 * - Any non-alphanumeric character is treated as a literal separator.
 *
 * **ISO-shape bypass**: if the typed string matches an ISO
 * prefix shape (`YYYY` / `YYYY-MM` / `YYYY-MM-DD`), the parser short-circuits
 * to a bypass predicate that uses direct ISO `startsWith` / equality — the
 * direct ISO matching is preserved across all locales without per-locale parser
 * involvement.
 */

/**
 * Parsed typed-date predicate. Captures the parsed components plus an
 * ISO-bypass flag for the short-circuit path.
 */
export interface TypedDatePredicate {
  /** When `true`, the predicate is the direct-ISO `startsWith` form. */
  isoShapeBypass?: boolean;
  /** ISO prefix to compare against (only set when `isoShapeBypass` is true). */
  iso?: string;
  /** Parsed year as a 4-character zero-padded string, or `undefined`. */
  year?: string;
  /** Parsed month as a 2-character zero-padded string (`'01'`-`'12'`), or `undefined`. */
  month?: string;
  /** Parsed day as a 2-character zero-padded string (`'01'`-`'31'`), or `undefined`. */
  day?: string;
}

/**
 * ISO-prefix shape sniff. Matches `YYYY` / `YYYY-MM` / `YYYY-MM-DD` exactly
 * — but the bare 4-digit year-prefix case is restricted to first-digit
 * `1` or `2` (covering years 1000-2999, the practical product window). The
 * restriction distinguishes year prefixes (`1994`, `2026`) from separator-
 * elision MM+DD inputs (`0919` as `MM=09, DD=19`) which
 * begin with `0` or `3-9`. Year prefixes with `-MM` or `-MM-DD` continuation
 * accept any 4-digit shape (the `-` separator makes the intent
 * unambiguous).
 */
const ISO_SHAPE_RE = /^(?:[12]\d{3}|\d{4}-\d{2}(?:-\d{2})?)$/;

/** Token kinds recognized inside a `displayFormat` string. */
type TokenKind = 'year' | 'month' | 'day' | 'separator';

interface FormatToken {
  kind: TokenKind;
  /** Expected length in digits (4 for year; 2 for `MM`/`DD`; 1-2 for `M`/`D`). */
  length: number;
  /** Whether single-digit values are auto-padded to 2 digits (always `true` for `MM`/`DD`; never for `M`/`D`). */
  zeroPadded: boolean;
}

/**
 * Tokenizes a `displayFormat` string into year / month / day / separator
 * components. Case-insensitive on alpha tokens.
 *
 * Examples:
 * - `'MM/dd/yyyy'` → `[MM, '/', DD, '/', YYYY]`
 * - `'dd.MM.yyyy'` → `[DD, '.', MM, '.', YYYY]`
 * - `'yyyy-MM-dd'` → `[YYYY, '-', MM, '-', DD]`
 */
function tokenizeFormat(displayFormat: string): FormatToken[] {
  const tokens: FormatToken[] = [];
  let i = 0;
  while (i < displayFormat.length) {
    const ch = displayFormat[i];
    const lower = ch.toLowerCase();
    // Year: `yyyy` / `YYYY`. Walk while the char matches `y` (case-insens).
    if (lower === 'y') {
      let len = 0;
      while (i < displayFormat.length && displayFormat[i].toLowerCase() === 'y') {
        len++;
        i++;
      }
      // Only 4-digit year is supported by the parser. 2-digit year (`yy`)
      // is not in any built-in locale; falls back to 4-digit semantics.
      tokens.push({ kind: 'year', length: 4, zeroPadded: false });
      continue;
    }
    // Month: `M` / `MM` / `MMM` / `MMMM`. The parser only handles numeric
    // months (`M` / `MM`); named months (`MMM` / `MMMM`) are non-numeric
    // and cannot be matched against typed digits — treated as a literal
    // separator that consumes whatever the user typed for that position
    // (effectively skipping that component for partial-date matching).
    if (ch === 'M') {
      let len = 0;
      while (i < displayFormat.length && displayFormat[i] === 'M') {
        len++;
        i++;
      }
      if (len <= 2) {
        tokens.push({ kind: 'month', length: 2, zeroPadded: len === 2 });
      } else {
        // Named-month token (MMM / MMMM). Skip — the parser cannot match
        // typed digits against a localized name. Treat as no-op.
        // (No token pushed; the next iteration consumes the next char.)
      }
      continue;
    }
    // Day: `D` / `DD` / `d` / `dd`.
    if (lower === 'd') {
      let len = 0;
      while (i < displayFormat.length && displayFormat[i].toLowerCase() === 'd') {
        len++;
        i++;
      }
      tokens.push({ kind: 'day', length: 2, zeroPadded: len === 2 });
      continue;
    }
    // Alpha char (other than y/M/d): part of an unknown token (e.g. weekday,
    // hour). Skip over the run of identical alpha chars.
    if (/[A-Za-z]/.test(ch)) {
      const runChar = ch;
      while (i < displayFormat.length && displayFormat[i] === runChar) {
        i++;
      }
      continue;
    }
    // Quoted literal (e.g. date-fns escapes `'T'` for the T in ISO datetime).
    // Consume until the next quote.
    if (ch === "'") {
      i++; // skip opening quote
      while (i < displayFormat.length && displayFormat[i] !== "'") {
        i++;
      }
      if (i < displayFormat.length) i++; // skip closing quote
      continue;
    }
    // Anything else (`/`, `-`, `.`, ` `, etc.) is a literal separator.
    tokens.push({ kind: 'separator', length: 1, zeroPadded: false });
    i++;
  }
  return tokens;
}

/**
 * Walk the typed string against the tokenized format, consuming digits into
 * year / month / day components. Returns `null` if any component value is
 * invalid (e.g., month=99, day=32) or if the typed string contains no
 * recognizable digits at all (garbage input).
 *
 * Lenient-separator policy: separator-elision is
 * supported. Typing `0919` against `MM/DD/YYYY` is consumed as
 * `MM=09, DD=19`. A separator character in the typed string is treated as
 * "advance past current token", regardless of which separator the format
 * expects at that position.
 */
function walkTyped(
  typed: string,
  tokens: readonly FormatToken[],
): { year?: string; month?: string; day?: string } | null {
  const numericTokens = tokens.filter((t) => t.kind !== 'separator');
  if (numericTokens.length === 0) return null;

  // Trim — leading/trailing whitespace is not part of any component.
  const input = typed.trim();
  if (input.length === 0) return { /* empty — matches all */ };

  let typedIdx = 0;
  let tokIdx = 0;
  // Per-component digit buffer.
  const buffers: { [K in 'year' | 'month' | 'day']?: string } = {};
  // Tracks whether the previous character caused an auto-advance (buffer
  // filled to expected length, tokIdx already bumped). Used to distinguish
  // a separator that follows an auto-advance (consume without bumping
  // tokIdx — Bug A) from a separator that skips an entirely empty
  // component (do bump tokIdx — e.g., `xyz123` test where alpha is
  // treated as separator-advance before any digits).
  let justAutoAdvanced = false;

  while (typedIdx < input.length && tokIdx < numericTokens.length) {
    const tok = numericTokens[tokIdx];
    const ch = input[typedIdx];

    if (/\d/.test(ch)) {
      // Consume the digit into the current token's buffer.
      const key = tok.kind as 'year' | 'month' | 'day';
      const buf = (buffers[key] ?? '') + ch;
      buffers[key] = buf;
      typedIdx++;
      // Component-fills (auto-advance) when buffer length reaches the
      // expected length of THIS component. For year, that's always 4.
      // For zero-padded month / day, that's 2. For single-digit month / day
      // (`M` / `D`), the next token's start (a separator in the typed
      // string) triggers advance — we don't auto-advance after 1 digit
      // because the user might type `12` for month or `31` for day.
      if (buf.length >= tok.length) {
        tokIdx++;
        justAutoAdvanced = true;
      } else {
        justAutoAdvanced = false;
      }
    } else {
      // Non-digit in typed string. Lenient policy:
      // - If the separator follows an auto-advance (Bug A), consume it
      //   without bumping tokIdx (the previous component already advanced
      //   the cursor; the separator is structurally redundant).
      // - Otherwise (separator after partial-fill OR before any digits in
      //   this component), advance tokIdx so the next token receives the
      //   subsequent input.
      typedIdx++;
      if (justAutoAdvanced) {
        justAutoAdvanced = false;
      } else {
        tokIdx++;
      }
    }
  }

  // No digits consumed at all → garbage input.
  if (
    buffers.year == null &&
    buffers.month == null &&
    buffers.day == null
  ) {
    return null;
  }

  // Validate + normalize per component.
  let normalizedYear: string | undefined;
  let normalizedMonth: string | undefined;
  let normalizedDay: string | undefined;

  if (buffers.year != null) {
    // Year is treated as a prefix — preserve digits verbatim. The predicate
    // matches `iso.slice(0, year.length) === year` so `'19'` matches all
    // 19xx years, and `'1994'` matches 1994 exactly.
    normalizedYear = buffers.year;
  }
  if (buffers.month != null) {
    const buf = buffers.month;
    if (buf.length === 2) {
      // Full 2-digit month must be valid (01-12).
      const m = Number(buf);
      if (!Number.isFinite(m) || m < 1 || m > 12) return null;
      normalizedMonth = m < 10 ? `0${m}` : String(m);
    } else {
      // 1-digit month — preserve verbatim. The predicate evaluator
      // (D.4) treats single-digit MM/DD as a PREFIX-OR-PADDED match: `1`
      // → matches `'01'` (January exact) OR any month-string starting
      // with `'1'` (`'10'`/`'11'`/`'12'` → Oct/Nov/Dec). `0` → matches
      // `'01'`-`'09'` via the startsWith branch. This delivers monotonic
      // live-narrowing as the user types — every keystroke is a strict
      // narrowing of the previous one. Chosen after
      // manual verification.
      normalizedMonth = buf;
    }
  }
  if (buffers.day != null) {
    const buf = buffers.day;
    if (buf.length === 2) {
      const d = Number(buf);
      if (!Number.isFinite(d) || d < 1 || d > 31) return null;
      normalizedDay = d < 10 ? `0${d}` : String(d);
    } else {
      // 1-digit day — preserve verbatim. Same PREFIX-OR-PADDED semantic
      // as month above.
      normalizedDay = buf;
    }
  }

  return {
    year: normalizedYear,
    month: normalizedMonth,
    day: normalizedDay,
  };
}

/**
 * Parses a typed needle against the column's `displayFormat` and returns a
 * `TypedDatePredicate` suitable for evaluation via `applyTypedDatePredicate`.
 *
 * Returns `null` when the typed input contains no recognizable digits AND
 * is not the empty string (i.e. garbage like `'abc'`). The caller treats
 * a `null` return as "no rows match" (consistent with the existing
 * `equalsOp` behavior on impossible ISO inputs).
 *
 * Returns a predicate with no components set (`{}`) when the typed input
 * is empty or contains only separators. The caller treats this as
 * "match all" (matches the existing `startsWithOp` empty-needle invariant).
 *
 * **ISO-shape bypass:** when the typed input matches `/^\d{4}(-\d{2}(-\d{2})?)?$/`,
 * the parser returns `{ isoShapeBypass: true, iso: typed }` — the caller
 * uses the direct ISO `startsWith` (or equality) path, preserving
 * direct ISO matching.
 */
export function parseTypedDateNeedle(
  needle: string,
  displayFormat: string,
): TypedDatePredicate | null {
  if (needle.length === 0) {
    // Empty needle — caller treats as "match all" (existing `startsWithOp`
    // empty-needle invariant).
    return {};
  }

  // ISO-shape bypass: short-circuit to preserve direct ISO matching. Works under
  // any locale.
  const trimmed = needle.trim();
  if (ISO_SHAPE_RE.test(trimmed)) {
    return { isoShapeBypass: true, iso: trimmed };
  }

  // Locale-aware parsing.
  const tokens = tokenizeFormat(displayFormat);
  const parsed = walkTyped(needle, tokens);
  if (parsed == null) return null;
  return parsed;
}

/**
 * Resolves a COMPLETE typed display-format string to a LOCAL `Date`, or
 * `null` when the input is not a fully-formed, unambiguous, in-range date.
 *
 * The header-filter date
 * picker commits the verbatim raw display-format string for typed input,
 * but the input re-derives its displayed `Date` via
 * `wireStringToDate`, which only parses `YYYY-MM-DD`. A complete display-format
 * string (e.g. `'3/15/2026'`) therefore round-trips to `null` and the input
 * blanks on blur. This helper lets the wrapper detect a complete typed date
 * and commit the canonical `YYYY-MM-DD` wire string instead (round-trips to
 * display AND matches the engine, with no UTC drift).
 *
 * Contract:
 * - Returns `new Date(year, month - 1, day)` (LOCAL midnight) ONLY when `raw`
 *   fully and unambiguously fills year + month + day for `displayFormat`
 *   (e.g. `'3/15/2026'` against `'M/d/yyyy'` → `Date(2026, 2, 15)`;
 *   `'15.03.2026'` against `'dd.MM.yyyy'` → the same local day).
 * - Returns `null` for incomplete/partial inputs (`'2026'`, `'3/'`, `'3/15'`),
 *   garbage (`'abc'`), and out-of-range values (`'2026-13-99'`,
 *   `'13/45/2026'`).
 * - A complete dash-ISO `'YYYY-MM-DD'` raw is also accepted (the dash-ISO typed
 *   case is itself a complete unambiguous date) and resolves to
 *   the same LOCAL midnight `Date` — NOT `new Date('YYYY-MM-DD')` (the UTC
 *   fallback that caused the drift).
 *
 * The `Date` is always built from LOCAL components — never via
 * `react-datepicker`'s parser or `new Date(string)` — so a downstream
 * `dateToWireString` reads back the same local day in every host zone.
 *
 * Scoped to calendar-date resolution (year + month + day). `datetime` / `time`
 * typed input is not handled here; those kinds keep committing the verbatim raw
 * string (the problem applies to the `'date'` kind only).
 */
export function typedDisplayStringToLocalDate(
  raw: string,
  displayFormat: string,
): Date | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;

  let year: number | undefined;
  let month: number | undefined;
  let day: number | undefined;

  // Complete dash-ISO bypass: a fully-formed `YYYY-MM-DD` is unambiguous in
  // every locale. (The ISO-shape sniff used by the needle parser also accepts
  // bare `YYYY` / `YYYY-MM` prefixes; here we require the full date, so we
  // match the strict shape directly.)
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else {
    // Locale-aware path: reuse the same tokenization + digit-walk machinery as
    // the needle parser, then require ALL THREE components to be present.
    const tokens = tokenizeFormat(displayFormat);
    const parsed = walkTyped(trimmed, tokens);
    if (parsed == null) return null;
    // Completeness gate: a complete date needs the year fully filled (4 digits)
    // AND a month AND a day present. The 4-digit year is the unambiguous
    // anchor — a partial year prefix (`'202'`, `'2026'` with no month/day) or a
    // missing month/day means the user has not finished a full date, so we
    // defer to the verbatim-raw path. A single-digit
    // month/day (e.g. `'3'`/`'5'` from a `'M'`/`'d'` format) IS a complete
    // value — `walkTyped` preserves it verbatim at length 1 for live-narrowing,
    // but here, with the year fully typed and all three slots filled, the date
    // is fully determined (`Number('3') === 3`). Range is validated below.
    if (
      parsed.year == null ||
      parsed.year.length !== 4 ||
      parsed.month == null ||
      parsed.day == null
    ) {
      return null;
    }
    year = Number(parsed.year);
    month = Number(parsed.month);
    day = Number(parsed.day);
  }

  // Range validation. (`walkTyped` already range-checks 2-digit month/day, but
  // the dash-ISO bypass and a defensive recheck both need it here.)
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  // Build a LOCAL-midnight Date. Reject values the calendar rolls over (e.g.
  // Feb 30 → Mar 2): a genuine complete date must round-trip its components.
  const d = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    Number.isNaN(d.getTime()) ||
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

/**
 * Applies a parsed predicate against a cell's ISO `YYYY-MM-DD` string.
 * O(constant) per row.
 */
export function applyTypedDatePredicate(
  iso: string,
  predicate: TypedDatePredicate,
): boolean {
  // ISO-shape bypass — caller is responsible for handling this branch
  // separately (it differs between `startsWith` and `equals`). If reached
  // here, default to prefix-match semantics.
  if (predicate.isoShapeBypass) {
    return predicate.iso != null && iso.startsWith(predicate.iso);
  }

  // Empty predicate (no components set) — "match all". Mirrors the
  // existing empty-needle invariant.
  if (
    predicate.year == null &&
    predicate.month == null &&
    predicate.day == null
  ) {
    return true;
  }

  // Year component: prefix-compare against `iso.slice(0, 4)` (or shorter
  // for partial years). Predicate stores year digits verbatim — e.g. `'19'`
  // matches all 19xx years; `'1994'` matches 1994 only.
  if (predicate.year != null) {
    const yearLen = predicate.year.length;
    if (iso.slice(0, yearLen) !== predicate.year) return false;
  }
  // Month component: compare against `iso.slice(5, 7)`. For 2-digit
  // predicate, exact match. For 1-digit predicate, accept either prefix
  // (`'1'` matches `'10'`/`'11'`/`'12'`) OR zero-padded exact (`'1'`
  // matches `'01'`) so single-digit user input lives-narrows inclusively
  // (chosen after manual verification).
  if (predicate.month != null) {
    const cellMM = iso.slice(5, 7);
    const m = predicate.month;
    if (m.length === 2) {
      if (cellMM !== m) return false;
    } else {
      // length === 1
      if (!cellMM.startsWith(m) && cellMM !== `0${m}`) return false;
    }
  }
  // Day component: same PREFIX-OR-PADDED semantic.
  if (predicate.day != null) {
    const cellDD = iso.slice(8, 10);
    const d = predicate.day;
    if (d.length === 2) {
      if (cellDD !== d) return false;
    } else {
      if (!cellDD.startsWith(d) && cellDD !== `0${d}`) return false;
    }
  }
  return true;
}
