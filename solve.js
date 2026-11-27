// SPDX-License-Identifier: MIT
// Original implementation of the documented makefun-diff 1.0.0 rule.
// The make.fun reference is MIT and derives from jsdiff 9.0.0 (BSD-3-Clause).

function splitLines(text) {
  const lines = [];
  let start = 0;
  for (let end = text.indexOf('\n'); end !== -1; end = text.indexOf('\n', start)) {
    lines.push(text.slice(start, end + 1));
    start = end + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

function countLines(text) {
  let count = 0;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) count++;
  return count + Number(text.length > 0 && text.charCodeAt(text.length - 1) !== 10);
}

// Bound the retained trace. If it fills, replay the same frontiers with
// a trailing window of rows when recovering the winning path.
const TRACE_BYTES = 16 * 1024 * 1024;
const TRACE_ROWS = 8192;

function search(a, b, limit, firstRow, trace) {
  const n = a.length - 1;
  const m = b.length - 1;
  const frontier = new Int32Array(Math.min(n, limit) + 1).fill(-1);
  const scratch = new Uint32Array((Math.min(n, limit) >>> 5) + 1);
  let bytes = 0;
  let x = 0;
  while (a[x] === b[x]) x++;
  frontier[0] = x;

  for (let d = 1; d <= limit; d++) {
    const end = Math.min(d, n);
    const words = (end >>> 5) + 1;
    let row = scratch;
    if (d >= firstRow && d - firstRow === trace.length && trace.length < TRACE_ROWS &&
        (trace.length === 0 || bytes + words * 4 <= TRACE_BYTES)) {
      row = new Uint32Array(words);
      trace[d - firstRow] = row;
      bytes += words * 4;
    }

    // j counts deletions, and d - j counts insertions. Outside this
    // range every point is unreachable even before taking a snake.
    const start = Math.max(0, d - m);
    let left = start === 0 ? -1 : frontier[start - 1];
    for (let j = start, k = 2 * start - d; j <= end; j++, k += 2) {
      const right = frontier[j];
      const deletion = left + 1;
      left = right;

      if (deletion > 0 && deletion <= n && (deletion >= right || right - k > m)) {
        x = deletion;
        row[j >>> 5] |= 1 << (j & 31);
      } else if (right >= 0 && right - k <= m) {
        x = right;
      } else {
        frontier[j] = -1;
        continue;
      }

      let y = x - k;
      // The two arrays have distinct end sentinels outside their shared IDs.
      while (a[x] === b[y]) {
        x++;
        y++;
      }
      if (x === n && y === m) return d;
      frontier[j] = x;
    }
  }
  return limit;
}

function recoverEdits(a, b) {
  let trace = [];
  let first = 1;
  const n = a.length - 1;
  const m = b.length - 1;
  const distance = search(a, b, n + m, first, trace);
  const edits = new Uint8Array(distance);
  let j = (distance + n - m) / 2;

  let d = distance;
  while (d > 0) {
    if (d >= first + trace.length || d < first) {
      // Budget using the widest row in the window, so every row fits.
      const rowBytes = ((Math.min(d, n) >>> 5) + 1) * 4;
      const rows = Math.max(1, Math.min(TRACE_ROWS, Math.floor(TRACE_BYTES / rowBytes)));
      first = Math.max(1, d - rows + 1);
      trace = [];
      search(a, b, d, first, trace);
    }
    for (; d >= first; d--) {
      const row = trace[d - first];
      if ((row[j >>> 5] & (1 << (j & 31))) !== 0) {
        edits[d - 1] = 1;
        j--;
      }
    }
  }
  return edits;
}

function findChanges(oldLines, newLines, prefix, suffix) {
  const n = oldLines.length - prefix - suffix;
  const m = newLines.length - prefix - suffix;
  if (n === 0 || m === 0) return [{ old: prefix, new: prefix, deleted: n, inserted: m }];

  const ids = new Map();
  const a = new Int32Array(n + 1);
  const b = new Int32Array(m + 1);
  for (let x = 0; x < n; x++) {
    const line = oldLines[prefix + x];
    let id = ids.get(line);
    if (id === undefined) {
      id = ids.size + 1;
      ids.set(line, id);
    }
    a[x] = id;
  }
  let shared = false;
  for (let y = 0; y < m; y++) {
    const id = ids.get(newLines[prefix + y]);
    if (id !== undefined) {
      shared = true;
      b[y] = id;
    }
  }
  if (!shared) return [{ old: prefix, new: prefix, deleted: n, inserted: m }];
  a[n] = -1;
  b[m] = -2;

  const edits = recoverEdits(a, b);
  const changes = [];
  let x = 0;
  let y = 0;
  let change;
  for (let i = 0; i < edits.length; i++) {
    if (change === undefined) {
      change = { old: prefix + x, new: prefix + y, deleted: 0, inserted: 0 };
      changes.push(change);
    }
    if (edits[i]) {
      x++;
      change.deleted++;
    } else {
      y++;
      change.inserted++;
    }
    if (a[x] === b[y]) {
      change = undefined;
      do {
        x++;
        y++;
      } while (a[x] === b[y]);
    }
  }
  return changes;
}

function header(n, m, hunks, deleted, inserted) {
  return `makefun-diff/1 old=${n} new=${m} hunks=${hunks} deleted=${deleted} inserted=${inserted}\n`;
}

function appendLines(out, lines, start, end, op) {
  for (let i = start; i < end; i++) {
    const line = lines[i];
    out.push(op + line);
    if (line.charCodeAt(line.length - 1) !== 10) out.push('\n%\n');
  }
}

function writePatch(a, b, changes) {
  const out = [''];
  let hunks = 0;
  let deleted = 0;
  let inserted = 0;
  for (let begin = 0; begin < changes.length;) {
    let end = begin + 1;
    let last = changes[begin];
    while (end < changes.length && changes[end].old - last.old - last.deleted <= 6) {
      last = changes[end++];
    }
    const first = changes[begin];
    const before = Math.min(3, first.old);
    const after = Math.min(3, a.length - last.old - last.deleted);
    const oldStart = first.old - before;
    const newStart = first.new - before;
    const oldEnd = last.old + last.deleted + after;
    const newEnd = last.new + last.inserted + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    hunks++;

    let at = oldStart;
    for (; begin < end; begin++) {
      const change = changes[begin];
      appendLines(out, a, at, change.old, '=');
      at = change.old + change.deleted;
      appendLines(out, a, change.old, at, '-');
      appendLines(out, b, change.new, change.new + change.inserted, '+');
      deleted += change.deleted;
      inserted += change.inserted;
    }
    appendLines(out, a, at, oldEnd, '=');
  }
  out[0] = header(a.length, b.length, hunks, deleted, inserted);
  return out.join('');
}

export function run(input) {
  if (input === null || typeof input !== 'object' ||
      typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  if (input.old === input.new) {
    const count = countLines(input.old);
    return header(count, count, 0, 0, 0);
  }
  const a = splitLines(input.old);
  const b = splitLines(input.new);
  const commonLimit = Math.min(a.length, b.length);
  let prefix = 0;
  while (prefix < commonLimit && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (prefix + suffix < commonLimit &&
         a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  return writePatch(a, b, findChanges(a, b, prefix, suffix));
}
