import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseHtml, parseIntervals, mergeIntervals, clipBefore, inferDate, splitBlocks, htmlToText,
} from '../src/parse.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const NOW = new Date('2026-12-11T11:00:00+02:00');

test('parseIntervals: тире/дефіс, півгодини, 24:00, без крапки', () => {
  assert.deepEqual(parseIntervals('00:00-02:00; 12:00-16:00; 19:00-22:00.'), [[0, 120], [720, 960], [1140, 1320]]);
  assert.deepEqual(parseIntervals(' 16:00-19:30'), [[960, 1170]]);
  assert.deepEqual(parseIntervals('22:00-24:00'), [[1320, 1440]]);
  assert.deepEqual(parseIntervals('22:00 – 00:00'), [[1320, 1440]]);
  assert.throws(() => parseIntervals('16:00-12:00'));
  assert.throws(() => parseIntervals('щось незрозуміле 12'));
  assert.deepEqual(parseIntervals('відключень не передбачено'), []);
});

test('mergeIntervals зливає перекриття і суміжні', () => {
  assert.deepEqual(mergeIntervals([[1320, 1440], [1260, 1320], [0, 60], [30, 90]]), [[0, 90], [1260, 1440]]);
});

test('clipBefore обрізає все, що після T', () => {
  assert.deepEqual(clipBefore([[540, 720], [960, 1140]], 640), [[540, 640]]);
  assert.deepEqual(clipBefore([[540, 720]], 0), []);
});

test('inferDate: число+місяць і dd.mm.yyyy, перехід року', () => {
  assert.equal(inferDate('ГПВ на 11 грудня (оновлено з 10:40)', NOW), '2026-12-11');
  assert.equal(inferDate('11.12.2026 р. на Хмельниччині', NOW), '2026-12-11');
  assert.equal(inferDate('ГПВ на 1 січня', new Date('2026-12-31T22:00:00+02:00')), '2027-01-01');
  assert.equal(inferDate('Години відсутності', NOW), null);
});

test('splitBlocks ділить і за <hr>, і за «За розпорядженням» без <hr>', () => {
  const text = htmlToText('<main><p>За розпорядженням А на 11 грудня</p><p>Підчерга 1.1 – 01:00-02:00</p>'
    + '<p>За розпорядженням Б на 11 грудня</p><hr/><p>Підчерга 2.1 – 03:00-04:00</p></main>');
  assert.equal(splitBlocks(text).length, 3);
});

test('сторінка ГПВ 11.12: початковий + додаткові + повне оновлення з 10:40', () => {
  const { days, warnings } = parseHtml(fixture('page-2026-12-11.html'), NOW);
  assert.deepEqual(warnings, []);
  assert.deepEqual(Object.keys(days), ['2026-12-11']);
  const d = days['2026-12-11'];
  assert.equal(d.revision, '10:40');
  assert.equal(d.complete, true);
  assert.deepEqual(d.queues, {
    '1.1': [['00:00', '02:00'], ['12:00', '16:00'], ['19:00', '22:00']],
    '1.2': [['11:00', '16:00'], ['20:00', '22:00']],
    '2.1': [['02:00', '05:00'], ['12:00', '16:00'], ['19:00', '22:00']],
    '2.2': [['12:00', '16:00'], ['19:00', '22:00']],
    '3.1': [['05:00', '08:00'], ['12:00', '15:00']],
    '3.2': [['09:00', '12:00'], ['16:00', '19:00'], ['22:00', '24:00']],
    '4.1': [['08:00', '12:00'], ['14:00', '16:00'], ['22:00', '24:00']],
    '4.2': [['09:00', '12:00'], ['16:00', '20:00']],
    '5.1': [['08:00', '12:00'], ['16:00', '19:00']],
    '5.2': [['06:00', '09:00'], ['16:00', '20:00']],
    '6.1': [['10:00', '12:00'], ['15:00', '19:00'], ['22:00', '24:00']],
    '6.2': [['06:00', '09:00'], ['12:00', '14:00'], ['16:00', '20:00']],
  });
});

test('пост на 11.12 дає той самий графік, що й сторінка', () => {
  const page = parseHtml(fixture('page-2026-12-11.html'), NOW).days['2026-12-11'];
  const post = parseHtml(fixture('post-11-grudnja.html'), NOW).days['2026-12-11'];
  assert.deepEqual(post.queues, page.queues);
  assert.equal(post.revision, '11:00');
});

test('пост на 10.12: «Додаткові» з усіма 12 підчергами = перевидання з 15:30', () => {
  const { days, warnings } = parseHtml(fixture('post-10-grudnja.html'), new Date('2026-12-10T22:00:00+02:00'));
  assert.deepEqual(warnings, []);
  const d = days['2026-12-10'];
  assert.equal(d.revision, '21:45');
  assert.deepEqual(d.queues, {
    '1.1': [['04:00', '06:00'], ['16:00', '19:00'], ['22:00', '24:00']],
    '1.2': [['14:00', '18:00'], ['21:00', '24:00']],
    '2.1': [['00:00', '02:00'], ['08:00', '10:00'], ['16:00', '21:00']],
    '2.2': [['02:00', '04:00'], ['12:00', '14:00'], ['16:00', '19:00'], ['22:00', '24:00']],
    '3.1': [['06:00', '09:00'], ['12:00', '16:00'], ['22:00', '24:00']],
    '3.2': [['06:00', '09:00'], ['12:00', '16:00'], ['20:00', '22:00']],
    '4.1': [['06:00', '09:00'], ['12:00', '16:00'], ['20:00', '22:00']],
    '4.2': [['11:00', '15:00'], ['18:00', '22:00']],
    '5.1': [['09:00', '12:00'], ['16:00', '20:00']],
    '5.2': [['09:00', '12:00'], ['16:00', '20:00']],
    '6.1': [['09:00', '12:00'], ['19:00', '22:00']],
    '6.2': [['10:00', '12:00'], ['15:00', '19:00'], ['22:00', '24:00']],
  });
});

test('графік на завтра поруч із сьогоднішнім розкладається по датах', () => {
  const html = `<main>
    <p>За розпорядженням НЕК «Укренерго» 12.12.2026 р. на Хмельниччині будуть застосовані графіки.</p>
    ${['1', '2', '3', '4', '5', '6'].flatMap((n) => [`<p>Підчерга ${n}.1 – 08:00-10:00.</p>`, `<p>Підчерга ${n}.2 – 10:00-12:00.</p>`]).join('')}
    <hr/>
    <p>За розпорядженням НЕК «Укренерго» 11.12.2026 р. на Хмельниччині будуть застосовані графіки.</p>
    ${['1', '2', '3', '4', '5', '6'].flatMap((n) => [`<p>Підчерга ${n}.1 – 00:00-02:00.</p>`, `<p>Підчерга ${n}.2 – 02:00-04:00.</p>`]).join('')}
  </main>`;
  const { days } = parseHtml(html, NOW);
  assert.deepEqual(Object.keys(days).sort(), ['2026-12-11', '2026-12-12']);
  assert.deepEqual(days['2026-12-12'].queues['3.2'], [['10:00', '12:00']]);
  assert.deepEqual(days['2026-12-11'].queues['3.2'], [['02:00', '04:00']]);
});

test('неповний графік: невідомі підчерги = null, complete=false', () => {
  const { days } = parseHtml('<main><p>ГПВ на 11 грудня. Додаткові години:</p><p>Підчерга 6.1 – 10:00-12:00.</p></main>', NOW);
  assert.equal(days['2026-12-11'].complete, false);
  assert.equal(days['2026-12-11'].queues['1.1'], null);
  assert.deepEqual(days['2026-12-11'].queues['6.1'], [['10:00', '12:00']]);
});

test('сторінка без графіка → порожньо + попередження', () => {
  const { days, warnings } = parseHtml('<main><h1>Погодинні відключення</h1></main>', NOW);
  assert.deepEqual(days, {});
  assert.ok(warnings.length > 0);
});
