/** Tiny dependency-free single-page PDF writer for seed vouchers (Helvetica, ASCII text). */
export function makeVoucherPdf(title: string, lines: string[]): Buffer {
  const esc = (s: string) =>
    s
      .replace(/₹/g, 'INR ')
      .replace(/[^\x20-\x7E]/g, '?')
      .replace(/([\\()])/g, '\\$1');
  const ops: string[] = ['BT', '/F2 20 Tf', '50 780 Td', `(${esc(title)}) Tj`, '/F1 12 Tf', '0 -14 TL', 'T*'];
  ops.push('(Holiday Tribe - booking voucher) Tj', 'T*', 'T*');
  for (const line of lines) ops.push(`(${esc(line)}) Tj`, 'T*');
  ops.push('T*', '(Show this voucher to the supplier. 24x7 help: open the Holiday Tribe app.) Tj', 'ET');
  const stream = ops.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
