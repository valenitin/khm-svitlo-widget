#!/usr/bin/env node
// Завантажує графік ГПВ з hoe.com.ua і оновлює data.json.
//
//   node src/update.js [--out ../data.json] [--heartbeat 60] [--file page.html] [--dry]
//
// Файл перезаписується, лише якщо змінився графік/статус, або якщо поле `updated`
// старше за --heartbeat хвилин (щоб віджет бачив, що дані свіжі, навіть коли графік
// не змінюється). Якщо завантаження/розбір не вдалися — старий графік лишається,
// ставиться ok=false і error.

import { readFile, writeFile, rename } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { parseHtml } from './parse.js';

const PAGE_URL = 'https://hoe.com.ua/page/pogodinni-vidkljuchennja';
const POST_URL = (day, month) => `https://hoe.com.ua/post/prognoz-gpv-na-${day}-${MONTH_SLUGS[month]}.html`;
// Транслітерація як у slug-ах сайту; перевірено лише «grudnja», решта — за тим самим правилом.
const MONTH_SLUGS = {
  1: 'sichnja', 2: 'ljutogo', 3: 'bereznja', 4: 'kvitnja', 5: 'travnja', 6: 'chervnja',
  7: 'lipnja', 8: 'serpnja', 9: 'veresnja', 10: 'zhovtnja', 11: 'listopada', 12: 'grudnja',
};
const UA = 'Mozilla/5.0 (compatible; khm-svitlo-widget/0.1; +https://github.com)';

const { values: args } = parseArgs({
  options: {
    out: { type: 'string', default: 'data.json' },
    heartbeat: { type: 'string', default: '60' },
    file: { type: 'string' }, // локальний HTML замість завантаження (для налагодження)
    dry: { type: 'boolean', default: false },
  },
});

// ---- час у Києві ----
function kyivNow(now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset',
    }).formatToParts(now).map((x) => [x.type, x.value]),
  );
  const offset = p.timeZoneName.replace('GMT', '') || '+00:00';
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    iso: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${offset}`,
  };
}

function addDays(isoDate, n) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ---- мережа ----
async function fetchHtml(url, { allow404 = false } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'uk' }, signal: AbortSignal.timeout(20_000) });
      if (allow404 && res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return await res.text();
    } catch (e) {
      lastErr = e;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw lastErr;
}

async function readPrev(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return null;
  }
}

function prevDays(prev) {
  const days = {};
  if (prev?.date && prev.queues) days[prev.date] = { queues: prev.queues, revision: prev.revision ?? null, complete: prev.complete ?? true };
  if (prev?.tomorrow?.date) days[prev.tomorrow.date] = prev.tomorrow;
  return days;
}

// Те, що має значення для віджета (без службових міток часу).
const payloadOf = (d) => JSON.stringify(d && {
  ok: d.ok, error: d.error, date: d.date, revision: d.revision, complete: d.complete, queues: d.queues, tomorrow: d.tomorrow,
});

async function collectDays(today, tomorrow, now) {
  const warnings = [];
  const html = args.file ? await readFile(args.file, 'utf8') : await fetchHtml(PAGE_URL);
  const page = parseHtml(html, now);
  warnings.push(...page.warnings.map((w) => `сторінка: ${w}`));
  const days = { ...page.days };

  // Запасне джерело — пост дня, якщо на сторінці немає (повного) графіка на цю дату.
  if (!args.file) {
    for (const date of [today, tomorrow]) {
      if (days[date]?.complete) continue;
      const [, m, d] = date.split('-').map(Number);
      const url = POST_URL(d, m);
      try {
        const postHtml = await fetchHtml(url, { allow404: true });
        if (!postHtml) continue; // ще не опубліковано
        const post = parseHtml(postHtml, now);
        if (post.days[date] && (!days[date] || post.days[date].complete)) {
          days[date] = post.days[date];
          warnings.push(`${date}: взято з посту ${url}`);
        }
      } catch (e) {
        warnings.push(`пост ${url}: ${e.message}`);
      }
    }
  }
  if (Object.keys(days).length === 0) throw new Error('графік не знайдено ні на сторінці, ні в постах');
  return { days, warnings };
}

async function main() {
  const nowDate = new Date();
  const now = kyivNow(nowDate);
  const today = now.date;
  const tomorrow = addDays(today, 1);
  const prev = await readPrev(args.out);

  let next;
  try {
    const { days: fresh, warnings } = await collectDays(today, tomorrow, nowDate);
    // Свіжі дані мають пріоритет; з попереднього файлу беремо дні, яких зараз нема
    // (напр. вчора ввечері збережений «завтрашній» графік, а зранку сторінку вже очистили).
    const days = { ...prevDays(prev), ...fresh };
    const t = days[today];
    const tm = days[tomorrow];
    if (!t) warnings.push(`немає графіка на сьогодні (${today})`);
    next = {
      source: 'hoe.com.ua',
      ok: true,
      error: null,
      updated: now.iso,
      changed: prev?.changed ?? now.iso,
      date: today,
      revision: t?.revision ?? null,
      complete: t?.complete ?? false,
      queues: t?.queues ?? null,
      tomorrow: tm ? { date: tomorrow, revision: tm.revision, complete: tm.complete, queues: tm.queues } : null,
      warnings,
    };
  } catch (e) {
    console.error(`ПОМИЛКА: ${e.message}`);
    // Старі дані не чіпаємо, лише прапорець помилки. `updated` лишається старим —
    // віджет за ним покаже «дані застаріли».
    next = {
      source: 'hoe.com.ua',
      date: null, revision: null, complete: false, queues: null, tomorrow: null, warnings: [],
      ...prev,
      ok: false,
      error: e.message,
      errorAt: now.iso,
    };
  }

  const changed = payloadOf(next) !== payloadOf(prev);
  if (changed && next.ok) next.changed = now.iso;
  const ageMin = prev?.updated ? (nowDate - new Date(prev.updated)) / 60_000 : Infinity;
  const heartbeatDue = next.ok && ageMin >= Number(args.heartbeat);

  for (const w of next.warnings ?? []) console.warn(`увага: ${w}`);
  if (!changed && !heartbeatDue) {
    console.log(`без змін (${next.date} ред. ${next.revision ?? '—'}), файл не перезаписано`);
    return;
  }
  // Інтервали підчерги — в один рядок: "1.1": [["00:00","02:00"],["12:00","16:00"]]
  const json = `${JSON.stringify(next, null, 2)
    .replace(/\[\s+"(\d\d:\d\d)",\s+"(\d\d:\d\d)"\s+\]/g, '["$1","$2"]')
    .replace(/\[\s+((?:\["\d\d:\d\d","\d\d:\d\d"\],?\s*)+)\]/g, (_, inner) => `[${inner.replace(/\s+/g, '')}]`)}\n`;
  if (args.dry) {
    process.stdout.write(json);
    return;
  }
  const tmp = `${args.out}.tmp`;
  await writeFile(tmp, json);
  await rename(tmp, args.out);
  console.log(`${changed ? 'ЗМІНИ' : 'heartbeat'}: записано ${args.out} (${next.date} ред. ${next.revision ?? '—'}, ok=${next.ok})`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
