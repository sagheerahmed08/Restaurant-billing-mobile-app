const ESC = 0x1b;
const GS = 0x1d;

const CURRENCY_ASCII = new Map([
  ['₹', 'Rs.'],
  ['€', 'EUR '],
  ['£', 'GBP '],
  ['¥', 'JPY '],
]);

/**
 * Normalizes text to safe printable ASCII for standard 58mm/80mm ESC/POS
 * thermal printers (most budget units default to CP437 and garble `₹` or `·`).
 */
export const sanitizeThermalText = (input) => {
  if (input === null || input === undefined) return '';
  let str = String(input);
  for (const [symbol, ascii] of CURRENCY_ASCII.entries()) {
    str = str.split(symbol).join(ascii);
  }
  return str
    .replace(/[·•]/g, '-')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/×/g, 'x')
    .replace(/[^\x20-\x7e]/g, '')
    .trim();
};

const padLeft = (text, width) => {
  const s = sanitizeThermalText(text);
  if (s.length >= width) return s.slice(0, width);
  return ' '.repeat(width - s.length) + s;
};

const padRight = (text, width) => {
  const s = sanitizeThermalText(text);
  if (s.length >= width) return s.slice(0, width);
  return s + ' '.repeat(width - s.length);
};

const formatPairLine = (left, right, width) => {
  const l = sanitizeThermalText(left);
  const r = sanitizeThermalText(right);
  const minGap = 1;
  if (l.length + r.length + minGap <= width) {
    return l + ' '.repeat(width - l.length - r.length) + r;
  }
  const maxLeft = Math.max(4, width - r.length - minGap);
  const truncatedLeft = l.slice(0, maxLeft);
  return truncatedLeft + ' '.repeat(Math.max(1, width - truncatedLeft.length - r.length)) + r;
};

const wrapText = (text, width) => {
  const clean = sanitizeThermalText(text);
  if (!clean) return [];
  if (clean.length <= width) return [clean];

  const lines = [];
  const words = clean.split(/\s+/);
  let current = '';

  for (const word of words) {
    if (word.length > width) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += width) {
        const slice = word.slice(i, i + width);
        if (slice.length === width) lines.push(slice);
        else current = slice;
      }
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= width) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
};

const moneyStr = (amount, symbol) => {
  const prefix = sanitizeThermalText(symbol || '₹');
  return `${prefix}${Number(amount || 0).toFixed(2)}`;
};

export const columnsForPaper = (paperSize) => (paperSize === '58mm' ? 32 : 48);

/**
 * Generates structured plain-text lines matching `Invoice.jsx` for tests or
 * plain-text preview.
 */
export const formatReceiptLines = (receipt = {}, settings = {}, printer = {}) => {
  const cols = columnsForPaper(printer.paperSize);
  const divider = '-'.repeat(cols);
  const lines = [];

  const shopName = sanitizeThermalText(String(settings.shopName || '').trim() || 'DigiDine');
  if (shopName) lines.push({ text: shopName.toUpperCase(), align: 'center', bold: true, large: true });

  const addressLines = String(settings.address || '').split(',').map(sanitizeThermalText).filter(Boolean);
  for (const addr of addressLines) {
    for (const wrapped of wrapText(addr, cols)) {
      lines.push({ text: wrapped, align: 'center' });
    }
  }
  const shopPhone = sanitizeThermalText(settings.phone);
  const shopEmail = sanitizeThermalText(settings.email);
  const shopGstNo = sanitizeThermalText(settings.gstNo);
  if (shopPhone) lines.push({ text: `Phone: ${shopPhone}`, align: 'center' });
  if (shopEmail) lines.push({ text: `Email: ${shopEmail}`, align: 'center' });
  if (shopGstNo) lines.push({ text: `GSTIN: ${shopGstNo}`, align: 'center' });

  for (const [k, v] of Object.entries(settings.customFields || {})) {
    const cleanKey = sanitizeThermalText(k);
    const cleanVal = sanitizeThermalText(v);
    if (cleanKey && cleanVal && !cleanKey.startsWith('__')) {
      lines.push({ text: `${cleanKey}: ${cleanVal}`, align: 'center' });
    }
  }

  lines.push({ text: divider });

  const orderTypeLabel = (receipt.orderType || (receipt.tableName ? 'dine_in' : 'takeaway')) === 'takeaway'
    ? 'Take Away'
    : 'Dine In';
  const dateLabel = new Date(receipt.date || Date.now()).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (receipt.invoiceNumber) lines.push({ text: `Invoice No: ${sanitizeThermalText(receipt.invoiceNumber)}` });
  lines.push({ text: `Date: ${sanitizeThermalText(dateLabel)}` });
  lines.push({ text: `Type: ${orderTypeLabel}` });

  const cust = receipt.customerInfo;
  if (cust && (cust.name || cust.phone)) {
    if (cust.name) lines.push({ text: `Customer: ${sanitizeThermalText(cust.name)}` });
    if (cust.phone) lines.push({ text: `Phone: ${sanitizeThermalText(cust.phone)}` });
  }

  lines.push({ text: divider });

  const symbol = settings.currency?.symbol || '₹';
  const narrow = cols <= 32;

  if (!narrow) {
    // 48 cols: Item (20) + Qty (4) + Rate (11) + Total (13) = 48
    lines.push({
      text: `${padRight('Item', 20)}${padLeft('Qty', 4)}${padLeft('Rate', 11)}${padLeft('Total', 13)}`,
      bold: true,
    });
  }

  for (const item of receipt.items || []) {
    const label = `${sanitizeThermalText(item.item_name)}${item.variant_name ? ` (${sanitizeThermalText(item.variant_name)})` : ''}`;
    const qty = Number(item.quantity || 0);
    const rate = moneyStr(item.unit_price, symbol);
    const total = moneyStr(item.total_price, symbol);

    if (narrow) {
      for (const wrapped of wrapText(label, cols)) {
        lines.push({ text: wrapped });
      }
      lines.push({ text: formatPairLine(`${qty} x ${rate}`, total, cols) });
    } else {
      const nameRows = wrapText(label, 19);
      const first = padRight(nameRows[0] || '', 20);
      lines.push({
        text: `${first}${padLeft(qty, 4)}${padLeft(rate, 11)}${padLeft(total, 13)}`,
      });
      for (let i = 1; i < nameRows.length; i += 1) {
        lines.push({ text: padRight(nameRows[i], 20) });
      }
    }
  }

  lines.push({ text: divider });
  lines.push({ text: formatPairLine('Subtotal:', moneyStr(receipt.subtotal, symbol), cols) });
  if (Number(receipt.discount || 0) > 0) {
    lines.push({ text: formatPairLine('Discount:', `-${moneyStr(receipt.discount, symbol)}`, cols) });
  }
  const taxPct = (Number(settings.taxRate || 0) * 100).toFixed(0);
  lines.push({ text: formatPairLine(`Tax (${taxPct}%):`, moneyStr(receipt.tax, symbol), cols) });
  lines.push({
    text: formatPairLine('Grand Total:', moneyStr(receipt.total, symbol), cols),
    bold: true,
  });

  lines.push({ text: divider });
  if (receipt.paymentMethod) {
    lines.push({ text: `Payment Method: ${sanitizeThermalText(receipt.paymentMethod)}` });
  }

  const rawFooter = settings.footerMessage === undefined
    ? 'Thank you for dining with us!'
    : String(settings.footerMessage || '').trim();
  const cleanFooter = sanitizeThermalText(rawFooter);

  lines.push({ text: '' });
  if (cleanFooter) {
    for (const line of wrapText(cleanFooter, cols)) {
      lines.push({ text: line, align: 'center' });
    }
  }
  lines.push({ text: 'Powered by Digitize', align: 'center' });

  return lines;
};

const encodeAscii = (str) => {
  const bytes = [];
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    bytes.push(code >= 0x20 && code <= 0x7e ? code : 0x3f);
  }
  return bytes;
};

/**
 * Encodes one or more receipt copies into an ESC/POS byte buffer ready for
 * Bluetooth SPP or BLE thermal printers.
 */
export const buildEscPosReceipt = (receipt = {}, settings = {}, printer = {}) => {
  const copies = Math.max(1, Number(printer.copies) || 1);
  const useFontB = printer.fontScale === 'small';
  const lines = formatReceiptLines(receipt, settings, printer);
  const out = [];

  for (let c = 0; c < copies; c += 1) {
    // Initialize printer
    out.push(ESC, 0x40);
    // Select Font A (0) or compact Font B (1)
    out.push(ESC, 0x4d, useFontB ? 1 : 0);

    for (const line of lines) {
      const alignCode = line.align === 'center' ? 1 : line.align === 'right' ? 2 : 0;
      out.push(ESC, 0x61, alignCode);
      out.push(ESC, 0x45, line.bold ? 1 : 0);
      out.push(GS, 0x21, line.large ? 0x11 : printer.fontScale === 'large' && line.bold ? 0x01 : 0x00);

      out.push(...encodeAscii(line.text), 0x0a);
    }

    // Reset formatting, feed 4 lines, then partial paper cut (ignored safely on tear-bar printers)
    out.push(ESC, 0x45, 0, GS, 0x21, 0x00, ESC, 0x61, 0);
    out.push(0x0a, 0x0a, 0x0a, 0x0a);
    out.push(GS, 0x56, 0x42, 0x00);
  }

  return new Uint8Array(out);
};

export const uint8ToBase64 = (bytes) => {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
};
