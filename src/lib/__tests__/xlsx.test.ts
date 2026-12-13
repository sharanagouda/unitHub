import { buildXlsx, bytesToBase64, columnName, crc32, utf8Encode } from '@lib/xlsx';

/** Minimal STORE-zip reader, enough to check what buildXlsx wrote. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = new Map<string, string>();
  let pos = 0;
  const decoder = (b: Uint8Array) => Buffer.from(b).toString('utf8');
  while (view.getUint32(pos, true) === 0x04034b50) {
    const crc = view.getUint32(pos + 14, true);
    const size = view.getUint32(pos + 18, true);
    const nameLen = view.getUint16(pos + 26, true);
    const name = decoder(bytes.subarray(pos + 30, pos + 30 + nameLen));
    const data = bytes.subarray(pos + 30 + nameLen, pos + 30 + nameLen + size);
    expect(crc32(data)).toBe(crc);
    files.set(name, decoder(data));
    pos += 30 + nameLen + size;
  }
  return files;
}

describe('xlsx helpers', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(utf8Encode('123456789'))).toBe(0xcbf43926);
  });

  it('base64-encodes bytes like Node does', () => {
    const bytes = utf8Encode('UnitHub ₹ रेंट');
    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });

  it('names columns A…Z, AA…', () => {
    expect([0, 25, 26, 27, 51, 52].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'AZ', 'BA']);
  });
});

describe('buildXlsx', () => {
  const sheets = [
    {
      name: 'Rent by month',
      rows: [['Tenant', 'Paid (Rs)'], ['Rahul & Sons <B>', 18000.5], ['Total', 18000.5]],
      columnWidths: [20, 12],
      boldRows: [0, 2],
      freezeRows: 1,
    },
    { name: 'Bad/Name:*?', rows: [['x']] },
  ];

  it('writes a valid workbook zip with every part', () => {
    const files = unzip(buildXlsx(sheets));
    expect([...files.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
  });

  it('writes strings inline (escaped), numbers as numbers, and bold/frozen headers', () => {
    const sheet1 = unzip(buildXlsx(sheets)).get('xl/worksheets/sheet1.xml') ?? '';
    expect(sheet1).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Tenant</t></is></c>');
    expect(sheet1).toContain('Rahul &amp; Sons &lt;B&gt;');
    expect(sheet1).toContain('<c r="B2" s="2"><v>18000.5</v></c>');
    expect(sheet1).toContain('<c r="B3" s="3"><v>18000.5</v></c>');
    expect(sheet1).toContain('state="frozen"');
    expect(sheet1).toContain('<col min="1" max="1" width="20" customWidth="1"/>');
  });

  it('cleans sheet names Excel would reject', () => {
    const workbook = unzip(buildXlsx(sheets)).get('xl/workbook.xml') ?? '';
    expect(workbook).toContain('name="Rent by month"');
    expect(workbook).toContain('name="Bad Name"');
  });
});
