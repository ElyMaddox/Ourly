/**
 * Week/day grid layout: places overlapping time blocks side by side.
 * Returns each block's column and the number of columns in its overlap group,
 * so a renderer sets left = column / columns and width = 1 / columns.
 */
export interface LayoutInput {
  key: string;
  start: number;
  end: number;
}

export interface LayoutSlot {
  key: string;
  column: number;
  columns: number;
}

export function layoutColumns(blocks: LayoutInput[], minDurationMs = 15 * 60_000): LayoutSlot[] {
  const sorted = [...blocks]
    .map((b) => ({ ...b, end: Math.max(b.end, b.start + minDurationMs) }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const result: LayoutSlot[] = [];
  let group: { key: string; column: number; end: number }[] = [];
  let groupEnd = -Infinity;
  let columnEnds: number[] = [];

  const flush = () => {
    const columns = columnEnds.length;
    for (const g of group) result.push({ key: g.key, column: g.column, columns });
    group = [];
    columnEnds = [];
  };

  for (const b of sorted) {
    if (b.start >= groupEnd && group.length) flush();
    let column = columnEnds.findIndex((end) => end <= b.start);
    if (column === -1) {
      column = columnEnds.length;
      columnEnds.push(b.end);
    } else {
      columnEnds[column] = b.end;
    }
    group.push({ key: b.key, column, end: b.end });
    groupEnd = Math.max(groupEnd === -Infinity ? b.end : groupEnd, b.end);
  }
  if (group.length) flush();
  return result;
}
