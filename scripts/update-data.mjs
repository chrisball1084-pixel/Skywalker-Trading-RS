import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadShared, REPO_ROOT } from './load-shared.mjs';

const DATA_PATH = path.join(REPO_ROOT, 'data', 'rs-data.json');
const API = 'https://api.twelvedata.com/time_series';
const MIN_INTERVAL_MS = 8600; // hoechstens ~7 Abrufe/Minute, unter dem Free-Limit von 8
const LIMIT_WAIT_MS = 65000;
const MAX_RETRIES = 2;

const sleep = ms => new Promise(r => setTimeout(r, ms));

export function createPacer(intervalMs){
  let nextAt = 0;
  return async function pace(){
    const now = Date.now();
    if(intervalMs > 0 && now < nextAt) await sleep(nextAt - now);
    nextAt = Date.now() + intervalMs;
  };
}

export function isLimitResponse(status, body){
  if(status === 429) return true;
  const code = body && body.code;
  if(code === 429 || code === '429') return true;
  const msg = String(body && body.message || '').toLowerCase();
  return msg.includes('limit') || msg.includes('run out') || msg.includes('credits') || msg.includes('429');
}

function redact(text, key){
  const raw = String(text || '');
  return key ? raw.split(key).join('***') : raw;
}

export function substance(doc){
  if(!doc || !doc.map) return '';
  const map = {};
  for(const key of Object.keys(doc.map).sort()) map[key] = doc.map[key];
  return JSON.stringify({
    schema: doc.schema,
    benchmark: doc.benchmark,
    dataDate: String(doc.dataDate || '').slice(0, 10),
    benchTail: doc.benchTail || [],
    failed: doc.failed || [],
    stopped: doc.stopped ?? null,
    stoppedAt: doc.stoppedAt ?? null,
    map
  });
}

async function fetchSeries(symbol, opts){
  const {key, outputsize, fetchImpl, pace, now, filterUnfinished, normalizeSeries, limitWaitMs, maxRetries} = opts;
  const url = new URL(API);
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('interval', '1day');
  url.searchParams.set('outputsize', String(outputsize));
  url.searchParams.set('order', 'ASC');
  url.searchParams.set('apikey', key);
  let lastMessage = 'API-Fehler';
  for(let attempt = 0; attempt <= maxRetries; attempt++){
    await pace();
    let res, body;
    try{
      res = await fetchImpl(url.toString(), {signal: AbortSignal.timeout(30000)});
      const text = await res.text();
      try{ body = JSON.parse(text); }
      catch{ body = {status:'error', message: text.slice(0, 180)}; }
    }catch(err){
      lastMessage = redact(err && err.message, key);
      if(attempt < maxRetries){
        await sleep(Math.min(5000, limitWaitMs || 5000));
        continue;
      }
      throw new Error(lastMessage);
    }
    if(isLimitResponse(res.status, body)){
      lastMessage = redact(body && body.message, key) || 'Limit';
      if(attempt < maxRetries){
        opts.log(`Limit bei ${symbol}, warte ${Math.round(limitWaitMs / 1000)}s (Versuch ${attempt + 1})`);
        await sleep(limitWaitMs);
        continue;
      }
      const error = new Error(lastMessage);
      error.limit = true;
      throw error;
    }
    if(!res.ok || (body && body.status === 'error')){
      throw new Error(redact(body && body.message, key) || `API-Fehler ${res.status}`);
    }
    if(!body || !body.values) return null;
    // Server-Lauf entspricht "nur abgeschlossene Handelstage", zeitabhaengig.
    return filterUnfinished(normalizeSeries(body.values), true, now);
  }
  throw new Error(lastMessage);
}

function hasCurrent(map, benchmark, benchDate){
  return Object.entries(map).some(([sym, entry]) =>
    sym !== benchmark && entry && String(entry.asOf || '').slice(0, 10) === benchDate
    && Array.isArray(entry.rsFull) && entry.rsFull.length >= 3
  );
}

export async function runUpdate(opts = {}){
  const log = opts.log || (msg => console.log(msg));
  const key = opts.apiKey != null ? opts.apiKey : process.env.TWELVEDATA_API_KEY;
  if(!key || !String(key).trim()){
    return {ok:false, message:'TWELVEDATA_API_KEY fehlt. Secret im Repository setzen, den Key nicht ins Repo schreiben.'};
  }
  const shared = loadShared(opts.html);
  const now = opts.now instanceof Date ? opts.now : new Date();
  const fetchImpl = opts.fetchImpl || fetch;
  const intervalMs = opts.intervalMs != null ? opts.intervalMs : MIN_INTERVAL_MS;
  const limitWaitMs = opts.limitWaitMs != null ? opts.limitWaitMs : LIMIT_WAIT_MS;
  const maxRetries = opts.maxRetries != null ? opts.maxRetries : MAX_RETRIES;
  const pace = createPacer(intervalMs);
  const readPrevious = opts.readPrevious || (async () => {
    try{ return JSON.parse(await fs.readFile(DATA_PATH, 'utf8')); }
    catch{ return null; }
  });
  const writePayload = opts.writePayload || (async payload => {
    await fs.mkdir(path.dirname(DATA_PATH), {recursive:true});
    const tmp = DATA_PATH + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    await fs.rename(tmp, DATA_PATH);
  });

  const benchmark = shared.benchmark;
  const previous = await readPrevious();
  const prevMap = previous && previous.benchmark === benchmark && previous.map ? previous.map : {};
  const fetchOpts = {
    key: String(key).trim(), outputsize: shared.history, fetchImpl, pace, now,
    filterUnfinished: shared.filterUnfinished, normalizeSeries: shared.normalizeSeries,
    limitWaitMs, maxRetries, log
  };

  let benchSeries;
  try{
    benchSeries = await fetchSeries(benchmark, fetchOpts);
  }catch(err){
    return {ok:false, message:`Benchmark ${benchmark} fehlgeschlagen: ${err.message}`};
  }
  if(!benchSeries || benchSeries.length < 3){
    return {ok:false, message:`Benchmark ${benchmark} liefert keine abgeschlossene Historie. Vorherige Datei bleibt.`};
  }
  const benchDate = String(benchSeries.at(-1).d).slice(0, 10);
  const benchMap = Object.fromEntries(benchSeries.map(v => [v.d, v.c]));
  const symbols = shared.symbols.filter(sym => sym !== benchmark);
  const todo = [];
  const map = {};
  map[benchmark] = shared.buildBenchEntry(benchSeries);
  for(const sym of symbols){
    const old = prevMap[sym];
    const fresh = old && Array.isArray(old.rsFull) && old.rsFull.length >= 3
      && String(old.asOf || '').slice(0, 10) === benchDate;
    if(fresh) map[sym] = old;
    else todo.push(sym);
  }
  log(`Benchmark ${benchmark} ${benchDate}. ${todo.length} von ${symbols.length} Symbolen neu laden.`);

  const failed = [];
  let stopped = null;
  let stoppedAt = null;
  let requests = 1;
  for(let i = 0; i < todo.length; i++){
    const sym = todo[i];
    log(`${i + 1}/${todo.length} ${sym}`);
    try{
      requests++;
      const series = await fetchSeries(sym, fetchOpts);
      const entry = series && shared.buildSymbolEntry(series, benchMap, benchDate, shared.history);
      if(entry) map[sym] = entry;
      else{
        failed.push(sym);
        if(prevMap[sym]) map[sym] = prevMap[sym];
      }
    }catch(err){
      failed.push(sym);
      if(prevMap[sym]) map[sym] = prevMap[sym];
      if(err.limit){
        stopped = 'limit';
        stoppedAt = sym;
        for(const rest of todo.slice(i + 1)){
          failed.push(rest);
          if(prevMap[rest]) map[rest] = prevMap[rest];
        }
        log(`Abbruch wegen Limit bei ${sym}. ${failed.length} Symbole offen, bisherige Daten bleiben.`);
        break;
      }
      log(`Fehler ${sym}: ${err.message}`);
    }
  }
  if(!stopped && failed.length) stopped = 'fehler';

  if(!hasCurrent(map, benchmark, benchDate)){
    return {
      ok:false,
      requests,
      message:'Kein Symbol auf dem aktuellen Datenstand. Datei wird nicht geschrieben.'
    };
  }

  const payload = {
    schema: 1,
    generatedAt: now.toISOString(),
    benchmark,
    dataDate: benchDate,
    benchTail: benchSeries.slice(-8).map(v => String(v.d).slice(0, 10)),
    failed: failed.slice(0, 20),
    stopped,
    stoppedAt,
    map
  };
  if(previous && substance(previous) === substance(payload)){
    return {ok:true, wrote:false, requests, payload: previous, message:'Inhalt unverändert, keine Datei geschrieben.'};
  }
  if(JSON.stringify(payload).includes(String(key).trim())){
    return {ok:false, message:'Abbruch: der API-Key wäre in der Datendatei gelandet.'};
  }
  await writePayload(payload);
  return {
    ok:true,
    wrote:true,
    requests,
    payload,
    message:`Geschrieben: ${benchDate}, ${Object.keys(map).length - 1} Symbole, ${failed.length} fehlend.`
  };
}

const isDirect = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if(isDirect){
  runUpdate().then(result => {
    if(!result.ok){
      console.error(result.message);
      process.exit(1);
    }
    console.log(result.message);
  }).catch(err => {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  });
}
