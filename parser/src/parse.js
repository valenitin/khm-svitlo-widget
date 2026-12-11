// Розбір графіка погодинних відключень (ГПВ) з HTML hoe.com.ua.
//
// Сторінка/пост — це стрічка оновлень, новіші зверху, розділені <hr>:
//   1) початковий графік «11.12.2026 р. … будуть застосовані …» — усі 12 підчерг;
//   2) «оновлено … (оновлено з 9:40). Додаткові години …» — кілька підчерг, ДОДАЮТЬСЯ;
//   3) «оновлено … (оновлено з 10:40)» з усіма 12 підчергами — ПЕРЕВИДАННЯ графіка
//      з моменту T (минулі інтервали в ньому вже прибрані). Буває, що й такий блок
//      підписаний «Додаткові години» — тому критерій перевидання: є всі 12 підчерг.
// Обробляємо від найстарішого до найновішого; при перевиданні зберігаємо стару
// частину графіка до T, щоб смужка на 24 год лишалась повною.

export const QUEUE_IDS = ['1', '2', '3', '4', '5', '6'].flatMap((n) => [`${n}.1`, `${n}.2`]);

const MONTHS = {
  'січня': 1, 'лютого': 2, 'березня': 3, 'квітня': 4, 'травня': 5, 'червня': 6,
  'липня': 7, 'серпня': 8, 'вересня': 9, 'жовтня': 10, 'листопада': 11, 'грудня': 12,
};

const HR = '\u0000HR\u0000';

const ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", laquo: '«', raquo: '»',
  ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', hellip: '…',
};

function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function htmlToText(html) {
  let s = html;
  const main = s.search(/<main\b/i);
  if (main >= 0) s = s.slice(main);
  s = s
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<hr\b[^>]*>/gi, `\n${HR}\n`)
    .replace(/<br\b[^>]*>/gi, '\n')
    .replace(/<\/(p|div|li|h\d|tr|ul|ol)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(s)
    .replace(/ /g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n');
}

// Ділимо за <hr>, а також перед кожним «За розпорядженням» — на випадок, якщо <hr> пропустять.
export function splitBlocks(text) {
  return text
    .split(HR)
    .flatMap((part) => part.split(/(?=За розпорядженням)/))
    .map((b) => b.trim())
    .filter(Boolean);
}

const pad = (n) => String(n).padStart(2, '0');
export const fmtTime = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

function toMinutes(h, m) {
  const hh = Number(h);
  const mm = Number(m);
  if (mm > 59 || hh > 24 || (hh === 24 && mm !== 0)) throw new Error(`некоректний час ${h}:${m}`);
  return hh * 60 + mm;
}

// "00:00-02:00; 12:00-16:00." → [[0,120],[720,960]] (хвилини від початку доби)
export function parseIntervals(str) {
  const out = [];
  const re = /(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})/g;
  let m;
  while ((m = re.exec(str))) {
    const start = toMinutes(m[1], m[2]);
    let end = toMinutes(m[3], m[4]);
    if (end === 0 && start > 0) end = 1440; // "22:00-00:00"
    if (start >= end) throw new Error(`некоректний інтервал «${m[0]}»`);
    out.push([start, end]);
  }
  // Текст без жодного інтервалу, але з цифрами — формат змінився, краще впасти.
  if (out.length === 0 && /\d/.test(str)) throw new Error(`не вдалося розібрати інтервали «${str.trim()}»`);
  return out;
}

export function mergeIntervals(list) {
  const sorted = list.map((x) => [...x]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
    else out.push(iv);
  }
  return out;
}

export function clipBefore(list, t) {
  return list.filter(([s]) => s < t).map(([s, e]) => [s, Math.min(e, t)]);
}

function kyivYmd(now) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now).map((x) => [x.type, x.value]),
  );
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) };
}

const isoDate = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

// Дата блоку: "11.12.2026" або "на 11 грудня" (рік — найближчий до now).
export function inferDate(text, now) {
  const full = text.match(/\b(\d{1,2})\.(\d{1,2})\.(20\d{2})\b/);
  if (full) return isoDate(Number(full[3]), Number(full[2]), Number(full[1]));
  const short = text.match(/\b(\d{1,2})\s+(січня|лютого|березня|квітня|травня|червня|липня|серпня|вересня|жовтня|листопада|грудня)/i);
  if (!short) return null;
  const day = Number(short[1]);
  const month = MONTHS[short[2].toLowerCase()];
  const k = kyivYmd(now);
  const ref = Date.UTC(k.y, k.m - 1, k.d);
  const year = [k.y - 1, k.y, k.y + 1]
    .sort((a, b) => Math.abs(Date.UTC(a, month - 1, day) - ref) - Math.abs(Date.UTC(b, month - 1, day) - ref))[0];
  return isoDate(year, month, day);
}

function parseBlock(text, now) {
  const entries = {};
  for (const m of text.matchAll(/Підчерга\s*(\d)\s*\.\s*(\d)\s*[-–—:]?\s*([^\n]*)/g)) {
    const id = `${m[1]}.${m[2]}`;
    if (!QUEUE_IDS.includes(id)) throw new Error(`невідома підчерга ${id}`);
    entries[id] = mergeIntervals([...(entries[id] ?? []), ...parseIntervals(m[3])]);
  }
  const ids = Object.keys(entries);
  const cancel = ids.length === 0 && /ГПВ|графік/i.test(text) && /не\s+застосов|скасов|відмін/i.test(text);
  if (ids.length === 0 && !cancel) return null;

  const from = text.match(/оновлено\s+з\s+(\d{1,2})[:.](\d{2})/i);
  return {
    date: inferDate(text, now),
    from: from ? toMinutes(from[1], from[2]) : 0,
    full: ids.length === QUEUE_IDS.length,
    additive: /додатков/i.test(text),
    cancel,
    entries,
    head: text.slice(0, 120).replace(/\n/g, ' '),
  };
}

/**
 * @returns {{days: Record<string, {queues: Record<string, string[][]|null>, revision: string|null, complete: boolean}>, warnings: string[]}}
 * Кидає виняток, якщо формат розпізнано частково (краще помилка, ніж хибний графік).
 */
export function parseHtml(html, now = new Date()) {
  const warnings = [];
  const blocks = [];
  let lastDate = null;
  // Йдемо від старіших (внизу) до новіших (вгорі).
  for (const raw of splitBlocks(htmlToText(html)).reverse()) {
    const b = parseBlock(raw, now);
    if (!b) continue;
    if (!b.date) {
      if (!lastDate) throw new Error(`блок без дати: «${b.head}»`);
      warnings.push(`блок без дати, взято ${lastDate}: «${b.head}»`);
      b.date = lastDate;
    }
    lastDate = b.date;
    blocks.push(b);
  }

  const state = {};
  for (const b of blocks) {
    const day = (state[b.date] ??= { queues: Object.fromEntries(QUEUE_IDS.map((q) => [q, null])), revision: null, base: false });
    if (b.cancel) {
      for (const q of QUEUE_IDS) day.queues[q] = clipBefore(day.queues[q] ?? [], b.from);
      day.base = true;
    } else {
      for (const [q, iv] of Object.entries(b.entries)) {
        const old = day.queues[q] ?? [];
        day.queues[q] = b.additive && !b.full
          ? mergeIntervals([...old, ...iv])
          : mergeIntervals([...clipBefore(old, b.from), ...iv]);
      }
      if (b.full) day.base = true;
    }
    if (b.from) day.revision = fmtTime(b.from);
  }

  const days = {};
  for (const [date, d] of Object.entries(state)) {
    const complete = d.base && QUEUE_IDS.every((q) => d.queues[q] !== null);
    if (!complete) warnings.push(`${date}: графік неповний (немає базового блоку з усіма підчергами)`);
    days[date] = {
      queues: Object.fromEntries(QUEUE_IDS.map((q) => [
        q, d.queues[q] && d.queues[q].map(([s, e]) => [fmtTime(s), fmtTime(e)]),
      ])),
      revision: d.revision,
      complete,
    };
  }
  if (blocks.length === 0) warnings.push('на сторінці не знайдено жодного рядка «Підчерга …»');
  return { days, warnings };
}
