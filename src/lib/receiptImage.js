const MONO_FONT = '"SFMono-Regular", Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';

const formatReceiptDateTime = (rawDate) => {
  const parsed = new Date(rawDate || Date.now());
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString([], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const wrapLines = (ctx, text, maxWidth) => {
  const raw = String(text || '').trim();
  if (!raw) return [''];
  const words = raw.split(/\s+/);
  const lines = [];
  let current = '';

  const pushWordByChars = (word) => {
    let chunk = '';
    for (const ch of word) {
      if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    return chunk;
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (!current) {
      current = pushWordByChars(word);
    } else {
      lines.push(current);
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        current = pushWordByChars(word);
      }
    }
  }
  if (current) lines.push(current);
  return lines;
};

/**
 * Renders the full POS print-style invoice onto a crisp offscreen HTMLCanvasElement.
 * Mirrors `Invoice.jsx` ("full" variant) with shop header, GSTIN, itemized table,
 * totals, payment mode, and Digitize footer so WhatsApp recipients receive a clean
 * bill picture matching the printed receipt.
 */
export const renderInvoiceCanvas = ({ order = {}, items = [], settings = {} }) => {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;

  const width = 680;
  const padX = 34;
  const contentWidth = width - padX * 2;
  const rightX = width - padX;
  const qtyX = 408;
  const rateX = 528;
  const itemMaxW = 305;
  const symbol = settings.currency?.symbol || '₹';
  const money = (n) => `${symbol}${Number(n || 0).toFixed(2)}`;

  const shopName = (String(settings.shopName || '').trim() || 'digidine').toUpperCase();
  const addressLines = String(settings.address || '')
    .split(',')
    .map((line) => line.trim())
    .filter(Boolean);
  const shopPhone = String(settings.phone || '').trim();
  const shopEmail = String(settings.email || '').trim();
  const shopGstNo = String(settings.gstNo || '').trim();
  const customEntries = Object.entries(settings.customFields || {})
    .map(([k, v]) => [String(k || '').trim(), String(v ?? '').trim()])
    .filter(([k, v]) => Boolean(k && v && !k.startsWith('__')));
  const footerMessage = settings.footerMessage === undefined
    ? 'Thank you for dining with us!'
    : String(settings.footerMessage || '').trim();
  const shopLines = [
    ...addressLines,
    ...(shopPhone ? [`Ph: ${shopPhone}`] : []),
    ...(shopEmail ? [shopEmail] : []),
    ...(shopGstNo ? [`GSTIN: ${shopGstNo}`] : []),
    ...customEntries.map(([k, v]) => `${k}: ${v}`),
  ];

  const guestName = order.customer?.name || order.customer_name || '';
  const guestPhone = order.customer?.phone || order.customer_phone || '';
  const isTakeaway = (order.order_type || (order.table_name ? 'dine_in' : 'takeaway')) === 'takeaway';
  const resolvedOrderType = order.table_name || (isTakeaway ? 'Take Away' : 'Dine In');
  const formattedDate = formatReceiptDateTime(order.closed_at || order.created_at);
  const subtotal = Number(order.subtotal ?? order.total_amount ?? 0);
  const discount = Number(order.discount_amount || 0);
  const tax = Number(order.tax_amount || 0);
  const total = Number(order.total_amount || 0);
  const taxableBase = Math.max(0, subtotal - discount);
  const derivedTaxPct = taxableBase > 0 && tax > 0
    ? Math.round((tax / taxableBase) * 100)
    : Math.round(Number(settings.taxRate || 0) * 100);
  const taxLabel = derivedTaxPct > 0 ? `Tax (${derivedTaxPct}%)` : 'Tax';

  const metaPairs = [
    ...(order.invoice_number ? [['Bill No', order.invoice_number, true]] : []),
    ['Date', formattedDate, false],
    ['Order', resolvedOrderType, false],
    ...(guestName ? [['Guest', guestName, false]] : []),
    ...(guestPhone ? [['Phone', guestPhone, false]] : []),
  ];

  const paint = (draw) => {
    let y = 36;

    const drawDashedRule = (strong = false, nextFontSize = 20) => {
      y += 2;
      if (draw) {
        ctx.save();
        ctx.strokeStyle = strong ? '#000000' : '#222222';
        ctx.lineWidth = strong ? 2 : 1.25;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(padX, y);
        ctx.lineTo(rightX, y);
        ctx.stroke();
        ctx.restore();
      }
      y += Math.round(nextFontSize * 1.15) + 8;
    };

    const drawPair = (label, value, boldValue = false, fontSize = 20) => {
      if (draw) {
        ctx.fillStyle = '#111111';
        ctx.font = `400 ${fontSize}px ${MONO_FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(label, padX, y);
        ctx.font = `${boldValue ? 700 : 400} ${fontSize}px ${MONO_FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(String(value || ''), rightX, y);
      }
      y += Math.round(fontSize * 1.42);
    };

    // Header
    ctx.font = `800 30px ${MONO_FONT}`;
    const wrappedShopName = wrapLines(ctx, shopName, contentWidth);
    for (const line of wrappedShopName) {
      if (draw) {
        ctx.fillStyle = '#000000';
        ctx.font = `800 30px ${MONO_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(line, width / 2, y);
      }
      y += 36;
    }

    ctx.font = `400 19px ${MONO_FONT}`;
    for (const rawLine of shopLines) {
      for (const line of wrapLines(ctx, rawLine, contentWidth)) {
        if (draw) {
          ctx.fillStyle = '#111111';
          ctx.font = `400 19px ${MONO_FONT}`;
          ctx.textAlign = 'center';
          ctx.fillText(line, width / 2, y);
        }
        y += 25;
      }
    }

    y += 4;
    drawDashedRule(false, 20);

    // Order meta
    for (const [label, value, bold] of metaPairs) {
      drawPair(label, value, bold, 20);
    }

    y += 2;
    drawDashedRule(false, 18);

    // Table header
    if (draw) {
      ctx.fillStyle = '#000000';
      ctx.font = `700 18px ${MONO_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('ITEM', padX, y);
      ctx.textAlign = 'right';
      ctx.fillText('QTY', qtyX, y);
      ctx.fillText('RATE', rateX, y);
      ctx.fillText('AMT', rightX, y);
    }
    y += 12;
    if (draw) {
      ctx.save();
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(rightX, y);
      ctx.stroke();
      ctx.restore();
    }
    y += 28;

    // Items
    for (const item of items) {
      const label = item.variant_name ? `${item.item_name} (${item.variant_name})` : item.item_name;
      ctx.font = `500 20px ${MONO_FONT}`;
      const nameLines = wrapLines(ctx, label, itemMaxW);
      if (draw) {
        const qty = Math.max(1, Number(item.quantity ?? 1));
        const rate = item.unit_price != null ? Number(item.unit_price) : Number(item.total_price || 0) / qty;
        ctx.fillStyle = '#000000';
        ctx.font = `500 20px ${MONO_FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(String(item.quantity ?? 0), qtyX, y);
        ctx.fillText(money(rate), rateX, y);
        ctx.fillText(money(item.total_price), rightX, y);
        ctx.textAlign = 'left';
        nameLines.forEach((line, idx) => {
          ctx.fillText(line, padX, y + idx * 26);
        });
      }
      y += nameLines.length * 26 + 6;
    }

    y += 2;
    drawDashedRule(false, 20);

    // Totals breakdown
    drawPair('Subtotal', money(subtotal), false, 20);
    if (discount > 0) {
      drawPair('Discount', `-${money(discount)}`, false, 20);
    }
    drawPair(taxLabel, money(tax), false, 20);

    y += 2;
    drawDashedRule(true, 27);

    // Grand total
    if (draw) {
      ctx.fillStyle = '#000000';
      ctx.font = `800 27px ${MONO_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('GRAND TOTAL', padX, y);
      ctx.textAlign = 'right';
      ctx.fillText(money(total), rightX, y);
    }
    y += 18;
    drawDashedRule(true, 19);

    if (order.payment_method) {
      drawPair('Paid via', String(order.payment_method).toUpperCase(), true, 19);
      y += 4;
    }

    // Footer
    y += 10;
    const footerLines = footerMessage ? wrapLines(ctx, footerMessage, contentWidth) : [];
    for (const line of footerLines) {
      if (draw) {
        ctx.fillStyle = '#111111';
        ctx.font = `600 18px ${MONO_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(line, width / 2, y);
      }
      y += 24;
    }
    if (draw) {
      ctx.fillStyle = '#444444';
      ctx.font = `500 17px ${MONO_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('Powered by Digitize', width / 2, y);
    }

    return y + 32;
  };

  // Measure height on tiny scratch size, then resize and render crisp white receipt.
  canvas.width = width;
  canvas.height = 100;
  const finalHeight = paint(false);
  canvas.height = finalHeight;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, finalHeight);
  ctx.textBaseline = 'alphabetic';
  paint(true);

  return canvas;
};

export const buildInvoicePngDataUrl = (payload) => {
  const canvas = renderInvoiceCanvas(payload);
  if (!canvas || typeof canvas.toDataURL !== 'function') return null;
  return canvas.toDataURL('image/png');
};

export const buildInvoicePngFile = async ({ order = {}, items = [], settings = {} }) => {
  const canvas = renderInvoiceCanvas({ order, items, settings });
  if (!canvas) return null;

  const fileName = `${String(order.invoice_number || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
  const blob = await new Promise((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } else {
      resolve(null);
    }
  });

  if (blob && typeof File === 'function') {
    return new File([blob], fileName, { type: 'image/png' });
  }
  return null;
};
