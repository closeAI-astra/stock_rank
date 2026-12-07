// node tests/pnl.test.js — 損益(楽天証券の取引履歴・実現損益 CSV → 日々の損益・銘柄別ランキング)
const assert = require("assert");
const P = require("../assets/js/pnl.js");
const T = require("../assets/js/trades.js");
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

const TH_HEAD = "約定日,受渡日,銘柄コード,銘柄名,市場名称,口座区分,取引区分,売買区分,信用区分,弁済期限,数量［株］,単価［円］,手数料［円］,税金等［円］,諸費用［円］,税区分,受渡金額［円］,建約定日,建単価［円］,建手数料［円］,建手数料消費税［円］,金利（支払）〔円〕";
const th = (d, code, kind, side, credit, qty, price, misc, amount, od, op) => `"${d}","x","${code}","銘柄${code}","東証","特定","${kind}","${side}","${credit}","6ヶ月","${qty}","${price}","0","0","${misc}","-","${amount}","${od}","${op}","0","0","0"`;
const TH = [TH_HEAD,
  th("2026/1/5", "1111", "信用新規", "買建", "制度", 100, "1,000.0", 0, "-", "-", "0.0"),
  th("2026/1/5", "2222", "現物", "買付", "-", 200, "500.0", 0, "100,000", "-", "0.0"),
  th("2026/1/7", "1111", "信用返済", "売埋", "制度", 100, "1,100.0", 50, "9,950", "2026/1/5", "1,000.0"),
  th("2026/1/8", "3333", "信用新規", "売建", "制度", 100, "2,000.0", 0, "-", "-", "0.0"),
  th("2026/1/9", "3333", "信用返済", "買埋", "制度", 100, "2,100.0", 0, "-10,000", "2026/1/8", "2,000.0"),
].join("\n");
const t = P.parse(TH);
assert.strictEqual(t.type, "trades"); assert.strictEqual(t.rows.length, 5); assert.strictEqual(t.from, "2026-01-05"); assert.strictEqual(t.to, "2026-01-09");
assert.strictEqual(t.rows[0].price, 1000); assert.strictEqual(t.rows[2].oprice, 1000); assert.strictEqual(t.rows[2].odate, "2026-01-05"); assert.strictEqual(t.rows[2].fees, 50); assert.strictEqual(t.rows[4].amount, -10000);

const RL = ["約定日,受渡日,銘柄コード,銘柄名,口座,信用区分,取引,数量[株],売却/決済単価[円],売却/決済額[円],平均取得価額[円],実現損益[円]",
  `"2026/01/07","2026/01/09","1111","銘柄1111","特定","制度","売埋","100","1,100.0","110,000","1,000.00","9,950"`,
  `"2026/01/09","2026/01/13","3333","銘柄3333","特定","制度","買埋","100","2,100.0","210,000","2,000.00","-10,000"`].join("\n");
const r = P.parse(RL);
assert.strictEqual(r.type, "realized"); assert.strictEqual(r.rows.length, 2); assert.strictEqual(r.rows[1].pl, -10000); assert.strictEqual(r.rows[0].side, "売埋");
assert.throws(() => P.parse("a,b,c\n1,2,3"));

// 株価(分割調整済み)。2222 は 1/8 に 1:2 の分割(権利落ち)
const px = (rows, splits = []) => ({ rows: rows.map(([d, c]) => ({ d, c })), splits });
const prices = {
  1111: px([["2026-01-05", 1010], ["2026-01-06", 1050], ["2026-01-07", 1090], ["2026-01-08", 1090], ["2026-01-09", 1090]]),
  2222: px([["2026-01-05", 255], ["2026-01-06", 260], ["2026-01-07", 250], ["2026-01-08", 252], ["2026-01-09", 255]], [["2026-01-08", 2]]),
};
const res = P.build({ trades: t, realized: r }, prices, { until: "2026-01-09" });
assert.deepStrictEqual(res.dates, ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"]);
// 1/5: 1111 は (1010−1000)×100 = 1000、2222 は分割前の実値 255×2=510 → (510−500)×200 = 2000
close(res.total[0], 3000);
// 1/6: 1111 +4000、2222 (520−510)×200 = +2000
close(res.total[1], 6000);
// 1/7: 1111 返済(実現 9950、含み 5000 → 0)、2222 (500−520)×200 = −4000
close(res.realized[2], 9950); close(res.total[2], 9950 - 5000 - 4000);
// 1/8: 2222 は権利落ちで 400株・単価250。終値 252 → 含み (252−250)×400 = 800(前日 0)→ +800。3333 は売建 2000(株価なし → 0)
close(res.total[3], 800);
// 1/9: 3333 返済 −10000、2222 (255−252)×400 = +1200
close(res.total[4], -10000 + 1200);
// 合計 = 実現 + 最後の含み損益
close(res.total.reduce((s, x) => s + x, 0), 9950 - 10000 + (255 - 250) * 400);
assert.strictEqual(res.unmatched.length, 0);
assert.strictEqual(res.open.length, 1); assert.strictEqual(res.open[0].code, "2222"); assert.strictEqual(res.open[0].qty, 400); close(res.open[0].cost, 250);
assert.ok(res.missing.get("3333") >= 1);

// 実現損益 CSV が無いとき: 返済の受渡金額を実現損益に使う
const res2 = P.build({ trades: t, realized: null }, prices, { until: "2026-01-09" });
close(res2.realized[2], 9950); close(res2.realized[4], -10000); assert.strictEqual(res2.realizedFrom, "trades");

// 期間の集計・ランキング・月別
const sm = P.summarize(res, 0, 4); close(sm.realized, -50); close(sm.U, 2000); close(sm.pnl, 1950); assert.strictEqual(sm.winDays, 4); assert.strictEqual(sm.loseDays, 1); close(sm.maxDD, -8800);
const smR = P.summarize(res, 0, 4, "realized"); close(smR.pnl, -50);
const sm2 = P.summarize(res, 3, 4); close(sm2.pnl, 800 - 8800);
const rk = P.ranking(res, 0, 4).sort((x, y) => y.pnl - x.pnl);
assert.deepStrictEqual(rk.map((x) => x.code), ["1111", "2222", "3333"]);
close(rk[0].pnl, 9950); close(rk[1].pnl, 2000); close(rk[2].pnl, -10000); assert.strictEqual(rk[2].closes, 1); assert.strictEqual(rk[2].wins, 0); assert.strictEqual(rk[0].trades, 2);
const mo = P.monthly(res, 0, 4); assert.strictEqual(mo.length, 1); close(mo[0].pnl, 1950);

// 現引: 信用買を現物に移す(実現損益は出ない)。現渡: 信用売を現物で返す
const T2 = P.parse([TH_HEAD,
  th("2026/2/2", "4444", "信用新規", "買建", "制度", 100, "300.0", 0, "-", "-", "0.0"),
  `"2026/2/3","x","4444","銘柄4444","東証","特定","現引","","制度","6ヶ月","100","300.07","0","0","7","-","30,007","2026/2/2","300.0","0","0","7"`,
  th("2026/2/4", "4444", "現物", "売付", "-", 100, "310.0", 0, "31,000", "-", "0.0"),
].join("\n"));
assert.strictEqual(P.kindOf(T2.rows[1]), "genbiki");
const res3 = P.build({ trades: T2 }, {}, {});
assert.strictEqual(res3.unmatched.length, 0); close(res3.realized.reduce((s, x) => s + x, 0), (310 - 300.07) * 100); assert.strictEqual(res3.open.length, 0);
assert.deepStrictEqual(P.heldCodes(T2.rows), ["4444"]);

// 新しい CSV を足す: その期間だけ置き換える
const old = P.merge(null, t, "a.csv");
const add = P.parse([TH_HEAD, th("2026/1/9", "3333", "信用返済", "買埋", "制度", 100, "2,100.0", 0, "-10,000", "2026/1/8", "2,000.0"), th("2026/1/10", "5555", "現物", "買付", "-", 100, "100.0", 0, "10,000", "-", "0.0")].join("\n"));
const mg = P.merge(old, add, "b.csv");
assert.strictEqual(mg.rows.length, 6); assert.strictEqual(mg.replaced, 1); assert.strictEqual(mg.to, "2026-01-10"); assert.deepStrictEqual(mg.files, ["a.csv", "b.csv"]);

// 保存と読み込み(配列にして保存 → 元の形に戻る)
const mem = { v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; } };
assert.ok(P.save({ trades: mg, realized: P.merge(null, r, "r.csv") }, mem));
const back = P.load(mem); assert.strictEqual(back.trades.rows.length, 6); assert.deepStrictEqual(back.trades.rows[0], mg.rows[0]); assert.strictEqual(back.realized.rows[1].pl, -10000);

// 週足の日付は金曜にずらす(週の初めに週末の終値を使わない)
const ps = P.priceSeries({ daily: [{ d: "2026-01-13", c: 10 }], weekly: [{ d: "2026-01-05", c: 9 }], splits: [] });
assert.strictEqual(ps.rows[0].d, "2026-01-09");

// 売買記録の CSV 読み込み(trades.js)も楽天の取引履歴を読める(口座区分ではなく売買区分で売り買いを決める・現引は飛ばす)
const tl = T.parseCsv([TH_HEAD, th("2026/1/5", "1111", "信用新規", "買建", "制度", 100, "1,000.0", 0, "-", "-", "0.0"), th("2026/1/7", "1111", "信用返済", "売埋", "制度", 100, "1,100.0", 50, "9,950", "2026/1/5", "1,000.0"), `"2026/2/3","x","4444","銘柄4444","東証","特定","現引","","制度","6ヶ月","100","300.07","0","0","7","-","30,007","2026/2/2","300.0","0","0","7"`].join("\n"));
assert.deepStrictEqual(tl.map((x) => [x.code, x.side, x.price, x.qty]), [["1111", "buy", 1000, 100], ["1111", "sell", 1100, 100]]);

// 米国株: 円建ての現物(買いは手数料込み、売りは受渡金額)と、ドルで決まる信用(決済日の為替で円に)
const US = P.parse(["約定日,受渡日,ティッカー,銘柄名,口座,取引区分,売買区分,信用区分,弁済期限,決済通貨,数量［株］,単価［USドル］,約定代金［USドル］,為替レート,手数料［USドル］,税金［USドル］,受渡金額［USドル］,受渡金額［円］",
  `"2026/1/5","x","NVDA","NVIDIA CORP","特定","現物","買付","-","-","円","2","100.0000","200.00","150.000","1.00","0.10","-","30,165.00"`,
  `"2026/1/9","x","NVDA","NVIDIA CORP","特定","現物","売付","-","-","ＵＳドル","2","110.0000","220.00","140.000","1.00","0.10","218.90","-"`,
  `"2026/1/5","x","TSLA","TESLA INC","特定","信用新規","買建","一般","無期限","ＵＳドル","10","200.0000","2,000.00","150.000","2.00","0.20","-","-"`,
  `"2026/1/9","x","TSLA","TESLA INC","特定","信用返済","売埋","一般","無期限","ＵＳドル","10","210.0000","2,100.00","140.000","2.00","0.20","-","-"`].join("\n"));
assert.strictEqual(US.type, "us"); assert.strictEqual(US.rows.length, 4); assert.strictEqual(US.rows[0].mkt, "US");
const resUS = P.build({ us: US }, {}, {});
const nv = [...resUS.byCode.get("NVDA").real].reduce((s2, x) => s2 + x, 0), ts = [...resUS.byCode.get("TSLA").real].reduce((s2, x) => s2 + x, 0);
close(nv, 218.9 * 140 - 30165); close(ts, ((210 - 200) * 10 - 2.2 - 2.2) * 140); assert.strictEqual(resUS.unmatched.length, 0); assert.strictEqual(resUS.counted.length, 2);
assert.deepStrictEqual(P.heldCodes(US.rows), []); // 米国株は株価を読まない

// 投資信託: 買付 → 再投資(分配金の受け取り)→ 一部解約。取得額が分からない入庫を売った分は損益に入れない
const FU = P.parse(["約定日,受渡日,ファンド名,分配金,口座,取引,買付方法,数量［口］,単価,経費,為替レート,受付金額[現地通貨],受渡金額/(ポイント利用)[円],決済通貨",
  `"2026/1/5","x","テスト投信","再投資型","特定","買付","通常","10,000","10,000","0","-","-","10,000","円"`,
  `"2026/1/6","x","テスト投信","再投資型","特定","再投資","","100","10,000","0","-","-","100","円"`,
  `"2026/1/9","x","テスト投信","再投資型","特定","解約","","5,050","12,000","0","-","-","6,060","円"`,
  `"2022/3/2","x","移管投信","再投資型","旧NISA","入庫","","1,000","-","0","-","-","-","円"`,
  `"2026/1/9","x","移管投信","再投資型","旧NISA","売却","","1,000","15,000","0","-","-","1,500","円"`].join("\n"));
assert.strictEqual(FU.type, "funds"); assert.strictEqual(FU.rows[0].code, "投信:テスト投信");
const resF = P.build({ funds: FU }, {}, {});
const tf = [...resF.byCode.get("投信:テスト投信").real].reduce((s2, x) => s2 + x, 0);
close(tf, 100 + (6060 - 5050)); // 分配金 100 + 解約益(平均取得 1円/口)
assert.strictEqual(resF.unknownCost.length, 1); close([...resF.byCode.get("投信:移管投信").real].reduce((s2, x) => s2 + x, 0), 0);
// 保存と読み込み(米国株の項目も戻る)
const mem2 = { v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; } };
P.save({ us: P.merge(null, US, "us.csv"), funds: P.merge(null, FU, "f.csv") }, mem2);
const back2 = P.load(mem2); assert.strictEqual(back2.us.rows[2].usdPx, 200); assert.strictEqual(back2.funds.rows[3].amount, null); assert.strictEqual(back2.trades, null);

// 実現損益 CSV の期間の外の国内株は取引履歴から計算する(CSV が古くても新しい返済が抜けない)
const resMix = P.build({ trades: t, realized: P.merge(null, P.parse(RL.split("\n").slice(0, 2).join("\n")), "r") }, prices, { until: "2026-01-09" });
close(resMix.realized[2], 9950); close(resMix.realized[4], -10000); assert.deepStrictEqual(resMix.realizedRange, ["2026-01-07", "2026-01-07"]);
console.log("pnl tests: ok");
