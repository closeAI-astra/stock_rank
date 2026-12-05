// node tests/indicators.test.js — 1本の系列に使うインジケーター(市場の指標の NT倍率など)
const assert = require("assert");
const I = require("../assets/js/indicators.js");
const close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

// RCI: ずっと上がり続けると +100、下がり続けると −100
const upv = Array.from({ length: 20 }, (_, i) => 10 + i), dnv = upv.slice().reverse();
close(I.rci(upv, 9)[19], 100); close(I.rci(dnv, 9)[19], -100); assert.strictEqual(I.rci(upv, 9)[7], null);
// 手計算: [3,1,2] の n=3。日付順位(新しいほど1)= [3,2,1]、値の順位(高いほど1)= [1,3,2] → d² = 4+1+1 = 6 → (1 − 36/24)×100 = −50
close(I.rci([3, 1, 2], 3)[2], -50);
// 同じ値は平均順位: 全部同じなら値の順位はどれも 2 → d² = 1+0+1 = 2 → (1 − 12/24)×100 = 50
close(I.rci([5, 5, 5], 3)[2], 50);

// study: MACD = EMA12 − EMA26、ヒストグラム = MACD − シグナル
const v = Array.from({ length: 80 }, (_, i) => 14 + Math.sin(i / 6) + i * 0.01);
const m = I.study("macd", v, [12, 26, 9]); const e12 = I.ema(v, 12), e26 = I.ema(v, 26);
const line = m.lines.find((l) => l.key === "macd").values, sig = m.lines.find((l) => l.key === "signal").values, hist = m.lines.find((l) => l.key === "hist").values;
close(line[50], e12[50] - e26[50]); close(hist[50], line[50] - sig[50]); assert.strictEqual(line[24], null); assert.ok(m.osc);
// 移動平均は重ねる(osc でない)。ボリンジャーの上下は中心から ±k×σ(母集団の標準偏差)
const bb = I.study("bb", v, [20, 2]); assert.ok(!bb.osc);
const w = v.slice(40, 60), mu = w.reduce((a, b) => a + b, 0) / 20, sd = Math.sqrt(w.reduce((a, b) => a + (b - mu) ** 2, 0) / 20);
close(bb.lines[1].values[59], mu); close(bb.lines[0].values[59], mu + 2 * sd); close(bb.lines[2].values[59], mu - 2 * sd);
// 乖離率・変化率: 正の系列は %、0 以下を含む系列は差
close(I.study("roc", [10, 11, 12], [2]).lines[0].values[2], 20);
close(I.study("roc", [-1, 2, 3], [2]).lines[0].values[2], 4);
close(I.study("dev", [10, 20, 30], [3]).lines[0].values[2], 50);
// z値: 平均 2・σ √(2/3) の [1,2,3] の最後
close(I.study("z", [1, 2, 3], [3]).lines[0].values[2], 1 / Math.sqrt(2 / 3));
// ストキャスティクス(終値): 窓の最高値なら 100
close(I.study("stoch", upv, [14, 3]).lines[0].values[19], 100);
// RSI は Wilder の rsi と同じ
assert.deepStrictEqual(I.study("rsi", v, [14]).lines[0].values, I.rsi(v, 14));
assert.strictEqual(I.study("nope", v, []), null);
console.log("indicators ok");
