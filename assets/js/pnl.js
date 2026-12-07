// Stock Rank — 損益(楽天証券の「取引履歴」「実現損益」の CSV から、銘柄別の損益ランキングと日次の損益・資産の推移を作る)
//
// 読み込んだ CSV はこの端末のブラウザ(localStorage)だけに保存する。GitHub には送らない。
//
// 考え方(PC の daily_mtm.py と同じ):
//   日次損益(d) = その日の実現損益 + (その日の引けの含み損益 − 前の営業日の引けの含み損益)
//   ・実現損益は「実現損益」CSV の値(手数料・金利などを引いた後。証券会社の計算そのもの)。無ければ取引履歴から計算する
//   ・含み損益は、取引履歴から作った建玉(信用の買建・売建と現物)を、その日の終値(分割調整を割り戻した当時の値)で評価
//   ・株式分割は、権利落ち日に建玉の株数を比率倍・取得単価を比率分の1にする
//   ・終値が無い銘柄は取得単価で評価(含み損益 0 扱い)。返済した日に実現損益として入る
//   ・配当・配当落調整金・入出金は CSV に無いので入らない
(function (root) {
  "use strict";
  const KEY = "stockrank-pnl";
  const n = (v) => { if (v === null || v === undefined) return 0; const s = String(v).replace(/[,円株\s]/g, ""); if (s === "" || s === "-") return 0; const x = Number(s); return Number.isFinite(x) ? x : 0; };
  const normDate = (s) => { const m = String(s || "").trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null; };

  // ---------- 読み込み ----------
  // 楽天証券の CSV は Shift_JIS。UTF-8 として読めなければ Shift_JIS で読み直す
  function decode(buf) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("shift_jis").decode(buf); }
  }
  function splitLine(line) {
    const out = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur); return out.map((c) => c.trim());
  }
  // 種類の判定: 取引履歴(取引区分・売買区分・建単価の列がある)/ 実現損益(実現損益の列がある)
  function parse(text) {
    const rows = String(text || "").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim()).map(splitLine);
    const hi = rows.findIndex((r) => r.includes("約定日") && r.some((c) => /銘柄コード/.test(c)));
    if (hi < 0) throw new Error("見出しの行(約定日・銘柄コード)が見つかりませんでした");
    const h = rows[hi];
    const col = (re) => h.findIndex((c) => re.test(c));
    const body = rows.slice(hi + 1).filter((r) => normDate(r[0]));
    if (col(/実現損益/) >= 0) {
      const c = { d: col(/^約定日/), code: col(/銘柄コード/), name: col(/銘柄名/), acct: col(/^口座/), credit: col(/信用区分/), side: col(/^取引$/), qty: col(/数量/), price: col(/売却\/決済単価/), avg: col(/平均取得価額/), pl: col(/実現損益/) };
      if (c.side < 0) c.side = col(/取引/);
      const out = body.map((r) => ({ d: normDate(r[c.d]), code: r[c.code], name: r[c.name] || "", acct: r[c.acct] || "", credit: r[c.credit] || "", side: r[c.side] || "", qty: n(r[c.qty]), price: n(r[c.price]), avg: n(r[c.avg]), pl: n(r[c.pl]) })).filter((x) => x.code);
      return finish("realized", out);
    }
    if (col(/取引区分/) >= 0 && col(/売買区分/) >= 0) {
      const c = { d: col(/^約定日/), code: col(/銘柄コード/), name: col(/銘柄名/), acct: col(/口座区分/), kind: col(/取引区分/), side: col(/売買区分/), credit: col(/信用区分/), qty: col(/数量/), price: col(/^単価/), fee: col(/^手数料/), tax: col(/^税金等/), misc: col(/^諸費用/), amount: col(/^受渡金額/), odate: col(/^建約定日/), oprice: col(/^建単価/) };
      const out = body.map((r) => ({
        d: normDate(r[c.d]), code: r[c.code], name: r[c.name] || "", acct: r[c.acct] || "", kind: r[c.kind] || "", side: r[c.side] || "", credit: r[c.credit] || "",
        qty: n(r[c.qty]), price: n(r[c.price]), fees: n(r[c.fee]) + n(r[c.tax]) + n(r[c.misc]), amount: n(r[c.amount]),
        odate: normDate(r[c.odate]), oprice: n(r[c.oprice]),
      })).filter((x) => x.code && x.qty > 0);
      return finish("trades", out);
    }
    throw new Error("楽天証券の「取引履歴(国内株式)」または「実現損益(国内株式)」の CSV ではないようです");
  }
  function finish(type, rows) {
    const ds = rows.map((r) => r.d).sort();
    return { type, rows, from: ds[0] || null, to: ds.at(-1) || null };
  }

  // ---------- 保存(項目を配列にして容量を抑える) ----------
  const T_KEYS = ["d", "code", "name", "acct", "kind", "side", "credit", "qty", "price", "fees", "amount", "odate", "oprice"];
  const R_KEYS = ["d", "code", "name", "acct", "credit", "side", "qty", "price", "avg", "pl"];
  const pack = (rows, keys) => rows.map((r) => keys.map((k) => r[k] ?? null));
  const unpack = (rows, keys) => (rows || []).map((a) => Object.fromEntries(keys.map((k, i) => [k, a[i]])));
  function load(store = root.localStorage) {
    try {
      const v = JSON.parse(store.getItem(KEY) || "null"); if (!v) return { trades: null, realized: null };
      const f = (x, keys) => (x ? { ...x, rows: unpack(x.rows, keys) } : null);
      return { trades: f(v.trades, T_KEYS), realized: f(v.realized, R_KEYS) };
    } catch { return { trades: null, realized: null }; }
  }
  function save(data, store = root.localStorage) {
    const f = (x, keys) => (x ? { ...x, rows: pack(x.rows, keys) } : null);
    try { store.setItem(KEY, JSON.stringify({ trades: f(data.trades, T_KEYS), realized: f(data.realized, R_KEYS) })); return true; } catch { return false; }
  }
  // 新しい CSV を足す: 新しいファイルが含む期間(最初〜最後の約定日)はそのファイルの行で置き換え、期間の外の古い行は残す。
  // (同じ日・同じ値の約定が本当に2本あることもあるので、行の中身で重複を消すのではなく期間で置き換える)
  function merge(old, add, fileName) {
    const now = new Date().toISOString();
    if (!old || !old.rows?.length) return { rows: add.rows, from: add.from, to: add.to, files: [fileName].filter(Boolean), loadedAt: now };
    const keep = old.rows.filter((r) => r.d < add.from || r.d > add.to);
    const rows = [...keep, ...add.rows].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    const ds = rows.map((r) => r.d);
    return { rows, from: ds[0], to: ds.at(-1), files: [...(old.files || []), fileName].filter(Boolean).slice(-10), loadedAt: now, kept: keep.length, replaced: old.rows.length - keep.length };
  }

  // ---------- 株価 ----------
  // prices[code] = { rows: [{d, c}](分割調整済みの終値、日付順), splits: [[権利落ち日, 比率]] }
  // 週足(日足より古い期間)は日付が週の最初の日なので、終値が分かるのはその週の金曜とみなす(先読みしないように)
  function priceSeries(dec) {
    const first = dec.daily[0]?.d || "9999";
    const shift = (d) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + (5 - t.getUTCDay() + 7) % 7); return t.toISOString().slice(0, 10); };
    const w = dec.weekly.filter((r) => r.d < first).map((r) => ({ d: shift(r.d) < first ? shift(r.d) : r.d, c: r.c }));
    return { rows: [...w, ...dec.daily.map((r) => ({ d: r.d, c: r.c }))].filter((r) => Number.isFinite(r.c) && r.c > 0), splits: dec.splits || [] };
  }
  const splitFactor = (splits, date) => { let f = 1; (splits || []).forEach(([d, r]) => { const x = Number(r); if (d > date && x > 0) f *= x; }); return f; };

  // ---------- 建玉の台帳 ----------
  const dirOf = (t) => (/買建|売埋/.test(t.side) ? 1 : /売建|買埋/.test(t.side) ? -1 : 0);
  function kindOf(t) {
    if (t.kind === "信用新規") return "open";
    if (t.kind === "信用返済") return "close";
    if (t.kind === "現物") return /買/.test(t.side) ? "buy" : /売/.test(t.side) ? "sell" : null;
    if (/現引/.test(t.kind)) return "genbiki";
    if (/現渡/.test(t.kind)) return "genwatashi";
    return null;
  }
  // 同じ日の中は「建て・買付」→「返済・売付・現引・現渡」の順(CSV の並び順に依存しない)
  const ORDER = { open: 0, buy: 0, close: 1, sell: 1, genbiki: 1, genwatashi: 1 };

  function newBook() { return { margin: new Map(), cash: new Map(), unmatched: [] }; } // margin: code → [{dir, qty, cost, odate}], cash: code → {qty, cost(平均)}
  function takeMargin(book, code, dir, qty, oprice, odate) {
    const L = book.margin.get(code) || []; let left = qty; let costSum = 0, got = 0;
    const score = (lot) => (lot.dir !== dir ? 9 : (odate && lot.odate === odate ? 0 : 2) + (oprice && Math.abs(lot.cost - oprice) <= Math.max(0.011, oprice * 1e-4) ? 0 : 1));
    while (left > 1e-9) {
      let best = -1, bs = 9;
      L.forEach((lot, i) => { if (lot.qty > 1e-9) { const s = score(lot); if (s < bs) { bs = s; best = i; } } });
      if (best < 0) break;
      const lot = L[best]; const q = Math.min(lot.qty, left);
      costSum += q * lot.cost; got += q; lot.qty -= q; left -= q;
    }
    book.margin.set(code, L.filter((x) => x.qty > 1e-9));
    if (left > 1e-6) book.unmatched.push({ code, qty: left, what: dir > 0 ? "信用買の返済" : "信用売の返済" });
    return { got, avg: got ? costSum / got : null };
  }
  function addCash(book, code, qty, unitCost) {
    const c = book.cash.get(code) || { qty: 0, cost: 0 };
    const q = c.qty + qty; c.cost = q > 0 ? (c.qty * c.cost + qty * unitCost) / q : 0; c.qty = q; book.cash.set(code, c);
  }
  function takeCash(book, code, qty) {
    const c = book.cash.get(code); if (!c || c.qty <= 1e-9) { book.unmatched.push({ code, qty, what: "現物の売り" }); return { got: 0, avg: null }; }
    const got = Math.min(c.qty, qty); if (qty - got > 1e-6) book.unmatched.push({ code, qty: qty - got, what: "現物の売り" }); c.qty -= got; const avg = c.cost; if (c.qty <= 1e-9) book.cash.delete(code);
    return { got, avg };
  }
  function applySplit(book, code, r) {
    (book.margin.get(code) || []).forEach((lot) => { lot.qty *= r; lot.cost /= r; });
    const c = book.cash.get(code); if (c) { c.qty *= r; c.cost /= r; }
  }

  // 1件の約定を台帳に入れる。返り値は取引履歴から計算した実現損益(実現損益 CSV が無いときに使う)
  function apply(book, t) {
    const k = kindOf(t); const dir = dirOf(t);
    if (k === "open") { const L = book.margin.get(t.code) || []; L.push({ dir, qty: t.qty, cost: t.price, odate: t.d }); book.margin.set(t.code, L); return 0; }
    if (k === "close") {
      const r = takeMargin(book, t.code, dir, t.qty, t.oprice, t.odate); const base = t.oprice || r.avg;
      // 楽天の取引履歴では、信用返済の受渡金額 = 手数料・金利などを引いた後の損益(損のときはマイナス)
      if (t.amount && base && Math.abs(t.amount - ((t.price - base) * t.qty * dir - t.fees)) < Math.max(2, Math.abs(t.amount) * 0.01)) return t.amount;
      return base ? (t.price - base) * t.qty * dir - t.fees : 0;
    }
    if (k === "buy") { addCash(book, t.code, t.qty, t.price + t.fees / t.qty); return 0; }
    if (k === "sell") { const r = takeCash(book, t.code, t.qty); return r.avg === null ? 0 : (t.price - r.avg) * r.got - t.fees; }
    if (k === "genbiki") { takeMargin(book, t.code, 1, t.qty, t.oprice, t.odate); addCash(book, t.code, t.qty, t.price || t.oprice); return 0; }
    if (k === "genwatashi") { const s = takeMargin(book, t.code, -1, t.qty, t.oprice, t.odate); const c = takeCash(book, t.code, t.qty); return s.avg !== null && c.avg !== null ? (s.avg - c.avg) * Math.min(s.got, c.got) - t.fees : 0; }
    return 0;
  }

  // 引けで建玉を持ち越した銘柄(株価を読み込む必要がある銘柄)。株価なしで台帳だけ回して調べる
  function heldCodes(trades) {
    const book = newBook(); const out = new Set();
    const list = sortTrades(trades); let i = 0;
    while (i < list.length) {
      const d = list[i].d; while (i < list.length && list[i].d === d) apply(book, list[i++]);
      book.margin.forEach((L, c) => { if (L.length) out.add(c); }); book.cash.forEach((x, c) => { if (x.qty > 1e-9) out.add(c); });
    }
    return [...out].sort();
  }
  const sortTrades = (rows) => rows.map((t, i) => ({ t, i, o: ORDER[kindOf(t)] ?? 1 })).sort((a, b) => (a.t.d < b.t.d ? -1 : a.t.d > b.t.d ? 1 : a.o - b.o || a.i - b.i)).map((x) => x.t);

  // ---------- 日次の損益 ----------
  // data = {trades: {rows}, realized: {rows}}, prices = {code: priceSeries(...)}, opt = {exclude: Set(評価から外す銘柄), until: 最終日}
  // 返り値: { dates, total[], realized[], dU[], U[], long[], short[], byCode: Map(code → {realCum[], U[], ...}), names, missing, realizedFrom }
  function build(data, prices = {}, opt = {}) {
    const trades = data.trades?.rows || [], realizedRows = data.realized?.rows || [];
    const useCsvRealized = realizedRows.length > 0;
    const exclude = opt.exclude || new Set();
    const names = new Map(); [...trades, ...realizedRows].forEach((r) => { if (r.name && !names.has(r.code)) names.set(r.code, r.name); });
    const list = sortTrades(trades);
    // 日付: 約定日 ∪ 実現損益の日 ∪ 持っていた銘柄の株価の日(最初の約定日から最終日まで)
    const first = [list[0]?.d, realizedRows[0]?.d].filter(Boolean).sort()[0];
    if (!first) return null;
    const dateSet = new Set([...list.map((t) => t.d), ...realizedRows.map((r) => r.d)]);
    const lastTrade = [...dateSet].sort().at(-1);
    let until = opt.until || lastTrade;
    Object.values(prices).forEach((p) => { const last = p.rows.at(-1)?.d; if (!opt.until && last > until) until = last; });
    Object.values(prices).forEach((p) => p.rows.forEach((r) => { if (r.d >= first && r.d <= until) dateSet.add(r.d); }));
    const dates = [...dateSet].filter((d) => d >= first && d <= until).sort();

    const realizedByDay = new Map(); // d → Map(code → pl)
    const addReal = (d, code, v) => { if (!realizedByDay.has(d)) realizedByDay.set(d, new Map()); const m = realizedByDay.get(d); m.set(code, (m.get(code) || 0) + v); };
    if (useCsvRealized) realizedRows.forEach((r) => addReal(r.d, r.code, r.pl));

    const book = newBook(); const pIdx = {}; // 銘柄ごとの株価の読み位置
    const codeState = new Map(); // code → {realCum, U, days: [{i, real, U}] は重いので配列で}
    const cs = (code) => { if (!codeState.has(code)) codeState.set(code, { real: new Float64Array(dates.length), U: new Float64Array(dates.length), closes: 0, wins: 0, missingDays: 0 }); return codeState.get(code); };
    const splitsAt = new Map(); // d(処理する日)→ [[code, r]]
    Object.entries(prices).forEach(([code, p]) => (p.splits || []).forEach(([sd, r]) => {
      const i = dates.findIndex((d) => d >= sd); if (i < 0 || !(Number(r) > 0)) return;
      const key = dates[i]; if (!splitsAt.has(key)) splitsAt.set(key, []); splitsAt.get(key).push([code, Number(r)]);
    }));
    const out = { dates, total: [], realized: [], dU: [], U: [], long: [], short: [] };
    const missing = new Map(); let ti = 0; let prevU = 0;
    dates.forEach((d, di) => {
      (splitsAt.get(d) || []).forEach(([code, r]) => applySplit(book, code, r));
      while (ti < list.length && list[ti].d <= d) {
        const t = list[ti++]; const rz = apply(book, t);
        if (!useCsvRealized && rz) addReal(t.d, t.code, rz);
      }
      // 値洗い
      let U = 0, oL = 0, oS = 0; const uByCode = new Map();
      const priceOf = (code) => {
        const p = prices[code]; if (!p) return null;
        let i = pIdx[code] ?? -1; while (i + 1 < p.rows.length && p.rows[i + 1].d <= d) i++; pIdx[code] = i;
        return i < 0 ? null : p.rows[i].c * splitFactor(p.splits, d);
      };
      const val = (code, qty, cost, dir) => {
        if (exclude.has(code) || qty <= 1e-9) return;
        let px = priceOf(code);
        if (px === null) { px = cost; missing.set(code, (missing.get(code) || 0) + 1); cs(code).missingDays++; }
        const u = (px - cost) * qty * dir; U += u; uByCode.set(code, (uByCode.get(code) || 0) + u);
        if (dir > 0) oL += px * qty; else oS += px * qty;
      };
      book.margin.forEach((L, code) => L.forEach((lot) => val(code, lot.qty, lot.cost, lot.dir)));
      book.cash.forEach((c, code) => val(code, c.qty, c.cost, 1));
      const rmap = realizedByDay.get(d) || new Map();
      let rz = 0; rmap.forEach((v, code) => { rz += v; cs(code).real[di] = v; });
      uByCode.forEach((u, code) => { cs(code).U[di] = u; });
      out.realized.push(rz); out.U.push(U); out.dU.push(U - prevU); out.total.push(rz + U - prevU); out.long.push(oL); out.short.push(oS);
      prevU = U;
    });
    // 決済の回数と勝ち数(実現損益 CSV の行ごと。無ければ取引履歴の返済・売付ごと)
    const counted = useCsvRealized ? realizedRows.map((r) => ({ d: r.d, code: r.code, pl: r.pl })) : [];
    // 保有中の建玉(最後の日)
    const open = [];
    const lastD = dates.at(-1);
    const lastPx = (code) => { const p = prices[code]; if (!p || !p.rows.length) return null; const r = p.rows.filter((x) => x.d <= lastD).at(-1); return r ? r.c * splitFactor(p.splits, lastD) : null; };
    book.margin.forEach((L, code) => { [1, -1].forEach((dir) => { const ls = L.filter((x) => x.dir === dir); const q = ls.reduce((s, x) => s + x.qty, 0); if (q > 1e-9) open.push({ code, kind: dir > 0 ? "信用買" : "信用売", qty: q, cost: ls.reduce((s, x) => s + x.qty * x.cost, 0) / q, price: lastPx(code), dir }); }); });
    book.cash.forEach((c, code) => { if (c.qty > 1e-9) open.push({ code, kind: "現物", qty: c.qty, cost: c.cost, price: lastPx(code), dir: 1 }); });
    open.forEach((o) => { o.pnl = o.price === null ? null : (o.price - o.cost) * o.qty * o.dir; o.excluded = exclude.has(o.code); });
    return { ...out, byCode: codeState, names, missing, open, counted, realizedFrom: useCsvRealized ? "csv" : "trades", tradeRows: list, unmatched: book.unmatched };
  }

  // 期間 [a, b](dates の添字)の集計。mode: "all"(評価込み)| "realized"(実現のみ)
  function summarize(res, a, b, mode = "all") {
    const sum = (arr) => { let s = 0; for (let i = a; i <= b; i++) s += arr[i]; return s; };
    const U0 = a > 0 ? res.U[a - 1] : 0;
    const realized = sum(res.realized), dU = res.U[b] - U0;
    const days = []; for (let i = a; i <= b; i++) days.push(mode === "realized" ? res.realized[i] : res.total[i]);
    const active = days.filter((v) => Math.abs(v) > 0.5);
    let peak = 0, cum = 0, mdd = 0; days.forEach((v) => { cum += v; peak = Math.max(peak, cum); mdd = Math.min(mdd, cum - peak); });
    return {
      pnl: mode === "realized" ? realized : realized + dU, realized, dU, U: res.U[b],
      winDays: active.filter((v) => v > 0).length, loseDays: active.filter((v) => v < 0).length,
      best: active.length ? Math.max(...active) : null, worst: active.length ? Math.min(...active) : null, maxDD: mdd,
    };
  }
  // 銘柄別のランキング(期間 [a, b])
  function ranking(res, a, b, mode = "all") {
    const from = res.dates[a], to = res.dates[b];
    const rows = [];
    res.byCode.forEach((st, code) => {
      let real = 0; for (let i = a; i <= b; i++) real += st.real[i];
      const U0 = a > 0 ? st.U[a - 1] : 0; const dU = mode === "realized" ? 0 : st.U[b] - U0;
      const closes = res.counted.filter((x) => x.code === code && x.d >= from && x.d <= to);
      const trades = res.tradeRows.filter((t) => t.code === code && t.d >= from && t.d <= to).length;
      if (!real && !dU && !trades && !closes.length) return;
      rows.push({ code, name: res.names.get(code) || "", pnl: real + dU, realized: real, dU, U: st.U[b], closes: closes.length, wins: closes.filter((x) => x.pl > 0).length, trades, missingDays: st.missingDays });
    });
    return rows;
  }
  // 月ごとの集計
  function monthly(res, a, b, mode = "all") {
    const m = new Map();
    for (let i = a; i <= b; i++) {
      const k = res.dates[i].slice(0, 7); if (!m.has(k)) m.set(k, { month: k, pnl: 0, realized: 0, dU: 0, win: 0, lose: 0 });
      const o = m.get(k); const v = mode === "realized" ? res.realized[i] : res.total[i];
      o.pnl += v; o.realized += res.realized[i]; o.dU += mode === "realized" ? 0 : res.dU[i];
      if (v > 0.5) o.win++; else if (v < -0.5) o.lose++;
    }
    return [...m.values()];
  }

  const api = { KEY, decode, parse, merge, load, save, priceSeries, splitFactor, heldCodes, build, summarize, ranking, monthly, kindOf, dirOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SRPnl = api;
})(typeof window !== "undefined" ? window : globalThis);
