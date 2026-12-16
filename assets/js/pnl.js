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
  function parse(text, fileName = "") {
    const src = String(text || "").replace(/^﻿/, "");
    if (/年間損益/.test(src) && /商品別明細/.test(src) && /先物/.test(src)) return parseFutures(src, fileName);
    const rows = src.split(/\r?\n/).filter((l) => l.trim()).map(splitLine);
    const hi = rows.findIndex((r) => r.includes("約定日") && r.some((c) => /銘柄コード|ティッカー|ファンド名/.test(c)));
    if (hi < 0) throw new Error("見出しの行(約定日・銘柄コード/ティッカー/ファンド名)が見つかりませんでした");
    const h = rows[hi];
    const col = (re) => h.findIndex((c) => re.test(c));
    const body = rows.slice(hi + 1).filter((r) => normDate(r[0]));
    // 米国株の実現損益: ティッカーコード・実現損益[円](楽天の計算。為替込みの円建て)
    if (col(/実現損益/) >= 0 && col(/ティッカー/) >= 0) {
      const c = { d: col(/^約定日/), code: col(/ティッカー/), name: col(/銘柄名/), acct: col(/^口座/), side: col(/^取引$/), qty: col(/数量/), price: col(/売却\/決済単価/), avg: col(/平均取得価額/), pl: col(/実現損益/) };
      const out = body.map((r) => ({ d: normDate(r[c.d]), code: (r[c.code] || "").trim(), name: r[c.name] || "", acct: r[c.acct] || "", credit: /埋/.test(r[c.side] || "") ? "信用" : "", side: r[c.side] || "", qty: n(r[c.qty]), price: n(r[c.price]), avg: n(r[c.avg]), pl: n(r[c.pl]), mkt: "US" })).filter((x) => x.code && x.d);
      return finish("realizedUS", out);
    }
    if (col(/実現損益/) >= 0) {
      const c = { d: col(/^約定日/), code: col(/銘柄コード/), name: col(/銘柄名/), acct: col(/^口座/), credit: col(/信用区分/), side: col(/^取引$/), qty: col(/数量/), price: col(/売却\/決済単価/), avg: col(/平均取得価額/), pl: col(/実現損益/) };
      if (c.side < 0) c.side = col(/取引/);
      const out = body.map((r) => ({ d: normDate(r[c.d]), code: r[c.code], name: r[c.name] || "", acct: r[c.acct] || "", credit: r[c.credit] || "", side: r[c.side] || "", qty: n(r[c.qty]), price: n(r[c.price]), avg: n(r[c.avg]), pl: n(r[c.pl]) })).filter((x) => x.code);
      return finish("realized", out);
    }
    if (col(/取引区分/) >= 0 && col(/売買区分/) >= 0 && col(/銘柄コード/) >= 0 && col(/ティッカー/) < 0) {
      const c = { d: col(/^約定日/), code: col(/銘柄コード/), name: col(/銘柄名/), acct: col(/口座区分/), kind: col(/取引区分/), side: col(/売買区分/), credit: col(/信用区分/), qty: col(/数量/), price: col(/^単価/), fee: col(/^手数料/), tax: col(/^税金等/), misc: col(/^諸費用/), amount: col(/^受渡金額/), odate: col(/^建約定日/), oprice: col(/^建単価/) };
      const out = body.map((r) => ({
        d: normDate(r[c.d]), code: r[c.code], name: r[c.name] || "", acct: r[c.acct] || "", kind: r[c.kind] || "", side: r[c.side] || "", credit: r[c.credit] || "",
        qty: n(r[c.qty]), price: n(r[c.price]), fees: n(r[c.fee]) + n(r[c.tax]) + n(r[c.misc]), amount: n(r[c.amount]),
        odate: normDate(r[c.odate]), oprice: n(r[c.oprice]),
      })).filter((x) => x.code && x.qty > 0);
      return finish("trades", out);
    }
    // 米国株の取引履歴: ティッカー・単価［USドル］・為替レート。円に直して国内株と同じ台帳に入れる(損益は円建て。為替の損益も含む)
    if (col(/ティッカー/) >= 0) {
      const c = { d: col(/^約定日/), code: col(/ティッカー/), name: col(/銘柄名/), acct: col(/^口座/), kind: col(/取引区分/), side: col(/売買区分/), credit: col(/信用区分/), qty: col(/数量/), price: col(/^単価/), gross: col(/^約定代金/), fx: col(/為替レート/), fee: col(/^手数料/), tax: col(/^税金/), usd: col(/受渡金額.USドル/), jpy: col(/受渡金額.円/) };
      const out = body.map((r) => {
        const qty = n(r[c.qty]), px = n(r[c.price]), fx = n(r[c.fx]) || 0, feeUsd = n(r[c.fee]) + n(r[c.tax]);
        const gross = n(r[c.gross]) || px * qty; const jpy = n(r[c.jpy]), usd = n(r[c.usd]);
        const kind = r[c.kind] || "", side = r[c.side] || "";
        const t = { d: normDate(r[c.d]), code: (r[c.code] || "").trim(), name: r[c.name] || "", acct: r[c.acct] || "", kind, side, credit: r[c.credit] || "", qty, mkt: "US", fx, usdPx: px, usdFee: feeUsd, price: px * fx, fees: 0, amount: 0, odate: null, oprice: 0 };
        if (kind === "現物") {
          // 1株あたりの円の金額(買いは手数料込みの取得額、売りは手数料を引いた受取額)
          const yenAmt = jpy || (usd ? usd * fx : (/買/.test(side) ? gross + feeUsd : gross - feeUsd) * fx);
          t.price = qty ? yenAmt / qty : 0;
        } else t.fees = feeUsd * fx;
        return t;
      }).filter((x) => x.code && x.qty > 0 && x.d);
      return finish("us", out);
    }
    // 投資信託の取引履歴: ファンド名・数量［口］・受渡金額[円]。買付・再投資・入庫 → 保有、解約・売却 → 実現損益(受渡金額 − 平均取得額)。
    // 分配金の再投資は、その日の受け取り(実現損益)としても数える
    if (col(/ファンド名/) >= 0) {
      const c = { d: col(/^約定日/), name: col(/ファンド名/), acct: col(/^口座/), kind: col(/^取引$/), qty: col(/数量/), nav: col(/^単価/), amount: col(/^受渡金額/), cur: col(/決済通貨/) };
      const out = body.map((r) => {
        const kind = r[c.kind] || ""; const qty = n(r[c.qty]); const amtText = String(r[c.amount] ?? "").trim(); const amount = n(amtText);
        const known = amtText !== "" && amtText !== "-";
        const cur = String(r[c.cur] ?? "").trim();
        return { d: normDate(r[c.d]), code: `投信:${(r[c.name] || "").trim()}`, name: (r[c.name] || "").trim(), acct: r[c.acct] || "", kind: `投信${kind}`, side: kind, credit: "", qty, mkt: "FUND", price: qty && known ? amount / qty : 0, fees: 0, amount: known ? amount : null, odate: null, oprice: 0, nav: n(r[c.nav]) || null, cur: cur && cur !== "円" ? cur : null };
      }).filter((x) => x.name && x.d && (x.qty > 0 || (x.amount || 0) > 0));
      return finish("funds", out);
    }
    throw new Error("楽天証券の取引履歴(国内株式・米国株式・投資信託)・実現損益(国内株式・米国株式)・先物の年間損益の CSV ではないようです");
  }
  // 先物・FX・CFD の「年間損益計算・確定申告サポート」CSV: 年の初めからの累計(商品ごと)だけで、日付ごとの内訳は無い。
  // 読み込んだ日(ファイル名の YYYYMMDD、無ければ今日)の「年初来の累計」として残し、次に読み込んだ分との差をその日の損益にする
  function parseFutures(src, fileName = "") {
    const lines = src.split(/\r?\n/).filter((l) => l.trim()).map(splitLine);
    const ym = src.match(/(\d{4})年[（(]/); const year = ym ? ym[1] : null;
    const fm = String(fileName || "").match(/(20\d{2})(\d{2})(\d{2})/);
    const today = new Date(); const pad = (x) => String(x).padStart(2, "0");
    let d = fm ? `${fm[1]}-${fm[2]}-${fm[3]}` : `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    if (year && d.slice(0, 4) > year) d = `${year}-12-31`; // 過去の年の分は年末の値
    const hi = lines.findIndex((r) => r.includes("商品区分") && r.some((c) => /所得金額/.test(c)));
    if (!year || hi < 0) throw new Error("先物の年間損益 CSV の形(表示中条件の年・商品別明細)が読めませんでした");
    const h = lines[hi]; const col = (re) => h.findIndex((c) => re.test(c));
    const c = { cat: col(/商品区分/), kind: col(/^種類/), qty: col(/決済数量/), gross: col(/差金決済/), fee: col(/経費合計/), pl: col(/所得金額/) };
    const items = lines.slice(hi + 1).filter((r) => r.length > Math.max(c.pl, c.kind) && r[c.kind]).map((r) => ({
      code: `先物:${r[c.kind]}`, name: r[c.kind], cat: r[c.cat], qty: n(r[c.qty]), gross: n(r[c.gross]), fees: n(r[c.fee]), pl: n(r[c.pl]),
    }));
    return { type: "futures", rows: [{ d, year, items }], from: d, to: d };
  }
  function finish(type, rows) {
    const ds = rows.map((r) => r.d).sort();
    return { type, rows, from: ds[0] || null, to: ds.at(-1) || null };
  }

  // ---------- 保存(項目を配列にして容量を抑える) ----------
  const T_KEYS = ["d", "code", "name", "acct", "kind", "side", "credit", "qty", "price", "fees", "amount", "odate", "oprice", "mkt", "fx", "usdPx", "usdFee", "nav", "cur"];
  const R_KEYS = ["d", "code", "name", "acct", "credit", "side", "qty", "price", "avg", "pl", "mkt"];
  const TYPES = ["trades", "realized", "us", "realizedUS", "funds", "futures"];
  const pack = (rows, keys) => rows.map((r) => keys.map((k) => r[k] ?? null));
  const OPTIONAL = new Set(["mkt", "fx", "usdPx", "usdFee", "nav", "cur"]); // 米国株・投資信託だけが持つ項目(国内株では付けない)
  const KEYS_OF = { trades: T_KEYS, realized: R_KEYS, us: T_KEYS, realizedUS: R_KEYS, funds: T_KEYS, futures: null }; // futures は行が少ないのでそのまま
  const unpack = (rows, keys) => (rows || []).map((a) => Object.fromEntries(keys.map((k, i) => [k, a[i] ?? null]).filter(([k, v]) => !(OPTIONAL.has(k) && v === null))));
  function load(store = root.localStorage) {
    try {
      const blank = Object.fromEntries(TYPES.map((t) => [t, null]));
      const v = JSON.parse(store.getItem(KEY) || "null"); if (!v) return blank;
      const f = (x, keys) => (x ? { ...x, rows: keys ? unpack(x.rows, keys) : x.rows } : null);
      return Object.fromEntries(TYPES.map((t) => [t, f(v[t], KEYS_OF[t])]));
    } catch { return Object.fromEntries(TYPES.map((t) => [t, null])); }
  }
  function save(data, store = root.localStorage) {
    const f = (x, keys) => (x ? { ...x, rows: keys ? pack(x.rows, keys) : x.rows } : null);
    try { store.setItem(KEY, JSON.stringify(Object.fromEntries(TYPES.map((t) => [t, f(data[t], KEYS_OF[t])])))); return true; } catch { return false; }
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
    if (t.mkt === "FUND") return /買付/.test(t.side) ? "buy" : /再投資/.test(t.side) ? "reinvest" : /入庫|移管/.test(t.side) ? "transferIn" : /解約|売却|償還|出庫/.test(t.side) ? "sell" : null;
    return null;
  }
  // 同じ日の中は「建て・買付」→「返済・売付・現引・現渡」の順(CSV の並び順に依存しない)
  const ORDER = { open: 0, buy: 0, reinvest: 0, transferIn: 0, close: 1, sell: 1, genbiki: 1, genwatashi: 1 };

  function newBook() { return { margin: new Map(), cash: new Map(), unmatched: [], unknownCost: [], covered: [] }; } // margin: code → [{dir, qty, cost, odate}], cash: code → {qty, cost(平均)}
  function takeMargin(book, code, dir, qty, oprice, odate) {
    const L = book.margin.get(code) || []; let left = qty; let costSum = 0, got = 0;
    const score = (lot) => (lot.dir !== dir ? 9 : (odate && lot.odate === odate ? 0 : 2) + (oprice && Math.abs(lot.cost - oprice) <= Math.max(0.011, oprice * 1e-4) ? 0 : 1));
    let usdCost = 0, usdFee = 0;
    while (left > 1e-9) {
      let best = -1, bs = 9;
      L.forEach((lot, i) => { if (lot.qty > 1e-9) { const s = score(lot); if (s < bs) { bs = s; best = i; } } });
      if (best < 0) break;
      const lot = L[best]; const q = Math.min(lot.qty, left);
      costSum += q * lot.cost; got += q; if (lot.usdPx) { usdCost += q * lot.usdPx; usdFee += (lot.usdFee || 0) * q / (lot.qty0 || lot.qty); }
      lot.qty -= q; left -= q;
    }
    book.margin.set(code, L.filter((x) => x.qty > 1e-9));
    if (left > 1e-6) book.unmatched.push({ code, qty: left, what: dir > 0 ? "信用買の返済" : "信用売の返済" });
    return { got, avg: got ? costSum / got : null, usdAvg: got && usdCost ? usdCost / got : null, usdFee };
  }
  function addCash(book, code, qty, unitCost) {
    const c = book.cash.get(code) || { qty: 0, cost: 0, unknown: 0 };
    if (unitCost === null) { c.unknown = (c.unknown || 0) + qty; book.cash.set(code, c); return; } // 取得額が分からない(入庫など)
    const q = c.qty + qty; c.cost = q > 0 ? (c.qty * c.cost + qty * unitCost) / q : 0; c.qty = q; book.cash.set(code, c);
  }
  function takeCash(book, code, qty) {
    const c = book.cash.get(code);
    // 取得額が分からない分(入庫)から先に払い出す
    if (c && c.unknown > 1e-9) { const u = Math.min(c.unknown, qty); c.unknown -= u; qty -= u; if (qty <= 1e-9) { if (c.qty <= 1e-9 && c.unknown <= 1e-9) book.cash.delete(code); return { got: 0, avg: null, unknown: u }; } }
    if (!c || c.qty <= 1e-9) { book.unmatched.push({ code, qty, what: "現物の売り" }); return { got: 0, avg: null }; }
    const got = Math.min(c.qty, qty); if (qty - got > 1e-6) book.unmatched.push({ code, qty: qty - got, what: "現物の売り" }); c.qty -= got; const avg = c.cost; if (c.qty <= 1e-9 && !(c.unknown > 1e-9)) book.cash.delete(code);
    return { got, avg };
  }
  function applySplit(book, code, r) {
    (book.margin.get(code) || []).forEach((lot) => { lot.qty *= r; if (lot.qty0) lot.qty0 *= r; lot.cost /= r; if (lot.usdPx) lot.usdPx /= r; });
    const c = book.cash.get(code); if (c) { c.qty *= r; c.cost /= r; }
  }

  // 1件の約定を台帳に入れる。返り値: { rz: 取引履歴から計算した実現損益, closed: 決済(返済・売却)だったか }
  function apply(book, t) {
    const k = kindOf(t); const dir = dirOf(t); const R = (rz, closed = true) => ({ rz, closed });
    if (k === "open") { const L = book.margin.get(t.code) || []; L.push({ dir, qty: t.qty, qty0: t.qty, cost: t.price, odate: t.d, usdPx: t.mkt === "US" ? t.usdPx : 0, usdFee: t.mkt === "US" ? t.usdFee : 0 }); book.margin.set(t.code, L); return R(0, false); }
    if (k === "close") {
      const r = takeMargin(book, t.code, dir, t.qty, t.mkt === "US" ? 0 : t.oprice, t.mkt === "US" ? null : t.odate);
      // 米国株の信用: 損益はドルで決まり、決済日の為替で円にする(建てたときの為替は関係しない)
      if (t.mkt === "US") return R(r.usdAvg === null ? 0 : ((t.usdPx - r.usdAvg) * r.got * dir - t.usdFee - r.usdFee) * t.fx);
      const base = t.oprice || r.avg;
      // 楽天の取引履歴では、信用返済の受渡金額 = 手数料・金利などを引いた後の損益(損のときはマイナス)
      if (t.amount && base && Math.abs(t.amount - ((t.price - base) * t.qty * dir - t.fees)) < Math.max(2, Math.abs(t.amount) * 0.01)) return R(t.amount);
      return R(base ? (t.price - base) * t.qty * dir - t.fees : 0);
    }
    if (k === "buy") { addCash(book, t.code, t.qty, t.price + t.fees / t.qty); return R(0, false); }
    if (k === "reinvest") { if (t.qty > 0) addCash(book, t.code, t.qty, t.price); return R(t.amount || 0, false); } // 分配金の再投資 = 受け取った分配金
    if (k === "transferIn") { addCash(book, t.code, t.qty, t.amount === null ? null : t.price); return R(0, false); }
    if (k === "sell") {
      const r = takeCash(book, t.code, t.qty);
      if (r.unknown) book.unknownCost.push({ code: t.code, d: t.d, qty: r.unknown, amount: t.price * r.unknown });
      return R(r.avg === null ? 0 : (t.price - r.avg) * r.got - t.fees, r.got > 0);
    }
    if (k === "genbiki") { takeMargin(book, t.code, 1, t.qty, t.oprice, t.odate); addCash(book, t.code, t.qty, t.price || t.oprice); return R(0, false); }
    if (k === "genwatashi") { const sh = takeMargin(book, t.code, -1, t.qty, t.oprice, t.odate); const c = takeCash(book, t.code, t.qty); return R(sh.avg !== null && c.avg !== null ? (sh.avg - c.avg) * Math.min(sh.got, c.got) - t.fees : 0); }
    return R(0, false);
  }

  // 引けで建玉を持ち越した銘柄(株価を読み込む必要がある銘柄)。株価なしで台帳だけ回して調べる
  function heldCodes(trades) {
    const book = newBook(); const out = new Set();
    const list = sortTrades(trades); let i = 0;
    while (i < list.length) {
      const d = list[i].d; while (i < list.length && list[i].d === d) apply(book, list[i++]);
      book.margin.forEach((L, c) => { if (L.length) out.add(c); }); book.cash.forEach((x, c) => { if (x.qty > 1e-9) out.add(c); });
    }
    return [...out].filter((c) => /^[0-9][0-9A-Z]{3}$/.test(c)).sort(); // 株価を読めるのは国内株(4桁のコード)だけ
  }
  const sortTrades = (rows) => rows.map((t, i) => ({ t, i, o: ORDER[kindOf(t)] ?? 1 })).sort((a, b) => (a.t.d < b.t.d ? -1 : a.t.d > b.t.d ? 1 : a.o - b.o || a.i - b.i)).map((x) => x.t);

  // ---------- 投資信託の基準価額 ----------
  // 取引履歴の「単価」は約定日の基準価額(ふつうは1万口あたり)。1口あたりの円 = 単価 × 係数。
  // 係数は 受渡金額 ÷ (口数 × 単価) の中央値で、10 の累乗(1万口あたりなら 1/10000)に近ければそれに丸める。
  // 外貨建て(米ドル MMF など)は 受渡金額 ÷ 口数(為替込みの円)。手入力の基準価額 navs[code] = {d, nav} があれば足す。
  // 積立の日は毎営業日の値が分かるが、売買の無い期間は直前の値のまま(評価損益が動かない)
  function fundPrices(rows, navs = {}) {
    const by = new Map();
    (rows || []).forEach((t) => { if (t.mkt !== "FUND") return; if (!by.has(t.code)) by.set(t.code, []); by.get(t.code).push(t); });
    const out = {};
    by.forEach((L, code) => {
      const ratios = L.filter((t) => !t.cur && t.nav > 0 && t.qty > 0 && t.amount > 0 && /買付|再投資|解約/.test(t.side)).map((t) => t.amount / (t.qty * t.nav)).sort((a, b) => a - b);
      let k = ratios.length ? ratios[Math.floor(ratios.length / 2)] : null;
      if (k) { const e = Math.round(Math.log10(k)); const p10 = e < 0 ? 1 / 10 ** -e : 10 ** e; if (Math.abs(k / p10 - 1) < 0.03) k = p10; }
      const pts = new Map();
      L.forEach((t) => {
        const c = t.cur ? (t.qty > 0 && t.amount > 0 ? t.amount / t.qty : null) : (t.nav > 0 && k ? t.nav * k : null);
        if (c > 0) pts.set(t.d, c);
      });
      const nv = navs[code]; let manual = null;
      if (nv && Number(nv.nav) > 0 && nv.d && k && !L[0].cur) { pts.set(nv.d, Number(nv.nav) * k); manual = nv; }
      const pr = [...pts.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, c]) => ({ d, c }));
      if (pr.length) out[code] = { rows: pr, splits: [], unit: k, foreign: !!L[0].cur, manual };
    });
    return out;
  }

  // ---------- 先物(年間損益 CSV の読み込みごとの差) ----------
  // 年ごとに、最初に読み込んだ日の年初来の累計は「日付の分からない分」(base)。2回目からは前回との差をその日の実現損益にする
  function futuresSteps(fut) {
    const byYear = new Map();
    (fut?.rows || []).forEach((s) => { if (!byYear.has(s.year)) byYear.set(s.year, []); byYear.get(s.year).push(s); });
    const steps = [], years = [];
    const tot = (s) => s.items.reduce((a, x) => a + x.pl, 0);
    [...byYear.entries()].sort().forEach(([year, snaps]) => {
      snaps.sort((a, b) => (a.d < b.d ? -1 : 1));
      let prev = new Map(snaps[0].items.map((x) => [x.code, x]));
      snaps.slice(1).forEach((sn) => {
        sn.items.forEach((it) => { const diff = it.pl - (prev.get(it.code)?.pl || 0); if (Math.abs(diff) > 0.5) steps.push({ d: sn.d, code: it.code, name: it.name, pl: diff, qty: it.qty - (prev.get(it.code)?.qty || 0) }); });
        prev = new Map(sn.items.map((x) => [x.code, x]));
      });
      const base = snaps[0], last = snaps.at(-1);
      years.push({ year, base: { d: base.d, total: tot(base), items: base.items }, last: { d: last.d, total: tot(last), items: last.items }, dated: tot(last) - tot(base), snaps: snaps.length });
    });
    return { steps, years };
  }

  // ---------- 日次の損益 ----------
  // data = {trades: {rows}, realized: {rows}}, prices = {code: priceSeries(...)}, opt = {exclude: Set(評価から外す銘柄), until: 最終日}
  // 返り値: { dates, total[], realized[], dU[], U[], long[], short[], byCode: Map(code → {realCum[], U[], ...}), names, missing, realizedFrom }
  function build(data, prices = {}, opt = {}) {
    const trades = [...(data.trades?.rows || []), ...(data.us?.rows || []), ...(data.funds?.rows || [])];
    const rJP = data.realized?.rows || [], rUS = (data.realizedUS?.rows || []).map((r) => ({ ...r, mkt: "US" }));
    const realizedRows = [...rJP, ...rUS];
    const useCsvRealized = rJP.length > 0;
    // 実現損益 CSV の期間(国内株・米国株それぞれ)。この期間はその CSV の値、期間の外と投資信託は取引履歴から計算
    const span = (x, rows) => { if (!rows.length) return null; const ds = rows.map((r) => r.d).sort(); return [x?.from || ds[0], x?.to || ds.at(-1)]; };
    const jpR = span(data.realized, rJP), usR = span(data.realizedUS, rUS);
    const csvCovers = (t) => (!t.mkt && !!jpR && t.d >= jpR[0] && t.d <= jpR[1]) || (t.mkt === "US" && !!usR && t.d >= usR[0] && t.d <= usR[1]);
    const counted = realizedRows.map((r) => ({ d: r.d, code: r.code, pl: r.pl }));
    const exclude = opt.exclude || new Set();
    const names = new Map(); [...trades, ...realizedRows].forEach((r) => { if (r.name && !names.has(r.code)) names.set(r.code, r.name); });
    // 投資信託は取引履歴の単価から基準価額の系列を作って値洗いする(渡された prices が優先)
    const fundPx = fundPrices(data.funds?.rows || [], opt.navs || {});
    prices = { ...fundPx, ...prices };
    const fut = futuresSteps(data.futures);
    fut.steps.forEach((x) => { if (!names.has(x.code)) names.set(x.code, x.name); });
    const list = sortTrades(trades);
    // 日付: 約定日 ∪ 実現損益の日 ∪ 先物の読み込み日 ∪ 持っていた銘柄の株価の日(最初の約定日から最終日まで)
    const first = [list[0]?.d, realizedRows.map((r) => r.d).sort()[0], fut.steps[0]?.d].filter(Boolean).sort()[0];
    if (!first) return fut.years.length ? { dates: [], futures: fut.years } : null;
    const dateSet = new Set([...list.map((t) => t.d), ...realizedRows.map((r) => r.d), ...fut.steps.map((x) => x.d)]);
    const lastTrade = [...dateSet].sort().at(-1);
    let until = opt.until || lastTrade;
    Object.values(prices).forEach((p) => { const last = p.rows.at(-1)?.d; if (!opt.until && last > until) until = last; });
    Object.values(prices).forEach((p) => p.rows.forEach((r) => { if (r.d >= first && r.d <= until) dateSet.add(r.d); }));
    const dates = [...dateSet].filter((d) => d >= first && d <= until).sort();

    const realizedByDay = new Map(); // d → Map(code → pl)
    const addReal = (d, code, v) => { if (!realizedByDay.has(d)) realizedByDay.set(d, new Map()); const m = realizedByDay.get(d); m.set(code, (m.get(code) || 0) + v); };
    realizedRows.forEach((r) => addReal(r.d, r.code, r.pl));
    fut.steps.forEach((x) => { addReal(x.d, x.code, x.pl); counted.push({ d: x.d, code: x.code, pl: x.pl }); });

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
        const t = list[ti++]; const nU = book.unmatched.length; const { rz, closed } = apply(book, t); cs(t.code); // 損益 0 の銘柄もランキングに出す
        if (!csvCovers(t)) { if (rz) addReal(t.d, t.code, rz); if (closed) counted.push({ d: t.d, code: t.code, pl: rz }); }
        else if (book.unmatched.length > nU) { book.covered.push(...book.unmatched.splice(nU).map((u) => ({ ...u, d: t.d }))); } // 取得が履歴より前でも損益は実現損益 CSV の値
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
    // 保有中の建玉(最後の日)
    const open = [];
    const lastD = dates.at(-1);
    const lastPx = (code) => { const p = prices[code]; if (!p || !p.rows.length) return null; const r = p.rows.filter((x) => x.d <= lastD).at(-1); return r ? r.c * splitFactor(p.splits, lastD) : null; };
    const mktOf = new Map(); trades.forEach((t) => { if (t.mkt) mktOf.set(t.code, t.mkt); }); rUS.forEach((r) => mktOf.set(r.code, "US")); fut.steps.forEach((x) => mktOf.set(x.code, "FUT"));
    book.margin.forEach((L, code) => { [1, -1].forEach((dir) => { const ls = L.filter((x) => x.dir === dir); const q = ls.reduce((s, x) => s + x.qty, 0); if (q > 1e-9) open.push({ code, kind: `${mktOf.get(code) === "US" ? "米国株 " : ""}${dir > 0 ? "信用買" : "信用売"}`, qty: q, cost: ls.reduce((s, x) => s + x.qty * x.cost, 0) / q, price: lastPx(code), dir, mkt: mktOf.get(code) }); }); });
    book.cash.forEach((c, code) => { const mk = mktOf.get(code); if (c.qty > 1e-9) open.push({ code, kind: mk === "FUND" ? "投資信託" : mk === "US" ? "米国株(現物)" : "現物", qty: c.qty, cost: c.cost, price: lastPx(code), dir: 1, mkt: mk }); if (c.unknown > 1e-9) open.push({ code, kind: "取得額不明(入庫)", qty: c.unknown, cost: null, price: null, dir: 1, mkt: mk }); });
    open.forEach((o) => { o.pnl = o.price === null || o.cost === null ? null : (o.price - o.cost) * o.qty * o.dir; o.excluded = exclude.has(o.code); });
    const funds = new Map(Object.entries(fundPx).map(([c, p]) => [c, { unit: p.unit, foreign: p.foreign, last: p.rows.at(-1)?.d, lastNav: p.unit && !p.foreign ? p.rows.at(-1).c / p.unit : null, manual: p.manual }]));
    return { ...out, byCode: codeState, names, missing, open, counted, realizedFrom: useCsvRealized ? "csv" : "trades", realizedRange: jpR, realizedRangeUS: usR, tradeRows: list, unmatched: book.unmatched, coveredUnmatched: book.covered, unknownCost: book.unknownCost, mktOf, funds, futures: fut.years };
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
      rows.push({ code, mkt: res.mktOf?.get(code) || "JP", name: res.names.get(code) || "", pnl: real + dU, realized: real, dU, U: st.U[b], closes: closes.length, wins: closes.filter((x) => x.pl > 0).length, trades, missingDays: st.missingDays });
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

  const api = { KEY, TYPES, decode, parse, merge, load, save, priceSeries, splitFactor, heldCodes, fundPrices, futuresSteps, build, summarize, ranking, monthly, kindOf, dirOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SRPnl = api;
})(typeof window !== "undefined" ? window : globalThis);
