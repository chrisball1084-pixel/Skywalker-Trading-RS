import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadShared, REPO_ROOT } from './load-shared.mjs';
import { createPacer, isLimitResponse, runUpdate, substance } from './update-data.mjs';

const html = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
const shared = loadShared(html);

function atNY(iso, hour, minute){
  const target = hour * 60 + minute;
  const [y, m, d] = iso.split('-').map(Number);
  const start = Date.UTC(y, m - 1, d, 12, 0, 0);
  for(let t = start - 20 * 3600 * 1000; t < start + 30 * 3600 * 1000; t += 60 * 1000){
    const ny = shared.nyParts(new Date(t));
    if(ny.date === iso && ny.minutes === target) return new Date(t);
  }
  throw new Error(`keine New-York-Zeit ${iso} ${hour}:${minute}`);
}

test('Ticker-Liste kommt nur aus index.html', () => {
  assert.equal(shared.benchmark, 'RSP');
  assert.equal(shared.history, 260);
  assert.equal(shared.symbols.length, 166);
  assert.equal(shared.symbols.includes('RSP'), false);
  assert.equal(shared.symbols.filter(s => s === 'SPY').length, 1);
  assert.ok(shared.symbols.includes('XLK'));
  assert.equal(shared.SESSION_CLOSE_MIN, 16 * 60 + 15);
});

test('heutiger Balken bleibt erst nach 16:15 New York', () => {
  const series = [
    {d:'2026-12-09', c:1},
    {d:'2026-12-10', c:2},
    {d:'2026-12-11', c:3}
  ];
  const before = shared.filterUnfinished(series, true, atNY('2026-12-10', 16, 14));
  const atClose = shared.filterUnfinished(series, true, atNY('2026-12-10', 16, 15));
  const open = shared.filterUnfinished(series, false, atNY('2026-12-10', 10, 0));
  assert.deepEqual(before.map(v => v.d), ['2026-12-09']);
  assert.deepEqual(atClose.map(v => v.d), ['2026-12-09', '2026-12-10']);
  assert.deepEqual(open.map(v => v.d), series.map(v => v.d));
});

test('letzter abgeschlossener Handelstag überspringt das Wochenende', () => {
  assert.equal(shared.lastCompletedSessionDate(atNY('2026-12-10', 16, 15)), '2026-12-10');
  assert.equal(shared.lastCompletedSessionDate(atNY('2026-12-10', 16, 14)), '2026-12-09');
  assert.equal(shared.lastCompletedSessionDate(atNY('2026-12-12', 11, 0)), '2026-12-11');
  assert.equal(shared.lastCompletedSessionDate(atNY('2026-12-13', 18, 0)), '2026-12-11');
  assert.equal(shared.lastCompletedSessionDate(atNY('2026-12-14', 9, 0)), '2026-12-11');
  assert.equal(shared.lastCompletedSessionDate(atNY('2026-12-14', 16, 15)), '2026-12-14');
});

test('geplante Uhrzeiten liegen nach dem US-Schluss', () => {
  for(const iso of ['2026-01-15', '2026-07-15']){
    const evening = new Date(`${iso}T21:30:00Z`);
    const ny = shared.nyParts(evening);
    assert.equal(ny.date, iso);
    assert.ok(ny.minutes >= shared.SESSION_CLOSE_MIN);
    const kept = shared.filterUnfinished(
      [{d:iso, c:1}, {d:'2026-12-31', c:2}],
      true,
      evening
    );
    assert.deepEqual(kept.map(v => v.d), [iso]);
  }
  const morning = new Date('2026-12-11T05:30:00Z');
  const ny = shared.nyParts(morning);
  assert.equal(ny.date, '2026-12-11');
  assert.ok(ny.minutes < shared.SESSION_CLOSE_MIN);
  assert.equal(shared.lastCompletedSessionDate(morning), '2026-12-10');
});

test('Symbol-Eintrag entspricht der Browser-Formel', () => {
  const bench = [
    {d:'2026-12-08', c:100},
    {d:'2026-12-09', c:110},
    {d:'2026-12-10', c:121}
  ];
  const series = [
    {d:'2026-12-08', c:50},
    {d:'2026-12-09', c:40},
    {d:'2026-12-10', c:60.5},
    {d:'2026-12-11', c:70}
  ];
  const benchMap = Object.fromEntries(bench.map(v => [v.d, v.c]));
  const entry = shared.buildSymbolEntry(series, benchMap, '2026-12-10', 260);
  assert.deepEqual(entry.rsFull, [
    +(50 / 100).toPrecision(6),
    +(40 / 110).toPrecision(6),
    +(60.5 / 121).toPrecision(6)
  ]);
  assert.equal(entry.asOf, '2026-12-10');
  assert.equal(entry.lastDate, '2026-12-10');
  assert.equal(entry.hi52, 70);
  assert.equal(entry.lo52, 40);
  assert.equal(entry.lastClose, 70);
  assert.equal(entry.dayChg, (70 / 60.5 - 1) * 100);
  assert.deepEqual(entry.tail, [50, 40, 60.5, 70]);
  assert.deepEqual(Object.keys(entry), ['rsFull','hi52','lo52','asOf','lastDate','tail','dayChg','lastClose']);
  assert.equal(shared.buildSymbolEntry(series.slice(0, 2), benchMap, '2026-12-10', 260), null);
  assert.deepEqual(shared.buildBenchEntry(bench), {
    lastClose: 121,
    dayChg: (121 / 110 - 1) * 100
  });
});

test('normalizeSeries sortiert und schneidet das Datum', () => {
  const rows = shared.normalizeSeries([
    {datetime:'2026-12-10 16:00:00', close:'2'},
    {datetime:'2026-12-09', close:'x'},
    {datetime:'2026-12-08', close:'1'}
  ]);
  assert.deepEqual(rows, [{d:'2026-12-08', c:1}, {d:'2026-12-10', c:2}]);
});

test('Merge übernimmt nur passenden, nicht älteren Serverstand', () => {
  const local = {
    XLK: {rsFull:[1, 2, 3], asOf:'2026-12-10', lastClose:1},
    DRAM: {rsFull:[1, 2, 3], asOf:'2026-12-09', lastClose:2}
  };
  const server = {
    schema: 1,
    benchmark: 'RSP',
    dataDate: '2026-12-10',
    generatedAt: '2026-12-10T21:40:00.000Z',
    benchTail: ['2026-12-09', '2026-12-10'],
    failed: [],
    stopped: null,
    map: {
      RSP: {lastClose: 10, dayChg: 1},
      XLK: {rsFull:[4, 5, 6], asOf:'2026-12-09', lastClose:4},
      SMH: {rsFull:[7, 8, 9], asOf:'2026-12-10', lastClose:9},
      BAD: {lastClose: 1}
    }
  };
  const merged = shared.mergeServerCache(local, {dataDate:'2026-12-10'}, server, 'RSP');
  assert.equal(merged.map.XLK.lastClose, 1);
  assert.equal(merged.map.DRAM.asOf, '2026-12-09');
  assert.equal(merged.map.SMH.asOf, '2026-12-10');
  assert.equal(merged.map.BAD, undefined);
  assert.equal(merged.map.RSP.lastClose, 10);
  assert.equal(merged.meta.source, 'server');
  assert.equal(merged.meta.dataDate, '2026-12-10');
  assert.equal(shared.mergeServerCache(local, {dataDate:'2026-12-10'}, server, 'SPY'), null);
  const older = {...server, dataDate:'2026-12-09'};
  assert.equal(shared.mergeServerCache(local, {dataDate:'2026-12-10'}, older, 'RSP'), null);
  assert.equal(shared.mergeServerCache(local, {}, {...server, schema:2}, 'RSP'), null);
});

test('Drosselung hält den Abstand ein', async () => {
  const pace = createPacer(30);
  const start = Date.now();
  await pace();
  await pace();
  await pace();
  assert.ok(Date.now() - start >= 55);
});

test('Limit-Erkennung', () => {
  assert.equal(isLimitResponse(429, {}), true);
  assert.equal(isLimitResponse(200, {code:429, message:'You have run out of API credits for the current minute.'}), true);
  assert.equal(isLimitResponse(200, {status:'error', message:'symbol not found'}), false);
});

function bars(symbol){
  const dates = ['2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11'];
  const bump = symbol.split('').reduce((n, ch) => n + ch.charCodeAt(0), 0) % 17;
  return {
    status:'ok',
    values: dates.map((datetime, i) => ({datetime, close: String(100 + bump + i)}))
  };
}

function miniHtml(){
  const start = html.indexOf('/* __RS_SHARED_START__');
  const end = html.indexOf('/* __RS_SHARED_END__ */') + '/* __RS_SHARED_END__ */'.length;
  return `${html.slice(start, end)}
const DEFAULT_TICKERS = \`#Test
AAA, Eins
BBB, Zwei
CCC, Drei\`;
const HISTORY = 260;
let benchmark = localStorage.getItem(LS.bench) || 'RSP';
`;
}

test('Lauf schreibt das Cache-Format und lässt den Key draußen', async () => {
  const calls = [];
  let stored = null;
  const now = atNY('2026-12-10', 17, 0);
  const result = await runUpdate({
    apiKey: 'test-key-not-real',
    html: miniHtml(),
    now,
    intervalMs: 0,
    limitWaitMs: 0,
    log(){},
    fetchImpl: async url => {
      const symbol = new URL(url).searchParams.get('symbol');
      calls.push(symbol);
      assert.equal(url.includes('test-key-not-real'), true);
      return {ok:true, status:200, text: async () => JSON.stringify(bars(symbol))};
    },
    readPrevious: async () => stored,
    writePayload: async payload => { stored = payload; }
  });
  assert.equal(result.ok, true);
  assert.equal(result.wrote, true);
  assert.equal(result.payload.dataDate, '2026-12-10');
  assert.equal(result.payload.benchmark, 'RSP');
  assert.equal(result.payload.schema, 1);
  assert.deepEqual(Object.keys(result.payload.map), ['RSP','AAA','BBB','CCC']);
  assert.equal(result.payload.map.RSP.rsFull, undefined);
  assert.ok(result.payload.map.AAA.rsFull.length >= 3);
  assert.equal(result.payload.map.AAA.asOf, '2026-12-10');
  assert.equal(result.payload.map.AAA.lastDate, '2026-12-10');
  assert.equal(JSON.stringify(result.payload).includes('test-key-not-real'), false);
  assert.deepEqual(calls, ['RSP','AAA','BBB','CCC']);

  const again = await runUpdate({
    apiKey: 'test-key-not-real',
    html: miniHtml(),
    now,
    intervalMs: 0,
    limitWaitMs: 0,
    log(){},
    fetchImpl: async url => {
      calls.push(new URL(url).searchParams.get('symbol'));
      const symbol = new URL(url).searchParams.get('symbol');
      return {ok:true, status:200, text: async () => JSON.stringify(bars(symbol))};
    },
    readPrevious: async () => stored,
    writePayload: async payload => { stored = payload; }
  });
  assert.equal(again.wrote, false);
  assert.deepEqual(calls.slice(-1), ['RSP']);
  assert.equal(substance(stored), substance({...stored, generatedAt:'andere-zeit'}));
});

test('vor Börsenschluss bleibt der Vortag der Datenstand', async () => {
  let stored = null;
  const result = await runUpdate({
    apiKey: 'test-key-not-real',
    html: miniHtml(),
    now: atNY('2026-12-10', 10, 0),
    intervalMs: 0,
    limitWaitMs: 0,
    log(){},
    fetchImpl: async url => {
      const symbol = new URL(url).searchParams.get('symbol');
      return {ok:true, status:200, text: async () => JSON.stringify(bars(symbol))};
    },
    readPrevious: async () => null,
    writePayload: async payload => { stored = payload; }
  });
  assert.equal(result.ok, true);
  assert.equal(stored.dataDate, '2026-12-09');
  assert.equal(stored.map.AAA.asOf, '2026-12-09');
  assert.equal(stored.map.AAA.lastDate, '2026-12-09');
});

test('Limit bricht ab, behält alte Einträge und wiederholt', async () => {
  const seen = [];
  const previous = {
    schema: 1,
    benchmark: 'RSP',
    dataDate: '2026-12-09',
    benchTail: ['2026-12-09'],
    failed: [],
    stopped: null,
    map: {
      CCC: {rsFull:[1, 2, 3], asOf:'2026-12-09', lastDate:'2026-12-09', hi52:1, lo52:1, tail:[1], dayChg:0, lastClose:1}
    }
  };
  let stored = null;
  const result = await runUpdate({
    apiKey: 'test-key-not-real',
    html: miniHtml(),
    now: atNY('2026-12-10', 17, 0),
    intervalMs: 0,
    limitWaitMs: 0,
    maxRetries: 1,
    log(){},
    fetchImpl: async url => {
      const symbol = new URL(url).searchParams.get('symbol');
      seen.push(symbol);
      if(symbol === 'BBB'){
        return {ok:false, status:429, text: async () => JSON.stringify({code:429, status:'error', message:'You have run out of API credits'})};
      }
      return {ok:true, status:200, text: async () => JSON.stringify(bars(symbol))};
    },
    readPrevious: async () => previous,
    writePayload: async payload => { stored = payload; }
  });
  assert.equal(result.ok, true);
  assert.equal(stored.map.AAA.asOf, '2026-12-10');
  assert.equal(stored.map.CCC.asOf, '2026-12-09');
  assert.equal(stored.stopped, 'limit');
  assert.ok(stored.failed.includes('BBB'));
  assert.ok(stored.failed.includes('CCC'));
  assert.equal(seen.filter(s => s === 'BBB').length, 2);
});

test('ohne Key und ohne Benchmark wird nichts geschrieben', async () => {
  const missing = await runUpdate({apiKey:'', log(){}});
  assert.equal(missing.ok, false);
  let writes = 0;
  const failed = await runUpdate({
    apiKey: 'test-key-not-real',
    html: miniHtml(),
    now: atNY('2026-12-10', 17, 0),
    intervalMs: 0,
    limitWaitMs: 0,
    log(){},
    fetchImpl: async () => ({ok:true, status:200, text: async () => JSON.stringify({status:'error', message:'invalid'})}),
    readPrevious: async () => null,
    writePayload: async () => { writes++; }
  });
  assert.equal(failed.ok, false);
  assert.equal(writes, 0);
});

test('Workflow ist gültig und enthält keinen Key', () => {
  const file = path.join(REPO_ROOT, '.github', 'workflows', 'daily-update.yml');
  const text = fs.readFileSync(file, 'utf8');
  const parsed = spawnSync('python3', ['-c', 'import sys,yaml; yaml.safe_load(sys.stdin.read())'], {input: text, encoding:'utf8'});
  assert.equal(parsed.status, 0, parsed.stderr);
  const doc = JSON.parse(spawnSync('python3', ['-c', `
import sys, json, yaml
doc = yaml.safe_load(sys.stdin.read())
print(json.dumps(doc))
`], {input: text, encoding:'utf8'}).stdout);
  // PyYAML liest den Schlüssel "on" als Boolean, JSON macht daraus "true".
  const on = doc.on || doc.true;
  assert.deepEqual(on.schedule.map(s => s.cron), ['30 21 * * 1-5', '30 5 * * 2-6']);
  assert.equal(Object.hasOwn(on, 'workflow_dispatch'), true);
  assert.equal(doc.permissions.contents, 'write');
  assert.equal(doc.jobs.update['timeout-minutes'], 60);
  assert.match(text, /secrets\.TWELVEDATA_API_KEY/);
  assert.equal(text.includes('apikey='), false);
  assert.equal(/TWELVEDATA_API_KEY\s*[:=]\s*['"][A-Za-z0-9]/.test(text), false);
});

test('die Seite lädt die Datei und fällt ohne sie nicht um', () => {
  assert.match(html, /v2026\.12\.10-1/);
  assert.match(html, /function dropUnfinished\(series\)\{\s*return filterUnfinished\(series, closedOnly/);
  assert.match(html, /fetch\(SERVER_DATA_URL\+'\?ts='\+Date\.now\(\), \{cache:'no-store'\}/);
  assert.match(html, /\$\('#btnRefresh'\)\.onclick = onRefreshClick/);
  assert.match(html, /buildSymbolEntry\(s, benchMap, benchDate, HISTORY\)/);
  assert.equal(html.includes('apikey=') && /apikey=(?!\$\{)/.test(html), false);
});
