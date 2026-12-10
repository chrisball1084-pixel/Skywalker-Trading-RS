import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Liest den markierten Block aus index.html. Die App bleibt die einzige Quelle
// fuer Ticker-Liste, Historienlaenge, Benchmark und die Handelstag-Regel.
export function loadShared(html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')){
  const start = html.indexOf('/* __RS_SHARED_START__');
  const end = html.indexOf('/* __RS_SHARED_END__ */');
  if(start < 0 || end < start) throw new Error('Shared-Block in index.html nicht gefunden');
  const block = html.slice(start, end);
  const factory = new Function(
    `"use strict";\n${block}\nreturn {SESSION_CLOSE_MIN, nyParts, filterUnfinished, lastCompletedSessionDate, normalizeSeries, uniqueTickers, buildSymbolEntry, buildBenchEntry, mergeServerCache};`
  );
  const api = factory();

  const tickers = html.match(/const DEFAULT_TICKERS = `([\s\S]*?)`;/);
  if(!tickers) throw new Error('DEFAULT_TICKERS nicht gefunden');
  const history = html.match(/const HISTORY = (\d+);/);
  if(!history) throw new Error('HISTORY nicht gefunden');
  const bench = html.match(/localStorage\.getItem\(LS\.bench\) \|\| '([A-Z0-9.^]+)'/);
  if(!bench) throw new Error('Standard-Benchmark nicht gefunden');

  const symbols = api.uniqueTickers(tickers[1]);
  if(!symbols.length) throw new Error('Ticker-Liste ist leer');
  return {
    ...api,
    tickerText: tickers[1],
    symbols,
    history: Number(history[1]),
    benchmark: bench[1]
  };
}

export const REPO_ROOT = ROOT;
