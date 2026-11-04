/**
 * Plain `Share.share({ message: csv })` pastes CSV text as a chat-style
 * message — there's no filename or mime type, so nothing is openable in
 * Excel/Sheets. This shares a REAL .csv file instead, via react-native-share
 * (already a dependency here — see LedgerScreen's PDF-receipt share),
 * ported from the same pattern used for CSV export in the StockTrader repo.
 */
import RNShare from 'react-native-share';

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * UTF-8 string → base64, self-contained. Neither React Native nor Hermes
 * guarantees `btoa`/`unescape`, and `Buffer` is Node-only, so this encodes
 * by hand rather than depending on a global that may be absent in a release
 * build.
 */
/* eslint-disable no-bitwise -- byte/bit math is inherent to base64 encoding */
export function toBase64(input: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < input.length) {
      // surrogate pair → single code point
      const c2 = input.charCodeAt(++i);
      const cp = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff);
      bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }

  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : undefined;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : undefined;
    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    out += b1 === undefined ? '=' : B64_CHARS[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)];
    out += b2 === undefined ? '=' : B64_CHARS[b2 & 63];
  }
  return out;
}
/* eslint-enable no-bitwise */

/**
 * Shares pre-built CSV rows (header included) as a real, openable .csv file.
 *
 * `rows`: each entry is one already-comma-joined CSV line, header first.
 * CRLF + a UTF-8 BOM are added here so Excel opens the result correctly
 * without a manual "import as UTF-8" step.
 *
 * `useInternalStorage` is required on Android: without it react-native-share
 * writes to getExternalCacheDir()/Download, which none of its declared
 * FileProvider paths cover, and the share silently no-ops. Writing to the
 * internal cache keeps the file inside cache-path.
 *
 * Failures (including a cancelled share sheet) are swallowed, same
 * convention as this app's other two Share call sites
 * (LedgerScreen's handleExport/handleShareStatement) — a dismissed sheet or
 * a share-provider hiccup should never surface as a crash.
 */
export function shareCsv(opts: { rows: readonly string[]; filename: string; title: string }): void {
  const { rows, filename, title } = opts;
  const csv = '﻿' + rows.join('\r\n');
  // No extension on filename — react-native-share appends one derived from
  // the mime type. Passing "….csv" here yields "….csv.csv" on Android.
  RNShare.open({
    title,
    filename,
    url: `data:text/csv;base64,${toBase64(csv)}`,
    type: 'text/csv',
    failOnCancel: false,
    useInternalStorage: true,
  }).catch(() => {});
}
