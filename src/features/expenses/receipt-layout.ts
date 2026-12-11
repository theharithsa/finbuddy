/** Page coordinates with y increasing downwards, shared by PDF text and OCR words. */
export interface ReceiptFragment {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function receiptRows(fragments: ReceiptFragment[]): string {
  const ordered = fragments.filter((part) => part.text.trim() && part.bottom > part.top)
    .sort((a, b) => a.top - b.top || a.left - b.left);
  const rows: ReceiptFragment[][] = [];
  let row: ReceiptFragment[] = [];
  let anchor: ReceiptFragment | undefined;

  for (const part of ordered) {
    const height = part.bottom - part.top;
    const overlap = anchor ? Math.min(anchor.bottom, part.bottom) - part.top : 0;
    if (!anchor || overlap < Math.min(height, anchor.bottom - anchor.top) / 2) {
      row = [];
      rows.push(row);
      anchor = part;
    }
    row.push(part);
  }
  return rows.map((parts) => {
    parts.sort((a, b) => a.left - b.left);
    return parts.map((part, index) => {
      if (!index) return part.text.trim();
      const previous = parts[index - 1];
      const gap = part.left - previous.right;
      const height = Math.max(part.bottom - part.top, previous.bottom - previous.top);
      return (gap > height * 2 ? '\t' : ' ') + part.text.trim();
    }).join('');
  }).join('\n');
}
