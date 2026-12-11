// Release 0: pure helpers for the house pay card. No DOM. Browser: window.PAYQR; Node tests: require('./pay-qr.js').
// EMV QR payload (the format InstaPay / QR Ph codes use): a string of tag(2) length(2) value, ending in tag 63 = CRC16/CCITT-FALSE of everything before it plus '6304'.
// Every function returns null (never throws, never NaN) when its input is missing or malformed.
(function (g) {
  const PAYQR = {};

  const utf8 = s => typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : Array.from(unescape(encodeURIComponent(s)), c => c.charCodeAt(0));

  // CRC16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no final xor. Known vector: '123456789' -> '29B1'.
  PAYQR.crc16ccitt = function (str) {
    if (typeof str !== 'string') return null;
    let crc = 0xFFFF;
    const bytes = utf8(str); // the CRC is over bytes, so a name with a letter like Ñ checks the same as in the bank app
    for (let i = 0; i < bytes.length; i++) {
      crc ^= bytes[i] << 8;
      for (let b = 0; b < 8; b++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  };

  // Top-level tags as [{tag, value}] in order, or null when the string is not a clean tag-length-value chain.
  PAYQR.parseEmv = function (payload) {
    if (typeof payload !== 'string' || payload.length < 8) return null;
    const out = [];
    let i = 0;
    while (i < payload.length) {
      if (i + 4 > payload.length) return null;
      const tag = payload.slice(i, i + 2), lenS = payload.slice(i + 2, i + 4);
      if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenS)) return null;
      const len = +lenS;
      if (i + 4 + len > payload.length) return null;
      out.push({ tag, value: payload.slice(i + 4, i + 4 + len) });
      i += 4 + len;
    }
    return out;
  };

  // True only for a parseable payload whose last tag is 63 (4 hex chars) and whose CRC matches.
  PAYQR.validEmv = function (payload) {
    const tags = PAYQR.parseEmv(payload);
    if (!tags || !tags.length) return false;
    const last = tags[tags.length - 1];
    if (last.tag !== '63' || !/^[0-9A-Fa-f]{4}$/.test(last.value)) return false;
    return PAYQR.crc16ccitt(payload.slice(0, -4)) === last.value.toUpperCase();
  };

  PAYQR.fmtAmount = function (amount) {
    const n = Number(amount);
    if (amount === null || amount === '' || amount === undefined || !isFinite(n) || n <= 0 || n >= 1e9) return null;
    return (Math.round(n * 100) / 100).toFixed(2);
  };

  // A new payload for this amount: tag 01 = '12' (dynamic, one use is not enforced but apps then lock the amount), tag 54 = amount, a fresh CRC.
  PAYQR.withAmount = function (payload, amount) {
    const amt = PAYQR.fmtAmount(amount);
    if (!amt || !PAYQR.validEmv(payload)) return null;
    const tags = PAYQR.parseEmv(payload).filter(t => t.tag !== '63' && t.tag !== '54' && t.tag !== '01');
    tags.push({ tag: '01', value: '12' }, { tag: '54', value: amt });
    tags.sort((a, b) => (+a.tag) - (+b.tag)); // EMV wants ascending tag order; the sort is stable so repeats keep their order
    const body = tags.map(t => t.tag + String(t.value.length).padStart(2, '0') + t.value).join('') + '6304';
    return body + PAYQR.crc16ccitt(body);
  };

  // The same payload with no amount (tag 54 dropped, tag 01 set to 11, static) and a fresh CRC: for a row with nothing to pay.
  PAYQR.stripAmount = function (payload) {
    if (!PAYQR.validEmv(payload)) return null;
    const tags = PAYQR.parseEmv(payload).filter(t => t.tag !== '63' && t.tag !== '54' && t.tag !== '01');
    tags.push({ tag: '01', value: '11' }); // static again: with no amount inside, the member's bank app asks for it
    tags.sort((a, b) => (+a.tag) - (+b.tag));
    const body = tags.map(t => t.tag + String(t.value.length).padStart(2, '0') + t.value).join('') + '6304';
    return body + PAYQR.crc16ccitt(body);
  };

  // The merchant name (tag 59), when the payload has one: used to show what the code was read as.
  PAYQR.merchantName = function (payload) {
    const t = PAYQR.parseEmv(payload);
    const m = t && t.find(x => x.tag === '59');
    return m ? m.value : null;
  };

  // What a decoded code says, for the admin read-out: {crcOk, bank, bic, account (masked but the last 4), last4, name, city, amount}.
  // The bank comes from the BIC in the merchant account template (tags 26-51, sub-tag 01); unknown BICs give bank null so the admin types it.
  const BANKS = { BOPI: 'BPI', GXCH: 'GCash', PAPH: 'Maya', BNOR: 'BDO', MBTC: 'Metrobank', UBPH: 'UnionBank' };
  PAYQR.decodeInfo = function (payload) {
    const tags = PAYQR.parseEmv(payload);
    if (!tags) return null;
    const get = k => (tags.find(t => t.tag === k) || {}).value || null;
    let bic = null, account = null, acc04 = null;
    tags.filter(t => +t.tag >= 26 && +t.tag <= 51).forEach(t => {
      (PAYQR.parseEmv(t.value) || []).forEach(s => {
        if (s.tag === '01' && /^[A-Z]{4}PH[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(s.value)) bic = bic || s.value;
        else if (s.tag === '04' && /^\d{4,}$/.test(s.value)) acc04 = acc04 || s.value;
        else if (/^\d{6,}$/.test(s.value) && (!account || s.value.length > account.length) && s.tag !== '00') account = s.value;
      });
    });
    const lastSrc = acc04 ? 'sub04' : (account ? 'guess' : ''); // sub-tag 04 is the account when the bank sets it; otherwise the longest digit run, which the admin confirms
    if (acc04) account = acc04;
    const amt = get('54');
    return {
      crcOk: PAYQR.validEmv(payload), bic, bank: bic ? (BANKS[bic.slice(0, 4)] || null) : null,
      account: account ? '•'.repeat(Math.max(0, account.length - 4)) + account.slice(-4) : null, last4: account ? account.slice(-4) : null, lastSrc,
      name: get('59'), city: get('60'), amount: amt && isFinite(Number(amt)) ? Number(amt) : null,
    };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PAYQR; else g.PAYQR = PAYQR;
})(typeof window !== 'undefined' ? window : this);
