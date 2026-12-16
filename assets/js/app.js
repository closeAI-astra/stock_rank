// Stock Rank — 画面(チャート・ランキング・マクロ・保存データ)
(() => {
  "use strict";
  const LW = window.LightweightCharts;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // 外部リンクは http(s) だけ通す(取得したデータの URL に javascript: などが混ざっても実行されないように)
  const safeUrl = (u) => { try { const x = new URL(String(u || ""), location.href); return x.protocol === "https:" || x.protocol === "http:" ? esc(x.href) : "#"; } catch { return "#"; } };
  const num = (v) => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない環境 */ } },
  };

  // ---------- 数値の表示 ----------
  const fmt = (v, d = 0) => { const n = num(v); return n === null ? "—" : n.toLocaleString("ja-JP", { minimumFractionDigits: d, maximumFractionDigits: d }); };
  const fmtPrice = (v) => { const n = num(v); if (n === null) return "—"; const a = Math.abs(n); return n.toLocaleString("ja-JP", { maximumFractionDigits: a >= 1000 ? 0 : a >= 100 ? 1 : 2 }); };
  const pct = (v, d = 1) => { const n = num(v); return n === null ? "—" : `${n >= 0 ? "+" : ""}${(n * 100).toFixed(d)}%`; };
  const cls = (v) => { const n = num(v); return n === null || n === 0 ? "" : n > 0 ? "up" : "down"; };
  const pctCell = (v, d = 1) => `<span class="${cls(v)}">${pct(v, d)}</span>`;
  const diffCell = (v) => { const n = num(v); return n === null ? "—" : `<span class="${cls(n)}">${n >= 0 ? "+" : ""}${Math.round(n).toLocaleString("ja-JP")}</span>`; };
  // 円 → 億円・兆円
  const oku = (yen) => { const n = num(yen); if (n === null) return "—"; const a = Math.abs(n); if (a >= 1e12) return `${(n / 1e12).toFixed(2)}兆`; if (a >= 1e10) return `${Math.round(n / 1e8).toLocaleString("ja-JP")}億`; if (a >= 1e8) return `${(n / 1e8).toFixed(1)}億`; return `${(n / 1e4).toLocaleString("ja-JP", { maximumFractionDigits: 0 })}万`; };
  // 株探の金額(百万円)
  const mil = (v) => fmt(v, 0);
  const vol = (v) => { const n = num(v, 0); if (n === null) return "—"; if (n >= 1e8) return `${(n / 1e8).toFixed(2)}億`; if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`; return fmt(n); };
  // 貿易統計(億円単位の値)
  const okuUnit = (v) => { const n = num(v); if (n === null) return "—"; return Math.abs(n) >= 10000 ? `${(n / 10000).toLocaleString("ja-JP", { maximumFractionDigits: 2 })}兆円` : `${Math.round(n).toLocaleString("ja-JP")}億円`; };
  const yoyOf = (cur, prev) => { const a = num(cur), b = num(prev); return a === null || b === null || b === 0 ? null : a / Math.abs(b) - (b < 0 ? -1 : 1); };

  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, 2600); }
  function spark(values, w = 120, h = 28, color) {
    const v = (values || []).map(num).filter((x) => x !== null); if (v.length < 2) return "";
    const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
    const pts = v.map((x, i) => `${(i / (v.length - 1) * w).toFixed(1)},${(h - 2 - (x - lo) / span * (h - 4)).toFixed(1)}`).join(" ");
    const c = color || (v.at(-1) >= v[0] ? "var(--up)" : "var(--down)");
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline fill="none" stroke="${c}" stroke-width="1.5" points="${pts}"/></svg>`;
  }
  // 日付表記をチャートの time(YYYY-MM-DD)にそろえる
  function normDate(d) {
    const s = String(d ?? "").trim();
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    m = s.match(/^(\d{4})[-/.](\d{1,2})$/); if (m) return `${m[1]}-${m[2].padStart(2, "0")}-01`;
    m = s.match(/^(\d{4})(\d{2})$/); if (m) return `${m[1]}-${m[2]}-01`;
    m = s.match(/^(\d{4})Q([1-4])$/i); if (m) return `${m[1]}-${String((m[2] - 1) * 3 + 1).padStart(2, "0")}-01`;
    m = s.match(/^(\d{4})$/); if (m) return `${m[1]}-01-01`;
    return null;
  }
  const timeKey = (t) => {
    if (typeof t === "string") return t;
    if (typeof t === "number") return new Date(t * 1000).toISOString().slice(0, 10);
    if (t && t.year) return `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
    return null;
  };
  function download(name, text, type = "text/csv") {
    const blob = new Blob([type === "text/csv" ? "﻿" + text : text], { type }); const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const csvLine = (cells) => cells.map((c) => { const s = String(c ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",");

  // ---------- 状態 ----------
  const DEFAULTS = { interval: "1d", type: "candle", ind: ["ma5", "ma25", "ma75", "vol", "earnings"], panes: ["credit", "pnl", "profit"], profitPaneAdded: true, profitBase: "issued", hiddenInd: [], sideOpen: true, bottomOpen: true, bottomH: 300, magnet: false, hideDrawings: false, scale: 0, bottomTab: "credit", creditMethod: "fifo6m", watch: "all", watchSort: "rank", macroTab: "trade", miLayout: [{ id: "NKVI", pane: 0 }, { id: "VIX", pane: 0 }, { id: "NT", pane: 1 }], miRange: "1Y", miScale: 0, miIv: "1d" };
  const S = {
    dash: null, preds: [], byCode: new Map(), catalog: {}, code: null, view: "chart",
    set: { ...DEFAULTS, ...LS.get("stockrank-settings", {}) },
    favs: new Set(LS.get("stockrank-favs", [])),
    cur: null, // 表示中の銘柄 {code, daily, weekly, splits, detail, archives: {kabutan, irbank}, est, credit}
    archiveIndex: {}, // 取得元ごとの index(未読込は undefined、無ければ null)
    tool: "cursor", pending: null,
    trades: (window.SRTrades ? SRTrades.load() : []), // 自分の売買の記録(この端末だけ)
  };
  const saveSettings = () => LS.set("stockrank-settings", S.set);
  const isNarrow = () => window.matchMedia("(max-width: 860px)").matches;
  // =====================================================================
  // 入口(パスワード)
  // =====================================================================
  function showGate(message = "") {
    return new Promise((resolve) => {
      const wrap = document.createElement("div"); wrap.id = "gate";
      wrap.innerHTML = `<form><h1>Stock Rank</h1><p>stockAI(Future Sight)と同じパスワードで開きます。</p>
        <input type="password" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="パスワード" required aria-label="パスワード">
        <label><input type="checkbox"> この端末で覚える</label><button type="submit">開く</button><p class="gate-msg">${esc(message)}</p></form>`;
      document.body.appendChild(wrap);
      const form = $("form", wrap), pw = $("input[type=password]", wrap), rem = $("input[type=checkbox]", wrap), msg = $(".gate-msg", wrap), btn = $("button", wrap);
      pw.focus();
      form.addEventListener("submit", async (e) => {
        e.preventDefault(); btn.disabled = true; msg.textContent = "確認中…";
        try {
          if (await SRData.unlock(pw.value, rem.checked)) { wrap.remove(); resolve(); return; }
          msg.textContent = "パスワードが違います。";
        } catch (err) { msg.textContent = `開けませんでした: ${err}`; }
        btn.disabled = false;
      });
    });
  }

  async function boot() {
    if (!window.crypto?.subtle || typeof DecompressionStream === "undefined") { document.body.innerHTML = "<p style='padding:24px'>このブラウザは対応していません(最新の Chrome / Edge / Safari / Firefox を使ってください)。</p>"; return; }
    try { await SRData.loadMeta(); } catch (e) { document.body.insertAdjacentHTML("beforeend", `<div id="gate"><form><h1>Stock Rank</h1><p>stockAI のデータの入口(enc-meta.json)を取得できませんでした。</p><p class="gate-msg">${esc(e.message)}</p></form></div>`); return; }
    if (!(await SRData.tryStoredKeys())) await showGate();
    try { await start(); } catch (e) { console.error(e); toast(`読み込みに失敗しました: ${e.message}`); }
  }

  async function start() {
    document.body.classList.add("loading");
    S.dash = await SRData.fs("dashboard");
    S.preds = (S.dash.predictions || []).slice();
    S.preds.forEach((r) => S.byCode.set(r.code, r));
    // 指数(日経平均・TOPIX・米国株・VIX・金利・為替)。チャートでは "@N225" のように @ を付けたコードで扱う
    S.indexPages = (await SRData.fs("index-pages").catch(() => ({ pages: [] })))?.pages || [];
    S.ffwChanges = await fetch("data/events/ffw_changes.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    S.idxById = new Map(S.indexPages.map((p) => [p.id, p]));
    [S.catalog, S.inventory] = await Promise.all([SRData.fs("field-catalog").catch(() => ({})), SRData.fs("data-inventory").catch(() => ({}))]);
    SRData.fs("evidence").then((x) => { S.evidence = x; if (S.set.bottomTab === "profile") renderBottom(); }).catch(() => { S.evidence = null; });
    $("#asOf").textContent = S.dash.asOf ? `${String(S.dash.asOf).slice(0, 16).replace("T", " ")} 時点のデータ` : "";
    document.body.classList.remove("loading");
    if (!S.set.profitPaneAdded) { if (!S.set.panes.includes("profit")) S.set.panes = [...S.set.panes, "profit"]; S.set.profitPaneAdded = true; saveSettings(); }
    buildToolbar(); bindChartUi(); bindLegend(); bindModals(); bindTrades(); bindSearch(); bindWatch(); bindSidebar(); renderWatch();
    window.addEventListener("hashchange", route);
    route();
  }

  // =====================================================================
  // 画面の切り替え
  // =====================================================================
  function route() {
    const h = location.hash.replace(/^#/, "");
    const [view, arg] = h.split("/");
    const v = ["chart", "rank", "explore", "indicators", "macro", "schedule", "pnl", "archive", "settings", "about"].includes(view) ? view : "chart";
    S.view = v;
    $$(".view").forEach((el) => el.classList.toggle("active", el.dataset.view === v));
    $$("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === v));
    document.body.dataset.view = v; document.body.classList.remove("menu-open");
    if (v === "chart") {
      const known = (c) => S.byCode.has(c) || (c?.startsWith("@") && S.idxById.has(c.slice(1)));
      const code = arg && known(decodeURIComponent(arg)) ? decodeURIComponent(arg) : S.code || LS.get("stockrank-last", null) || (S.byCode.has("7203") ? "7203" : S.preds[0]?.code);
      if (code && code !== S.code) loadSymbol(code);
      else if (S.chartDirty && S.cur) { S.chartDirty = false; renderChart(true); }
      if (!arg && code) history.replaceState(null, "", `#chart/${code}`);
    }
    if (v === "rank") renderRank();
    if (v === "explore") renderExplore();
    if (v === "indicators") renderIndicators();
    if (v === "macro") renderMacro();
    if (v === "schedule") renderSchedule();
    if (v === "pnl") renderPnl();
    if (v === "archive") renderArchive();
    if (v === "settings") renderSettings();
  }
  const goChart = (code) => { location.hash = `#chart/${code}`; };

  // ---------- 銘柄検索(上部) ----------
  function candidates(q) {
    q = q.trim().toLowerCase(); if (!q) return [];
    const idx = S.indexPages.filter((p) => `${p.id} ${p.symbol} ${p.name}`.toLowerCase().includes(q)).map((p) => ({ code: `@${p.id}`, name: p.name, industry: p.kind }));
    return [...idx, ...S.preds.filter((r) => r.code.toLowerCase().startsWith(q) || (r.name || "").toLowerCase().includes(q))].slice(0, 12);
  }
  function bindSearch() {
    const input = $("#symSearch"), box = $("#symResults");
    const render = () => {
      const list = candidates(input.value);
      box.hidden = !list.length;
      box.innerHTML = list.map((r, i) => `<button type="button" data-code="${esc(r.code)}" class="${i === 0 ? "sel" : ""}"><b>${esc(r.code)}</b><span>${esc(r.name)}</span><small>${esc(r.industry || "")}</small></button>`).join("");
    };
    input.addEventListener("input", render);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { const c = candidates(input.value)[0]; if (c) { goChart(c.code); input.value = ""; box.hidden = true; input.blur(); } }
      if (e.key === "Escape") { box.hidden = true; input.blur(); }
    });
    box.addEventListener("click", (e) => { const b = e.target.closest("[data-code]"); if (!b) return; goChart(b.dataset.code); input.value = ""; box.hidden = true; });
    document.addEventListener("click", (e) => { if (!e.target.closest(".global-search")) box.hidden = true; });
    // TradingView のように、チャート上で英数字を打つと検索欄へ
    document.addEventListener("keydown", (e) => {
      if (S.view === "chart" || e.ctrlKey || e.metaKey || e.altKey || /input|select|textarea/i.test(document.activeElement?.tagName || "")) return;
      if (e.key === "/") { e.preventDefault(); input.focus(); }
    });
    // スマホ: サイドバーを引き出す
    $("#mobileMenu").addEventListener("click", (e) => { e.stopPropagation(); document.body.classList.toggle("menu-open"); });
    document.addEventListener("click", (e) => { if (document.body.classList.contains("menu-open") && !e.target.closest(".sidebar")) document.body.classList.remove("menu-open"); });
  }

  // ---------- サイドバー(Claude のように閉じる/開く。Ctrl+B) ----------
  function setSidebar(open) {
    document.documentElement.classList.toggle("sidebar-closed", !open);
    try { localStorage.setItem("stockrank-sidebar", open ? "open" : "closed"); } catch { /* */ }
    // チャートの幅が変わるので、アニメーションの後に合わせ直す(autoSize が追従するが、凡例の位置も更新)
    setTimeout(() => requestAnimationFrame(renderPaneLegends), 260);
  }
  function bindSidebar() {
    $("#sidebarClose").addEventListener("click", () => setSidebar(false));
    $("#sidebarOpen").addEventListener("click", () => setSidebar(true));
    document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") { e.preventDefault(); setSidebar(document.documentElement.classList.contains("sidebar-closed")); } });
  }

  // テーマ(Future Sight と同じ 4 種・同じ保存先)
  const THEMES = [["light", "Light", "明るい標準"], ["dark", "Dark", "暗い背景(ダークモード)"], ["prototype", "Prototype", "セピアと歯車の背景"], ["earth", "Earth", "夜の地球の背景"]];
  function setTheme(theme) {
    const t = THEMES.some(([k]) => k === theme) ? theme : "light";
    document.documentElement.dataset.fsTheme = t;
    try { localStorage.setItem("future-sight-theme", t); } catch { /* 保存できない環境でも表示は続ける */ }
    requestAnimationFrame(() => { applyChartTheme(); if (S.cur) renderChart(true); rankChart?.applyOptions(chartTheme()); macroChart?.applyOptions(chartTheme()); });
  }

  // =====================================================================
  // 設定
  // =====================================================================
  // 設定: 売買の記録(全銘柄)
  function settingsTrades() {
    const by = new Map(); S.trades.forEach((t) => { if (!by.has(t.code)) by.set(t.code, []); by.get(t.code).push(t); });
    const sum = [...by.entries()].map(([code, list]) => { const m = SRTrades.match(list); return { code, name: S.byCode.get(code)?.name || "", n: list.length, m, last: SRTrades.sortTrades(list).at(-1)?.date }; }).sort((a, b) => (a.last < b.last ? 1 : -1));
    const recent = SRTrades.sortTrades(S.trades).reverse().slice(0, 300);
    return `<section class="panel settings"><h3>売買の記録</h3>
      <p class="foot">ここで記録した売買は、チャートに買い=赤・売り=青の点で出て、対応する売買が薄い線で結ばれます。記録はこの端末のブラウザだけに保存します(GitHub には送りません)。</p>
      <div class="set-actions"><button type="button" class="btn primary" data-trade-add>＋ 売買を記録</button><label class="btn">証券会社の CSV を読み込む<input type="file" accept=".csv,.txt" data-trade-csv hidden></label><button type="button" class="btn" data-trade-export ${S.trades.length ? "" : "disabled"}>CSV で保存(${S.trades.length}件)</button></div>
      ${sum.length ? `<h4>銘柄ごと</h4><div class="table-wrap"><table class="grid"><thead><tr><th>銘柄</th><th>記録</th><th>保有</th><th>平均単価</th><th>確定した損益</th><th>勝ち/回数</th><th>最後の売買</th></tr></thead><tbody>${sum.map((x) => `<tr><th><button type="button" class="link" data-code="${esc(x.code)}"><b>${esc(x.code)}</b> ${esc(x.name)}</button></th><td>${x.n}件</td><td>${x.m.position ? `${x.m.position > 0 ? "" : "売り "}${fmt(Math.abs(x.m.position))}株` : "—"}</td><td>${x.m.avgPrice ? fmtPrice(x.m.avgPrice) : "—"}</td><td class="${cls(x.m.realized)}">${x.m.closed ? `${x.m.realized >= 0 ? "+" : ""}${fmt(x.m.realized)}` : "—"}</td><td>${x.m.wins}/${x.m.closed}</td><td>${esc(x.last || "")}</td></tr>`).join("")}</tbody></table></div>
      <h4>すべての売買(新しい順)</h4><div class="table-wrap tall"><table class="grid"><thead><tr><th>約定日</th><th>銘柄</th><th>売買</th><th>単価</th><th>株数</th><th>メモ</th><th></th></tr></thead><tbody>${recent.map((t) => `<tr><th>${esc(t.date)}</th><td class="left">${esc(t.code)} ${esc(S.byCode.get(t.code)?.name || "")}</td><td><b style="color:${t.side === "buy" ? "#e53935" : "#1e88e5"}">${t.side === "buy" ? "買" : "売"}</b></td><td>${fmtPrice(t.price)}</td><td>${fmt(t.qty)}</td><td class="left">${esc(t.note || "")}</td><td><button type="button" class="link" data-trade-edit="${esc(t.id)}">直す</button></td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">まだ記録はありません。「＋ 売買を記録」か、証券会社の約定履歴の CSV(SBI・楽天など)から追加します。</div>'}
    </section>`;
  }
  function renderSettings() {
    const body = $("#settingsBody"); if (!body) return;
    const theme = document.documentElement.dataset.fsTheme || "light";
    const opt = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? "selected" : ""}>${esc(l)}</option>`).join("");
    const checks = (list, on, attr) => list.map(([k, l]) => `<label class="check"><input type="checkbox" data-${attr}="${k}" ${on.includes(k) ? "checked" : ""}> ${esc(l)}</label>`).join("");
    body.innerHTML = `
      <section class="panel settings"><h3>表示テーマ</h3><p class="foot">Future Sight と同じ 4 種類。同じ github.io なら Future Sight と共通です。</p>
        <div class="theme-cards">${THEMES.map(([k, l, d]) => `<button type="button" class="theme-card ${k === theme ? "active" : ""}" data-set-theme="${k}"><span class="swatch sw-${k}"><i></i><i></i><i></i></span><b>${l}</b><small>${d}</small></button>`).join("")}</div></section>
      <section class="panel settings"><h3>チャートの既定</h3>
        <div class="set-grid">
          <label>足<select data-set="interval">${opt([["1d", "日足"], ["1w", "週足"], ["1mo", "月足"]], S.set.interval)}</select></label>
          <label>チャートの種類<select data-set="type">${opt(CHART_TYPES.map(([k, l]) => [k, l]), S.set.type)}</select></label>
          <label>価格軸<select data-set="scale">${opt([[0, "通常"], [1, "対数"], [2, "%"]], S.set.scale)}</select></label>
          <label>ウォッチリストの並び順<select data-set="watchSort">${opt([["rank", "売買代金順"], ["chg", "前日比"], ["code", "コード"]], S.set.watchSort)}</select></label>
        </div>
        <h4>インジケーター</h4><div class="check-grid">${checks(IND_MENU, S.set.ind, "set-ind")}</div>
        <h4>サブチャート</h4><div class="check-grid">${checks(PANE_MENU, S.set.panes, "set-pane")}</div></section>
      <section class="panel settings"><h3>信用残</h3>
        <div class="set-grid"><label>推定評価損益率の計算方法<select data-set="creditMethod">${opt([["fifo6m", "先入れ先出し+6か月期日(既定)"], ["avg", "移動平均法"]], S.set.creditMethod)}</select></label></div>
        <p class="foot">計算方法の違いは「使い方」を参照。ランキングの計算方法もここに合わせます。</p></section>
      <section class="panel settings"><h3>含み益保有者割合の計算</h3><p class="foot">既定は moomoo の「建玉分布」に合わせた計算(キオクシアの 9/30〜11/27 で含み益のずれ 約1.6pt、平均約定価格のずれ 約0.6%)。発行済株式数で回転を数え、出来高の半分を保有者の入れ替わりとみなし、その日の値幅に三角形で配り、直近約150日から数えます。</p>
        ${(() => { const f = LS.get("stockrank-ffw", null); return f ? `<p>読み込み済み: ${esc(f.asOf)} 時点・${fmt(f.n)}銘柄(${esc(f.file || "")}、${esc(String(f.loadedAt || "").slice(0, 16).replace("T", " "))} に読み込み)</p>` : '<p class="muted">まだ読み込んでいません。今は発行済株式数で回転を数えています。</p>'; })()}
        <div class="set-grid"><label>回転を数える株数<select data-set="profitBase"><option value="issued" ${S.set.profitBase !== "float" ? "selected" : ""}>発行済株式数(moomoo に近い・既定)</option><option value="float" ${S.set.profitBase === "float" ? "selected" : ""}>浮動株(発行済 × 浮動株比率。一覧の読み込みが必要)</option></select></label></div>
        <div class="set-actions"><label class="btn">JPX の浮動株比率の CSV を読み込む<input type="file" accept=".csv,text/csv" data-ffw-csv hidden></label>${LS.get("stockrank-ffw", null) ? '<button type="button" class="btn" data-ffw-clear>読み込んだ一覧を消す</button>' : ""}</div>
        <p class="foot">JPX 総研の「浮動株比率」の一覧(ffwYYYYMMDD.csv)。転載禁止の資料なので GitHub には置かず、この端末のブラウザの中だけに保存します。浮動株 = 発行済株式数 × 浮動株比率。一覧の時点より後の変更(臨時見直しなど)は <code>data/events/ffw_changes.json</code> に書いたものを使います(今はキオクシアの 15% → 32.5%(10/30)→ 50%(11/30))。</p></section>
      ${settingsTrades()}
      <section class="panel settings"><h3>この端末に保存したもの</h3>
        <div class="set-actions">
          <button type="button" class="btn" data-reset="favs">お気に入りを消す(${S.favs.size}件)</button>
          <button type="button" class="btn" data-reset="drawings">チャートの描画を全部消す</button>
          <button type="button" class="btn" data-reset="trades">売買の記録を全部消す(${S.trades.length}件)</button>
          <button type="button" class="btn" data-reset="settings">設定を初期値に戻す</button>
          <button type="button" class="btn danger" data-reset="key">保存したパスワードを消して閉じる</button>
        </div>
        <p class="foot">データの配信元: ${esc(SRData.base || "—")} · データの時点: ${esc(String(S.dash?.asOf || "—"))}</p></section>`;
    $$("[data-set-theme]", body).forEach((b) => b.addEventListener("click", () => { setTheme(b.dataset.setTheme); renderSettings(); }));
    $$("[data-trade-add]", body).forEach((b) => b.addEventListener("click", () => openTradeModal({ code: "" })));
    const ffwChanged = () => { if (S.cur) { S.cur.profit = undefined; renderSymCard(); S.chartDirty = true; } renderSettings(); };
    $$("[data-ffw-csv]", body).forEach((inp) => inp.addEventListener("change", async () => {
      const f = inp.files[0]; if (!f) return;
      const buf = await f.arrayBuffer(); let text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
      if (!/浮動株|FFW/.test(text) || text.includes("\ufffd")) text = new TextDecoder("shift_jis").decode(buf);
      const res = parseFfwCsv(text);
      if (!res.n) { toast("浮動株比率の行が見つかりませんでした(JPX の ffwYYYYMMDD.csv を選んでください)"); return; }
      LS.set("stockrank-ffw", { ...res, file: f.name, loadedAt: new Date().toISOString() }); toast(`浮動株比率 ${res.n}銘柄(${res.asOf} 時点)を読み込みました`); ffwChanged();
    }));
    $$("[data-ffw-clear]", body).forEach((b) => b.addEventListener("click", () => { LS.set("stockrank-ffw", null); toast("消しました"); ffwChanged(); }));
    $$("[data-trade-edit]", body).forEach((b) => b.addEventListener("click", () => openTradeModal(S.trades.find((t) => t.id === b.dataset.tradeEdit))));
    $$("[data-trade-csv]", body).forEach((inp) => inp.addEventListener("change", () => { if (inp.files[0]) importTradesCsv(inp.files[0]); }));
    $$("[data-trade-export]", body).forEach((b) => b.addEventListener("click", () => download("stockrank_trades.csv", SRTrades.toCsv(S.trades))));
    $$("[data-code]", body).forEach((b) => b.addEventListener("click", () => goChart(b.dataset.code)));
    $$("[data-set]", body).forEach((el) => el.addEventListener("change", () => {
      const k = el.dataset.set; S.set[k] = k === "scale" ? Number(el.value) : el.value; saveSettings(); afterSettings();
      if (k === "creditMethod" && S.cur && !S.cur.isIndex) computeEst(S.cur);
      if (k === "profitBase" && S.cur) { S.cur.profit = undefined; renderSymCard(); S.chartDirty = true; }
      if (k === "profitBase") { rankMemo.clear(); if (S.rank) refreshRank(); }
      if (k === "creditMethod" && S.rank) { const m = $("#rankMethod"); if (m) m.value = el.value; refreshRank().then((ok) => { if (ok) { S.mmStocks = null; S.exStocks = null; } }); }
      toast("保存しました");
    }));
    $$("[data-set-ind]", body).forEach((el) => el.addEventListener("change", () => { const k = el.dataset.setInd; S.set.ind = el.checked ? [...new Set([...S.set.ind, k])] : S.set.ind.filter((x) => x !== k); saveSettings(); afterSettings(); }));
    $$("[data-set-pane]", body).forEach((el) => el.addEventListener("change", () => { const k = el.dataset.setPane; S.set.panes = el.checked ? PANE_MENU.map(([x]) => x).filter((x) => x === k || S.set.panes.includes(x)) : S.set.panes.filter((x) => x !== k); saveSettings(); afterSettings(); }));
    $$("[data-reset]", body).forEach((b) => b.addEventListener("click", () => {
      const what = b.dataset.reset;
      if (what === "favs") { S.favs.clear(); LS.set("stockrank-favs", []); renderWatch(); }
      if (what === "drawings") { try { Object.keys(localStorage).filter((k) => k.startsWith("stockrank-draw")).forEach((k) => localStorage.removeItem(k)); } catch { /* */ } S.drawings = []; if (drawLayer) { drawLayer.items = S.drawings; drawLayer.update(); } }
      if (what === "trades") { if (!confirm(`この端末に保存した売買の記録 ${S.trades.length}件をすべて消します。先に CSV で保存しましたか?`)) return; S.trades = []; saveTrades(); }
      if (what === "settings") { S.set = { ...DEFAULTS }; saveSettings(); afterSettings(); }
      if (what === "key") { if (!confirm("この端末に保存したパスワード(復号の鍵)を消して、ページを閉じた状態に戻します。よろしいですか?")) return; SRData.forget().finally(() => location.reload()); return; }
      toast("消しました"); renderSettings();
    }));
  }
  // 設定を変えたら、チャートのツールバーと表示に反映する
  function afterSettings() { buildToolbar(); if (S.cur) renderChart(false); renderWatch(); }

  // =====================================================================
  // ウォッチリスト(右)
  // =====================================================================
  function renderWatch() {
    const list = $("#watchList"); if (!list) return;
    const q = ($("#watchFilter").value || "").trim().toLowerCase();
    const idxRows = S.indexPages.map((p) => ({ code: `@${p.id}`, name: p.name, close: p.stats?.last, change1d: p.stats?.chg1d, rank: 0, isIndex: true }));
    if (S.set.watch === "idx") {
      $$("[data-watch]").forEach((b) => b.classList.toggle("active", b.dataset.watch === "idx"));
      list.innerHTML = idxRows.map((r) => `<button type="button" class="watch-row ${r.code === S.code ? "active" : ""}" data-code="${esc(r.code)}"><span class="ws"><b>${esc(r.name)}</b><small>${esc(S.idxById.get(r.code.slice(1))?.symbol || "")}</small></span><span class="wl">${fmtPrice(r.close)}</span><span class="wc ${cls(r.change1d)}">${pct(r.change1d, 2)}</span></button>`).join("") || '<p class="muted pad">指数のデータがありません。</p>';
      return;
    }
    let rows = [...(S.set.watch === "fav" ? idxRows.filter((r) => S.favs.has(r.code)) : []), ...S.preds].filter((r) => (S.set.watch !== "fav" || S.favs.has(r.code)) && (!q || r.code.toLowerCase().includes(q) || (r.name || "").toLowerCase().includes(q)));
    const sorters = { rank: (a, b) => (a.rank || 1e9) - (b.rank || 1e9), chg: (a, b) => (num(b.change1d) ?? -9) - (num(a.change1d) ?? -9), code: (a, b) => a.code.localeCompare(b.code) };
    rows.sort(sorters[S.set.watchSort] || sorters.rank);
    $$("[data-watch]").forEach((b) => b.classList.toggle("active", b.dataset.watch === S.set.watch));
    $("#watchSort").value = S.set.watchSort;
    list.innerHTML = rows.slice(0, 500).map((r) => `<button type="button" class="watch-row ${r.code === S.code ? "active" : ""}" data-code="${esc(r.code)}"><span class="ws"><i class="star ${S.favs.has(r.code) ? "on" : ""}" data-fav="${esc(r.code)}" title="お気に入り">★</i><b>${esc(r.code)}</b><small>${esc(r.name || "")}</small></span><span class="wl">${fmtPrice(r.close)}</span><span class="wc ${cls(r.change1d)}">${pct(r.change1d, 2)}</span></button>`).join("") || `<p class="muted pad">${S.set.watch === "fav" ? "★ を押した銘柄がここに並びます。" : "該当なし"}</p>`;
  }
  function bindWatch() {
    $("#watchList").addEventListener("click", (e) => {
      const fav = e.target.closest("[data-fav]");
      if (fav) { e.stopPropagation(); const c = fav.dataset.fav; if (S.favs.has(c)) S.favs.delete(c); else S.favs.add(c); LS.set("stockrank-favs", [...S.favs]); renderWatch(); return; }
      const b = e.target.closest("[data-code]"); if (b) goChart(b.dataset.code);
    });
    $$("[data-watch]").forEach((b) => b.addEventListener("click", () => { S.set.watch = b.dataset.watch; saveSettings(); renderWatch(); }));
    $("#watchSort").addEventListener("change", (e) => { S.set.watchSort = e.target.value; saveSettings(); renderWatch(); });
    $("#watchFilter").addEventListener("input", renderWatch);
    // ↑↓ で前後の銘柄
    document.addEventListener("keydown", (e) => {
      if (S.view !== "chart" || !["ArrowUp", "ArrowDown"].includes(e.key) || /input|select|textarea/i.test(document.activeElement?.tagName || "")) return;
      const rows = $$("#watchList [data-code]"); const i = rows.findIndex((b) => b.dataset.code === S.code); const next = rows[i + (e.key === "ArrowDown" ? 1 : -1)];
      if (next) { e.preventDefault(); goChart(next.dataset.code); next.scrollIntoView({ block: "nearest" }); }
    });
  }

  // =====================================================================
  // 銘柄の読み込み
  // =====================================================================
  // 信用残を日付でつなぐ。同じ日付があれば stockAI(〜2026-09 週次・以降 JPX 日次)> 株探保存 > IRBANK保存 の順に採る。
  //   株探保存 = 毎週の定期取得(これからの本線)、IRBANK保存 = 使えなくなる前に一度だけ取った古い履歴
  const ARCHIVE_SOURCES = [["kabutan", "株探保存"], ["irbank", "IRBANK保存"]];
  // 既知の公表ミス。この日の値は計算(推定評価損益率・チャート・合計)から外し、表には注記して残す
  const CREDIT_ERRATA = { "2026-10-20": "JPX の公表ミス(買残・売残とも誤り。計算から除外)" };
  const dropErrata = (rows) => (rows || []).filter((r) => !CREDIT_ERRATA[r?.date]);
  function mergeCredit(base, archives) {
    return SRCredit.mergeSources([[base, (r) => r.source || (r.date >= "2026-09-25" ? "JPX" : "stockAI")], ...ARCHIVE_SOURCES.map(([k, label]) => [archives?.[k]?.margin, label])]);
  }
  function priceRowsForCredit(cur) {
    const first = cur.daily[0]?.d || "9999";
    return [...cur.weekly.filter((r) => r.d < first), ...cur.daily];
  }
  // 含み益保有者割合(推定)。日足(その前は週足)と発行済株式数から取得コストの分布を追う(analytics.js の profitHolders)
  function ensureProfit(cur) {
    if (cur.profit !== undefined) return cur.profit;
    if (cur.isIndex) return (cur.profit = null);
    const rows = priceRowsForCredit(cur); const shares = num(cur.detail?.irbank?.security?.issued_shares);
    const { arg, useFloat, at } = profitShares(cur.code, shares);
    const res = SRAna.profitHolders(rows, arg);
    const warmDate = rows[res.warmEnd]?.d || "9999";
    const ffwNow = useFloat ? at(rows.at(-1)?.d || "9999") : null;
    cur.profit = { byDate: new Map(rows.map((r, i) => [r.d, res.ratio[i]])), dates: rows.map((r) => r.d), ratio: res.ratio, avgs: res.avg, warmDate, last: res.ratio.at(-1), avg: res.avg.at(-1), lastDate: rows.at(-1)?.d, shares: shares || null, ffw: ffwNow,
      basis: !shares ? "株数が無いので直近120本の出来高で一回転" : ffwNow !== null ? `浮動株(発行済 × 浮動株比率 ${ffwNow})で回転を数える` : "moomoo の建玉分布に合わせた計算(発行済株式数・出来高の半分を入れ替わりと数える・直近約150日)" };
    return cur.profit;
  }
  // 回転を数える株数: 発行済株式数(既定)か、設定で選んだときは浮動株 = 発行済株式数 × 浮動株比率(その日に使われていた値)
  function profitShares(code, shares) {
    const ffw = ffwSteps(code);
    const at = (d) => { let v = null; for (const [from, x] of ffw) { if (from <= d) v = x; else break; } return v ?? ffw[0]?.[1] ?? null; };
    const useFloat = S.set.profitBase === "float" && ffw.length > 0;
    return { arg: shares ? (useFloat ? (r) => shares * (at(r.d) ?? 1) : shares) : 0, useFloat, at };
  }
  // 含み益保有者割合と平均取得価格の、その日(無ければその日以前の直近)の値
  function profitAt(pr, date) {
    if (!pr?.dates?.length) return { ratio: null, avg: null };
    let lo = 0, hi = pr.dates.length - 1, k = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (pr.dates[m] <= date) { k = m; lo = m + 1; } else hi = m - 1; }
    return k < 0 ? { ratio: null, avg: null } : { ratio: pr.ratio[k], avg: pr.avgs[k] };
  }
  // 浮動株比率の段階 [[使い始める日, 比率], ...]。ブラウザに読み込んだ JPX の一覧(その時点より前にも同じ値を使う)+ data/events/ffw_changes.json の変更
  function ffwSteps(code) {
    const base = LS.get("stockrank-ffw", null); const out = [];
    if (base?.values?.[code] != null) out.push(["0000-00-00", Number(base.values[code])]);
    (S.ffwChanges?.changes || []).filter((c) => c.code === code && num(c.ffw) !== null).forEach((c) => out.push([c.date, Number(c.ffw)]));
    // 一覧の時点より前の変更(上場時の値など)は一覧の値より優先しない
    const asOf = base?.asOf || ""; return out.filter(([d], i) => i === 0 || !base?.values?.[code] || d > asOf).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  // JPX の浮動株比率の CSV(ffwYYYYMMDD.csv、Shift_JIS)を読む。日付・銘柄名・英語名・コード・浮動株比率
  function parseFfwCsv(text) {
    const values = {}; let asOf = "";
    text.split(/\r?\n/).forEach((line) => {
      if (!/^\d{8},/.test(line)) return;
      const cols = []; let cur = "", q = false;
      for (const ch of line) { if (ch === '"') q = !q; else if (ch === "," && !q) { cols.push(cur); cur = ""; } else cur += ch; }
      cols.push(cur);
      const code = (cols[3] || "").trim(), v = Number(cols[4]);
      if (/^[0-9A-Z]{4}$/.test(code) && Number.isFinite(v) && v >= 0 && v <= 1) { values[code] = v; asOf = `${cols[0].slice(0, 4)}-${cols[0].slice(4, 6)}-${cols[0].slice(6, 8)}`; }
    });
    return { asOf, values, n: Object.keys(values).length };
  }
  function computeEst(cur) {
    const all = mergeCredit(cur.detail?.credit, cur.archives);
    cur.errata = all.filter((r) => CREDIT_ERRATA[r.date]);
    cur.credit = dropErrata(all);
    cur.est = SRCredit.estimateCredit(cur.credit, priceRowsForCredit(cur), cur.splits, { method: S.set.creditMethod }); cur.estFifo = null;
  }

  async function loadSymbol(code) {
    if (isNarrow() && S.sideMobile) { S.sideMobile = false; syncToolbar(); }
    if (code.startsWith("@")) return loadIndex(code);
    S.code = code; LS.set("stockrank-last", code);
    const row = S.byCode.get(code);
    $("#tvSymbol").innerHTML = `<b>${esc(code)}</b> ${esc(row?.name || "")}`;
    document.title = `${code} ${row?.name || ""} · Stock Rank`;
    $$("#watchList .watch-row").forEach((b) => b.classList.toggle("active", b.dataset.code === code));
    $("#tvLegend").innerHTML = '<span class="muted">読み込み中…</span>';
    const [doc, detail, kabutan, irbank, inst] = await Promise.all([
      SRData.chartDoc(code).catch((e) => { console.warn(e); return null; }),
      SRData.detailDoc(code).catch((e) => { console.warn(e); return null; }),
      SRData.own(`kabutan/stocks/${code}`).catch(() => null),
      SRData.own(`irbank/stocks/${code}`).catch(() => null),
      SRData.own(`inst/stocks/${code}`).catch(() => null),
    ]);
    if (S.code !== code) return; // 読み込み中に別銘柄へ移った
    const dec = SRData.decodeChart(doc);
    S.cur = { code, row, ...dec, detail, archives: { kabutan, irbank }, inst };
    S.compare = S.compare.filter((c) => c.code !== code);
    S.drawings = loadDrawings(code); undoStack = []; redoStack = [];
    S.pending = null;
    computeEst(S.cur);
    renderChart(false);
    renderSymCard();
    renderBottom();
  }

  // ---------- 指数 ----------
  // 市場の信用残: 株探・IRBANK から保存した東証全体の値があればそれを、無ければ stockAI の対象銘柄(約400)の合計を使う
  async function marketCredit() {
    // 読み込みに失敗したとき(通信の失敗・時間切れ)は印を付けて、次に開いたときに読み直す
    if (!S.market || S.market.loadFailed) S.market = await SRData.fs("market").catch(() => ({ loadFailed: true }));
    if (!S.marketSaved) {
      const [kabutan, irbank, inst] = await Promise.all([...ARCHIVE_SOURCES.map(([k]) => SRData.own(`${k}/market`).catch(() => null)), SRData.own("inst/market").catch(() => null)]);
      S.marketSaved = { kabutan, irbank }; S.instMarket = inst;
    }
    // 東証全体: JPX の公表(Institutional data で取得)> 株探保存 > IRBANK保存
    // IRBANK の市場全体の表は株数ではなく金額(円)なので、株数の列には混ぜない(信用評価損益率のモデルの公表値として使う)
    const whole = SRCredit.mergeSources([[S.instMarket?.margin, "JPX(東証全体)"], ...ARCHIVE_SOURCES.filter(([k]) => k !== "irbank").map(([k, label]) => [S.marketSaved[k]?.margin, `${label}(東証全体)`])]);
    // 合計に入った銘柄数が少ない日(取得漏れ)は、合計が不連続に落ちるので除く
    const maxN = Math.max(0, ...[...(S.market.credit || []), ...(S.market.creditDaily || [])].map((r) => num(r.n) || 0));
    const full = (rows) => dropErrata(rows).filter((r) => !maxN || (num(r.n) || 0) >= maxN * 0.9);
    const agg = SRCredit.mergeSources([[full(S.market.creditDaily), "stockAI 対象銘柄合計(日次)"], [full(S.market.credit), "stockAI 対象銘柄合計(週次)"]]);
    return whole.length >= 4 ? { rows: whole, label: S.instMarket?.margin?.length ? "東証全体(JPX)" : "東証全体(株探・IRBANK 保存)", agg } : { rows: agg, label: `stockAI 対象銘柄の合計(${S.market.credit?.at(-1)?.n || "約400"}銘柄)`, agg };
  }
  // 指数の信用残は株数だけを扱う(指数の値 × 株数 は金額にならないので、金額・評価損益率は出さない)
  function creditRowsOnly(rows) {
    let prev = null;
    return rows.map((r) => { const o = { date: r.date, buy: r.buy, sell: r.sell, ratio: r.ratio ?? (r.buy && r.sell ? r.buy / r.sell : null), buyChg: prev && r.buy !== null && prev.buy !== null ? r.buy - prev.buy : null, sellChg: prev && r.sell !== null && prev.sell !== null ? r.sell - prev.sell : null, source: r.source, warmup: false, buyAmount: null, sellAmount: null, buyPnl: null, sellPnl: null, buyAvgPrice: null, priceFactor: 1 }; prev = o; return o; });
  }
  async function loadIndex(code) {
    S.code = code; LS.set("stockrank-last", code);
    const p = S.idxById.get(code.slice(1)); if (!p) return;
    $("#tvSymbol").innerHTML = `<b>${esc(p.name)}</b> ${esc(p.symbol)}`;
    document.title = `${p.name} · Stock Rank`;
    $$("#watchList .watch-row").forEach((b) => b.classList.toggle("active", b.dataset.code === code));
    const daily = (p.points || []).map((a) => ({ d: a[0], o: a[1], h: a[2], l: a[3], c: a[4], v: a[5] }));
    const jp = p.tz === "JP" || ["N225", "TPX"].includes(p.id);
    const mc = jp ? await marketCredit() : { rows: [], label: "", agg: [] };
    if (S.code !== code) return;
    const est = { method: "", unadjusted: false, rows: creditRowsOnly(mc.rows), warmupEnd: null };
    S.cur = { code, isIndex: true, idx: p, row: { name: p.name, market: p.kind, close: p.stats?.last, change1d: p.stats?.chg1d }, daily, weekly: [], splits: [], detail: null, archives: {}, credit: mc.rows, creditLabel: mc.label, creditAgg: mc.agg, est };
    S.compare = S.compare.filter((c) => c.code !== code);
    S.drawings = loadDrawings(code); undoStack = []; redoStack = [];
    S.pending = null;
    renderChart(false); renderSymCard(); renderBottom();
  }

  // =====================================================================
  // チャート(Lightweight Charts)
  // =====================================================================
  let chart = null; let mainSeries = null; let overlay = []; let paneSeries = [];
  // ページの中に置くチャートは、ホイールでページをスクロールできるようにする(ホイールで縮小されて線が右端に潰れるのを防ぐ)。
  // 拡大縮小はドラッグ・軸のドラッグ・ピンチで行う
  const PAGE_CHART = { handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false }, handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true } };
  function chartTheme() {
    return {
      layout: { background: { type: "solid", color: css("--tv-bg") }, textColor: css("--tv-text"), fontFamily: "-apple-system, 'Segoe UI', 'Hiragino Sans', 'Noto Sans JP', sans-serif", fontSize: 11, panes: { separatorColor: css("--tv-border"), separatorHoverColor: css("--tv-hover"), enableResize: true } },
      grid: { vertLines: { color: css("--tv-grid") }, horzLines: { color: css("--tv-grid") } },
      rightPriceScale: { borderColor: css("--tv-border") }, timeScale: { borderColor: css("--tv-border") },
      crosshair: { vertLine: { color: css("--tv-cross"), labelBackgroundColor: css("--tv-label") }, horzLine: { color: css("--tv-cross"), labelBackgroundColor: css("--tv-label") } },
    };
  }
  function ensureChart() {
    if (chart) return chart;
    chart = LW.createChart($("#tvChart"), {
      autoSize: true, ...chartTheme(),
      crosshair: { ...chartTheme().crosshair, mode: S.set.magnet ? LW.CrosshairMode.Magnet : LW.CrosshairMode.Normal },
      timeScale: { ...chartTheme().timeScale, rightOffset: 6, barSpacing: 7, minBarSpacing: 0.5 },
      localization: { locale: "ja-JP", dateFormat: "yyyy/MM/dd" },
    });
    chart.subscribeCrosshairMove(onCrosshair);
    new ResizeObserver(() => requestAnimationFrame(renderPaneLegends)).observe($("#tvChart"));
    chart.subscribeClick(onChartClick);
    chart.timeScale().subscribeVisibleLogicalRangeChange(() => { clearTimeout(ensureChart.vpTimer); ensureChart.vpTimer = setTimeout(updateProfile, 60); });
    return chart;
  }
  function applyChartTheme() { chart?.applyOptions(chartTheme()); }
  const UP = () => css("--tv-up"), DOWN = () => css("--tv-down");
  const alpha = (hex, a) => { const m = hex.match(/^#([0-9a-f]{6})$/i); if (!m) return hex; const n = parseInt(m[1], 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
  const lineOpts = (color, extra = {}) => ({ color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...extra });

  const IND_MENU = [["ma5", "移動平均 5"], ["ma25", "移動平均 25"], ["ma75", "移動平均 75"], ["ma200", "移動平均 200"], ["bb", "ボリンジャーバンド 20, 2σ"], ["ichimoku", "一目均衡表"], ["vol", "出来高"], ["avgcost", "信用買い方の推定平均取得単価"], ["sellcost", "信用売り方の推定平均売り単価"], ["vprofile", "価格帯別出来高(表示範囲)"], ["avwap_earn", "アンカード VWAP(直近の決算発表から)"], ["avwap_hi", "アンカード VWAP(52週高値から)"], ["avwap_lo", "アンカード VWAP(52週安値から)"], ["perband", "PER バンド(実績 EPS × 過去の PER 分布)"], ["pbrband", "PBR バンド(BPS × 過去の PBR 分布)"], ["earnings", "決算発表日(「決」印)"]];
  const PANE_MENU = [["credit", "信用残(買残・売残)"], ["ratio", "信用倍率"], ["pnl", "推定 信用評価損益率"], ["amount", "信用残の金額"], ["profit", "含み益保有者割合(推定)"], ["rsi", "RSI 14"], ["macd", "MACD 12, 26, 9"], ["stoch", "ストキャスティクス 14, 3"]];
  const IND_COLORS = { ma5: "#2962ff", ma25: "#ff9800", ma75: "#ab47bc", ma200: "#26a69a", bb: "#2962ff", ichimoku: "#e91e63", vol: "#26a69a", avgcost: "#ef5350", sellcost: "#42a5f5", vprofile: "#9e9e9e", avwap_earn: "#f7a600", avwap_hi: "#ec407a", avwap_lo: "#26c6da", perband: "#8d6e63", pbrband: "#78909c", earnings: "#f7a600" };
  // 指数では使えない指標(個別銘柄のデータが要る)
  const STOCK_ONLY_IND = new Set(["avgcost", "sellcost", "perband", "pbrband", "earnings", "avwap_earn"]);
  const COMPARE_COLORS = ["#ff9800", "#ab47bc", "#00bcd4", "#e91e63"];
  const CHART_TYPES = [["candle", "ローソク足", "▮"], ["hollow", "中空ローソク足", "▯"], ["ha", "平均足", "▮"], ["bar", "バー", "⫶"], ["line", "ライン", "╱"], ["area", "エリア", "◺"], ["baseline", "ベースライン", "⫠"]];
  let compareSeries = []; let drawLayer = null; let vpLayer = null; let tradeLayer = null;
  S.compare = [];

  // ---------- ツールバー ----------
  function buildToolbar() {
    const menu = $("#tvTypeMenu");
    menu.innerHTML = CHART_TYPES.map(([k, l, ic]) => `<button type="button" data-type="${k}"><i>${ic}</i>${l}</button>`).join("");
    syncToolbar();
  }
  function syncToolbar() {
    const t = CHART_TYPES.find(([k]) => k === S.set.type) || CHART_TYPES[0];
    $("#tvTypeBtn").innerHTML = `<i>${t[2]}</i> ${t[1]} ▾`;
    $$("[data-type]").forEach((b) => b.classList.toggle("active", b.dataset.type === S.set.type));
    $$("[data-interval]").forEach((b) => b.classList.toggle("active", b.dataset.interval === S.set.interval));
    $$("[data-scale]").forEach((b) => b.classList.toggle("active", Number(b.dataset.scale) === (S.compare.length ? 2 : S.set.scale)));
    $$("[data-toggle='magnet']").forEach((b) => b.classList.toggle("active", !!S.set.magnet));
    $$("[data-toggle='hide']").forEach((b) => b.classList.toggle("active", !!S.set.hideDrawings));
    $("#tvUndo").disabled = !undoStack.length; $("#tvRedo").disabled = !redoStack.length;
    // スマホ幅では右のパネルは画面を覆うので、保存した設定に関わらず閉じた状態から始める
    const side = isNarrow() ? !!S.sideMobile : S.set.sideOpen !== false, bottom = S.set.bottomOpen !== false;
    $(".tvview")?.classList.toggle("side-closed", !side); $(".tvview")?.classList.toggle("bottom-closed", !bottom);
    $$("[data-rail='watch']").forEach((b) => b.classList.toggle("active", side)); $$("[data-rail='bottom']").forEach((b) => b.classList.toggle("active", bottom));
    $("#tvBottomToggle").textContent = bottom ? "▾" : "▴";
    $(".tvview")?.style.setProperty("--bottom-h", `${S.set.bottomH || 300}px`);
  }
  function bindChartUi() {
    const rerender = (keep = true) => { saveSettings(); if (S.cur) renderChart(keep); };
    $$("[data-interval]").forEach((b) => b.addEventListener("click", () => { S.set.interval = b.dataset.interval; rerender(false); }));
    $$("[data-scale]").forEach((b) => b.addEventListener("click", () => { if (S.compare.length) { toast("比較中は % 表示です(比較を外すと戻ります)"); return; } S.set.scale = Number(b.dataset.scale); saveSettings(); chart?.priceScale("right", 0).applyOptions({ mode: S.set.scale }); syncToolbar(); }));
    // 種類のドロップダウン
    const menu = $("#tvTypeMenu");
    $("#tvTypeBtn").addEventListener("click", (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); menu.style.left = `${r.left}px`; menu.style.top = `${r.bottom}px`; menu.hidden = !menu.hidden; });
    menu.addEventListener("click", (e) => { const b = e.target.closest("[data-type]"); if (!b) return; S.set.type = b.dataset.type; menu.hidden = true; rerender(); });
    document.addEventListener("click", (e) => { if (!e.target.closest(".tv-dd")) menu.hidden = true; });
    $("#tvIndBtn").addEventListener("click", openIndModal);
    $("#tvSymbol").addEventListener("click", () => openSymModal("go"));
    $("#tvCompare").addEventListener("click", () => openSymModal("compare"));
    $("#tvUndo").addEventListener("click", undo); $("#tvRedo").addEventListener("click", redo);
    $("#tvFit").addEventListener("click", () => chart?.timeScale().fitContent());
    $("#tvShot").addEventListener("click", () => { if (!chart) return; const c = chart.takeScreenshot(true); c.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `${S.code.replace("@", "")}_${S.set.interval}.png`; a.click(); }); });
    $("#tvFull").addEventListener("click", () => { const el = $(".tvview"); if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen?.().catch(() => el.classList.toggle("pseudo-full")); });
    // 描画ツール
    $$("[data-tool]").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.tool === "clear") { if (!S.drawings.length) return; pushUndo(); S.drawings.length = 0; saveDrawings(); setTool("cursor"); toast("この銘柄の描画を消しました(Ctrl+Z で戻せます)"); return; }
      setTool(S.tool === b.dataset.tool && b.dataset.tool !== "cursor" ? "cursor" : b.dataset.tool);
    }));
    $$("[data-toggle]").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.toggle === "magnet") { S.set.magnet = !S.set.magnet; chart?.applyOptions({ crosshair: { mode: S.set.magnet ? LW.CrosshairMode.Magnet : LW.CrosshairMode.Normal } }); }
      if (b.dataset.toggle === "hide") { S.set.hideDrawings = !S.set.hideDrawings; if (drawLayer) { drawLayer.hidden = S.set.hideDrawings; drawLayer.update(); } }
      saveSettings(); syncToolbar();
    }));
    // 期間・日付へ移動
    $$("[data-range]").forEach((b) => b.addEventListener("click", () => setRange(b.dataset.range)));
    $("#tvGoto").addEventListener("change", (e) => goToDate(e.target.value));
    // 右のパネル・下のパネル
    $$("[data-rail]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.rail;
      if (k === "watch") { if (isNarrow()) S.sideMobile = !S.sideMobile; else S.set.sideOpen = S.set.sideOpen === false; }
      if (k === "detail") { if (isNarrow()) S.sideMobile = true; else S.set.sideOpen = true; requestAnimationFrame(() => $("#symCard")?.scrollIntoView({ block: "start", behavior: "smooth" })); }
      if (k === "bottom") S.set.bottomOpen = S.set.bottomOpen === false;
      saveSettings(); syncToolbar();
    }));
    $("#tvBottomToggle").addEventListener("click", () => { S.set.bottomOpen = S.set.bottomOpen === false; saveSettings(); syncToolbar(); });
    // 下のパネルの高さをドラッグで変える
    const handle = $("#tvBottomResize");
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault(); handle.setPointerCapture(e.pointerId); const y0 = e.clientY, h0 = S.set.bottomOpen === false ? 0 : (S.set.bottomH || 300);
      const move = (ev) => { const h = Math.max(120, Math.min(window.innerHeight * 0.7, h0 + (y0 - ev.clientY))); S.set.bottomH = Math.round(h); S.set.bottomOpen = true; syncToolbar(); };
      const up = () => { handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", up); saveSettings(); };
      handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", up);
    });
    // 時計(東京)
    const tick = () => { const c = $("#tvClock"); if (c) c.textContent = `${new Date().toLocaleTimeString("ja-JP", { timeZone: "Asia/Tokyo" })} (UTC+9)`; };
    tick(); setInterval(tick, 1000);
    bindChartKeys();
  }

  // ---------- キーボード(TradingView と同じ割り当て) ----------
  function bindChartKeys() {
    document.addEventListener("keydown", (e) => {
      if (S.view !== "chart" || !S.cur) return;
      const typing = /input|select|textarea/i.test(document.activeElement?.tagName || "");
      if ($(".modal:not([hidden])")) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z" && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === "y" && !typing) { e.preventDefault(); redo(); return; }
      if (typing || e.ctrlKey || e.metaKey) return;
      if (e.altKey) {
        const map = { t: "trend", h: "hline", j: "ray", v: "vline", f: "fib", r: null };
        if (k === "r") { e.preventDefault(); chart?.timeScale().resetTimeScale(); chart?.priceScale("right", 0).applyOptions({ autoScale: true }); renderChart(false); return; }
        if (map[k]) { e.preventDefault(); setTool(map[k]); }
        return;
      }
      if (e.key === "Escape") { if (S.tool !== "cursor" || S.pending) setTool("cursor"); else if (drawLayer && drawLayer.selected >= 0) { drawLayer.selected = -1; drawLayer.update(); } return; }
      if ((e.key === "Delete" || e.key === "Backspace") && drawLayer && drawLayer.selected >= 0) { e.preventDefault(); pushUndo(); S.drawings.splice(drawLayer.selected, 1); drawLayer.selected = -1; saveDrawings(); return; }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); const ts = chart.timeScale(); const r = ts.getVisibleLogicalRange(); if (!r) return; const d = Math.max(1, Math.round((r.to - r.from) / 8)) * (e.key === "ArrowLeft" ? -1 : 1); ts.setVisibleLogicalRange({ from: r.from + d, to: r.to + d }); return; }
      if (e.key === "+" || e.key === "-") { const ts = chart.timeScale(); const r = ts.getVisibleLogicalRange(); if (!r) return; const c = r.to, w = (r.to - r.from) * (e.key === "+" ? 0.8 : 1.25); ts.setVisibleLogicalRange({ from: c - w, to: c }); return; }
      if (e.key === "/") { e.preventDefault(); openIndModal(); return; }
      if (/^[0-9a-zA-Z]$/.test(e.key) || /[^\x00-\x7f]/.test(e.key)) { e.preventDefault(); openSymModal("go", e.key); }
    });
  }

  // ---------- 期間 ----------
  function setRange(key) {
    const bars = S.bars || []; if (!bars.length || !chart) return;
    if (key === "ALL") { chart.timeScale().fitContent(); return; }
    const last = bars.at(-1).end; const t = new Date(`${last}T00:00:00Z`);
    if (key === "YTD") t.setUTCMonth(0, 1); else { const m = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "5Y": 60 }[key]; t.setUTCMonth(t.getUTCMonth() - m); }
    const from = Math.max(0, barIndexAt(bars, t.toISOString().slice(0, 10)));
    chart.timeScale().setVisibleLogicalRange({ from, to: bars.length - 1 + 4 });
  }
  function goToDate(d) {
    const bars = S.bars || []; if (!d || !bars.length) return;
    const i = Math.max(0, barIndexAt(bars, d)); const r = chart.timeScale().getVisibleLogicalRange(); const w = r ? r.to - r.from : 120;
    chart.timeScale().setVisibleLogicalRange({ from: i - w / 2, to: i + w / 2 });
  }

  // ---------- 描画ツール ----------
  const TOOL_HINT = { trend: "トレンドライン: 始点をクリック", ray: "水平レイ: 始点をクリック", hline: "水平線: 価格をクリック", vline: "垂直線: 日付をクリック", fib: "フィボナッチ: 高値(または安値)をクリック", rect: "長方形: 角をクリック", measure: "計測: 始点をクリック", text: "テキスト: 置く場所をクリック", avwap: "アンカード VWAP: 起点の足をクリック", trade: "売買を記録: 約定した足と価格のあたりをクリック" };
  let undoStack = [], redoStack = [];
  function pushUndo() { undoStack.push(JSON.stringify(S.drawings)); if (undoStack.length > 50) undoStack.shift(); redoStack = []; syncToolbar(); }
  function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(S.drawings)); const prev = JSON.parse(undoStack.pop()); S.drawings.splice(0, S.drawings.length, ...prev); saveDrawings(); }
  function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(S.drawings)); const next = JSON.parse(redoStack.pop()); S.drawings.splice(0, S.drawings.length, ...next); saveDrawings(); }
  function setTool(t) {
    S.tool = t; S.pending = null; if (drawLayer) { drawLayer.preview = null; drawLayer.update(); }
    $$("[data-tool]").forEach((b) => b.classList.toggle("active", b.dataset.tool === t));
    $("#tvChart").classList.toggle("drawing", t !== "cursor");
    const hint = $("#tvHint"); hint.hidden = t === "cursor"; hint.textContent = `${TOOL_HINT[t] || ""}(Esc で中止)`;
  }
  // 古い形式({h:[価格], t:[{a,b}]})の描画を読み替える
  function loadDrawings(code) {
    const v2 = LS.get(`stockrank-draw2-${code}`, null); if (Array.isArray(v2)) return v2;
    const old = LS.get(`stockrank-draw-${code}`, null); const out = [];
    (old?.h || []).forEach((p) => out.push({ type: "hline", a: { t: S.bars?.at(-1)?.time || "2026-01-01", p } }));
    (old?.t || []).forEach((d) => out.push({ type: "trend", a: { t: d.a.time, p: d.a.price }, b: { t: d.b.time, p: d.b.price } }));
    return out;
  }
  function saveDrawings() { LS.set(`stockrank-draw2-${S.code}`, S.drawings); if (drawLayer) { drawLayer.items = S.drawings; drawLayer.update(); } syncToolbar(); }
  // 表示中の足(週足・月足は time=期間の最初の取引日)
  function barIndexAt(rows, date) { let lo = 0, hi = rows.length - 1, ans = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (rows[m].start <= date) { ans = m; lo = m + 1; } else hi = m - 1; } return ans; }
  // 日付 → 足の位置(未来は 1 足ぶんの日数で概算)
  function dateToLogical(d) {
    const bars = S.bars || []; if (!bars.length) return null;
    const last = bars.at(-1);
    if (d <= last.end) { const i = barIndexAt(bars, d); return i < 0 ? 0 : i; }
    const days = (Date.parse(`${d}T00:00:00Z`) - Date.parse(`${last.end}T00:00:00Z`)) / 864e5;
    return bars.length - 1 + days / ({ "1d": 7 / 5, "1w": 7, "1mo": 30.4 }[S.set.interval] || 1.4);
  }
  function dateToX(d) { const l = dateToLogical(d); return l === null || !chart ? null : chart.timeScale().logicalToCoordinate(l); }
  function logicalToDate(l) {
    const bars = S.bars || []; if (!bars.length) return null; const i = Math.round(l);
    if (i <= bars.length - 1) return bars[Math.max(0, i)].time;
    const extra = i - (bars.length - 1); const t = new Date(`${bars.at(-1).end}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + Math.round(extra * ({ "1d": 7 / 5, "1w": 7, "1mo": 30.4 }[S.set.interval] || 1.4)));
    return t.toISOString().slice(0, 10);
  }
  function barsBetween(a, b) { const x = dateToLogical(a), y = dateToLogical(b); return x === null || y === null ? null : Math.round(Math.abs(y - x)); }
  // クリック位置 → {t: 日付, p: 価格}。マグネットなら一番近い OHLC に吸着
  function anchorFrom(param) {
    if (!param.point || !mainSeries) return null;
    const l = chart.timeScale().coordinateToLogical(param.point.x); if (l === null) return null;
    let p = mainSeries.coordinateToPrice(param.point.y); if (p === null) return null;
    const t = logicalToDate(l);
    if (S.set.magnet) { const bar = S.bars[Math.round(l)]; if (bar) p = [bar.o, bar.h, bar.l, bar.c].reduce((best, v) => (Math.abs(v - p) < Math.abs(best - p) ? v : best), bar.c); }
    return { t, p };
  }
  function onChartClick(param) {
    if (!mainSeries || !drawLayer) return;
    if (param.paneIndex && param.paneIndex !== 0) return;
    const a = anchorFrom(param); if (!a) return;
    const tool = param.sourceEvent?.shiftKey && S.tool === "cursor" ? "measure" : S.tool;
    if (tool === "trade") { if (!S.cur?.isIndex) openTradeModal({ date: logicalToDate(chart.timeScale().coordinateToLogical(param.point.x)) || a.t, price: a.p }); setTool("cursor"); return; }
    if (tool === "cursor" && tradeLayer?.visible) { const t = tradeLayer.hit(param.point.x, param.point.y); if (t) { openTradeModal(t); return; } }
    if (tool === "cursor") { const i = drawLayer.hitTest2(param.point.x, param.point.y); drawLayer.selected = i; drawLayer.update(); return; }
    const need = SRDraw.POINTS[tool] || 1;
    if (need === 1 || S.pending) {
      const item = need === 1 ? { type: tool, a } : { type: tool, a: S.pending, b: a };
      if (tool === "text") { const text = prompt("テキスト"); if (!text) { setTool("cursor"); return; } item.text = text; }
      if (tool === "measure") { drawLayer.preview = item; S.pending = null; drawLayer.update(); if (S.tool === "measure") setTool("cursor"); drawLayer.preview = item; drawLayer.update(); return; }
      pushUndo(); S.drawings.push(item); drawLayer.selected = S.drawings.length - 1; saveDrawings(); setTool("cursor");
      return;
    }
    S.pending = a; $("#tvHint").textContent = "終点をクリック(Esc で中止)";
  }
  function onCrosshairDraw(param) {
    if (!drawLayer || !S.pending || !param.point) return;
    const b = anchorFrom(param); if (!b) return;
    const tool = S.tool === "cursor" ? "measure" : S.tool;
    drawLayer.preview = { type: tool, a: S.pending, b }; drawLayer.update();
  }
  // 信用残の観測日を、その日を含む足に載せる(同じ足に複数あれば最後の観測)
  function creditOnBars(est, rows) {
    const map = new Map(); const lastEnd = rows.at(-1)?.end;
    est.rows.forEach((r) => { if (!lastEnd || r.date > lastEnd && S.set.interval === "1d") return; const i = barIndexAt(rows, r.date); if (i >= 0) map.set(rows[i].time, r); });
    return [...map.entries()].map(([time, r]) => ({ time, r }));
  }
  function futureTimes(interval, last, until) {
    const out = []; let d = last; let guard = 0;
    while (guard++ < 400) {
      const t = new Date(`${d}T00:00:00Z`);
      if (interval === "1d") { do t.setUTCDate(t.getUTCDate() + 1); while ([0, 6].includes(t.getUTCDay())); }
      else if (interval === "1w") t.setUTCDate(t.getUTCDate() + 7);
      else { t.setUTCMonth(t.getUTCMonth() + 1); t.setUTCDate(1); }
      d = t.toISOString().slice(0, 10); out.push(d);
      if (d >= until) break;
    }
    return out;
  }

  // ---------- アンカード VWAP・価格帯別出来高・バリュエーションの帯の下ごしらえ ----------
  // 直近の決算発表日の足
  function anchorEarn(bars, cur) { if (cur.isIndex) return null; const ev = earningsEvents(cur.detail).filter((e) => e.date <= bars.at(-1).end).at(-1); return ev ? barIndexAt(bars, ev.date) : null; }
  // 直近 1 年(日足 250 本・週足 52 本・月足 12 本)の高値 / 安値の足
  function anchorExtreme(bars, key) {
    const n = { "1d": 250, "1w": 52, "1mo": 12 }[S.set.interval] || 250; const from = Math.max(0, bars.length - n); let best = from;
    for (let i = from; i < bars.length; i++) if (key === "h" ? bars[i].h > bars[best].h : bars[i].l < bars[best].l) best = i;
    return best;
  }
  // 描画ツールのアンカード VWAP(起点の日付 → 折れ線の点)
  function avwapPoints(t) {
    const bars = S.bars || []; const i0 = barIndexAt(bars, t); if (i0 < 0) return [];
    const key = `${S.code}${S.set.interval}${bars.length}${i0}`; avwapPoints.cache = avwapPoints.cache || new Map();
    if (!avwapPoints.cache.has(key)) { const v = SRAna.anchoredVwap(bars, i0); avwapPoints.cache.set(key, bars.slice(i0).map((r, k) => ({ t: r.time, p: v[i0 + k] }))); if (avwapPoints.cache.size > 40) avwapPoints.cache.clear(); }
    return avwapPoints.cache.get(key);
  }
  function updateProfile() {
    if (!vpLayer || !vpLayer.visible || !S.bars?.length || !chart) { S.vp = null; vpLayer?.update(); return; }
    const r = chart.timeScale().getVisibleLogicalRange(); const n = S.bars.length;
    const from = r ? Math.max(0, Math.floor(r.from)) : Math.max(0, n - 160), to = r ? Math.min(n - 1, Math.ceil(r.to)) : n - 1;
    S.vp = SRAna.volumeProfile(S.bars, from, to, 32); vpLayer.update();
  }
  // 1株あたりの EPS・BPS を「公表された日から有効」な列にする(分割は日足に合わせて調整)
  const addDays = (d, k) => { const t = Date.parse(`${String(d).slice(0, 10)}T00:00:00Z`); return Number.isFinite(t) ? new Date(t + k * 864e5).toISOString().slice(0, 10) : null; };
  function perShareSeries(cur, kind) {
    const d = cur.detail || {}; const byFrom = new Map();
    const put = (from, v) => { const x = num(v); if (!from || x === null) return; byFrom.set(from, x / SRCredit.splitFactor(cur.splits, from)); };
    if (kind === "eps") mergedAnnual(d).rows.forEach((r) => put(normDate(r.announce) || addDays(r.end, 45), r.eps));
    else {
      const fin = d.irbank?.fin; (fin?.periods || []).forEach((p, i) => put(addDays(`${String(p).replace("/", "-")}-28`, 60), fin.values?.bps?.[i]));
      (d.kabutan?.balance || []).forEach((b) => put(normDate(b.announce) || addDays(b.end, 45), b.bps));
    }
    return [...byFrom.entries()].sort().map(([from, value]) => ({ from, value }));
  }

  function renderChart(keepRange) {
    const cur = S.cur; if (!cur) return;
    ensureChart();
    const range = keepRange ? chart.timeScale().getVisibleLogicalRange() : null;
    [mainSeries, ...overlay, ...paneSeries, ...compareSeries].forEach((s) => { if (s) try { chart.removeSeries(s); } catch { /* */ } });
    overlay = []; paneSeries = []; compareSeries = []; mainSeries = null; S.legendSeries = [];
    while (chart.panes().length > 1) chart.removePane(chart.panes().length - 1);
    const interval = S.set.interval;
    const bars = SRInd.aggregate(cur.daily, cur.weekly, interval);
    S.bars = bars; S.barByTime = new Map(bars.map((r, i) => [r.time, i]));
    if (!bars.length) { $("#tvLegend").innerHTML = '<span class="muted">価格データがありません</span>'; return; }
    const shown = S.set.type === "ha" ? SRInd.heikinAshi(bars) : bars;
    const last = bars.at(-1);
    const dec = Math.abs(last.c) >= 1000 ? 0 : Math.abs(last.c) >= 100 ? 1 : 2;
    const priceFormat = { type: "price", precision: dec, minMove: 1 / 10 ** dec };
    const up = UP(), down = DOWN();
    // 主系列
    const t = S.set.type;
    if (t === "hollow") { mainSeries = chart.addSeries(LW.CandlestickSeries, { upColor: "rgba(0,0,0,0)", downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down, priceFormat }); mainSeries.setData(shown.map((r) => ({ time: r.time, open: r.o, high: r.h, low: r.l, close: r.c }))); }
    else if (t === "baseline") { const base = shown.at(Math.max(0, shown.length - 120))?.c ?? last.c; mainSeries = chart.addSeries(LW.BaselineSeries, { baseValue: { type: "price", price: base }, topLineColor: up, bottomLineColor: down, topFillColor1: alpha(up, 0.28), topFillColor2: alpha(up, 0.05), bottomFillColor1: alpha(down, 0.05), bottomFillColor2: alpha(down, 0.28), lineWidth: 2, priceFormat }); mainSeries.setData(shown.map((r) => ({ time: r.time, value: r.c }))); }
    else if (t === "line") { mainSeries = chart.addSeries(LW.LineSeries, { color: css("--accent"), lineWidth: 2, priceFormat }); mainSeries.setData(shown.map((r) => ({ time: r.time, value: r.c }))); }
    else if (t === "area") { mainSeries = chart.addSeries(LW.AreaSeries, { lineColor: css("--accent"), topColor: alpha(css("--accent"), 0.35), bottomColor: alpha(css("--accent"), 0.02), lineWidth: 2, priceFormat }); mainSeries.setData(shown.map((r) => ({ time: r.time, value: r.c }))); }
    else if (t === "bar") { mainSeries = chart.addSeries(LW.BarSeries, { upColor: up, downColor: down, priceFormat }); mainSeries.setData(shown.map((r) => ({ time: r.time, open: r.o, high: r.h, low: r.l, close: r.c }))); }
    else { mainSeries = chart.addSeries(LW.CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false, priceFormat }); mainSeries.setData(shown.map((r) => ({ time: r.time, open: r.o, high: r.h, low: r.l, close: r.c }))); }
    const hidden = new Set(S.set.hiddenInd || []);
    chart.priceScale("right", 0).applyOptions({ mode: S.compare.length ? LW.PriceScaleMode.Percentage : S.set.scale, scaleMargins: { top: 0.08, bottom: S.set.ind.includes("vol") && !hidden.has("vol") ? 0.2 : 0.06 } });
    // 描画(トレンドライン・水平線など)は主系列に付けたプリミティブで描く
    drawLayer = drawLayer || new SRDraw.DrawingLayer({ toX: dateToX, toY: (p) => mainSeries?.priceToCoordinate(p) ?? null, fmt: fmtPrice, color: () => css("--draw"), bars: barsBetween, avwap: avwapPoints });
    mainSeries.attachPrimitive(drawLayer); drawLayer.items = S.drawings; drawLayer.hidden = !!S.set.hideDrawings; drawLayer.selected = -1; drawLayer.preview = null;
    // 自分の売買(買い=赤・売り=青の点、対応する売買を薄い線で結ぶ)
    tradeLayer = tradeLayer || new SRDraw.TradeMarkers({ data: tradeData, toX: dateToX, toY: (p) => mainSeries?.priceToCoordinate(p) ?? null, colors: () => ({ buy: "#e53935", sell: "#1e88e5", ring: css("--tv-bg"), line: css("--tv-text"), win: UP(), loss: DOWN() }) });
    mainSeries.attachPrimitive(tradeLayer); tradeLayer.visible = S.set.showTrades !== false;

    const closes = bars.map((r) => r.c);
    const addLine = (values, color, extra, pane = 0) => { const s = chart.addSeries(LW.LineSeries, lineOpts(color, { priceFormat, ...extra }), pane); s.setData(bars.map((r, i) => (Number.isFinite(values[i]) ? { time: r.time, value: values[i] } : { time: r.time }))); (pane ? paneSeries : overlay).push(s); return s; };
    const ind = S.set.ind.filter((k) => !hidden.has(k) && !(cur.isIndex && STOCK_ONLY_IND.has(k)));
    if (ind.includes("vol")) {
      const v = chart.addSeries(LW.HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", priceLineVisible: false, lastValueVisible: false });
      v.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
      v.setData(bars.map((r) => ({ time: r.time, value: r.v || 0, color: alpha(r.c >= r.o ? up : down, 0.45) }))); overlay.push(v); S.volSeries = v;
    }
    ["ma5", "ma25", "ma75", "ma200"].forEach((k) => { if (ind.includes(k)) addLine(SRInd.sma(closes, Number(k.slice(2))), IND_COLORS[k], { title: "" }); });
    if (ind.includes("bb")) { const b = SRInd.bollinger(closes); const c = css("--bb"); addLine(b.up, c); addLine(b.mid, alpha(c, 0.6), { lineStyle: LW.LineStyle.Dashed }); addLine(b.lo, c); }
    if (ind.includes("ichimoku")) {
      const k = SRInd.ichimoku(bars); const shift = 26; const n = bars.length;
      addLine(k.tenkan, "#e91e63"); addLine(k.kijun, "#1e88e5");
      const fut = (() => { const out = []; let d = last.time; for (let i = 0; i < shift; i++) { const f = futureTimes(interval, d, "0000")[0]; out.push(f); d = f; } return out; })();
      const spanData = (vals) => { const pts = []; for (let i = 0; i < n; i++) { if (!Number.isFinite(vals[i])) continue; const j = i + shift; const time = j < n ? bars[j].time : fut[j - n]; if (time) pts.push({ time, value: vals[i] }); } return pts; };
      [[k.spanA, "#43a047"], [k.spanB, "#ef5350"]].forEach(([vals, c]) => { const s = chart.addSeries(LW.LineSeries, lineOpts(alpha(c, 0.8), { priceFormat })); s.setData(spanData(vals)); overlay.push(s); });
      const ch = chart.addSeries(LW.LineSeries, lineOpts(alpha("#9e9e9e", 0.8), { priceFormat })); ch.setData(bars.slice(shift).map((r, i) => ({ time: bars[i].time, value: r.c }))); overlay.push(ch);
    }
    // 比較(他の銘柄・指数を % で重ねる。価格軸は % 表示になる)
    S.compare.forEach((c, k) => {
      if (!c.bars) return;
      const cb2 = SRInd.aggregate(c.bars, [], interval).filter((r) => r.time >= bars[0].time);
      const s = chart.addSeries(LW.LineSeries, { color: COMPARE_COLORS[k % COMPARE_COLORS.length], lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: c.label });
      s.setData(cb2.map((r) => ({ time: r.time, value: r.c }))); compareSeries.push(s);
    });
    // 信用残を足に載せる
    const cb = creditOnBars(cur.est, bars);
    if (ind.includes("avgcost") && cb.length) {
      const s = chart.addSeries(LW.LineSeries, lineOpts(css("--credit-buy"), { lineStyle: LW.LineStyle.Dotted, lineWidth: 2, lineType: LW.LineType.WithSteps, priceFormat, lastValueVisible: true, title: "買い方平均" }));
      s.setData(cb.filter((x) => num(x.r.buyAvgPrice) !== null && !x.r.warmup).map((x) => ({ time: x.time, value: x.r.buyAvgPrice })));
      overlay.push(s);
    }
    if (ind.includes("sellcost") && cb.length) {
      const s = chart.addSeries(LW.LineSeries, lineOpts(css("--credit-sell"), { lineStyle: LW.LineStyle.Dotted, lineWidth: 2, lineType: LW.LineType.WithSteps, priceFormat, lastValueVisible: true, title: "売り方平均" }));
      s.setData(cb.filter((x) => num(x.r.sellAvgPrice) !== null && !x.r.warmup).map((x) => ({ time: x.time, value: x.r.sellAvgPrice })));
      overlay.push(s);
    }
    // アンカード VWAP(決算発表日・52週高値・52週安値の足から)
    S.avwapLines = {};
    const anchors = { avwap_earn: anchorEarn(bars, cur), avwap_hi: anchorExtreme(bars, "h"), avwap_lo: anchorExtreme(bars, "l") };
    Object.entries(anchors).forEach(([k, i0]) => {
      if (!ind.includes(k) || i0 === null || i0 < 0) return;
      const v = SRAna.anchoredVwap(bars, i0); S.avwapLines[k] = v;
      addLine(v, IND_COLORS[k], { lineWidth: 2, lastValueVisible: true, title: { avwap_earn: "VWAP 決算", avwap_hi: "VWAP 高値", avwap_lo: "VWAP 安値" }[k] });
    });
    // PER・PBR バンド(実績の1株あたり × 過去の倍率の 10/50/90% 点)
    S.bands = {};
    [["perband", "eps", "PER"], ["pbrband", "bps", "PBR"]].forEach(([k, kind, label]) => {
      if (!ind.includes(k) || cur.isIndex) return;
      const band = SRAna.valuationBand(bars, perShareSeries(cur, kind), [0.1, 0.5, 0.9], priceRowsForCredit(cur)); if (!band) return; S.bands[k] = { ...band, label };
      band.levels.forEach((lv, j) => addLine(band.values.map((x) => (x ? x * lv.mult : NaN)), alpha(IND_COLORS[k], j === 1 ? 0.95 : 0.6), { lineType: LW.LineType.WithSteps, lineStyle: j === 1 ? LW.LineStyle.Solid : LW.LineStyle.Dashed, lineWidth: j === 1 ? 2 : 1, lastValueVisible: true, title: `${label} ${lv.mult.toFixed(label === "PER" ? 1 : 2)}倍` }));
    });
    // 価格帯別出来高(表示している範囲で計算し直す)
    if (!vpLayer) vpLayer = new SRDraw.VolumeProfile({ profile: () => S.vp, toY: (p) => mainSeries?.priceToCoordinate(p) ?? null, colors: () => ({ up: UP(), down: DOWN(), poc: css("--warn") }) });
    mainSeries.attachPrimitive(vpLayer); vpLayer.visible = ind.includes("vprofile"); updateProfile();
    // 決算発表日(株探の決算・stockAI の決算発表)をローソク足の下に印で出す
    if (ind.includes("earnings")) {
      const marks = new Map();
      earningsEvents(cur.detail).forEach((e) => { const i = barIndexAt(bars, e.date); if (i < 0 || e.date > last.end) return; marks.set(bars[i].time, e); });
      if (marks.size) LW.createSeriesMarkers(mainSeries, [...marks.entries()].sort().map(([time, e]) => ({ time, position: "belowBar", color: css("--warn"), shape: "arrowUp", text: "決", size: 0.6, id: e.date })));
      S.earnMarks = marks;
    } else S.earnMarks = new Map();
    // サブチャート
    let pane = 0; const paneKinds = [];
    const addPaneLine = (p, data, color, extra = {}) => { const s = chart.addSeries(LW.LineSeries, lineOpts(color, { lineWidth: 1.5, lastValueVisible: true, ...extra }), p); s.setData(data); paneSeries.push(s); return s; };
    const pctFmt = { type: "custom", formatter: (v) => `${(v).toFixed(1)}%`, minMove: 0.1 };
    for (const k of S.set.panes) {
      if (["credit", "ratio", "pnl", "amount"].includes(k) && !cb.length) continue;
      if (cur.isIndex && ["pnl", "amount", "profit"].includes(k)) continue;
      pane++; paneKinds.push(k);
      if (k === "rsi") { const s = addPaneLine(pane, bars.map((r, i) => { const v = SRInd.rsi(closes)[i]; return Number.isFinite(v) ? { time: r.time, value: v } : { time: r.time }; }), "#7e57c2", { title: "RSI" }); [30, 70].forEach((lv) => s.createPriceLine({ price: lv, color: css("--tv-grid2"), lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false })); }
      if (k === "macd") {
        const m = SRInd.macd(closes);
        const hs = chart.addSeries(LW.HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
        hs.setData(bars.map((r, i) => (Number.isFinite(m.hist[i]) ? { time: r.time, value: m.hist[i], color: alpha(m.hist[i] >= 0 ? up : down, 0.6) } : { time: r.time }))); paneSeries.push(hs);
        addPaneLine(pane, bars.map((r, i) => (Number.isFinite(m.line[i]) ? { time: r.time, value: m.line[i] } : { time: r.time })), "#2962ff", { title: "MACD" });
        addPaneLine(pane, bars.map((r, i) => (Number.isFinite(m.signal[i]) ? { time: r.time, value: m.signal[i] } : { time: r.time })), "#ff6d00", { title: "Signal" });
      }
      if (k === "stoch") { const st = SRInd.stochastic(bars); const s = addPaneLine(pane, bars.map((r, i) => (Number.isFinite(st.k[i]) ? { time: r.time, value: st.k[i] } : { time: r.time })), "#2962ff", { title: "%K" }); addPaneLine(pane, bars.map((r, i) => (Number.isFinite(st.d[i]) ? { time: r.time, value: st.d[i] } : { time: r.time })), "#ff6d00", { title: "%D" }); [20, 80].forEach((lv) => s.createPriceLine({ price: lv, color: css("--tv-grid2"), lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false })); }
      if (k === "credit") {
        const shareFmt = { type: "volume" };
        addPaneLine(pane, cb.filter((x) => num(x.r.buy) !== null).map((x) => ({ time: x.time, value: x.r.buy })), css("--credit-buy"), { title: "買残", priceFormat: shareFmt, lineType: LW.LineType.WithSteps });
        addPaneLine(pane, cb.filter((x) => num(x.r.sell) !== null).map((x) => ({ time: x.time, value: x.r.sell })), css("--credit-sell"), { title: "売残", priceFormat: shareFmt, lineType: LW.LineType.WithSteps });
      }
      if (k === "ratio") { const s = addPaneLine(pane, cb.filter((x) => num(x.r.ratio) !== null).map((x) => ({ time: x.time, value: x.r.ratio })), "#ffb300", { title: "信用倍率", lineType: LW.LineType.WithSteps, priceFormat: { type: "price", precision: 2, minMove: 0.01 } }); s.createPriceLine({ price: 1, color: css("--tv-grid2"), lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: "1倍" }); }
      if (k === "pnl") {
        const s = addPaneLine(pane, cb.filter((x) => num(x.r.buyPnl) !== null).map((x) => ({ time: x.time, value: x.r.buyPnl * 100, color: x.r.warmup ? alpha(css("--credit-buy"), 0.3) : undefined })), css("--credit-buy"), { title: "買い方", priceFormat: pctFmt });
        addPaneLine(pane, cb.filter((x) => num(x.r.sellPnl) !== null).map((x) => ({ time: x.time, value: x.r.sellPnl * 100 })), css("--credit-sell"), { title: "売り方", priceFormat: pctFmt });
        s.createPriceLine({ price: 0, color: css("--tv-grid2"), lineWidth: 1, axisLabelVisible: false });
        [-20, -10].forEach((lv) => s.createPriceLine({ price: lv, color: alpha(css("--down"), 0.35), lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: `${lv}%` }));
      }
      if (k === "profit") {
        const pr = ensureProfit(cur);
        if (pr) {
          const s = addPaneLine(pane, bars.map((r) => { const v = pr.byDate.get(r.end) ?? pr.byDate.get(r.time); return num(v) === null ? { time: r.time } : { time: r.time, value: v * 100, color: r.end < pr.warmDate ? alpha("#26a69a", 0.3) : undefined }; }), "#26a69a", { title: "含み益", priceFormat: pctFmt });
          [50, 80, 20].forEach((lv) => s.createPriceLine({ price: lv, color: lv === 50 ? css("--tv-grid2") : alpha("#26a69a", 0.4), lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: lv !== 50, title: lv === 50 ? "" : `${lv}%` }));
        }
      }
      if (k === "amount") {
        const okuFmt = { type: "custom", formatter: (v) => `${v.toFixed(Math.abs(v) >= 100 ? 0 : 1)}億`, minMove: 0.1 };
        addPaneLine(pane, cb.filter((x) => num(x.r.buyAmount) !== null).map((x) => ({ time: x.time, value: x.r.buyAmount / 1e8 })), css("--credit-buy"), { title: "買残金額", priceFormat: okuFmt, lineType: LW.LineType.WithSteps });
        addPaneLine(pane, cb.filter((x) => num(x.r.sellAmount) !== null).map((x) => ({ time: x.time, value: x.r.sellAmount / 1e8 })), css("--credit-sell"), { title: "売残金額", priceFormat: okuFmt, lineType: LW.LineType.WithSteps });
      }
    }
    const panes = chart.panes();
    panes.forEach((p, i) => p.setStretchFactor(i === 0 ? Math.max(3, (panes.length - 1) * 1.1) : 1));
    $("#tvChart").dataset.panes = String(panes.length);
    S.paneKinds = paneKinds;
    syncToolbar();
    if (range) chart.timeScale().setVisibleLogicalRange(range);
    else {
      const n = bars.length; const show = { "1d": 160, "1w": 156, "1mo": 120 }[interval];
      const extra = 6;
      chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - show), to: n + extra });
    }
    renderLegend(null);
    requestAnimationFrame(renderPaneLegends);
  }

  // ---------- 凡例(左上: 銘柄と OHLC、指標ごとの行。TradingView のように 👁 と ✕) ----------
  function indValues(i) {
    const bars = S.bars; const key = `${S.code}${S.set.interval}${bars.length}`;
    if (S.legendCache?.key !== key) { const closes = bars.map((b) => b.c); const bb = SRInd.bollinger(closes); S.legendCache = { key, ...Object.fromEntries(["ma5", "ma25", "ma75", "ma200"].map((m) => [m, SRInd.sma(closes, Number(m.slice(2)))])), bb }; }
    const c = S.legendCache;
    const out = { ma5: fmtPrice(c.ma5[i]), ma25: fmtPrice(c.ma25[i]), ma75: fmtPrice(c.ma75[i]), ma200: fmtPrice(c.ma200[i]), bb: `${fmtPrice(c.bb.up[i])} ${fmtPrice(c.bb.mid[i])} ${fmtPrice(c.bb.lo[i])}`, vol: vol(bars[i]?.v) };
    Object.entries(S.avwapLines || {}).forEach(([k, v]) => { if (Number.isFinite(v[i])) out[k] = `${fmtPrice(v[i])}(${pct(bars[i].c / v[i] - 1)})`; });
    Object.entries(S.bands || {}).forEach(([k, b]) => { const x = b.values[i]; out[k] = x ? `${(bars[i].c / x).toFixed(b.label === "PER" ? 1 : 2)}倍${i === bars.length - 1 && b.percentile !== null ? `(${b.n}本の分布で下から ${Math.round(b.percentile * 100)}%)` : ""}` : "—"; });
    if (S.vp) out.vprofile = `POC ${fmtPrice(S.vp.pocPrice)} · 70%帯 ${fmtPrice(S.vp.val)}〜${fmtPrice(S.vp.vah)}`;
    return out;
  }
  function renderLegend(time) {
    const bars = S.bars || []; if (!bars.length) return;
    let i = time ? S.barByTime.get(time) : bars.length - 1; if (i === undefined) i = bars.length - 1;
    const r = bars[i], p = bars[i - 1];
    const chg = p ? r.c - p.c : null, ch = p ? r.c / p.c - 1 : null; const k = cls(chg);
    const row = S.cur.row;
    const iv = { "1d": "1日", "1w": "1週", "1mo": "1か月" }[S.set.interval];
    const hidden = new Set(S.set.hiddenInd || []); const vals = indValues(i);
    const indRows = S.set.ind.filter((key) => !(S.cur.isIndex && STOCK_ONLY_IND.has(key))).map((key) => {
      const label = (IND_MENU.find(([x]) => x === key) || [key, key])[1].replace("移動平均 ", "MA ").replace("ボリンジャーバンド 20, 2σ", "BB 20 2");
      const short = { avwap_earn: "AVWAP 決算発表から", avwap_hi: "AVWAP 52週高値から", avwap_lo: "AVWAP 52週安値から", perband: "PER バンド", pbrband: "PBR バンド", vprofile: "価格帯別出来高", avgcost: "信用買い方 平均単価", sellcost: "信用売り方 平均単価", earnings: "決算発表日" }[key];
      const v = vals[key] ? ` <b style="color:${IND_COLORS[key]}">${vals[key]}</b>` : "";
      return `<div class="lg-ind ${hidden.has(key) ? "off" : ""}"><span>${esc(short || label)}</span>${hidden.has(key) ? "" : v}<span class="lg-btns"><button type="button" data-lg-eye="${key}" title="表示/非表示">👁</button><button type="button" data-lg-del="${key}" title="外す">✕</button></span></div>`;
    }).join("");
    const cmp = S.compare.map((c, n) => { const rr = c.bars ? c.bars.filter((b) => b.d <= r.end).at(-1) : null; return `<div class="lg-ind"><span style="color:${COMPARE_COLORS[n % COMPARE_COLORS.length]}">● ${esc(c.label)}</span> <b>${rr ? fmtPrice(rr.c) : "—"}</b><span class="lg-btns"><button type="button" data-lg-cmp="${n}" title="比較を外す">✕</button></span></div>`; }).join("");
    // その足の時点の最新の信用残
    let cr = null; for (const x of S.cur.est.rows) { if (x.date <= r.end) cr = x; else break; }
    const crLine = cr && S.cur.isIndex ? `<div class="lg-line lg-credit"><em>信用残 ${esc(S.cur.creditLabel)} ${esc(cr.date)}</em> <span>買残 <b class="cb">${fmt(cr.buy)}</b></span> <span>売残 <b class="cs">${fmt(cr.sell)}</b></span> <span>倍率 <b>${fmt(cr.ratio, 2)}</b></span></div>` : cr ? `<div class="lg-line lg-credit"><em>信用 ${esc(cr.date)}</em> <span>買残 <b class="cb">${fmt(cr.buy)}</b></span> <span>売残 <b class="cs">${fmt(cr.sell)}</b></span> <span>倍率 <b>${fmt(cr.ratio, 2)}</b></span> <span>買残金額 <b>${oku(cr.buyAmount)}</b></span> <span>推定損益 買 <b class="${cls(cr.buyPnl)}">${pct(cr.buyPnl)}</b> / 売 <b class="${cls(cr.sellPnl)}">${pct(cr.sellPnl)}</b>${cr.warmup ? ' <small title="履歴の最初の半年は推定が不安定">(参考)</small>' : ""}</span></div>` : "";
    const myTrades = S.cur.isIndex ? [] : tradesFor(S.code);
    const barTrades = myTrades.filter((t) => t.date >= r.start && t.date <= r.end);
    const trLine = myTrades.length ? `<div class="lg-ind ${S.set.showTrades === false ? "off" : ""}"><span>売買の記録(${myTrades.length}件)</span>${barTrades.length && S.set.showTrades !== false ? ` ${barTrades.map((t) => `<b style="color:${t.side === "buy" ? "#e53935" : "#1e88e5"}">${t.side === "buy" ? "買" : "売"} ${fmt(t.qty)}株 @${fmtPrice(t.price)}</b>`).join(" ")}` : ""}<span class="lg-btns"><button type="button" data-lg-trades title="表示/非表示">👁</button></span></div>` : "";
    const ev = S.earnMarks?.get(r.time);
    const evLine = ev ? `<div class="lg-line lg-earn"><em>決算発表 ${esc(ev.date)}</em> <b>${esc(ev.period || "")}</b>${ev.sales !== null && ev.sales !== undefined ? ` <span>売上高 ${mil(ev.sales)}</span>` : ""}${ev.op !== null && ev.op !== undefined ? ` <span>営業利益 ${mil(ev.op)}${ev.opYoy !== null && ev.opYoy !== undefined ? `(${pct(ev.opYoy)})` : ""}</span>` : ""}${ev.react5 !== null && ev.react5 !== undefined ? ` <span>発表後5日 <b class="${cls(ev.react5)}">${pct(ev.react5)}</b></span>` : ""}</div>` : "";
    const title = S.cur.isIndex ? `${esc(S.cur.idx.name)} · ${iv} · ${esc(S.cur.idx.symbol)}` : `${esc(row?.name || "")} · ${iv} · 東証`;
    $("#tvLegend").innerHTML = `<div class="lg-line lg-head"><strong>${title}</strong> <span>始<b class="${k}">${fmtPrice(r.o)}</b></span><span>高<b class="${k}">${fmtPrice(r.h)}</b></span><span>安<b class="${k}">${fmtPrice(r.l)}</b></span><span>終<b class="${k}">${fmtPrice(r.c)}</b></span>${chg === null ? "" : `<b class="${k}">${chg >= 0 ? "+" : ""}${fmtPrice(chg)} (${pct(ch, 2)})</b>`} <small>${esc(r.start === r.end ? r.start : `${r.start}〜${r.end}`)}</small></div>${indRows}${trLine}${cmp}${evLine}${crLine}`;
  }
  // 凡例のボタン(👁 / ✕)
  function bindLegend() {
    $("#tvLegend").addEventListener("click", (e) => {
      const eye = e.target.closest("[data-lg-eye]"), del = e.target.closest("[data-lg-del]"), cmp = e.target.closest("[data-lg-cmp]");
      if (e.target.closest("[data-lg-trades]")) { S.set.showTrades = S.set.showTrades === false; }
      else if (eye) { const k = eye.dataset.lgEye; const h = new Set(S.set.hiddenInd || []); h.has(k) ? h.delete(k) : h.add(k); S.set.hiddenInd = [...h]; }
      else if (del) { S.set.ind = S.set.ind.filter((x) => x !== del.dataset.lgDel); }
      else if (cmp) { S.compare.splice(Number(cmp.dataset.lgCmp), 1); }
      else return;
      saveSettings(); renderChart(true);
    });
    $("#tvPaneLegends").addEventListener("click", (e) => {
      const del = e.target.closest("[data-pane-del]"); if (!del) return;
      S.set.panes = S.set.panes.filter((x) => x !== del.dataset.paneDel); saveSettings(); renderChart(true);
    });
  }
  // サブチャートの左上に名前(TradingView と同じ位置)。各段の高さから位置を出す
  function renderPaneLegends() {
    const box = $("#tvPaneLegends"); if (!box || !chart) return;
    const panes = chart.panes(); let y = 0; const out = [];
    const label = (k) => (PANE_MENU.find(([x]) => x === k) || [k, k])[1];
    panes.forEach((p, i) => { if (i > 0) out.push(`<div class="pane-lg" style="top:${y + 4}px"><span>${esc(label(S.paneKinds?.[i - 1]))}</span><button type="button" data-pane-del="${S.paneKinds?.[i - 1]}" title="外す">✕</button></div>`); y += p.getHeight() + 1; });
    box.innerHTML = out.join("");
  }
  function onCrosshair(param) { if (!S.cur) return; renderLegend(param?.time !== undefined ? timeKey(param.time) : null); onCrosshairDraw(param); }

  // ---------- 銘柄検索・比較(TradingView のダイアログ) ----------
  let symModalMode = "go", symSel = 0, symKind = "all";
  function openSymModal(mode, first = "") {
    symModalMode = mode; symSel = 0;
    $("#symModalTitle").textContent = mode === "compare" ? "比較する銘柄・指数を追加" : "銘柄・指数を検索";
    const m = $("#symModal"); m.hidden = false; const input = $("#symModalInput"); input.value = first; input.focus(); drawSymList();
  }
  function closeModals() { $$(".modal").forEach((m) => { m.hidden = true; }); }
  function symList() {
    const q = $("#symModalInput").value.trim().toLowerCase();
    const idx = S.indexPages.map((p) => ({ code: `@${p.id}`, name: p.name, sub: p.symbol, kind: "index", close: p.stats?.last, chg: p.stats?.chg1d }));
    const st = S.preds.map((r) => ({ code: r.code, name: r.name, sub: r.industry || "", kind: "stock", close: r.close, chg: r.change1d }));
    return [...idx, ...st].filter((x) => (symKind === "all" || x.kind === symKind) && (!q || x.code.toLowerCase().replace("@", "").startsWith(q) || `${x.name} ${x.sub}`.toLowerCase().includes(q))).slice(0, 80);
  }
  function drawSymList() {
    const list = symList(); symSel = Math.min(symSel, Math.max(0, list.length - 1));
    $$("[data-symkind]").forEach((b) => b.classList.toggle("active", b.dataset.symkind === symKind));
    $("#symModalList").innerHTML = list.map((x, i) => `<button type="button" class="sym-row ${i === symSel ? "sel" : ""}" data-pick="${esc(x.code)}"><b>${esc(x.code.replace("@", ""))}</b><span>${esc(x.name)}<small>${esc(x.sub)}</small></span><em class="kind ${x.kind}">${x.kind === "index" ? "指数" : "株式"}</em><span class="num">${fmtPrice(x.close)}</span><span class="num ${cls(x.chg)}">${pct(x.chg, 2)}</span></button>`).join("") || '<p class="muted pad">見つかりません</p>';
    $("#symModalList .sel")?.scrollIntoView({ block: "nearest" });
  }
  async function pickSymbol(code) {
    closeModals();
    if (symModalMode === "go") { goChart(code); return; }
    if (S.compare.some((c) => c.code === code) || code === S.code) return;
    let bars = null, label = code;
    if (code.startsWith("@")) { const p = S.idxById.get(code.slice(1)); bars = (p?.points || []).map((a) => ({ d: a[0], o: a[1], h: a[2], l: a[3], c: a[4], v: a[5] })); label = p?.name || code; }
    else { const dec = SRData.decodeChart(await SRData.chartDoc(code).catch(() => null)); const first = dec.daily[0]?.d || "9999"; bars = [...dec.weekly.filter((r) => r.d < first), ...dec.daily]; label = `${code} ${S.byCode.get(code)?.name || ""}`; }
    S.compare.push({ code, label, bars }); renderChart(true); toast(`${label} を比較に追加しました(価格軸は % 表示)`);
  }
  // ---------- インジケーターのダイアログ ----------
  function openIndModal() { const m = $("#indModal"); m.hidden = false; const input = $("#indModalInput"); input.value = ""; input.focus(); drawIndList(); }
  function drawIndList() {
    const q = $("#indModalInput").value.trim().toLowerCase();
    const groups = [["チャートに重ねる", IND_MENU, "ind"], ["サブチャート(下に段を追加)", PANE_MENU, "pane"]];
    $("#indModalList").innerHTML = groups.map(([g, list, kind]) => { const items = list.filter(([, l]) => !q || l.toLowerCase().includes(q)); if (!items.length) return ""; return `<h4>${g}</h4>${items.map(([k, l]) => { const on = (kind === "ind" ? S.set.ind : S.set.panes).includes(k); return `<button type="button" class="ind-row ${on ? "on" : ""}" data-ind-pick="${kind}:${k}"><span class="chk">${on ? "✓" : ""}</span>${esc(l)}</button>`; }).join("")}`; }).join("") || '<p class="muted pad">見つかりません</p>';
  }
  function bindModals() {
    $$(".modal").forEach((m) => m.addEventListener("click", (e) => { if (e.target === m || e.target.closest("[data-close]")) closeModals(); }));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $(".modal:not([hidden])")) { e.stopPropagation(); closeModals(); } }, true);
    const input = $("#symModalInput");
    input.addEventListener("input", () => { symSel = 0; drawSymList(); });
    input.addEventListener("keydown", (e) => {
      const list = symList();
      if (e.key === "ArrowDown") { e.preventDefault(); symSel = Math.min(list.length - 1, symSel + 1); drawSymList(); }
      if (e.key === "ArrowUp") { e.preventDefault(); symSel = Math.max(0, symSel - 1); drawSymList(); }
      if (e.key === "Enter" && list[symSel]) { e.preventDefault(); pickSymbol(list[symSel].code); }
    });
    $("#symModalList").addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) pickSymbol(b.dataset.pick); });
    $$("[data-symkind]").forEach((b) => b.addEventListener("click", () => { symKind = b.dataset.symkind; drawSymList(); input.focus(); }));
    $("#indModalInput").addEventListener("input", drawIndList);
    $("#indModalList").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ind-pick]"); if (!b) return; const [kind, k] = b.dataset.indPick.split(":");
      if (kind === "ind") S.set.ind = S.set.ind.includes(k) ? S.set.ind.filter((x) => x !== k) : [...S.set.ind, k];
      else S.set.panes = S.set.panes.includes(k) ? S.set.panes.filter((x) => x !== k) : PANE_MENU.map(([x]) => x).filter((x) => x === k || S.set.panes.includes(x));
      saveSettings(); drawIndList(); if (S.cur) renderChart(true);
    });
  }

  // =====================================================================
  // 銘柄カード(右下)
  // =====================================================================
  function renderSymCard() {
    const cur = S.cur; const box = $("#symCard"); if (!cur || !box) return;
    if (cur.isIndex) {
      const p = cur.idx, st = p.stats || {}, cr = cur.est.rows.at(-1);
      box.innerHTML = `<div class="sc-head"><div><b>${esc(p.name)}</b><small>${esc(p.symbol)} · ${esc(p.kind || "")}</small></div><button type="button" class="star-btn ${S.favs.has(cur.code) ? "on" : ""}" data-fav-card title="お気に入り">★</button></div>
        <div class="sc-price"><strong>${fmtPrice(st.last)}</strong><span class="${cls(st.chg1d)}">${pct(st.chg1d, 2)}</span><small>${esc(st.date || "")}</small></div>
        <dl class="sc-kv"><div><dt>20日</dt><dd class="${cls(st.chg20d)}">${pct(st.chg20d)}</dd></div><div><dt>年初来</dt><dd class="${cls(st.chgYtd)}">${pct(st.chgYtd)}</dd></div>
        <div><dt>52週高値から</dt><dd class="${cls(st.fromHigh52)}">${pct(st.fromHigh52)}</dd></div><div><dt>RSI 14</dt><dd>${fmt(st.rsi14, 1)}</dd></div>
        ${cr ? `<div><dt>信用倍率</dt><dd>${fmt(cr.ratio, 2)}倍</dd></div><div><dt>買残 / 売残</dt><dd><small>${fmt(cr.buy)} / ${fmt(cr.sell)}</small></dd></div>` : ""}</dl>
        ${cr ? `<p class="foot">信用残: ${esc(cur.creditLabel)}(${esc(cr.date)})</p>` : ""}`;
      $("[data-fav-card]", box).addEventListener("click", () => { const c = cur.code; if (S.favs.has(c)) S.favs.delete(c); else S.favs.add(c); LS.set("stockrank-favs", [...S.favs]); renderSymCard(); renderWatch(); });
      return;
    }
    const r = cur.row || {}; const last = cur.daily.at(-1) || {}; const prev = cur.daily.at(-2) || {};
    const chg = last.c != null && prev.c != null ? last.c - prev.c : null;
    const sec = cur.detail?.irbank?.security || {};
    const cr = cur.est.rows.at(-1);
    const shares = num(sec.issued_shares);
    const d = cur.detail || {}; const { rows: annual, forecast } = mergedAnnual(d); const lastA = annual.at(-1);
    const bal = (d.kabutan?.balance || []).filter((b) => num(b.bps) !== null).at(-1); const price = last.c ?? r.close;
    const ratio = (a, b) => { const x = num(a), y = num(b); return x === null || y === null || y <= 0 ? null : x / y; };
    const dps = num(forecast?.dps) ?? num(lastA?.dps); const lastEv = earningsEvents(d).at(-1);
    box.innerHTML = `<div class="sc-head"><div><b>${esc(r.name || cur.code)}</b><small>${esc(cur.code)} · ${esc(r.market || sec.market || "")} · ${esc(r.industry || sec.industry || "")}</small></div><button type="button" class="star-btn ${S.favs.has(cur.code) ? "on" : ""}" data-fav-card title="お気に入り">★</button></div>
      <div class="sc-price"><strong>${fmtPrice(last.c ?? r.close)}</strong><span class="${cls(chg)}">${chg === null ? "" : `${chg >= 0 ? "+" : ""}${fmtPrice(chg)} (${pct(chg / prev.c, 2)})`}</span><small>${esc(last.d || "")}</small></div>
      <dl class="sc-kv"><div><dt>時価総額</dt><dd>${shares && last.c ? oku(shares * last.c) : "—"}</dd></div><div><dt>売買代金順位</dt><dd>${r.rank ? `#${r.rank}` : "—"}</dd></div>
      <div><dt>信用倍率</dt><dd>${cr ? `${fmt(cr.ratio, 2)}倍` : "—"}</dd></div><div><dt>買残 / 売残</dt><dd>${cr ? `${oku(cr.buyAmount)} / ${oku(cr.sellAmount)}` : "—"}</dd></div>
      <div><dt>推定 買い方損益</dt><dd class="${cr ? cls(cr.buyPnl) : ""}">${cr ? pct(cr.buyPnl) : "—"}</dd></div><div><dt>推定 売り方損益</dt><dd class="${cr ? cls(cr.sellPnl) : ""}">${cr ? pct(cr.sellPnl) : "—"}</dd></div>
      <div title="日足と出来高から取得コストの分布を追い、今の株価より安く買った人の割合を推定(発行済株式数で回転を数える)"><dt>含み益保有者(推定)</dt><dd>${(() => { const pr = ensureProfit(cur); return pr && num(pr.last) !== null ? `${Math.round(pr.last * 100)}%` : "—"; })()}</dd></div><div title="取得コストの分布の重心(moomoo の「平均約定価格」に当たる)"><dt>平均取得価格(推定)</dt><dd>${(() => { const pr = ensureProfit(cur); return pr && num(pr.avg) !== null ? `${fmtPrice(pr.avg)}<small class="${cls(price && pr.avg ? price / pr.avg - 1 : null)}"> ${pct(price && pr.avg ? price / pr.avg - 1 : null)}</small>` : "—"; })()}</dd></div><div><dt>&nbsp;</dt><dd><small>${(() => { const pr = ensureProfit(cur); return pr?.last >= 0.8 ? "大半が含み益(利食い売りが出やすい)" : pr?.last <= 0.2 ? "大半が含み損(戻り売りが出やすい)" : ""; })()}</small></dd></div></dl>
      ${(() => { const pr = ensureProfit(cur); return pr ? `<p class="foot">含み益保有者: ${esc(pr.basis)}</p>` : ""; })()}
      <dl class="sc-kv"><div><dt>PER(会社予想)</dt><dd>${ratio(price, forecast?.eps) === null ? "—" : `${ratio(price, forecast.eps).toFixed(1)}倍`}</dd></div><div><dt>PBR(実績)</dt><dd>${ratio(price, bal?.bps) === null ? "—" : `${ratio(price, bal.bps).toFixed(2)}倍`}</dd></div>
      <div><dt>配当利回り</dt><dd>${dps !== null && price ? `${(dps / price * 100).toFixed(2)}%` : "—"}</dd></div><div><dt>1株配当</dt><dd>${dps === null ? "—" : `${fmtPrice(dps)}円${forecast ? "(予)" : ""}`}</dd></div>
      <div><dt>直近の通期</dt><dd>${lastA ? `${esc(lastA.period)} 営業益 ${mil(lastA.op)}` : "—"}</dd></div><div><dt>今期 会社予想 営業益</dt><dd>${forecast ? `${mil(forecast.op)}<small class="${cls(yoyOf(forecast.op, lastA?.op))}"> ${pct(yoyOf(forecast.op, lastA?.op))}</small>` : "—"}</dd></div>
      <div><dt>直近の決算発表</dt><dd>${lastEv ? esc(lastEv.date) : "—"}</dd></div><div><dt>&nbsp;</dt><dd><small>${lastEv ? esc(lastEv.period || "") : ""}</small></dd></div></dl>
      <p class="foot">金額は百万円。予想は会社予想(株探)。</p>
      <div class="sc-links"><a href="https://kabutan.jp/stock/?code=${esc(cur.code)}" target="_blank" rel="noopener noreferrer">株探</a><a href="https://irbank.net/${esc(cur.code)}" target="_blank" rel="noopener noreferrer">IRBANK</a><a href="https://www.tradingview.com/chart/?symbol=TSE%3A${esc(cur.code)}" target="_blank" rel="noopener noreferrer">TradingView</a></div>`;
    $("[data-fav-card]", box).addEventListener("click", () => { const c = cur.code; if (S.favs.has(c)) S.favs.delete(c); else S.favs.add(c); LS.set("stockrank-favs", [...S.favs]); renderSymCard(); renderWatch(); });
  }

  // =====================================================================
  // 下段のタブ(信用残・株探/IRBANK の企業データ)
  // =====================================================================
  const BOTTOM_TABS = [["credit", "信用残・金額・評価損益"], ["trades", "売買記録"], ["inst", "空売り・貸借・大量保有"], ["risk", "感応度・リスク"], ["progress", "決算進捗"], ["perf", "業績"], ["quarter", "四半期"], ["fin", "財務"], ["ind", "指標"], ["val", "株価指標"], ["div", "配当"], ["seg", "セグメント"], ["peers", "競合"], ["earn", "決算発表"], ["quality", "財務の質"], ["edinet", "有報"], ["people", "人的資本"], ["profile", "会社情報"], ["saved", "株探・IRBANK 保存"]];
  function renderBottom() {
    const tabs = $("#bottomTabs"); const cur = S.cur;
    const set = cur?.isIndex ? INDEX_TABS : BOTTOM_TABS; const kind = cur?.isIndex ? "index" : "stock";
    if (tabs.dataset.built !== kind) {
      tabs.innerHTML = set.map(([k, l]) => `<button type="button" role="tab" data-btab="${k}">${l}</button>`).join("");
      if (!tabs.dataset.built) tabs.addEventListener("click", (e) => { const b = e.target.closest("[data-btab]"); if (!b) return; if (S.cur?.isIndex) S.set.indexTab = b.dataset.btab; else S.set.bottomTab = b.dataset.btab; saveSettings(); renderBottom(); });
      tabs.dataset.built = kind;
    }
    const active = cur?.isIndex ? (INDEX_TABS.some(([k]) => k === S.set.indexTab) ? S.set.indexTab : "istats") : S.set.bottomTab;
    $$("[data-btab]").forEach((b) => b.classList.toggle("active", b.dataset.btab === active));
    const body = $("#bottomBody"); if (!cur) return;
    miniCharts.forEach((c) => { try { c.remove(); } catch { /* */ } }); miniCharts = []; pendingMini = [];
    const mountMini = () => { const list = pendingMini; pendingMini = []; list.forEach(([id, build]) => { const el = document.getElementById(id); if (el) try { build(el); } catch (e) { console.error(e); } }); };
    if (cur.isIndex) {
      try { body.innerHTML = ({ istats: tabIdxStats, supply: tabSupply, mcredit: tabMarketCredit, flows: tabFlows, breadth: tabBreadth, msaved: tabMarketSaved }[active])(cur); } catch (e) { console.error(e); body.innerHTML = `<p class="muted pad">表示できませんでした: ${esc(e.message)}</p>`; }
      $$("[data-savedsrc]", body).forEach((b) => b.addEventListener("click", () => { S.savedSrc = b.dataset.savedsrc; S.irPage = null; renderBottom(); }));
      $$("[data-irpage]", body).forEach((b) => b.addEventListener("click", () => { S.irPage = b.dataset.irpage; renderBottom(); }));
      $$("[data-load-universe]", body).forEach((b) => b.addEventListener("click", loadUniverse));
      mountMini();
      return;
    }
    const fn = { credit: tabCredit, trades: tabTrades, inst: tabInst, risk: tabRisk, progress: tabProgress, quality: tabQuality, perf: tabPerf, quarter: tabQuarter, fin: tabFin, ind: tabInd, val: tabVal, div: tabDiv, seg: tabSeg, peers: tabPeers, earn: tabEarn, edinet: tabEdinet, people: tabPeople, profile: tabProfile, saved: tabSaved }[S.set.bottomTab] || tabCredit;
    const d = cur.detail || {};
    try { body.innerHTML = fn(d, cur); } catch (e) { console.error(e); body.innerHTML = `<p class="muted pad">表示できませんでした: ${esc(e.message)}</p>`; }
    $$("[data-method]", body).forEach((b) => b.addEventListener("click", () => { S.set.creditMethod = b.dataset.method; saveSettings(); computeEst(cur); renderChart(true); renderSymCard(); renderBottom(); }));
    $$("[data-csv]", body).forEach((b) => b.addEventListener("click", () => creditCsv(cur)));
    $$("[data-group]", body).forEach((b) => b.addEventListener("click", () => { S.finGroup = b.dataset.group; renderBottom(); }));
    $$("[data-indcat]", body).forEach((b) => b.addEventListener("click", () => { S.indCat = b.dataset.indcat; renderBottom(); }));
    $$("[data-irpage]", body).forEach((b) => b.addEventListener("click", () => { S.irPage = b.dataset.irpage; renderBottom(); }));
    $$("[data-savedsrc]", body).forEach((b) => b.addEventListener("click", () => { S.savedSrc = b.dataset.savedsrc; S.irPage = null; renderBottom(); }));
    $$("[data-code]", body).forEach((b) => b.addEventListener("click", () => goChart(b.dataset.code)));
    $$("[data-load-universe]", body).forEach((b) => b.addEventListener("click", loadUniverse));
    $$("[data-expby]", body).forEach((b) => b.addEventListener("click", () => { S.expBy = b.dataset.expby; renderBottom(); }));
    $$("[data-progkey]", body).forEach((b) => b.addEventListener("click", () => { S.progKey = b.dataset.progkey; renderBottom(); }));
    $$("[data-trade-add]", body).forEach((b) => b.addEventListener("click", () => openTradeModal()));
    $$("[data-trade-edit]", body).forEach((b) => b.addEventListener("click", () => openTradeModal(S.trades.find((t) => t.id === b.dataset.tradeEdit))));
    $$("[data-trade-csv]", body).forEach((inp) => inp.addEventListener("change", () => { if (inp.files[0]) importTradesCsv(inp.files[0]); }));
    $$("[data-trade-export]", body).forEach((b) => b.addEventListener("click", () => download("stockrank_trades.csv", SRTrades.toCsv(S.trades))));
    mountMini();
  }
  // 下段の小さなチャート(タブを描き直すたびに作り直す)
  let miniCharts = [], pendingMini = [];
  function mini(id, height, build) {
    pendingMini.push([id, (el) => {
      const c = LW.createChart(el, { autoSize: true, ...chartTheme(), localization: { locale: "ja-JP", dateFormat: "yyyy/MM/dd" }, leftPriceScale: { visible: false, borderColor: css("--tv-border") }, handleScroll: false, handleScale: false });
      miniCharts.push(c); build(c); c.timeScale().fitContent();
    }]);
    return `<div id="${id}" class="mini-chart" style="height:${height}px"></div>`;
  }
  // 全銘柄の株価・信用残(ランキングと同じ読み込み)。相対力の順位・市場の騰落に使う
  async function loadUniverse() {
    if (S.rankData) return S.rankData;
    toast("全銘柄の株価・信用残を読み込んでいます…");
    S.rankData = await loadRankData(); await refreshRank();
    renderBottom(); return S.rankData;
  }
  const empty = (msg) => `<div class="empty">${esc(msg)}</div>`;
  const INDEX_TABS = [["istats", "指数の統計"], ["supply", "市場の需給"], ["mcredit", "市場の信用残"], ["flows", "投資部門別売買"], ["breadth", "騰落・業種"], ["msaved", "株探・IRBANK 保存(市場)"]];
  function tabIdxStats(cur) {
    const p = cur.idx; const st = p.stats || {};
    const item = (l, v, n = "") => `<div><dt>${l}</dt><dd>${v}</dd>${n ? `<small>${n}</small>` : ""}</div>`;
    const grid = `<dl class="metrics">${[
      item("終値", fmtPrice(st.last), esc(st.date || "")), item("前日比", pctCell(st.chg1d, 2)), item("5日", pctCell(st.chg5d)), item("20日", pctCell(st.chg20d)), item("60日", pctCell(st.chg60d)), item("1年(250日)", pctCell(st.chg250d)), item("年初来", pctCell(st.chgYtd)),
      item("52週高値", fmtPrice(st.high52), `高値から ${pct(st.fromHigh52)}`), item("52週安値", fmtPrice(st.low52)), item("最高値から", pctCell(st.fromPeak)), item("1年の最大下落", pctCell(st.maxDd250)),
      item("ボラティリティ 20日", pct(st.vol20).replace("+", ""), `60日 ${pct(st.vol60).replace("+", "")} · 250日 ${pct(st.vol250).replace("+", "")}`), item("ATR 14", fmtPrice(st.atr14)), item("RSI 14", fmt(st.rsi14, 1)),
      item("25日線乖離", pctCell(st.ma25dev)), item("75日線乖離", pctCell(st.ma75dev)), item("200日線乖離", pctCell(st.ma200dev)),
    ].join("")}</dl>`;
    const names = Object.fromEntries(S.indexPages.map((x) => [x.id, x.name]));
    const corr = p.corr60 ? `<div class="row-head"><h3>他の指数との相関(日次リターン)</h3></div><div class="table-wrap"><table class="grid"><thead><tr><th>相手</th>${Object.keys(p.corr60).map((k) => `<th>${esc(names[k] || k)}</th>`).join("")}</tr></thead><tbody><tr><th>60日</th>${Object.values(p.corr60).map((v) => `<td>${fmt(v, 2)}</td>`).join("")}</tr>${p.corr250 ? `<tr><th>250日</th>${Object.keys(p.corr60).map((k) => `<td>${fmt(p.corr250[k], 2)}</td>`).join("")}</tr>` : ""}</tbody></table></div>` : "";
    const seas = (p.seasonality || []).length ? `<div class="row-head"><h3>月ごとの騰落(季節性)</h3><small>2020年以降の各月の平均リターンと上昇した割合</small></div><div class="table-wrap"><table class="grid"><thead><tr><th></th>${p.seasonality.map((m) => `<th>${m.month}月</th>`).join("")}</tr></thead><tbody><tr><th>平均</th>${p.seasonality.map((m) => `<td>${pctCell(m.avg)}</td>`).join("")}</tr><tr><th>上昇した割合</th>${p.seasonality.map((m) => `<td>${num(m.win) === null ? "—" : `${Math.round(m.win * 100)}%`}</td>`).join("")}</tr><tr><th>年数</th>${p.seasonality.map((m) => `<td>${m.n ?? "—"}</td>`).join("")}</tr></tbody></table></div>` : "";
    return `<div class="row-head"><h3>${esc(p.name)}(${esc(p.symbol)})</h3><small>${esc(p.kind || "")} · 日足 ${fmt(p.points?.length)}本(${esc(p.points?.[0]?.[0] || "")}〜)</small></div>${grid}${corr}${seas}`;
  }
  function creditTable(rows, title, note) {
    if (!rows.length) return "";
    let prev = null; const list = rows.map((r) => { const o = { ...r, bc: prev && r.buy !== null && prev.buy !== null ? r.buy - prev.buy : null, sc: prev && r.sell !== null && prev.sell !== null ? r.sell - prev.sell : null }; prev = r; return o; });
    return `<div class="row-head"><h3>${esc(title)}(${rows.length}回)</h3><small>${esc(note)}</small></div><div class="table-wrap tall"><table class="grid"><thead><tr><th>申込日</th><th>売残</th><th>前回比</th><th>買残</th><th>前回比</th><th>信用倍率</th><th>出典</th></tr></thead><tbody>${list.slice().reverse().map((r) => `<tr><th>${esc(r.date)}</th><td>${fmt(r.sell)}</td><td>${diffCell(r.sc)}</td><td>${fmt(r.buy)}</td><td>${diffCell(r.bc)}</td><td>${fmt(r.ratio ?? (r.buy && r.sell ? r.buy / r.sell : null), 2)}</td><td><small>${esc(r.source || "")}</small></td></tr>`).join("")}</tbody></table></div>`;
  }
  function tabMarketCredit(cur) {
    if (!S.market) return empty("読み込み中…");
    const whole = SRCredit.mergeSources(ARCHIVE_SOURCES.map(([k, label]) => [S.marketSaved?.[k]?.margin, `${label}(東証全体)`]));
    const agg = cur.creditAgg || [];
    const last = agg.at(-1);
    const cards = last ? `<div class="cards"><article><span>買残(対象銘柄合計)</span><strong>${fmt(last.buy)}<small>株</small></strong><em>${esc(last.date)} · 4週 ${pct(SRCredit.changeOver(agg, "buy", 4))}</em></article><article><span>売残(対象銘柄合計)</span><strong>${fmt(last.sell)}<small>株</small></strong><em>4週 ${pct(SRCredit.changeOver(agg, "sell", 4))}</em></article><article><span>信用倍率(対象銘柄合計)</span><strong>${fmt(last.ratio, 2)}<small>倍</small></strong><em>${esc(String(last.n || ""))}銘柄</em></article></div>` : "";
    // 東証全体は JPX の信用取引現在高(毎日の取得)を使う。無いときだけ 2026-10 までの株探・IRBANK の保存分を出す
    const jpx = jpxMarginSection();
    const saved = jpx ? "" : whole.length ? creditTable(whole, "東証全体の信用残(株探・IRBANK 保存・2026-10 まで)", "取得元のページの表から取り出した値。単位は取得元のまま") : `<div class="empty">東証全体の信用残(JPX の信用取引現在高)を読み込めませんでした。<br><small>GitHub Actions の「Institutional data」が平日に取得しています。Actions の実行結果を確認してください。</small></div>`;
    return `${cards}${jpx}${saved}
      ${creditTable(agg, "stockAI 対象銘柄(約400)の信用残の合計", `〜2026-09 は週次、2026-09-25 申込分からは JPX の日次。東証全体ではない。${Object.entries(CREDIT_ERRATA).map(([d, t]) => `${d} は ${t}`).join(" / ")}`)}
      <p class="foot">チャートの「信用残」「信用倍率」サブチャートは、${esc(cur.creditLabel || "")}の値です。指数の値 × 株数 は金額にならないため、指数では金額・評価損益率は出しません(対象銘柄合計の推定評価損益率は「ランキング・信用」ページ)。</p>`;
  }
  // JPX の信用取引現在高(東京・名古屋の全体。2002 年から週次)
  function jpxMarginSection() {
    const rows = (S.instMarket?.margin || []).filter((r) => num(r.buy) !== null);
    if (!rows.length) return "";
    const l = rows.at(-1); const wk = (k, w) => SRCredit.changeOver(rows, k, w);
    const negShare = num(l.buyNegShares) !== null && l.buy ? l.buyNegShares / l.buy : null;
    const cards = `<div class="cards"><article><span>東証全体 買残(金額)</span><strong>${oku(l.buyAmount)}<small>円</small></strong><em>${esc(l.date)} 申込分 · ${fmt(l.buy / 1e6, 0)}百万株 · 4週 ${pct(wk("buyAmount", 4))}</em></article>
      <article><span>東証全体 売残(金額)</span><strong>${oku(l.sellAmount)}<small>円</small></strong><em>${fmt(l.sell / 1e6, 0)}百万株 · 4週 ${pct(wk("sellAmount", 4))}</em></article>
      <article><span>信用倍率(株数 / 金額)</span><strong>${fmt(l.ratio, 2)}<small>倍</small></strong><em>金額ベース ${l.sellAmount ? (l.buyAmount / l.sellAmount).toFixed(2) : "—"}倍</em></article>
      <article><span>買残のうち一般信用</span><strong>${negShare === null ? "—" : `${(negShare * 100).toFixed(1)}<small>%</small>`}</strong><em>一般信用は期日が無い(長く持たれやすい)</em></article></div>`;
    const chart = mini("miniJpxMargin", 220, (c) => {
      const okuF = { type: "custom", formatter: (v) => `${(v / 1e12).toFixed(2)}兆`, minMove: 1e9 };
      const b = c.addSeries(LW.LineSeries, { color: css("--credit-buy"), lineWidth: 2, title: "買残金額", priceFormat: okuF }); b.setData(rows.filter((r) => num(r.buyAmount) !== null).map((r) => ({ time: r.date, value: r.buyAmount })));
      const s2 = c.addSeries(LW.LineSeries, { color: css("--credit-sell"), lineWidth: 2, title: "売残金額", priceFormat: okuF }); s2.setData(rows.filter((r) => num(r.sellAmount) !== null).map((r) => ({ time: r.date, value: r.sellAmount })));
      const r2 = c.addSeries(LW.LineSeries, { color: "#ffb300", lineWidth: 1, priceScaleId: "left", title: "信用倍率", priceFormat: { type: "price", precision: 2, minMove: 0.01 } }); r2.setData(rows.filter((r) => num(r.ratio) !== null).map((r) => ({ time: r.date, value: r.ratio })));
      c.applyOptions({ leftPriceScale: { visible: true } });
    });
    let prev = null;
    const list = rows.map((r) => { const o = { ...r, bc: prev && prev.buyAmount ? r.buyAmount - prev.buyAmount : null, sc: prev && prev.sellAmount ? r.sellAmount - prev.sellAmount : null }; prev = r; return o; });
    const table = `<div class="table-wrap tall"><table class="grid"><thead><tr><th>申込日</th><th>売残(株)</th><th>売残金額</th><th>前週比</th><th>買残(株)</th><th>買残金額</th><th>前週比</th><th>信用倍率</th><th>買残 制度</th><th>買残 一般</th></tr></thead><tbody>${list.slice().reverse().slice(0, 260).map((r) => `<tr><th>${esc(r.date)}</th><td>${fmt(r.sell)}</td><td>${oku(r.sellAmount)}</td><td class="${cls(r.sc)}">${r.sc === null ? "—" : oku(r.sc)}</td><td>${fmt(r.buy)}</td><td>${oku(r.buyAmount)}</td><td class="${cls(r.bc)}">${r.bc === null ? "—" : oku(r.bc)}</td><td>${fmt(r.ratio, 2)}</td><td>${fmt(r.buyStdShares)}</td><td>${fmt(r.buyNegShares)}</td></tr>`).join("")}</tbody></table></div>`;
    return `<div class="row-head"><h3>東証全体の信用取引残高(JPX)</h3><small>東京・名古屋の合計 · ${rows.length}週(${esc(rows[0].date)}〜)· 指数のチャートの信用残サブチャートもこの値</small></div>${cards}${chart}${table}`;
  }
  const FLOW_LABELS = { foreigners: "海外投資家", individuals: "個人", individuals_cash: "個人(現金)", individuals_margin: "個人(信用)", proprietary: "自己(証券会社)", trust_banks: "信託銀行", investment_trusts: "投資信託", business_cos: "事業法人", life_nonlife: "生保・損保", city_regional_banks: "都銀・地銀", total: "合計" };
  // JPX から積み増した投資部門別売買(二市場の金額・億円)
  function jpxFlowsSection() {
    const weeks = (S.instMarket?.investor || []).filter((w) => w.totals); if (!weeks.length) return "";
    const tops = ["海外投資家", "個人", "自己", "証券会社"].filter((k) => weeks.some((w) => w.totals[k] !== undefined));
    const subs = ["個人(現金)", "個人(信用)", "投資信託", "事業法人", "信託銀行", "生保・損保", "都銀・地銀等", "その他法人等", "その他金融機関"].filter((k) => weeks.some((w) => w.subs?.[k] !== undefined));
    const v = (x) => (num(x) === null ? "—" : `${x >= 0 ? "+" : ""}${fmt(x, 0)}`);
    let cumF = 0, cumI = 0; const cum = weeks.map((w) => { cumF += w.totals["海外投資家"] || 0; cumI += w.totals["個人"] || 0; return { time: w.weekEnd, f: cumF, i: cumI }; });
    const chart = weeks.length > 2 ? mini("miniFlows", 200, (c) => {
      const pf = { type: "custom", formatter: (x) => `${Math.round(x).toLocaleString("ja-JP")}億`, minMove: 1 };
      const a = c.addSeries(LW.LineSeries, { color: "#2962ff", lineWidth: 2, title: "海外投資家(累積)", priceFormat: pf }); a.setData(cum.map((x) => ({ time: x.time, value: x.f })));
      const b = c.addSeries(LW.LineSeries, { color: "#ff9800", lineWidth: 2, title: "個人(累積)", priceFormat: pf }); b.setData(cum.map((x) => ({ time: x.time, value: x.i })));
      a.createPriceLine({ price: 0, color: css("--tv-grid2"), lineWidth: 1, axisLabelVisible: false });
    }) : "";
    return `<div class="row-head"><h3>投資部門別 売買の差引(JPX・二市場・億円)</h3><small>${weeks.length}週(${esc(weeks[0].weekEnd)}〜)。毎週の公表を積み増しています</small></div>${chart}
      <div class="table-wrap tall"><table class="grid"><thead><tr><th>週</th>${tops.map((k) => `<th>${esc(k)}</th>`).join("")}${subs.map((k) => `<th>${esc(k)}</th>`).join("")}</tr></thead><tbody>${weeks.slice().reverse().map((w) => `<tr><th>${esc(w.weekEnd)}</th>${tops.map((k) => `<td class="${cls(w.totals[k])}">${v(w.totals[k])}</td>`).join("")}${subs.map((k) => `<td class="${cls(w.subs?.[k])}">${v(w.subs?.[k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  function tabFlows() {
    const f = S.market?.flows; const weeks = f?.weeks || [];
    const jpx = jpxFlowsSection();
    if (!weeks.length) return jpx || empty("投資部門別売買のデータはありません。");
    const keys = Object.keys(FLOW_LABELS).filter((k) => weeks.some((w) => w[k] !== undefined));
    const lastFs = weeks.at(-1)?.weekEnd || "";
    const table = `<div class="table-wrap"><table class="grid"><thead><tr><th>週</th>${keys.map((k) => `<th>${FLOW_LABELS[k]}</th>`).join("")}<th>売買代金</th><th>公表</th></tr></thead><tbody>${weeks.slice().reverse().map((w) => `<tr><th>${esc(w.weekEnd)}</th>${keys.map((k) => `<td class="${cls(w[k])}">${num(w[k]) === null ? "—" : `${w[k] >= 0 ? "+" : ""}${fmt(w[k], 0)}`}</td>`).join("")}<td>${fmt(w.totalValue)}</td><td><small>${esc(w.availableFrom || "")}</small></td></tr>`).join("")}</tbody></table></div>`;
    // JPX の表(stock_rank が毎日取得)があればそちらが本体。stockAI 側の表は取得を stock_rank に移したので更新が止まっている
    if (jpx) return `${jpx}<details class="panel-details"><summary>stockAI 側の表(${esc(lastFs)} で更新停止・参考)</summary><p class="foot">${esc(f.unit || "")} · ${esc(f.source || "")}。投資部門別の取得は stock_rank(JPX から毎週)に一本化しました。</p>${table}</details>`;
    return `<div class="row-head"><h3>投資部門別 株式売買状況(差引き = 買い − 売り)</h3><small>${esc(f.unit || "")} · ${esc(f.source || "")}</small></div>${table}`;
  }
  function tabBreadth() {
    const b = S.market?.breadth; const secs = (S.market?.sectors || []).slice().sort((x, y) => (num(y.chg20d) ?? -9) - (num(x.chg20d) ?? -9));
    if (!b) return empty("騰落のデータはありません。");
    const pc = (v) => (num(v) === null ? "—" : `${Math.round(v * 100)}%`);
    return `<div class="cards"><article><span>値上がり / 値下がり</span><strong>${fmt(b.advancers)} / ${fmt(b.decliners)}</strong><em>${esc(b.date)} · ${fmt(b.n)}銘柄(stockAI 対象)</em></article><article><span>25日線より上</span><strong>${pc(b.above25)}</strong><em>75日線 ${pc(b.above75)} · 200日線 ${pc(b.above200)}</em></article><article><span>52週 高値更新 / 安値更新</span><strong>${fmt(b.newHigh52)} / ${fmt(b.newLow52)}</strong><em>20日騰落の中央値 ${pct(b.medianChg20d)}</em></article></div>
      <div class="row-head"><h3>業種別(20日騰落の順)</h3></div><div class="table-wrap"><table class="grid"><thead><tr><th>業種</th><th>銘柄数</th><th>1日</th><th>5日</th><th>20日</th><th>25日線より上</th></tr></thead><tbody>${secs.map((x) => `<tr><th>${esc(x.industry)}</th><td>${fmt(x.n)}</td><td>${pctCell(x.chg1d)}</td><td>${pctCell(x.chg5d)}</td><td>${pctCell(x.chg20d)}</td><td>${pc(x.above25)}</td></tr>`).join("")}</tbody></table></div>`;
  }
  function tabMarketSaved() {
    const saved = S.marketSaved || {};
    return tabSaved({}, { archives: saved, credit: [], code: "market" });
  }
  const seg = (items, cur, attr) => `<div class="seg">${items.map(([k, l]) => `<button type="button" data-${attr}="${esc(k)}" class="${k === cur ? "active" : ""}">${esc(l)}</button>`).join("")}</div>`;

  function tabCredit(d, cur) {
    const est = cur.est; const rows = est.rows;
    if (!rows.length) return empty("この銘柄の信用残の履歴はありません。");
    const last = rows.at(-1); const wk = (key, w) => SRCredit.changeOver(rows, key, w);
    const card = (label, value, sub, c = "") => `<article><span>${label}</span><strong class="${c}">${value}</strong><em>${sub}</em></article>`;
    const cards = `<div class="cards">
      ${card("信用倍率", `${fmt(last.ratio, 2)}<small>倍</small>`, `${esc(last.date)} 申込分`)}
      ${card("信用買残", `${fmt(last.buy)}<small>株</small>`, `金額 ${oku(last.buyAmount)}円 · 4週 ${pct(wk("buy", 4))}`)}
      ${card("信用売残", `${fmt(last.sell)}<small>株</small>`, `金額 ${oku(last.sellAmount)}円 · 4週 ${pct(wk("sell", 4))}`)}
      ${card("推定 買い方評価損益率", pct(last.buyPnl), `推定平均取得単価 ${fmtPrice(last.buyAvgPrice === null ? null : last.buyAvgPrice * last.priceFactor)}円`, cls(last.buyPnl))}
      ${card("推定 売り方評価損益率", pct(last.sellPnl), `推定平均売り単価 ${fmtPrice(last.sellAvgPrice === null ? null : last.sellAvgPrice * last.priceFactor)}円`, cls(last.sellPnl))}
      ${card("買残 ÷ 20日平均出来高", `${fmt(last.buyDays, 1)}<small>日分</small>`, `売残 ${fmt(last.sellDays, 1)}日分`)}
      ${(() => { const pr = ensureProfit(cur); if (!pr || num(pr.last) === null) return ""; const px = cur.daily.at(-1)?.c; const gap = px && pr.avg ? px / pr.avg - 1 : null;
        return card("含み益保有者割合(推定)", `${(pr.last * 100).toFixed(1)}<small>%</small>`, `株主全体の平均取得価格 ${fmtPrice(pr.avg)}円(現在値 ${pct(gap)})· ${esc(pr.lastDate || "")}`, pr.last >= 0.5 ? "up" : "down"); })()}
    </div>`;
    const methods = seg([["fifo6m", "先入れ先出し+6か月期日"], ["avg", "移動平均法"]], est.method, "method");
    const sources = [...new Set(rows.map((r) => r.source).filter(Boolean))];
    const table = `<div class="table-wrap tall"><table class="grid"><thead><tr><th>申込日</th><th>終値</th><th>売残(株)</th><th>前回比</th><th>買残(株)</th><th>前回比</th><th>信用倍率</th><th>売残金額</th><th>買残金額</th><th>買−売 金額</th><th>推定 買い方<br>評価損益率</th><th>推定 売り方<br>評価損益率</th><th title="その申込日の、株主全体のうち含み益の人の割合(推定)">含み益<br>保有者</th><th>買い方<br>推定取得単価</th><th title="株主全体の平均取得価格(推定)">平均<br>取得価格</th><th>買残/出来高</th><th>出典</th></tr></thead><tbody>${(() => { cur._pr = ensureProfit(cur); return ""; })()}${[...rows, ...(cur.errata || []).map((r) => ({ ...r, errata: CREDIT_ERRATA[r.date] }))].sort((a, b) => (a.date < b.date ? 1 : -1)).map((r) => r.errata ? `<tr class="errata"><th>${esc(r.date)}</th><td>—</td><td>${fmt(r.sell)}</td><td>—</td><td>${fmt(r.buy)}</td><td>—</td><td>${fmt(r.ratio, 2)}</td><td colspan="9" class="left">⚠ ${esc(r.errata)}</td><td><small>${esc(r.source || "")}</small></td></tr>` : `<tr class="${r.warmup ? "warm" : ""}"><th>${esc(r.date)}</th><td>${fmtPrice(r.closeRaw)}</td><td>${fmt(r.sell)}</td><td>${diffCell(r.sellChg)}</td><td>${fmt(r.buy)}</td><td>${diffCell(r.buyChg)}</td><td>${fmt(r.ratio, 2)}</td><td>${oku(r.sellAmount)}</td><td>${oku(r.buyAmount)}</td><td class="${cls(r.netAmount)}">${oku(r.netAmount)}</td><td class="${cls(r.buyPnl)}">${pct(r.buyPnl)}</td><td class="${cls(r.sellPnl)}">${pct(r.sellPnl)}</td><td>${(() => { const v = profitAt(cur._pr, r.date).ratio; return num(v) === null ? "—" : `${(v * 100).toFixed(1)}%`; })()}</td><td>${fmtPrice(r.buyAvgPrice === null ? null : r.buyAvgPrice * r.priceFactor)}</td><td>${fmtPrice(profitAt(cur._pr, r.date).avg)}</td><td>${fmt(r.buyDays, 1)}日</td><td><small>${esc(r.source || "")}</small></td></tr>`).join("")}</tbody></table></div>`;
    return `${cards}${creditExpiry(cur)}<div class="row-head"><h3>信用残の全履歴(${rows.length}回)</h3>${methods}<button type="button" class="btn" data-csv>CSV で保存</button></div>${table}
      <p class="foot">金額 = 残高 × 申込日の終値(実際の株価。分割前は分割前の株価)。推定評価損益率は残高の増減と期間 VWAP から取得コストを追った推定値で、薄い行は履歴の最初の半年(推定が不安定)。${est.unadjusted ? "この銘柄の信用残は株式分割で未調整と判定したので、分割比率で揃えて計算しています。" : ""}出典: ${esc(sources.join(" / "))}(〜2026-09 は週次、2026-09-25 申込分から JPX の日次)。${(cur.errata || []).length ? ` ⚠ の行は ${esc(cur.errata.map((r) => r.date).join("・"))} の公表ミスで、前回比・金額・評価損益率の計算から外しています。` : ""}</p>`;
  }
  function creditCsv(cur) {
    const head = ["申込日", "終値", "売残", "売残前回比", "買残", "買残前回比", "信用倍率", "売残金額(円)", "買残金額(円)", "推定買い方評価損益率", "推定売り方評価損益率", "含み益保有者割合(推定)", "買い方推定取得単価", "平均取得価格(株主全体・推定)", "買残/20日出来高", "出典", "推定方法"];
    const pr = ensureProfit(cur);
    const lines = [csvLine(head), ...cur.est.rows.map((r) => csvLine([r.date, r.closeRaw, r.sell, r.sellChg, r.buy, r.buyChg, r.ratio?.toFixed(4), Math.round(r.sellAmount ?? 0), Math.round(r.buyAmount ?? 0), r.buyPnl?.toFixed(5), r.sellPnl?.toFixed(5), profitAt(pr, r.date).ratio?.toFixed(4) ?? "", r.buyAvgPrice === null ? "" : (r.buyAvgPrice * r.priceFactor).toFixed(2), profitAt(pr, r.date).avg?.toFixed(1) ?? "", r.buyDays?.toFixed(2), r.source, cur.est.method]))];
    download(`${cur.code}_credit.csv`, lines.join("\n"));
  }

  // ---------- 信用期日の到来予定(推定) ----------
  // 先入れ先出しで残った建玉に「建てた日 + 6か月」の期日を当てて集計する。制度信用の買い方は期日までに返済(売り)、
  // 売り方は買い戻しが要るので、期日が集中する月は需給の節目になりやすい
  function fifoEst(cur) {
    if (cur.est.method === "fifo6m") return cur.est;
    if (!cur.estFifo) cur.estFifo = SRCredit.estimateCredit(cur.credit, priceRowsForCredit(cur), cur.splits, { method: "fifo6m" });
    return cur.estFifo;
  }
  function expiryWithin(est, price, days) {
    const last = est.rows.at(-1); if (!last) return null;
    const first = est.rows[0]?.date; const lim = addDays(last.date, days);
    const sum = (lots) => {
      const known = (lots || []).filter((l) => l.built !== first && l.shares > 0); const total = (lots || []).reduce((p, l) => p + (l.shares > 0 ? l.shares : 0), 0);
      const g = SRCredit.expirySchedule(known, price, last.date, "week").filter((x) => x.first <= lim);
      const sh = g.reduce((p, x) => p + x.shares, 0), cost = g.reduce((p, x) => p + x.cost, 0);
      return { shares: sh, amount: price === null ? null : sh * price, share: total ? sh / total : null, avgPrice: sh ? cost / sh : null, pnl: cost ? sh * price / cost - 1 : null, unknown: (lots || []).filter((l) => l.built === first).reduce((p, l) => p + l.shares, 0) };
    };
    return { buy: sum(est.buyLots), sell: sum(est.sellLots), asOf: last.date };
  }
  function creditExpiry(cur) {
    const est = fifoEst(cur); const last = est.rows.at(-1); if (!last || cur.isIndex) return "";
    const price = cur.daily.at(-1)?.c ?? last.close; if (price === null) return "";
    const by = S.expBy === "week" ? "week" : "month"; const first = est.rows[0]?.date;
    const B = SRCredit.expirySchedule(est.buyLots, price, last.date, by, first), Sx = SRCredit.expirySchedule(est.sellLots, price, last.date, by, first);
    const w = expiryWithin(est, price, 91);
    const keys = [...new Set([...B, ...Sx].map((g) => g.key))].sort();
    const bk = new Map(B.map((g) => [g.key, g])), sk = new Map(Sx.map((g) => [g.key, g]));
    const card = (label, x, side) => `<article><span>${label}</span><strong>${oku(x.amount)}<small>円</small></strong><em>${fmt(x.shares)}株 · ${side}残の ${x.share === null ? "—" : `${Math.round(x.share * 100)}%`} · 推定${side === "買" ? "取得" : "売り"}単価 ${fmtPrice(x.avgPrice)}円 · <b class="${cls(side === "買" ? x.pnl : -x.pnl)}">${side === "買" ? pct(x.pnl) : pct(x.pnl === null ? null : -x.pnl)}</b></em></article>`;
    const cell = (g, side) => (g ? `<td>${fmt(g.shares)}</td><td>${oku(g.amount)}</td><td>${fmtPrice(g.avgPrice)}</td><td class="${cls(side === "b" ? g.pnl : -g.pnl)}">${side === "b" ? pct(g.pnl) : pct(g.pnl === null ? null : -g.pnl)}</td>` : "<td>—</td><td>—</td><td>—</td><td>—</td>");
    return `<div class="row-head"><h3>信用期日の到来予定(推定)</h3>${seg([["month", "月ごと"], ["week", "週ごと"]], by, "expby")}<small>${esc(last.date)} 申込分の残高から</small></div>
      <div class="cards">${card("3か月以内に期日を迎える買い建玉", w.buy, "買")}${card("3か月以内に期日を迎える売り建玉", w.sell, "売")}</div>
      ${barSvg(B.slice(0, 14).map((g) => ({ label: by === "week" ? g.key.slice(5) : g.key.slice(2).replace("-", "."), value: g.amount === null ? null : g.amount / 1e8 })), "期日を迎える買い建玉の金額(億円)")}
      <div class="table-wrap"><table class="grid"><thead><tr><th rowspan="2">${by === "week" ? "週(金曜)" : "月"}</th><th colspan="4">買い建玉(返済売りの候補)</th><th colspan="4">売り建玉(買い戻しの候補)</th></tr><tr><th>株数</th><th>金額</th><th>推定取得単価</th><th>評価損益</th><th>株数</th><th>金額</th><th>推定売り単価</th><th>評価損益</th></tr></thead><tbody>${keys.map((k) => `<tr><th>${esc(k)}</th>${cell(bk.get(k), "b")}${cell(sk.get(k), "s")}</tr>`).join("") || '<tr><td colspan="9" class="muted">期日が分かる建玉はありません</td></tr>'}</tbody></table></div>
      <p class="foot">推定です。週ごとの残高の増減しか分からないため、増えた分を「その週に建った」、減った分を「古い建玉から返済された」とみなし(先入れ先出し)、建てた日 + 6か月(182日)を期日としています。期日を過ぎても残っている分は、期日の終値で乗り換えたとみなして次の期日に送っています。一般信用(期日なし・無期限)と制度信用の区別はできません。評価損益は現在値(${fmtPrice(price)}円)での値。履歴の最初の残高${w.buy.unknown ? `(買い ${fmt(w.buy.unknown)}株` : ""}${w.sell.unknown ? `${w.buy.unknown ? " / " : "("}売り ${fmt(w.sell.unknown)}株` : ""}${w.buy.unknown || w.sell.unknown ? ")" : ""}は建てた日が分からないので除いています。</p>`;
  }

  // ---------- 決算の進捗率 ----------
  function tabProgress(d) {
    const pr = SRAna.progressTable(d.kabutan);
    if (!pr.years.length) return empty("四半期の業績データが無いので、進捗率を出せません。");
    const has = (k) => pr.years.some((y) => y.steps.some((x) => x[`${k}P`] !== null));
    const keys = SRAna.PROGRESS_KEYS.filter(([k]) => has(k));
    const key = keys.some(([k]) => k === S.progKey) ? S.progKey : (keys.find(([k]) => k === "op") || keys[0] || ["op"])[0];
    const curY = pr.years.filter((y) => y.forecast).at(-1) || pr.years.at(-1); const st = curY.steps.at(-1);
    const card = ([k, label]) => {
      const v = st[`${k}P`]; const avg = pr.pastAvg(st.n, k); const diff = v !== null && avg ? v - avg.mean : null;
      return `<article><span>${label}の進捗(${esc(curY.period)}${curY.forecast ? " 会社予想" : " 実績"}に対して)</span><strong class="${cls(diff)}">${v === null ? "—" : `${(v * 100).toFixed(1)}<small>%</small>`}</strong><em>第${st.n}四半期まで · 目安 ${st.n * 25}% · 過去の同時期 ${avg ? `${(avg.mean * 100).toFixed(1)}%(${avg.n}年平均)` : "—"}${diff === null ? "" : ` · 差 <b class="${cls(diff)}">${diff >= 0 ? "+" : ""}${(diff * 100).toFixed(1)}pt</b>`}</em></article>`;
    };
    const head = [1, 2, 3, 4].map((n) => `<th>第${n}四半期まで</th>`).join("");
    const rows = pr.years.slice().reverse().map((y) => `<tr class="${y.forecast ? "fc" : ""}"><th>${y.forecast ? '<i class="tag">予</i>' : ""}${esc(y.period)}<small>通期 ${mil(y.full[key])}</small></th>${[1, 2, 3, 4].map((n) => { const x = y.steps.find((q) => q.n === n); if (!x) return "<td>—</td>"; const v = x[`${key}P`], avg = pr.pastAvg(n, key); return `<td>${v === null ? "—" : `<b>${(v * 100).toFixed(1)}%</b>`}<small>${mil(x[key])}${!y.forecast || !avg ? "" : ` · 過去 ${(avg.mean * 100).toFixed(0)}%`}</small></td>`; }).join("")}</tr>`).join("");
    const kabRef = [...(d.kabutan?.q1cum || []), ...(d.kabutan?.half || [])].filter((r) => num(r.progress) !== null).sort((a, b) => (a.end < b.end ? 1 : -1));
    const ind = d.irbank?.ind; const habit = ["actual_above_initial_ratio_sales", "actual_above_initial_ratio_operating_income", "actual_above_initial_ratio_net_income", "upward_revision_ratio_operating_income", "downward_revision_ratio_operating_income", "initial_forecast_deviation_operating_income", "initial_forecast_deviation_std_operating_income", "total_revision_count", "annual_revision_count", "revision_year_end_concentration"].filter((k) => ind?.values?.[k]);
    return `<div class="cards">${keys.map(card).join("")}</div>
      <div class="row-head"><h3>累計の進捗率(四半期ごと)</h3>${seg(keys.map(([k, l]) => [k, l]), key, "progkey")}<small>累計 ÷ 通期(実績の年は実績、今期は会社予想)。金額は百万円</small></div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>決算期</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
      ${kabRef.length ? `<p class="foot">株探が出している進捗率(累計 ÷ その時点の会社予想): ${kabRef.map((r) => `${esc(r.period)} ${num(r.progress).toFixed(1)}%`).join(" / ")}</p>` : ""}
      ${habit.length ? `<div class="row-head"><h3>会社予想のクセ(IRBANK)</h3><small>期初予想に対して実績が上回った割合・修正の回数など。保守的に予想を出す会社は、進捗が目安を上回りやすい</small></div>${periodGrid(ind, habit, "ind")}` : ""}
      <p class="foot">目安の 25/50/75% は売上・利益が四半期で均等なときの値です。季節性のある会社(年度末に偏る・上期に偏る)は、過去の同じ時期の自社の進捗率と比べてください。株探の四半期データがある年度だけ計算しています(過去の年数が少ないと平均の当てにならない点に注意)。</p>`;
  }

  // ---------- 感応度・リスク ----------
  const idxRows = (id) => (S.idxById?.get(id)?.points || []).map((a) => ({ d: a[0], o: a[1], h: a[2], l: a[3], c: a[4] }));
  function tabRisk(d, cur) {
    const daily = cur.daily; if (daily.length < 60) return empty("日足が少ないので計算できません。");
    if (!cur.sens) cur.sens = SRAna.sensitivity(daily, { tpx: idxRows("TPX"), fx: idxRows("USDJPY"), tnx: idxRows("TNX") });
    const sens = cur.sens; const m = sens.windows.find((x) => x.w === 250)?.fit || sens.windows.find((x) => x.fit)?.fit;
    const risk = SRAna.riskStats(daily); const usd = idxRows("USDJPY").at(-1)?.c;
    const tpx = idxRows("TPX"); const rel = (days) => { const a = SRAna.retOver(daily, days); const tl = tpx.filter((r) => r.d <= daily.at(-1).d); const b = SRAna.retOver(tl, days); return a === null || b === null ? null : { a, b, x: (1 + a) / (1 + b) - 1 }; };
    const rs = SRAna.rsScore(daily); let rsPct = null;
    if (S.rank) { const all = S.rank.map((x) => x.rs).filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); if (rs !== null && all.length) rsPct = all.filter((x) => x <= rs).length / all.length; }
    const tv = (c) => (c?.t === null || c?.t === undefined ? "" : `t=${c.t.toFixed(1)}${Math.abs(c.t) >= 2 ? "" : "(有意でない)"}`);
    const card = (label, v, sub, c = "") => `<article><span>${label}</span><strong class="${c}">${v}</strong><em>${sub}</em></article>`;
    const cards = m ? `<div class="cards">
      ${card("β(TOPIX)", m.beta.b.toFixed(2), `TOPIX が 1% 動くと ${m.beta.b.toFixed(2)}% · 250日 · ${tv(m.beta)}`)}
      ${card("為替感応度(ドル円)", `${m.fx.b >= 0 ? "+" : ""}${m.fx.b.toFixed(2)}`, `ドル円 +1%(円安)で ${m.fx.b >= 0 ? "+" : ""}${m.fx.b.toFixed(2)}%${usd ? ` · 1円の円安で約 ${(m.fx.b * 100 / usd).toFixed(2)}%` : ""} · ${tv(m.fx)}`, cls(m.fx.b))}
      ${card("金利感応度(米10年債)", `${m.rate.b * 10 >= 0 ? "+" : ""}${(m.rate.b * 10).toFixed(2)}%`, `米10年債利回り +0.1%pt で · ${tv(m.rate)}`, cls(m.rate.b))}
      ${card("市場・為替・金利で説明できる割合", `${Math.round(m.r2 * 100)}<small>%</small>`, `決定係数 R² · ${m.n}日(${esc(m.from)}〜)`)}
    </div>` : "";
    const wl = (w) => (w === Infinity ? "全期間" : `${w}日`);
    const table = `<div class="table-wrap"><table class="grid"><thead><tr><th>期間</th><th>β(TOPIX)</th><th>為替 ドル円 +1%</th><th>金利 +0.1%pt</th><th>R²</th><th>年率ボラ</th><th>日数</th></tr></thead><tbody>${sens.windows.filter((x) => x.fit).map(({ w, fit }) => `<tr><th>${wl(w)}</th><td>${fit.beta.b.toFixed(2)}<small>${tv(fit.beta)}</small></td><td class="${cls(fit.fx.b)}">${fit.fx.b >= 0 ? "+" : ""}${fit.fx.b.toFixed(2)}%<small>${tv(fit.fx)}</small></td><td class="${cls(fit.rate.b)}">${(fit.rate.b * 10 >= 0 ? "+" : "")}${(fit.rate.b * 10).toFixed(2)}%<small>${tv(fit.rate)}</small></td><td>${Math.round(fit.r2 * 100)}%</td><td>${(fit.vol * 100).toFixed(1)}%</td><td>${fit.n}</td></tr>`).join("")}</tbody></table></div>`;
    const roll = sens.roll.length > 2 ? mini("miniFxRoll", 180, (c) => {
      const pf = { type: "price", precision: 2, minMove: 0.01 };
      const a = c.addSeries(LW.LineSeries, { color: "#ff9800", lineWidth: 2, title: "為替感応度", priceFormat: pf }); a.setData(sens.roll.map((x) => ({ time: x.d, value: x.fx })));
      const b = c.addSeries(LW.LineSeries, { color: "#2962ff", lineWidth: 1, title: "β", priceFormat: pf }); b.setData(sens.roll.map((x) => ({ time: x.d, value: x.beta })));
      a.createPriceLine({ price: 0, color: css("--tv-grid2"), lineWidth: 1, axisLabelVisible: false });
    }) : "";
    const relRows = [[21, "1か月"], [63, "3か月"], [126, "6か月"], [250, "1年"]].map(([n, l]) => { const r = rel(n); return `<tr><th>${l}</th><td>${pctCell(r?.a)}</td><td>${pctCell(r?.b)}</td><td>${pctCell(r?.x)}</td></tr>`; }).join("");
    const riskGrid = risk ? `<dl class="metrics"><div><dt>年率ボラティリティ</dt><dd>${(risk.vol250 * 100).toFixed(1)}%</dd><small>20日 ${(risk.vol20 * 100).toFixed(1)}% · 60日 ${(risk.vol60 * 100).toFixed(1)}%</small></div><div><dt>下方ボラティリティ</dt><dd>${risk.downVol === null ? "—" : `${(risk.downVol * 100).toFixed(1)}%`}</dd><small>下落した日だけで計算</small></div><div><dt>1年の最大下落</dt><dd class="down">${pct(risk.mdd250)}</dd></div><div><dt>52週高値から</dt><dd class="${cls(risk.fromHigh)}">${pct(risk.fromHigh)}</dd><small>高値 ${fmtPrice(risk.hi52)}</small></div><div><dt>52週安値から</dt><dd class="${cls(risk.fromLow)}">${pct(risk.fromLow)}</dd><small>安値 ${fmtPrice(risk.lo52)}</small></div><div><dt>RS スコア</dt><dd>${rs === null ? "—" : pct(rs)}</dd><small>${rsPct === null ? '<button type="button" class="link" data-load-universe>全銘柄の中の順位を出す ›</button>' : `対象銘柄の中で上位 ${Math.max(1, Math.round((1 - rsPct) * 100))}%`}</small></div></dl>` : "";
    return `${cards}<div class="row-head"><h3>期間ごとの感応度</h3><small>日次リターンの重回帰(TOPIX・ドル円・米10年債)。ドル円と米金利は東証の引け後に動く分を拾うため、当日と前日の係数を足しています</small></div>${table}
      ${roll ? `<div class="row-head"><h3>感応度の推移(250日の窓)</h3></div>${roll}` : ""}
      <div class="row-head"><h3>リスクと相対力</h3></div>${riskGrid}
      <div class="table-wrap"><table class="grid"><thead><tr><th>期間</th><th>この銘柄</th><th>TOPIX</th><th>TOPIX との差(相対力)</th></tr></thead><tbody>${relRows}</tbody></table></div>
      <p class="foot">為替感応度 = ドル円が 1% 円安になったときに株価が何 % 動くか(TOPIX の動きを除いた分)。プラスは円安で上がる(輸出型)、マイナスは円高で上がる(輸入・内需型)。金利感応度は米10年債利回りが 0.1%pt 上がったとき。t の絶対値が 2 未満は統計的にはっきりしない値です。RS スコアは IBD の RS レーティングと同じ重み(3か月 40%・6/9/12か月 各20%)。日足は ${esc(daily[0].d)} から。</p>`;
  }

  // ---------- 財務の質 ----------
  function tabQuality(d, cur) {
    const fin = d.irbank?.fin; if (!fin?.periods?.length) return empty("通期の財務データ(IRBANK)が無いので計算できません。");
    const prices = priceRowsForCredit(cur);
    const priceAtRaw = (date) => { let c = null; for (const r of prices) { if (r.d <= date) c = r.c; else break; } return c === null ? null : c * SRCredit.splitFactor(cur.splits, date); };
    const rows = SRAna.qualityTable(fin, d.irbank?.ind, priceAtRaw);
    const last = rows.at(-1); const price = cur.daily.at(-1)?.c; const shares = num(d.irbank?.security?.issued_shares);
    // いまの時価総額での清原式ネットキャッシュ比率(直近の決算の流動資産・負債)
    const iL = fin.periods.length - 1; const ca = num(fin.values?.current_assets?.[iL]), tl = num(fin.values?.total_liabilities?.[iL]);
    const ncrNow = ca !== null && tl !== null && price && shares ? (ca - tl) / (price * shares) : null;
    const card = (label, v, sub, c = "") => `<article><span>${label}</span><strong class="${c}">${v}</strong><em>${sub}</em></article>`;
    const fs = last.fscore, z = last.z;
    const cards = `<div class="cards">
      ${card("ピオトロスキーの F スコア", fs === null ? "—" : `${fs}<small>/ 9</small>`, `${esc(fy(last.period))} · 8〜9 は財務が良化、0〜2 は悪化`, fs === null ? "" : fs >= 7 ? "up" : fs <= 2 ? "down" : "")}
      ${card("アルトマンの Z スコア", z === null ? "—" : z.toFixed(2), "2.99 超は安全域、1.81 未満は危険域(製造業の基準・金融業には当てはまらない)", z === null ? "" : z >= 2.99 ? "up" : z < 1.81 ? "down" : "")}
      ${card("清原式ネットキャッシュ比率(現在)", ncrNow === null ? "—" : ncrNow.toFixed(2), "(流動資産 − 負債合計)÷ 時価総額。1 を超えると時価総額より正味の資産が多い", ncrNow === null ? "" : ncrNow >= 1 ? "up" : "")}
      ${card("ROIC", last.roic === null ? "—" : `${last.roic.toFixed(1)}<small>%</small>`, `ROE ${last.roe === null ? "—" : `${last.roe.toFixed(1)}%`} · ROA ${last.roa === null ? "—" : `${last.roa.toFixed(1)}%`}`)}
    </div>`;
    const f1 = (v, d1 = 1, suf = "") => (v === null || v === undefined ? "—" : `${v.toFixed(d1)}${suf}`);
    const lines = [
      ["F スコア", (r) => (r.fscore === null ? "—" : `${r.fscore}`), "収益性・財務の安全性・効率の 9 項目で、前期より良くなった数(Piotroski 2000)"],
      ["Z スコア", (r) => f1(r.z, 2), "1.2×運転資本/総資産 + 1.4×利益剰余金/総資産 + 3.3×EBIT/総資産 + 0.6×時価総額/負債 + 1.0×売上/総資産"],
      ["Zmijewski スコア", (r) => f1(r.zmij, 2), "0 を超えると倒産確率が 50% 超と判定される(IRBANK)"],
      ["清原式ネットキャッシュ比率", (r) => f1(r.ncr, 2), "期末の時価総額で計算。投資有価証券はデータが無いので含めない(控えめな値)"],
      ["ネットキャッシュ ÷ 時価総額", (r) => (r.netCashToMcap === null ? "—" : pct(r.netCashToMcap)), "(現金同等物 − 有利子負債)÷ 時価総額"],
      ["Sloan 比率(発生主義の利益)", (r) => f1(r.sloan, 1, "%"), "利益のうち現金の裏付けが無い部分の大きさ。絶対値が大きい(目安 ±10% 超)と利益の質に注意(IRBANK)"],
      ["(純利益 − 営業CF)÷ 総資産", (r) => (r.accrualCf === null ? "—" : pct(r.accrualCf)), "プラスが大きいほど、利益に対して現金が入っていない"],
      ["ROIC", (r) => f1(r.roic, 1, "%"), "投下資本利益率"], ["ROE", (r) => f1(r.roe, 1, "%"), ""], ["ROA", (r) => f1(r.roa, 1, "%"), ""],
      ["CCC(日)", (r) => f1(r.ccc, 0), "キャッシュ・コンバージョン・サイクル(売上債権 + 在庫 − 仕入債務 の日数)"],
      ["自己資本比率", (r) => f1(r.equityRatio, 1, "%"), ""], ["フリーCF", (r) => (r.fcf === null ? "—" : oku(r.fcf)), ""],
      ["グレアム数", (r) => (r.graham === null ? "—" : fmtPrice(r.graham)), "√(22.5 × EPS × BPS)。株価がこれを下回るとグレアムの基準で割安"],
      ["期末の時価総額", (r) => oku(r.mcap), "期末月の終値 × (発行済株式数 − 自己株式)"],
    ];
    const table = `<div class="table-wrap"><table class="grid period"><thead><tr><th>項目</th>${rows.map((r) => `<th>${esc(fy(r.period))}</th>`).join("")}</tr></thead><tbody>${lines.map(([l, f, note]) => `<tr><th title="${esc(note)}">${esc(l)}</th>${rows.map((r) => `<td>${f(r)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    return `${cards}<div class="row-head"><h3>決算期ごとの財務の質</h3><small>IRBANK の通期データから計算(項目名にマウスを乗せると説明)</small></div>${table}
      <p class="foot">F スコア・Sloan 比率・Zmijewski スコア・グレアム数・ROIC・CCC は IRBANK の計算値、Z スコア・ネットキャッシュ比率は IRBANK の財務と期末の株価から計算しています。銀行・証券・保険は財務の形が違うため、Z スコアやネットキャッシュ比率は意味を持ちません。</p>`;
  }

  // ---------- 権利落ちの値動き ----------
  function exDividendSection(d, cur) {
    const fyEnd = num(d.irbank?.security?.fiscal_year_end_month); if (!fyEnd) return "";
    const midM = ((fyEnd + 5) % 12) + 1; const ev = SRAna.exDividendEvents(cur.daily, [fyEnd, midM]); if (!ev.length) return "";
    const tpx = idxRows("TPX"); const tAt = (date) => { let c = null; for (const r of tpx) { if (r.d <= date) c = r.c; else break; } return c; };
    const fin = d.irbank?.fin; const pIdx = (y, m) => (fin?.periods || []).indexOf(`${y}/${String(m).padStart(2, "0")}`);
    const dpsFor = (ym) => {
      const [y, m] = ym.split("-").map(Number);
      if (m === fyEnd) { const i = pIdx(y, fyEnd); return i < 0 ? null : num(fin.values?.dps_year_end?.[i]); }
      const t = new Date(Date.UTC(y, m - 1 + 6, 1)); const i = pIdx(t.getUTCFullYear(), t.getUTCMonth() + 1); return i < 0 ? null : num(fin.values?.dps_q2?.[i]);
    };
    const list = ev.map((e) => {
      const a = tAt(e.cumDate), b = tAt(e.exDate); const mkt = a && b ? b / a - 1 : null;
      const dps = dpsFor(e.month); const raw = e.cumClose * SRCredit.splitFactor(cur.splits, e.cumDate);
      const y = dps !== null && dps > 0 && raw ? dps / raw : null;
      return { ...e, mkt, adj: mkt === null ? null : e.exDrop - mkt, dps, y, gap: y === null || mkt === null ? null : e.exDrop - mkt + y };
    }).filter((e) => e.dps === null || e.dps > 0);
    const avg = (k) => { const a = list.map((x) => x[k]).filter((v) => v !== null); return a.length ? a.reduce((p, v) => p + v, 0) / a.length : null; };
    return `<div class="row-head"><h3>権利落ちの値動き</h3><small>${fyEnd}月・${midM}月末の権利。権利付き最終日 = 月末の 2 営業日前、権利落ち日 = その翌営業日</small></div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>権利月</th><th>権利付き最終日</th><th>20日前から最終日まで</th><th>権利落ち日の騰落</th><th>TOPIX 比</th><th>1株配当</th><th>配当利回り(その回)</th><th>TOPIX 比 + 配当</th><th>落ちた後 20日</th></tr></thead><tbody>${list.slice().reverse().map((e) => `<tr><th>${esc(e.month)}</th><td>${esc(e.cumDate)}</td><td>${pctCell(e.runUp)}</td><td>${pctCell(e.exDrop, 2)}</td><td>${pctCell(e.adj, 2)}</td><td>${e.dps === null ? "—" : `${fmtPrice(e.dps)}円`}</td><td>${e.y === null ? "—" : `${(e.y * 100).toFixed(2)}%`}</td><td>${pctCell(e.gap, 2)}</td><td>${pctCell(e.after)}</td></tr>`).join("")}<tr class="avg"><th>平均(${list.length}回)</th><td></td><td>${pctCell(avg("runUp"))}</td><td>${pctCell(avg("exDrop"), 2)}</td><td>${pctCell(avg("adj"), 2)}</td><td></td><td>${avg("y") === null ? "—" : `${(avg("y") * 100).toFixed(2)}%`}</td><td>${pctCell(avg("gap"), 2)}</td><td>${pctCell(avg("after"))}</td></tr></tbody></table></div>
      <p class="foot">「TOPIX 比 + 配当」は、権利落ち日の下げ(市場の動きを除く)が配当の分より小さければプラス、配当以上に売られればマイナス。配当は IRBANK の中間・期末の1株配当(分割前の実際の額)で、日足のある期間(${esc(cur.daily[0]?.d || "")}〜)だけ計算しています。</p>`;
  }

  // JPX の市場全体の需給(空売り比率・裁定取引残高)。data/inst/market.json.enc
  //   shortRatio: [{date, ratio, restricted, unrestricted, total}] / arbitrage: [{date, buy, sell, net}] / margin: [{date, buy, sell, ratio}]
  function instMarketSection() {
    const m = S.instMarket; if (!m) return `<div class="row-head"><h3>空売り比率・裁定取引残高(JPX)</h3></div><div class="empty">まだ取得していません。<br><small>GitHub Actions の「Institutional data」(mode=update)で JPX から取得します。</small></div>`;
    const out = [];
    const sr = (m.shortRatio || []).filter((r) => num(r.ratio) !== null);
    if (sr.length) { const l = sr.at(-1); out.push(`<div class="row-head"><h3>空売り比率(東証・売買代金ベース)</h3><small>${esc(l.date)} ${(l.ratio * 100).toFixed(1)}%(うち価格規制ありの空売り ${(l.restrictedShare * 100).toFixed(1)}%)· 40% 超が続くと売られすぎ(買い戻し待ち)の目安</small></div>${mini("miniSR", 170, (c) => { const s = c.addSeries(LW.LineSeries, { color: css("--credit-sell"), lineWidth: 2, title: "空売り比率", priceFormat: { type: "custom", formatter: (v) => `${v.toFixed(1)}%`, minMove: 0.1 } }); s.setData(sr.map((r) => ({ time: r.date, value: r.ratio * 100 }))); s.createPriceLine({ price: 40, color: alpha(css("--down"), 0.6), lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: "40%" }); })}`); }
    const secDates = Object.keys(m.shortSectors || {}).sort();
    if (secDates.length) {
      const lastD = secDates.at(-1), recent = secDates.slice(-20); const latest = m.shortSectors[lastD];
      const avg = (sec) => { const v = recent.map((d) => m.shortSectors[d]?.[sec]).filter((x) => num(x) !== null); return v.length ? v.reduce((p, x) => p + x, 0) / v.length : null; };
      const list = Object.entries(latest).map(([sec, r]) => ({ sec, r, a: avg(sec) })).sort((x, y) => y.r - x.r);
      out.push(`<div class="row-head"><h3>業種別の空売り比率</h3><small>${esc(lastD)} · 直近 ${recent.length}日の平均と比べて高い業種は売り圧力が強い</small></div><div class="table-wrap"><table class="grid"><thead><tr><th>業種</th><th>空売り比率</th><th>${recent.length}日平均</th><th>差</th></tr></thead><tbody>${list.map((x) => `<tr><th>${esc(x.sec)}</th><td>${(x.r * 100).toFixed(1)}%</td><td>${x.a === null ? "—" : `${(x.a * 100).toFixed(1)}%`}</td><td class="${cls(x.a === null ? null : x.a - x.r)}">${x.a === null ? "—" : `${((x.r - x.a) * 100 >= 0 ? "+" : "")}${((x.r - x.a) * 100).toFixed(1)}pt`}</td></tr>`).join("")}</tbody></table></div>`);
    }
    const ar = (m.arbitrage || []).filter((r) => num(r.buy) !== null || num(r.sell) !== null);
    if (ar.length) { const l = ar.at(-1); out.push(`<div class="row-head"><h3>裁定取引残高(現物の買い・売り)</h3><small>${esc(l.date)} 買い ${fmt(l.buy)} / 売り ${fmt(l.sell)}(${esc(m.arbitrageUnit || "")})· 買い残が積み上がるほど、解消売り(先物主導の下げ)の余地が大きい</small></div>${mini("miniArb", 170, (c) => { const a = c.addSeries(LW.LineSeries, { color: css("--credit-buy"), lineWidth: 2, title: "裁定買い残", priceFormat: { type: "volume" } }); a.setData(ar.filter((r) => num(r.buy) !== null).map((r) => ({ time: r.date, value: r.buy }))); const b = c.addSeries(LW.LineSeries, { color: css("--credit-sell"), lineWidth: 2, title: "裁定売り残", priceFormat: { type: "volume" } }); b.setData(ar.filter((r) => num(r.sell) !== null).map((r) => ({ time: r.date, value: r.sell }))); })}`); }
    return out.join("") + `<p class="foot">JPX 公表。取得: ${esc(String(m.updatedAt || "").slice(0, 16).replace("T", " "))}</p>`;
  }

  // ---------- 市場の需給(指数) ----------
  function tabSupply(cur) {
    const n225 = idxRows("N225"), tpx = idxRows("TPX"); const tMap = new Map(tpx.map((r) => [r.d, r.c]));
    const nt = n225.filter((r) => tMap.has(r.d)).map((r) => ({ time: r.d, value: r.c / tMap.get(r.d) }));
    const ntLast = nt.at(-1); const ntAvg = nt.slice(-250).reduce((p, x) => p + x.value, 0) / Math.max(1, nt.slice(-250).length);
    const parts = [];
    parts.push(`<div class="row-head"><h3>NT 倍率(日経平均 ÷ TOPIX)</h3><small>${ntLast ? `${esc(ntLast.time)} ${ntLast.value.toFixed(2)}倍 · 1年平均 ${ntAvg.toFixed(2)}倍` : ""} · 上がるほど値がさ株(半導体・ファストリなど)主導、下がるほど銀行・内需など TOPIX の大型株主導</small></div>${nt.length ? mini("miniNT", 170, (c) => { const s = c.addSeries(LW.LineSeries, { color: "#ff9800", lineWidth: 2, title: "NT倍率", priceFormat: { type: "price", precision: 2, minMove: 0.01 } }); s.setData(nt); }) : ""}`);
    if (!S.rankData) {
      parts.push(instMarketSection());
      parts.unshift(`<div class="empty">騰落レシオ・新高値/新安値・移動平均線より上の割合・信用買残の時価総額比は、対象銘柄(約400)の日足から計算します。<br><button type="button" class="btn" data-load-universe>全銘柄の株価を読み込んで計算する</button><br><small>ランキング・信用ページと同じ読み込み(十数MB)です。</small></div>`);
      return parts.join("");
    }
    if (!S.breadth) {
      const prices = {}; Object.entries(S.rankData.charts).forEach(([code, c]) => { prices[code] = (c.prices || []).filter((r) => r.d >= (c.dailyFrom || "0000")); });
      S.breadth = SRAna.breadthSeries(prices);
    }
    const b = S.breadth; const lb = b.at(-1);
    const agg = aggregateSeries(S.rank || []);
    const lastAgg = agg.filter((x) => x.buyToMcap !== null).at(-1);
    const pc = (v) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`);
    const cards = lb ? `<div class="cards"><article><span>騰落レシオ(25日)</span><strong class="${lb.adRatio >= 120 ? "down" : lb.adRatio <= 70 ? "up" : ""}">${lb.adRatio === null ? "—" : lb.adRatio.toFixed(1)}<small>%</small></strong><em>${esc(lb.d)} · 120% 以上は過熱、70% 以下は売られすぎの目安</em></article>
      <article><span>値上がり / 値下がり</span><strong>${fmt(lb.adv)} / ${fmt(lb.dec)}</strong><em>${fmt(lb.n)}銘柄(stockAI 対象)</em></article>
      <article><span>52週 新高値 / 新安値</span><strong>${fmt(lb.hi)} / ${fmt(lb.lo)}</strong><em>終値ベース</em></article>
      <article><span>25日線 / 200日線より上</span><strong>${pc(lb.n25 ? lb.above25 / lb.n25 : null)} / ${pc(lb.n200 ? lb.above200 / lb.n200 : null)}</strong><em>銘柄の割合</em></article>
      <article><span>信用買残 ÷ 時価総額</span><strong>${lastAgg ? `${(lastAgg.buyToMcap * 100).toFixed(2)}<small>%</small>` : "—"}</strong><em>${lastAgg ? `${esc(lastAgg.time)} 週 · 対象銘柄の合計` : ""}</em></article></div>` : "";
    const ad = mini("miniAD", 190, (c) => {
      const s = c.addSeries(LW.LineSeries, { color: "#2962ff", lineWidth: 2, title: "騰落レシオ25", priceFormat: { type: "price", precision: 1, minMove: 0.1 } }); s.setData(b.filter((x) => x.adRatio !== null).map((x) => ({ time: x.d, value: x.adRatio })));
      [[120, css("--down")], [70, css("--up")], [100, css("--tv-grid2")]].forEach(([p, col]) => s.createPriceLine({ price: p, color: col, lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: "" }));
    });
    const ma = mini("miniMA", 170, (c) => {
      const pf = { type: "custom", formatter: (v) => `${v.toFixed(0)}%`, minMove: 1 };
      const a = c.addSeries(LW.LineSeries, { color: "#ff9800", lineWidth: 1.5, title: "25日線より上", priceFormat: pf }); a.setData(b.filter((x) => x.n25).map((x) => ({ time: x.d, value: x.above25 / x.n25 * 100 })));
      const d2 = c.addSeries(LW.LineSeries, { color: "#ab47bc", lineWidth: 1.5, title: "200日線より上", priceFormat: pf }); d2.setData(b.filter((x) => x.n200).map((x) => ({ time: x.d, value: x.above200 / x.n200 * 100 })));
    });
    const hl = mini("miniHL", 150, (c) => {
      const h = c.addSeries(LW.HistogramSeries, { color: alpha(UP(), 0.7), title: "新高値", priceFormat: { type: "price", precision: 0, minMove: 1 } }); h.setData(b.filter((x) => x.d >= (b.find((y) => y.hi || y.lo)?.d || "")).map((x) => ({ time: x.d, value: x.hi })));
      const l = c.addSeries(LW.HistogramSeries, { color: alpha(DOWN(), 0.7), title: "新安値", priceFormat: { type: "price", precision: 0, minMove: 1 } }); l.setData(b.filter((x) => x.d >= (b.find((y) => y.hi || y.lo)?.d || "")).map((x) => ({ time: x.d, value: -x.lo })));
    });
    const bm = agg.some((x) => x.buyToMcap !== null) ? mini("miniBM", 160, (c) => { const s = c.addSeries(LW.LineSeries, { color: css("--credit-buy"), lineWidth: 2, title: "買残÷時価総額", priceFormat: { type: "custom", formatter: (v) => `${v.toFixed(2)}%`, minMove: 0.01 } }); s.setData(agg.filter((x) => x.buyToMcap !== null).map((x) => ({ time: x.time, value: x.buyToMcap * 100 }))); }) : "";
    parts.unshift(`${cards}<div class="row-head"><h3>騰落レシオ(25日)</h3><small>25日間の値上がり銘柄数の合計 ÷ 値下がり銘柄数の合計</small></div>${ad}
      <div class="row-head"><h3>移動平均線より上にある銘柄の割合</h3></div>${ma}<div class="row-head"><h3>52週 新高値・新安値の銘柄数</h3><small>下向きが新安値</small></div>${hl}
      ${bm ? `<div class="row-head"><h3>信用買残の時価総額比(対象銘柄の合計・週次)</h3><small>買残金額 ÷ 時価総額。高いほど将来の売り物(買い方の返済売り)が積み上がっている</small></div>${bm}` : ""}`);
    parts.push(instMarketSection());
    parts.push(`<p class="foot">騰落レシオなどは stockAI の対象銘柄(東証の売買代金上位 約400)の日足から計算しており、東証全体の公表値とは一致しません。</p>`);
    return parts.join("");
  }

  // ---------- 機関の需給(JPX の空売り残高報告・日証金の貸借・EDINET の大量保有/自己株買付) ----------
  // data/inst/stocks/{code}.json.enc(scripts/inst_data.py が作る)
  //   shorts:  [{date, holder, ratio, shares, prevDate, prevRatio}]   … 空売り残高の報告(発行済の 0.5% 以上)
  //   lending: [{date, loan, lend, net, ratio, fee, feeDays}]         … 日証金の融資残(買い)・貸株残(売り)・品貸料(逆日歩)
  //   large:   [{date, filer, ratio, prevRatio, purpose, docID, desc}] … 大量保有報告書(5% ルール)
  //   buyback: [{date, docID, desc, filer}]                             … 自己株券買付状況報告書
  const EDINET_DOC = (id) => `https://disclosure2.edinet-fsa.go.jp/WZEK0040.aspx?${encodeURIComponent(id)}`;
  // 報告日ごとに「その時点で残っている各報告者の最新の割合」を足した合計
  // 報告者 + 委託者 + ファンドで1つのポジション(同じ運用会社でもファンドが違えば別に報告される)
  const shortKey = (r) => `${r.holder}|${r.client || ""}|${r.fund || ""}`;
  const shortName = (r) => `${r.holder}${r.client ? ` / ${r.client}` : ""}${r.fund ? `(${r.fund})` : ""}`;
  function shortTotals(shorts) {
    const list = (shorts || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1)); const cur = new Map(); const out = new Map();
    list.forEach((r) => { cur.set(shortKey(r), r); out.set(r.date, [...cur.values()].reduce((p, x) => p + (num(x.ratio) || 0), 0)); });
    return [...out.entries()].map(([time, value]) => ({ time, value }));
  }
  function tabInst(d, cur) {
    const x = cur.inst;
    if (!x) return `<div class="empty">この銘柄の機関の需給データはまだありません。<br><small>GitHub Actions の「Institutional data」(mode=update)を実行すると、JPX の空売り残高報告・日証金の貸借残高と品貸料(逆日歩)・EDINET の大量保有報告書と自己株券買付状況報告書がここに入ります。</small></div>`;
    const parts = [];
    const shorts = x.shorts || [];
    if (shorts.length) {
      const latest = new Map(); shorts.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((r) => latest.set(shortKey(r), r));
      const active = [...latest.values()].filter((r) => num(r.ratio) > 0).sort((a, b) => b.ratio - a.ratio);
      const tot = shortTotals(shorts); const last = tot.at(-1);
      parts.push(`<div class="cards"><article><span>報告された空売り残高の合計</span><strong>${last ? `${last.value.toFixed(2)}<small>%</small>` : "—"}</strong><em>${last ? `${esc(last.time)} 時点 · 発行済株式に対する割合` : ""} · ${active.length}社</em></article>${active.slice(0, 3).map((r) => `<article><span>${esc(shortName(r))}</span><strong>${num(r.ratio).toFixed(2)}<small>%</small></strong><em>${esc(r.date)} · ${fmt(r.shares)}株${num(r.prevRatio) !== null ? ` · 前回 ${num(r.prevRatio).toFixed(2)}%` : ""}</em></article>`).join("")}</div>
        <div class="row-head"><h3>空売り残高の報告(発行済の 0.5% 以上)</h3><small>JPX 公表。0.5% を下回ると報告されなくなる(下回った回は 0% 前後で報告)</small></div>
        ${tot.length > 1 ? mini("miniShort", 170, (c) => { const s = c.addSeries(LW.LineSeries, { color: css("--credit-sell"), lineWidth: 2, lineType: LW.LineType.WithSteps, title: "報告の合計", priceFormat: { type: "custom", formatter: (v) => `${v.toFixed(2)}%`, minMove: 0.01 } }); s.setData(tot); }) : ""}
        <div class="table-wrap tall"><table class="grid"><thead><tr><th>計算日</th><th class="left">報告者</th><th>割合</th><th>株数</th><th>前回</th><th>増減</th></tr></thead><tbody>${shorts.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 400).map((r) => { const ch = num(r.ratio) !== null && num(r.prevRatio) !== null ? r.ratio - r.prevRatio : null; return `<tr><th>${esc(r.date)}</th><td class="left">${esc(shortName(r))}</td><td>${num(r.ratio) === null ? "—" : `${num(r.ratio).toFixed(2)}%`}</td><td>${fmt(r.shares)}</td><td>${num(r.prevRatio) === null ? "—" : `${num(r.prevRatio).toFixed(2)}%<small>${esc(r.prevDate || "")}</small>`}</td><td class="${cls(ch === null ? null : -ch)}">${ch === null ? "—" : `${ch >= 0 ? "+" : ""}${ch.toFixed(2)}pt`}</td></tr>`; }).join("")}</tbody></table></div>`);
    }
    const lend = x.lending || [];
    if (lend.length) {
      const l = lend.at(-1);
      parts.push(`<div class="row-head"><h3>貸借取引(日証金)</h3><small>融資 = 制度信用の買い方へ資金、貸株 = 売り方へ株。貸株が融資を上回ると株不足になり品貸料(逆日歩)が付く</small></div>
        <div class="cards"><article><span>貸借倍率(融資 ÷ 貸株)</span><strong>${fmt(l.ratio, 2)}<small>倍</small></strong><em>${esc(l.date)}</em></article><article><span>融資残 / 貸株残</span><strong>${fmt(l.loan)} / ${fmt(l.lend)}</strong><em>差引 ${diffCell(l.net)}株</em></article><article><span>品貸料(逆日歩)</span><strong class="${num(l.fee) > 0 ? "down" : ""}">${num(l.fee) === null ? "—" : `${fmtPrice(l.fee)}<small>円/株</small>`}</strong><em>${num(l.feeDays) ? `${l.feeDays}日分` : ""} · 直近20回で ${lend.slice(-20).filter((r) => num(r.fee) > 0).length}回</em></article></div>
        ${mini("miniLend", 170, (c) => { const a = c.addSeries(LW.LineSeries, { color: "#ffb300", lineWidth: 2, title: "貸借倍率", priceFormat: { type: "price", precision: 2, minMove: 0.01 } }); a.setData(lend.filter((r) => num(r.ratio) !== null).map((r) => ({ time: r.date, value: r.ratio }))); const f = c.addSeries(LW.HistogramSeries, { color: alpha(DOWN(), 0.7), priceScaleId: "left", title: "品貸料", priceFormat: { type: "price", precision: 2, minMove: 0.01 } }); f.setData(lend.filter((r) => num(r.fee) > 0).map((r) => ({ time: r.date, value: r.fee }))); c.applyOptions({ leftPriceScale: { visible: true } }); })}
        <div class="table-wrap tall"><table class="grid"><thead><tr><th>日付</th><th>融資残(株)</th><th>貸株残(株)</th><th>差引</th><th>貸借倍率</th><th>品貸料(円)</th><th>日数</th></tr></thead><tbody>${lend.slice().reverse().slice(0, 300).map((r) => `<tr><th>${esc(r.date)}</th><td>${fmt(r.loan)}</td><td>${fmt(r.lend)}</td><td>${diffCell(r.net)}</td><td>${fmt(r.ratio, 2)}</td><td class="${num(r.fee) > 0 ? "down" : ""}">${num(r.fee) === null ? "—" : fmtPrice(r.fee)}</td><td>${r.feeDays ?? "—"}</td></tr>`).join("")}</tbody></table></div>`);
    }
    const large = x.large || [];
    if (large.length) parts.push(`<div class="row-head"><h3>大量保有報告書(5% ルール)</h3><small>EDINET。保有割合が 5% を超えたとき・1% 以上動いたときに出る</small></div><div class="table-wrap"><table class="grid"><thead><tr><th>提出日</th><th class="left">提出者</th><th>保有割合</th><th>前回</th><th>増減</th><th class="left">書類</th></tr></thead><tbody>${large.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).map((r) => { const ch = num(r.ratio) !== null && num(r.prevRatio) !== null ? r.ratio - r.prevRatio : null; return `<tr><th>${esc(r.date)}</th><td class="left">${esc(r.filer)}${r.purpose ? `<small>${esc(r.purpose)}</small>` : ""}</td><td>${num(r.ratio) === null ? "—" : `${num(r.ratio).toFixed(2)}%`}</td><td>${num(r.prevRatio) === null ? "—" : `${num(r.prevRatio).toFixed(2)}%`}</td><td class="${cls(ch)}">${ch === null ? "—" : `${ch >= 0 ? "+" : ""}${ch.toFixed(2)}pt`}</td><td class="left">${r.docID ? `<a href="${EDINET_DOC(r.docID)}" target="_blank" rel="noopener noreferrer">${esc(r.desc || r.docID)}</a>` : esc(r.desc || "")}</td></tr>`; }).join("")}</tbody></table></div>`);
    const bb = x.buyback || [];
    if (bb.length) parts.push(`<div class="row-head"><h3>自己株券買付状況報告書</h3><small>EDINET。自社株買いの枠がある間、毎月の買付の実績を報告する</small></div><div class="table-wrap"><table class="grid left"><thead><tr><th>提出日</th><th>書類</th></tr></thead><tbody>${bb.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).map((r) => `<tr><th>${esc(r.date)}</th><td>${r.docID ? `<a href="${EDINET_DOC(r.docID)}" target="_blank" rel="noopener noreferrer">${esc(r.desc || r.docID)}</a>` : esc(r.desc || "")}</td></tr>`).join("")}</tbody></table></div>`);
    return (parts.join("") || empty("この銘柄の機関の需給データはありません(空売り残高の報告・大量保有の提出などが無い)。")) + `<p class="foot">取得: ${esc(String(x.updatedAt || "").slice(0, 16).replace("T", " "))}。出典: JPX(空売り残高情報)・日本証券金融(貸借取引残高・品貸料)・EDINET。</p>`;
  }

  // ---------- 自分の売買の記録 ----------
  const tradesFor = (code) => S.trades.filter((t) => t.code === code);
  function tradeData() {
    if (!S.cur || S.cur.isIndex) return null;
    const list = tradesFor(S.code); if (!list.length) return null;
    const key = `${S.code}|${S.tradesVer || 0}`;
    if (tradeData.key !== key) { tradeData.key = key; tradeData.val = { trades: list, pairs: SRTrades.match(list).pairs }; }
    return tradeData.val;
  }
  function saveTrades() { SRTrades.save(S.trades); S.tradesVer = (S.tradesVer || 0) + 1; if (chart && S.cur) { renderLegend(null); tradeLayer?.update(); } if (["trades"].includes(S.set.bottomTab)) renderBottom(); if (S.view === "settings") renderSettings(); }
  let tradeEditing = null;
  function openTradeModal(init = {}) {
    tradeEditing = init.id ? init : null;
    const code = init.code || (S.cur && !S.cur.isIndex ? S.code : "");
    const f = $("#tradeForm"); const last = code === S.code && S.cur && !S.cur.isIndex ? S.cur.daily.at(-1) : null;
    const dl = $("#tradeCodes"); if (!dl.dataset.built) { dl.innerHTML = S.preds.map((r) => `<option value="${esc(r.code)}">${esc(r.code)} ${esc(r.name || "")}</option>`).join(""); dl.dataset.built = "1"; }
    f.code.value = code;
    f.date.value = init.date || last?.d || ""; f.price.value = init.price !== undefined && init.price !== null ? Number(init.price).toFixed(Math.abs(init.price) >= 1000 ? 0 : 1) : (last?.c ?? "");
    f.qty.value = init.qty || 100; f.note.value = init.note || "";
    $$("input[name=side]", f).forEach((r) => { r.checked = r.value === (init.side || "buy"); });
    $("#tradeModalTitle").textContent = tradeEditing ? "売買の記録を直す" : "売買を記録";
    $("#tradeForm .trade-actions").innerHTML = `${tradeEditing ? '<button type="button" class="btn danger" data-trade-del>この記録を消す</button>' : ""}<button type="button" class="btn" data-close>やめる</button><button type="submit" class="btn primary">${tradeEditing ? "保存" : "記録する"}</button>`;
    $("#tradeModal").hidden = false; (code ? f.price : f.code).focus();
  }
  function bindTrades() {
    const f = $("#tradeForm");
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const side = $("input[name=side]:checked", f).value; const price = Number(f.price.value), qty = Number(f.qty.value);
      if (!f.date.value || !(price > 0) || !(qty > 0)) return;
      const code = (f.code.value.trim().toUpperCase().match(/[0-9][0-9A-Z]{3}/) || [])[0];
      if (!code) { toast("銘柄コード(4桁)を入れてください"); f.code.focus(); return; }
      const rec = { id: tradeEditing?.id || SRTrades.newId(), code, date: f.date.value, side, price, qty, note: f.note.value.trim(), seq: Date.now() };
      S.trades = [...S.trades.filter((t) => t.id !== rec.id), rec]; saveTrades(); closeModals();
    });
    f.addEventListener("click", (e) => { if (e.target.closest("[data-trade-del]") && tradeEditing) { S.trades = S.trades.filter((t) => t.id !== tradeEditing.id); saveTrades(); closeModals(); } });
  }
  function importTradesCsv(file) {
    const reader = new FileReader();
    reader.onload = () => {
      // 証券会社の CSV は Shift_JIS が多い。UTF-8 として読めなければ Shift_JIS で読み直す
      const buf = reader.result; let text = new TextDecoder("utf-8").decode(buf);
      if (text.includes("�")) try { text = new TextDecoder("shift_jis").decode(buf); } catch { /* */ }
      try { const add = SRTrades.parseCsv(text); const m = SRTrades.mergeTrades(S.trades, add); S.trades = m.list; saveTrades(); toast(`${add.length}件を読み込み、新しい ${m.added}件を追加しました`); renderBottom(); }
      catch (err) { toast(`読み込めませんでした: ${err.message}`); }
    };
    reader.readAsArrayBuffer(file);
  }
  function tabTrades(d, cur) {
    const list = tradesFor(cur.code); const m = SRTrades.match(list); const price = cur.daily.at(-1)?.c;
    const unreal = m.open.reduce((s, l) => s + (price - l.price) * l.left * l.dir, 0);
    const card = (label, v, sub, c = "") => `<article><span>${label}</span><strong class="${c}">${v}</strong><em>${sub}</em></article>`;
    const cards = list.length ? `<div class="cards">${card("保有", `${m.position >= 0 ? "" : "売り "}${fmt(Math.abs(m.position))}<small>株</small>`, m.avgPrice ? `平均単価 ${fmtPrice(m.avgPrice)}円` : "建玉なし")}${card("含み損益(現在値)", m.open.length ? `${unreal >= 0 ? "+" : ""}${fmt(unreal)}<small>円</small>` : "—", price ? `現在値 ${fmtPrice(price)}円` : "", cls(unreal))}${card("確定した損益", `${m.realized >= 0 ? "+" : ""}${fmt(m.realized)}<small>円</small>`, `${m.closed}回 · 勝ち ${m.wins}回${m.closed ? `(${Math.round(m.wins / m.closed * 100)}%)` : ""}`, cls(m.realized))}</div>` : "";
    const rows = SRTrades.sortTrades(list).reverse().map((t) => `<tr><th>${esc(t.date)}</th><td><b style="color:${t.side === "buy" ? "#e53935" : "#1e88e5"}">${t.side === "buy" ? "買" : "売"}</b></td><td>${fmtPrice(t.price)}</td><td>${fmt(t.qty)}</td><td>${fmt(t.price * t.qty)}</td><td class="left">${esc(t.note || "")}</td><td><button type="button" class="link" data-trade-edit="${esc(t.id)}">直す</button></td></tr>`).join("");
    const pairs = m.pairs.slice().reverse().map((p) => `<tr><th>${esc(p.open.date)} → ${esc(p.close.date)}</th><td>${p.dir > 0 ? "買い → 売り" : "売り → 買い戻し"}</td><td>${fmtPrice(p.open.price)} → ${fmtPrice(p.close.price)}</td><td>${fmt(p.qty)}</td><td class="${cls(p.pnl)}">${p.pnl >= 0 ? "+" : ""}${fmt(p.pnl)}</td><td>${pctCell(p.pnlPct)}</td><td>${Math.round((Date.parse(p.close.date) - Date.parse(p.open.date)) / 864e5)}日</td></tr>`).join("");
    return `<div class="row-head"><h3>自分の売買の記録(${esc(cur.code)})</h3><button type="button" class="btn primary" data-trade-add>＋ 売買を記録</button><label class="btn">CSV を読み込む<input type="file" accept=".csv,.txt" data-trade-csv hidden></label><button type="button" class="btn" data-trade-export>全銘柄の記録を CSV で保存</button></div>
      ${cards}
      ${list.length ? `<div class="table-wrap"><table class="grid"><thead><tr><th>約定日</th><th>売買</th><th>単価</th><th>株数</th><th>金額</th><th>メモ</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty">この銘柄の売買の記録はまだありません。<br><small>左の描画ツールの「売買を記録」(赤と青の点)を選んでチャートの約定した足をクリックするか、上のボタン・証券会社の約定履歴 CSV(SBI・楽天など)から追加します。チャートには買い=赤・売り=青の点が付き、対応する売買が薄い線で結ばれます。</small></div>`}
      ${pairs ? `<div class="row-head"><h3>対応する売買(先入れ先出し)</h3><small>チャートの薄い線の組み合わせ。一部だけ売ったときは株数で分けています</small></div><div class="table-wrap"><table class="grid"><thead><tr><th>期間</th><th>種類</th><th>単価</th><th>株数</th><th>損益(円)</th><th>損益率</th><th>日数</th></tr></thead><tbody>${pairs}</tbody></table></div>` : ""}
      <p class="foot">記録はこの端末のブラウザだけに保存します(GitHub やほかの人には送られません)。ブラウザのデータを消すと消えるので、ときどき「CSV で保存」してください。手数料・税金は含めていません。</p>`;
  }

  // 株探の通期(百万円)に、株探に無い古い期を IRBANK(円)で補う(Future Sight と同じ)
  function mergedAnnual(d) {
    const kab = (d.kabutan?.annual || []).filter((r) => !r.forecast);
    const fc = (d.kabutan?.annual || []).filter((r) => r.forecast).at(-1);
    const seen = new Set(kab.map((r) => (r.end || "").slice(0, 7)));
    const fin = d.irbank?.fin; const rows = [];
    if (fin) (fin.periods || []).forEach((fy, i) => {
      const key = String(fy).replace("/", "-"); if (seen.has(key)) return;
      const v = (k) => fin.values?.[k]?.[i] ?? null; const m = (k) => (v(k) === null ? null : v(k) / 1e6);
      rows.push({ period: String(fy).replace("/", "."), end: `${key}-31`, sales: m("sales"), op: m("operating_profit"), ord: m("ordinary_income"), net: m("net_income"), eps: v("eps"), dps: v("dps"), source: "IRBANK" });
    });
    return { rows: [...rows, ...kab.map((r) => ({ ...r, source: "株探" }))].sort((a, b) => (a.end || "").localeCompare(b.end || "")), forecast: fc };
  }
  function tabPerf(d) {
    const { rows, forecast } = mergedAnnual(d);
    if (!rows.length) return empty("業績データはありません。");
    const list = rows.map((r, i) => ({ ...r, prev: rows[i - 1] })); if (forecast) list.push({ ...forecast, prev: rows.at(-1), isFc: true, source: "株探" });
    const margin = (r) => (num(r.sales) ? num(r.op) / num(r.sales) : null);
    return `<div class="row-head"><h3>通期業績(百万円)</h3><small>${rows.length}期 · 予=会社予想</small></div><div class="bars-row">${barSvg(rows.slice(-12).map((r) => ({ label: r.period, value: r.sales })).concat(forecast ? [{ label: `予${forecast.period}`, value: forecast.sales, fc: true }] : []), "売上高")}${barSvg(rows.slice(-12).map((r) => ({ label: r.period, value: r.op })).concat(forecast ? [{ label: `予${forecast.period}`, value: forecast.op, fc: true }] : []), "営業利益")}</div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>決算期</th><th>売上高</th><th>前期比</th><th>営業利益</th><th>前期比</th><th>営業利益率</th><th>経常利益</th><th>純利益</th><th>EPS(円)</th><th>配当(円)</th><th>発表日</th><th>出典</th></tr></thead><tbody>${list.slice().reverse().map((r) => `<tr class="${r.isFc ? "fc" : ""}"><th>${r.isFc ? '<i class="tag">予</i>' : ""}${esc(r.period)}</th><td>${mil(r.sales)}</td><td>${pctCell(yoyOf(r.sales, r.prev?.sales))}</td><td class="${num(r.op) < 0 ? "down" : ""}">${mil(r.op)}</td><td>${pctCell(yoyOf(r.op, r.prev?.op))}</td><td>${margin(r) === null ? "—" : `${(margin(r) * 100).toFixed(1)}%`}</td><td>${mil(r.ord)}</td><td class="${num(r.net) < 0 ? "down" : ""}">${mil(r.net)}</td><td>${fmtPrice(r.eps)}</td><td>${fmtPrice(r.dps)}</td><td>${esc(r.announce || "—")}</td><td><small>${esc(r.source)}</small></td></tr>`).join("")}</tbody></table></div>`;
  }
  function barSvg(items, title) {
    const vals = items.map((x) => num(x.value)); const f = vals.filter((v) => v !== null); if (!f.length) return "";
    const max = Math.max(...f, 0), min = Math.min(...f, 0), span = max - min || 1; const W = 420, H = 130, T = 14, B = 18; const slot = W / items.length; const bw = Math.min(26, slot * 0.6);
    const y = (v) => T + (max - v) / span * (H - T - B);
    return `<figure class="bars"><figcaption>${esc(title)}</figcaption><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/>${items.map((it, i) => { const v = vals[i]; if (v === null) return ""; const top = Math.min(y(v), y(0)), h = Math.max(1, Math.abs(y(v) - y(0))); return `<rect x="${(slot * i + slot / 2 - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${v < 0 ? "var(--down)" : "var(--accent)"}" opacity="${it.fc ? 0.4 : 0.9}"><title>${esc(it.label)} ${fmt(v)}</title></rect><text x="${(slot * i + slot / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${esc(String(it.label).replace(/^20/, ""))}</text>`; }).join("")}</svg></figure>`;
  }
  function sameQuarterLastYear(rows, r) { const end = Date.parse(r?.end || ""); if (!Number.isFinite(end)) return rows[rows.indexOf(r) - 4]; const target = end - 365 * 864e5; return rows.find((x) => Math.abs(Date.parse(x.end || "") - target) <= 20 * 864e5) || null; }
  function tabQuarter(d) {
    const q = d.kabutan?.quarter || []; if (!q.length) return empty("四半期データはありません。");
    const cum = [...(d.kabutan?.q1cum || []), ...(d.kabutan?.half || [])].filter((r) => !r.forecast).sort((a, b) => (a.end || "").localeCompare(b.end || ""));
    return `<div class="row-head"><h3>四半期業績(3か月ごと・百万円)</h3><small>${q.length}四半期</small></div><div class="bars-row">${barSvg(q.slice(-12).map((r) => ({ label: r.period, value: r.sales })), "売上高")}${barSvg(q.slice(-12).map((r) => ({ label: r.period, value: r.op })), "営業利益")}</div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>四半期</th><th>売上高</th><th>前年同期比</th><th>営業利益</th><th>前年同期比</th><th>営業利益率</th><th>経常利益</th><th>純利益</th><th>EPS(円)</th><th>発表日</th></tr></thead><tbody>${q.slice().reverse().map((r) => { const y = sameQuarterLastYear(q, r); const m = num(r.sales) ? num(r.op) / num(r.sales) : null; return `<tr><th>${esc(r.period)}</th><td>${mil(r.sales)}</td><td>${pctCell(yoyOf(r.sales, y?.sales))}</td><td>${mil(r.op)}</td><td>${pctCell(yoyOf(r.op, y?.op))}</td><td>${m === null ? "—" : `${(m * 100).toFixed(1)}%`}</td><td>${mil(r.ord)}</td><td>${mil(r.net)}</td><td>${fmtPrice(r.eps)}</td><td>${esc(r.announce || "—")}</td></tr>`; }).join("")}</tbody></table></div>
      ${cum.length ? `<div class="row-head"><h3>累計(第1四半期・上期)と通期予想への進捗</h3></div><div class="table-wrap"><table class="grid"><thead><tr><th>期間</th><th>売上高</th><th>営業利益</th><th>経常利益</th><th>純利益</th><th>EPS</th><th>通期進捗</th><th>発表日</th></tr></thead><tbody>${cum.slice().reverse().map((r) => `<tr><th>${esc(r.period)}</th><td>${mil(r.sales)}</td><td>${mil(r.op)}</td><td>${mil(r.ord)}</td><td>${mil(r.net)}</td><td>${fmtPrice(r.eps)}</td><td>${num(r.progress) === null ? "—" : `${num(r.progress).toFixed(1)}%`}</td><td>${esc(r.announce || "—")}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
  }
  // IRBANK の期×項目の表(field-catalog の単位で表示)
  function unitFmt(v, unit) {
    const n = num(v); if (n === null) return "—";
    switch (unit) {
      case "jpy": return Math.abs(n) >= 1e6 ? Math.round(n / 1e6).toLocaleString("ja-JP") : (n / 1e6).toFixed(2);
      case "jpy_per_share": return n.toLocaleString("ja-JP", { maximumFractionDigits: Math.abs(n) >= 100 ? 1 : 2 });
      case "ratio": case "percent": return `${n.toFixed(Math.abs(n) >= 100 ? 0 : 1)}%`;
      case "times": return `${n.toFixed(2)}倍`;
      case "people": return `${Math.round(n).toLocaleString("ja-JP")}人`;
      case "shares": return Math.abs(n) >= 1e4 ? `${Math.round(n / 1e4).toLocaleString("ja-JP")}万株` : `${n}株`;
      case "years": return `${n.toFixed(1)}年`;
      default: return Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("ja-JP") : n.toLocaleString("ja-JP", { maximumFractionDigits: 3 });
    }
  }
  const unitLabel = (u) => ({ jpy: "百万円", jpy_per_share: "円", ratio: "%", percent: "%", times: "倍", people: "人", shares: "株", years: "年" }[u] || "");
  const fy = (p) => String(p || "").replace(/^20/, "").replace("/", ".");
  function periodGrid(block, keys, kind, note = "") {
    const cat = S.catalog?.[kind] || {};
    const ks = keys.filter((k) => block?.values?.[k]);
    if (!block?.periods?.length || !ks.length) return empty("この銘柄のデータはありません。");
    return `<div class="table-wrap"><table class="grid period"><thead><tr><th>項目</th>${block.periods.map((p) => `<th>${esc(fy(p))}</th>`).join("")}</tr></thead><tbody>${ks.map((k) => `<tr><th title="${esc(cat[k]?.note || k)}">${esc(cat[k]?.label || k)}${unitLabel(cat[k]?.unit) ? `<small>${unitLabel(cat[k]?.unit)}</small>` : ""}</th>${block.values[k].map((v) => `<td class="${num(v) < 0 ? "down" : ""}">${unitFmt(v, cat[k]?.unit)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${note ? `<p class="foot">${esc(note)}</p>` : ""}`;
  }
  function tabFin(d) {
    const fin = d.irbank?.fin; const groups = (S.catalog?.finGroups || []).filter((g) => g.id !== "people");
    const bal = d.kabutan?.balance || [];
    const balTable = bal.length ? `<div class="row-head"><h3>財政状態(株探・四半期末を含む)</h3></div><div class="table-wrap"><table class="grid"><thead><tr><th>期</th><th>総資産</th><th>自己資本</th><th>自己資本比率</th><th>BPS(円)</th><th>有利子負債倍率</th><th>発表日</th></tr></thead><tbody>${bal.slice().reverse().map((b) => `<tr><th>${esc(b.period)}</th><td>${mil(b.total_assets)}</td><td>${mil(b.equity)}</td><td>${num(b.equity_ratio) === null ? "—" : `${num(b.equity_ratio).toFixed(1)}%`}</td><td>${fmtPrice(b.bps)}</td><td>${num(b.debt_ratio) === null ? "—" : `${num(b.debt_ratio).toFixed(2)}倍`}</td><td>${esc(b.announce || "—")}</td></tr>`).join("")}</tbody></table></div>` : "";
    if (!fin) return balTable || empty("財務データはありません。");
    const g = groups.find((x) => x.id === (S.finGroup || "pl")) || groups[0];
    const keys = g ? g.keys : Object.keys(fin.values || {});
    return `<div class="row-head"><h3>${esc(g?.label || "財務")}(IRBANK・通期)</h3>${groups.length ? seg(groups.map((x) => [x.id, x.label]), g?.id, "group") : ""}</div>${periodGrid(fin, keys, "fin", (fin.meta || []).length ? `会計基準: ${(fin.meta || []).map((m) => `${fy(m.fy)} ${m.std || "—"}`).join(" / ")}` : "")}${balTable}`;
  }
  function tabInd(d) {
    const ind = d.irbank?.ind; if (!ind) return empty("指標データはありません。");
    const cat = S.catalog?.ind || {}; const labels = S.catalog?.indCategories || {};
    const cats = Object.keys(labels).filter((c) => c !== "valuation" && Object.keys(ind.values || {}).some((k) => cat[k]?.category === c));
    const current = cats.includes(S.indCat) ? S.indCat : cats[0];
    const keys = current ? Object.keys(ind.values).filter((k) => cat[k]?.category === current && !/_adjusted$/.test(k)) : Object.keys(ind.values);
    return `<div class="row-head"><h3>${esc(labels[current] || "指標")}(IRBANK)</h3>${cats.length ? seg(cats.map((c) => [c, labels[c]]), current, "indcat") : ""}</div>${periodGrid(ind, keys, "ind", "項目名にマウスを乗せると定義を表示。")}`;
  }
  function tabVal(d, cur) {
    const val = d.irbank?.val; const price = cur.daily.at(-1)?.c ?? cur.row?.close;
    const { rows, forecast } = mergedAnnual(d); const lastA = rows.at(-1);
    const bal = (d.kabutan?.balance || []).filter((b) => num(b.bps) !== null).at(-1);
    const ratio = (a, b) => { const x = num(a), y = num(b); return x === null || y === null || y <= 0 ? null : x / y; };
    const shares = num(d.irbank?.security?.issued_shares); const dps = num(forecast?.dps) ?? num(lastA?.dps);
    const item = (l, v, n = "") => `<div><dt>${l}</dt><dd>${v}</dd>${n ? `<small>${n}</small>` : ""}</div>`;
    const grid = `<dl class="metrics">${[
      item("株価", `${fmtPrice(price)}円`, esc(cur.daily.at(-1)?.d || "")),
      item("時価総額", shares && price ? `${oku(shares * price)}円` : "—", "発行済株式数ベース"),
      item("PER(会社予想)", ratio(price, forecast?.eps) === null ? "—" : `${ratio(price, forecast.eps).toFixed(1)}倍`, forecast ? `予想EPS ${fmtPrice(forecast.eps)}円` : "予想なし"),
      item("PER(実績)", ratio(price, lastA?.eps) === null ? "—" : `${ratio(price, lastA.eps).toFixed(1)}倍`, lastA ? `${esc(lastA.period)}` : ""),
      item("PBR(実績)", ratio(price, bal?.bps) === null ? "—" : `${ratio(price, bal.bps).toFixed(2)}倍`, bal ? `BPS ${fmtPrice(bal.bps)}円` : ""),
      item("配当利回り", dps !== null && price ? `${(dps / price * 100).toFixed(2)}%` : "—", dps === null ? "" : `${forecast ? "予想" : "実績"}配当 ${fmtPrice(dps)}円`),
      item("PER 5年平均", num(val?.per5yAvg) === null ? "—" : `${num(val.per5yAvg).toFixed(1)}倍`, "IRBANK"),
      item("信用倍率", cur.est.rows.length ? `${fmt(cur.est.rows.at(-1).ratio, 2)}倍` : "—", cur.est.rows.at(-1)?.date || ""),
    ].join("")}</dl>`;
    const keys = ["stock_price", "stock_price_high", "stock_price_low", "market_cap", "per", "per_high", "per_low", "pbr_reported", "pbr_high_reported", "pbr_low_reported", "dividend_yield_reported", "eps", "bps_reported", "roe", "shares_outstanding"];
    return `<div class="row-head"><h3>現在の株価指標</h3><small>予想は株探の会社予想</small></div>${grid}${val ? `<div class="row-head"><h3>決算期ごとのバリュエーション(IRBANK)</h3></div>${periodGrid(val, keys.filter((k) => val.values?.[k]).length ? keys : Object.keys(val.values || {}), "val")}` : ""}`;
  }
  function tabDiv(d, cur) {
    const { rows, forecast } = mergedAnnual(d); const div = d.irbank?.div || []; const price = cur.daily.at(-1)?.c;
    const list = rows.map((r, i) => ({ ...r, prev: rows[i - 1] })); if (forecast) list.push({ ...forecast, prev: rows.at(-1), isFc: true, source: "株探" });
    const lastDiv = div.at(-1) || {}; const dps = num(forecast?.dps) ?? num(rows.at(-1)?.dps);
    const cards = `<div class="cards"><article><span>1株配当(予想)</span><strong>${forecast ? fmtPrice(forecast.dps) : "—"}<small>円</small></strong><em>${esc(forecast?.period || "予想なし")}</em></article><article><span>配当利回り</span><strong>${dps !== null && price ? (dps / price * 100).toFixed(2) : "—"}<small>%</small></strong><em>配当 ÷ 終値</em></article><article><span>連続増配</span><strong>${esc(lastDiv.consecutive_dividend_increase_years ?? "—")}<small>年</small></strong><em>IRBANK</em></article><article><span>DOE</span><strong>${num(lastDiv.doe) === null ? "—" : num(lastDiv.doe).toFixed(2)}<small>%</small></strong><em>IRBANK</em></article></div>`;
    const payout = (r) => { const a = num(r.dps), b = num(r.eps); return a === null || b === null || b <= 0 ? null : a / b; };
    const table = `<div class="table-wrap"><table class="grid"><thead><tr><th>決算期</th><th>1株配当(円)</th><th>前期比</th><th>EPS(円)</th><th>配当性向</th><th>出典</th></tr></thead><tbody>${list.slice().reverse().map((r) => `<tr class="${r.isFc ? "fc" : ""}"><th>${r.isFc ? '<i class="tag">予</i>' : ""}${esc(r.period)}</th><td>${fmtPrice(r.dps)}</td><td>${pctCell(yoyOf(r.dps, r.prev?.dps))}</td><td>${fmtPrice(r.eps)}</td><td>${payout(r) === null ? "—" : `${(payout(r) * 100).toFixed(1)}%`}</td><td><small>${esc(r.source || "")}</small></td></tr>`).join("")}</tbody></table></div>`;
    const keys = div.length ? [...new Set(div.flatMap((r) => Object.keys(r)))].filter((k) => k !== "fiscal_year") : [];
    const irb = div.length ? `<div class="row-head"><h3>配当履歴(IRBANK・分割調整後)</h3></div><div class="table-wrap"><table class="grid"><thead><tr><th>年度</th>${keys.map((k) => `<th>${esc(S.catalog?.div?.[k]?.label || k)}</th>`).join("")}</tr></thead><tbody>${div.slice().reverse().map((r) => `<tr><th>${esc(r.fiscal_year)}</th>${keys.map((k) => `<td>${typeof r[k] === "number" ? fmt(r[k], Math.abs(r[k]) < 100 ? 2 : 0) : esc(r[k] ?? "—")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : "";
    return `${cards}${table}${exDividendSection(d, cur)}${irb}`;
  }
  function tabSeg(d) {
    const sg = d.irbank?.seg || []; if (!sg.length) return empty("セグメント情報はありません(単一セグメントの会社を含む)。");
    const years = [...new Set(sg.map((s) => s.fiscal_year))].sort(); const names = [...new Set(sg.map((s) => s.segment_name))];
    const cell = (n, y, k, f) => { const s = sg.find((x) => x.segment_name === n && x.fiscal_year === y); return s ? f(s[k]) : "—"; };
    const money = (v) => (num(v) === null ? "—" : Math.round(num(v) / 1e6).toLocaleString("ja-JP")); const p1 = (v) => (num(v) === null ? "—" : `${num(v).toFixed(1)}%`);
    const tbl = (k, title, f) => `<div class="row-head"><h3>${title}</h3></div><div class="table-wrap"><table class="grid"><thead><tr><th>セグメント</th>${years.map((y) => `<th>${esc(fy(y))}</th>`).join("")}</tr></thead><tbody>${names.map((n) => `<tr><th>${esc(n)}</th>${years.map((y) => `<td>${cell(n, y, k, f)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    const latest = sg.filter((s) => s.fiscal_year === years.at(-1)).sort((a, b) => (num(b.revenue) || 0) - (num(a.revenue) || 0));
    const mix = `<div class="mix">${latest.map((s, i) => `<span style="flex:${Math.max(num(s.revenue_share) || 0, 0.5)};background:hsl(${(i * 47 + 210) % 360} 55% 55%)" title="${esc(s.segment_name)} ${p1(s.revenue_share)}"></span>`).join("")}</div><div class="mix-legend">${latest.map((s, i) => `<span><i style="background:hsl(${(i * 47 + 210) % 360} 55% 55%)"></i>${esc(s.segment_name)} ${p1(s.revenue_share)}</span>`).join("")}</div>`;
    return `<div class="row-head"><h3>売上構成(${esc(fy(years.at(-1)))})</h3></div>${mix}${tbl("revenue", "セグメント別 売上(百万円)", money)}${tbl("operating_income", "セグメント別 利益(百万円)", money)}${tbl("yoy_growth", "売上成長率", p1)}`;
  }
  function tabPeers(d) {
    const peers = d.irbank?.peers || []; if (!peers.length) return empty("競合情報はありません。");
    return `<div class="peer-grid">${peers.map((p) => { const row = S.byCode.get(p.security_code); return `<article><header><b>${esc(p.name)}</b><small>${esc(p.security_code)} · ${esc(p.industry || "")}</small>${row ? `<em class="${cls(row.change1d)}">${pct(row.change1d, 2)}</em>` : ""}</header><p>${esc(p.competition_reason || "")}</p><footer>${(p.segments || []).map((s) => `<span class="chip">${esc(s)}</span>`).join("")}${row ? `<button type="button" class="link" data-code="${esc(p.security_code)}">チャート ›</button>` : '<small class="muted">対象外</small>'}</footer></article>`; }).join("")}</div>`;
  }
  // 決算発表の一覧。stockAI の決算発表(発表日・前年同期比・発表後の値動き)を優先し、無い銘柄は株探の決算の発表日で補う
  function earningsEvents(d) {
    const out = new Map();
    (d?.earnings || []).forEach((e) => { const date = normDate(e.announceDate); if (!date) return; out.set(date, { date, period: e.period || e.table || "", sales: num(e.sales), op: num(e.operatingProfit), net: num(e.netIncome), eps: num(e.eps), salesYoy: num(e.yoy?.sales), opYoy: num(e.yoy?.operatingProfit), netYoy: num(e.yoy?.netIncome), epsYoy: num(e.yoy?.eps), base: e.yoyBase?.period || e.yoyBase?.periodEnd || "", react5: num(e.marketReaction5d), src: "stockAI" }); });
    const kab = d?.kabutan || {};
    [["quarter", "四半期"], ["q1cum", "累計"], ["half", "上期"], ["annual", "通期"]].forEach(([k, label]) => (kab[k] || []).filter((r) => !r.forecast).forEach((r) => {
      const date = normDate(r.announce); if (!date || out.has(date)) return;
      out.set(date, { date, period: `${r.period}(${label})`, sales: num(r.sales), op: num(r.op), net: num(r.net), eps: num(r.eps), salesYoy: null, opYoy: null, netYoy: null, epsYoy: null, base: "", react5: null, src: "株探" });
    }));
    return [...out.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  // 発表日の前後の株価の動き(日足から計算した実績)
  function reaction(cur, date, days) {
    const rows = cur.daily; let i = rows.findIndex((r) => r.d >= date); if (i < 1) return null;
    const base = rows[i - 1].c; const j = Math.min(rows.length - 1, i + days - 1);
    return i + days - 1 < rows.length ? rows[j].c / base - 1 : null;
  }
  function tabEarn(d, cur) {
    const ev = earningsEvents(d);
    if (!ev.length) return empty("決算発表の履歴はありません。");
    const yo = (v) => (v === null ? "" : `<small class="${cls(v)}">${pct(v)}</small>`);
    return `<div class="row-head"><h3>決算発表の履歴(${ev.length}回)</h3><small>金額は百万円。小さい数字は前年同期比。発表翌日・5日後の値動きは前日終値からの実績</small></div>
      <div class="table-wrap tall"><table class="grid"><thead><tr><th>発表日</th><th>期</th><th>売上高</th><th>営業利益</th><th>純利益</th><th>EPS(円)</th><th>翌日</th><th>5日後</th><th>出典</th></tr></thead><tbody>${ev.slice().reverse().map((e) => { const r1 = reaction(cur, e.date, 1), r5 = e.react5 ?? reaction(cur, e.date, 5); return `<tr><th>${esc(e.date)}</th><td class="left">${esc(e.period)}${e.base ? `<small>比較: ${esc(e.base)}</small>` : ""}</td><td>${mil(e.sales)}${yo(e.salesYoy)}</td><td class="${num(e.op) < 0 ? "down" : ""}">${mil(e.op)}${yo(e.opYoy)}</td><td>${mil(e.net)}${yo(e.netYoy)}</td><td>${fmtPrice(e.eps)}${yo(e.epsYoy)}</td><td>${pctCell(r1)}</td><td>${pctCell(r5)}</td><td><small>${esc(e.src)}</small></td></tr>`; }).join("")}</tbody></table></div>
      <p class="foot">チャートの「決」印は、この発表日です(インジケーターの「決算発表日」で表示を切り替え)。</p>`;
  }
  // 有価証券報告書(EDINET XBRL)の全項目。項目名・単位は data-inventory.json の一覧
  const edinetFmt = (unit, value) => {
    const v = num(value); if (v === null) return "—";
    if (unit === "円") return Math.abs(v) >= 1e8 ? `${(v / 1e8).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}億円` : `${v.toLocaleString("ja-JP", { maximumFractionDigits: 2 })}円`;
    if (unit === "比率") return `${(v * 100).toFixed(1)}%`;
    if (unit === "%") return `${(v <= 1 ? v * 100 : v).toFixed(1)}%`;
    if (unit === "倍") return `${v.toFixed(1)}倍`;
    if (unit === "人") return `${Math.round(v).toLocaleString("ja-JP")}人`;
    return v.toLocaleString("ja-JP");
  };
  function tabEdinet(d) {
    const ed = d.edinet || {}; const catalog = S.inventory?.edinetItems || [];
    const keys = [...catalog.map((c) => c.key), ...Object.keys(ed).filter((k) => !catalog.some((c) => c.key === k))].filter((k) => ed[k]?.length);
    if (!keys.length) return empty("有報(EDINET)のデータはありません。");
    const years = [...new Set(keys.flatMap((k) => ed[k].map((r) => String(r[0]).slice(0, 7))))].sort();
    return `<div class="row-head"><h3>有価証券報告書(XBRL)の全項目</h3><small>${keys.length}項目 × ${years.length}期</small></div><div class="table-wrap tall"><table class="grid period"><thead><tr><th>項目</th>${years.map((y) => `<th>${esc(y.replace(/^20/, "").replace("-", "."))}</th>`).join("")}</tr></thead><tbody>${keys.map((k) => { const meta = catalog.find((c) => c.key === k) || {}; const map = Object.fromEntries(ed[k].map((r) => [String(r[0]).slice(0, 7), r[1]])); return `<tr><th title="${esc(`${k} ${meta.origin || ""}`)}">${esc(meta.label || k)}</th>${years.map((y) => `<td class="${num(map[y]) < 0 ? "down" : ""}">${y in map ? edinetFmt(meta.unit, map[y]) : "—"}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div><p class="foot">EDINET の有価証券報告書の XBRL から取り出した値(stockAI)。経営指標等の推移(5年分)と本表(2年分)を合わせて、書類に載っている期をすべて表示。</p>`;
  }
  function tabPeople(d) {
    const fin = d.irbank?.fin; const g = (S.catalog?.finGroups || []).find((x) => x.id === "people");
    const ind = d.irbank?.ind; const cat = S.catalog?.ind || {};
    const hc = ind ? Object.keys(ind.values || {}).filter((k) => cat[k]?.category === "human_capital") : [];
    const ed = d.edinet || {}; const emp = ed.n_employees || [];
    const parts = [
      fin && g ? `<div class="row-head"><h3>従業員・ガバナンス・環境(IRBANK)</h3></div>${periodGrid(fin, g.keys, "fin")}` : "",
      hc.length ? `<div class="row-head"><h3>人的資本の指標(IRBANK)</h3></div>${periodGrid(ind, hc, "ind")}` : "",
      emp.length ? `<div class="row-head"><h3>従業員数(有報)</h3></div><div class="table-wrap"><table class="grid"><thead><tr><th>期</th>${emp.map((r) => `<th>${esc(String(r[0]).slice(0, 7))}</th>`).join("")}</tr></thead><tbody><tr><th>従業員数</th>${emp.map((r) => `<td>${fmt(r[1])}人</td>`).join("")}</tr></tbody></table></div>` : "",
    ].join("");
    return parts || empty("人的資本のデータはありません。");
  }
  function tabProfile(d, cur) {
    const s = d.irbank?.security || {}; const r = cur.row || {}; const k = d.kabutan || {};
    const item = (label, value) => `<div><dt>${label}</dt><dd>${value ?? "—"}</dd></div>`;
    const facts = S.evidence?.relations?.stocks?.[cur.code] || [];
    const typeLabel = { jv: "合弁", supplier: "仕入先", customer: "顧客・販売先", peer: "同業", material: "素材・部材" };
    const evLabel = { disclosed: "開示", reported: "報道", assumed: "仮定" };
    // 関連ニュースは stockAI が銘柄ごとに保存した見出し(research.news)と、全体のニュースのうちこの銘柄のもの
    const news = [...(d.research?.news || []).map((n) => ({ publishedAt: n.at, title: n.title, source: n.source, url: n.url })), ...(S.dash.news || []).filter((n) => n.code === cur.code)]
      .filter((n, i, arr) => n.title && arr.findIndex((x) => x.title === n.title) === i).sort((x, y) => String(y.publishedAt).localeCompare(String(x.publishedAt))).slice(0, 50);
    return `<div class="row-head"><h3>会社概要</h3></div><dl class="metrics">${[
      item("会社名", esc(s.name || r.name)), item("証券コード", esc(cur.code)), item("市場", esc(s.market || r.market)), item("業種", esc(s.industry || r.industry)),
      item("決算月", s.fiscal_year_end_month ? `${esc(s.fiscal_year_end_month)}月` : "—"), item("上場年月", esc(s.listing_month || "—")),
      item("発行済株式数", num(s.issued_shares) === null ? "—" : `${Math.round(s.issued_shares / 1e4).toLocaleString("ja-JP")}万株`), item("EDINETコード", esc(s.edinet_code || "—")),
      item("会計基準(直近)", esc((k.annual || []).filter((x) => !x.forecast).at(-1)?.acct || "—")), item("売買代金順位", r.rank ? `#${r.rank}` : "—"),
    ].join("")}</dl>
      ${facts.length ? `<div class="row-head"><h3>開示・報道ベースの取引関係</h3><small>${facts.length}件</small></div><div class="peer-grid">${facts.map((f) => `<article><header><b>${esc(f.name)}</b><small>${esc(f.code)} · ${esc(f.market || "")}</small><em>${esc(typeLabel[f.type] || f.type || "関係")}${f.direction === "in" ? "(被参照)" : ""}</em></header><p>${esc(f.note || "")}</p><footer><small>有効 ${esc(f.validFrom || "—")}〜${esc(f.validTo || "")} · 根拠 ${esc(evLabel[f.evidence] || f.evidence || "—")}</small>${S.byCode.has(f.code) ? `<button type="button" class="link" data-code="${esc(f.code)}">チャート ›</button>` : ""}</footer></article>`).join("")}</div>` : ""}
      ${news.length ? `<div class="row-head"><h3>関連ニュース(stockAI が保存した見出し)</h3></div><div class="table-wrap"><table class="grid left"><tbody>${news.map((n) => `<tr><th>${esc(String(n.publishedAt || "").slice(0, 16).replace("T", " "))}</th><td class="left"><a href="${safeUrl(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a></td><td><small>${esc(n.source || "")}</small></td></tr>`).join("")}</tbody></table></div>` : ""}`;
  }
  function tabSaved(d, cur) {
    const have = ARCHIVE_SOURCES.filter(([k]) => cur.archives?.[k]);
    if (!have.length) return `<div class="empty">${cur.code === "market" ? "市場全体" : "この銘柄"}の保存データはまだありません。<br><small>株探・IRBANK の保存は 2026-10 までの一度きりで、この銘柄の分はありません。これからの決算・信用残は stockAI が毎日取得したものを使います(「保存データ」ページを参照)。</small></div>`;
    const srcKey = have.some(([k]) => k === S.savedSrc) ? S.savedSrc : have[0][0];
    const srcLabel = { kabutan: "株探", irbank: "IRBANK" }[srcKey];
    const a = cur.archives[srcKey];
    const pages = a.pages || [];
    const sel = pages.find((p) => p.name === S.irPage) || pages.find((p) => p.name === "margin") || pages[0];
    const tables = (sel?.tables || []).map((t, i) => `<div class="row-head"><h3>${esc(t.title || `表 ${i + 1}`)}</h3><small>${t.rows.length}行</small></div><div class="table-wrap tall"><table class="grid left">${t.headers?.length ? `<thead><tr>${t.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>` : ""}<tbody>${t.rows.slice(0, 2000).map((r) => `<tr>${r.map((c, j) => (j === 0 ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join("")}</tr>`).join("")}</tbody></table></div>`).join("");
    const used = (cur.credit || []).filter((r) => r.source === `${srcLabel}保存`).length;
    return `<div class="row-head">${seg(ARCHIVE_SOURCES.map(([k, l]) => [k, `${l.replace("保存", "")}${cur.archives?.[k] ? "" : "(なし)"}`]), srcKey, "savedsrc")}<h3>${esc(srcLabel)} 保存分(${esc(String(a.fetchedAt || "").slice(0, 16).replace("T", " "))} 取得)</h3>${seg(pages.map((p) => [p.name, `${p.label || p.name}${p.status && p.status !== 200 ? ` (${p.status})` : ""}`]), sel?.name, "irpage")}</div>
      ${a.margin?.length ? `<p class="foot">信用残の履歴 ${a.margin.length} 回(${esc(a.margin[0].date)}〜${esc(a.margin.at(-1).date)})。${cur.code === "market" ? "指数のチャートの信用残に使っています(東証全体)。" : `このうち stockAI に無い日付の ${used} 回を「信用残」タブとチャートにつないでいます(同じ日付は stockAI を優先)。`}</p>` : ""}
      ${sel ? `<p class="foot"><a href="${safeUrl(sel.url)}" target="_blank" rel="noopener noreferrer">${esc(sel.url)}</a>${sel.title ? ` · ${esc(sel.title)}` : ""}</p>${tables || empty("このページに表はありませんでした。")}` : empty("保存されたページがありません。")}`;
  }

  // =====================================================================
  // ランキング・信用(全銘柄)
  // =====================================================================
  let rankLoaded = null; let rankChart = null; const RK = { sort: "buyAmount", desc: true };
  async function loadRankData(prog = $("#rankProgress")) {
    if (rankLoaded) return rankLoaded;
    prog.hidden = false;
    const step = (label) => (done, total) => { $("i", prog).style.width = `${Math.round(done / total * 100)}%`; $("span", prog).textContent = `${label} ${done}/${total}`; };
    rankLoaded = (async () => {
      const details = await SRData.allChunks("detail", (doc) => { const k = doc?.kabutan || {}; const slim = (rows, keys) => (rows || []).map((r) => Object.fromEntries(["period", "end", "forecast", "irregular", "announce", "availableFrom", ...keys].map((x) => [x, r[x]]))); return { credit: doc?.credit || [], shares: num(doc?.irbank?.security?.issued_shares), fund: { annual: slim(k.annual, ["sales", "op", "net", "dps", "eps"]), balance: slim(k.balance, ["equity", "equity_ratio"]), quarter: slim(k.quarter, ["sales", "op"]) } }; }, step("信用残を読み込み中"));
      const charts = await SRData.allChunks("chart", (doc) => { const dec = SRData.decodeChart(doc); const first = dec.daily[0]?.d || "9999"; return { prices: [...dec.weekly.filter((r) => r.d < first), ...dec.daily], splits: dec.splits, dailyFrom: first }; }, step("株価を読み込み中"));
      prog.hidden = true;
      return { details, charts };
    })().catch((e) => { rankLoaded = null; prog.hidden = true; throw e; });
    return rankLoaded;
  }
  // IRBANK の発行済株式数は保存した時点の値なので、その後に分割があると少なく出る(時価総額が小さく出る)。
  // 株探の EPS は今の株数にそろえてあるので、純利益 ÷ EPS ≒ 今の株数。分割の比率をかけた方が近ければかける
  function fixShares(shares, fund, splits) {
    if (!shares) return shares; let a = null;
    (fund?.annual || []).forEach((r) => { if (!r.forecast && r.net > 0 && r.eps > 0 && (!a || (r.availableFrom || "") > (a.availableFrom || ""))) a = r; });
    if (!a) return shares; const est = a.net * 1e6 / a.eps; let out = shares;
    (splits || []).forEach(([d, r]) => { const x = Number(r); if (x > 1 && d >= SRCal.add(todayJst(), -730) && Math.abs(Math.log(est / (out * x))) < Math.abs(Math.log(est / out)) - 0.2) out *= x; });
    return out;
  }
  // 全銘柄の推定(400銘柄 × 信用残の推定 + 感応度)は重いので、30ms ごとに画面へ制御を返しながら計算する(Chrome の「応答なし」を防ぐ)。
  // 同じデータ・同じ推定法の結果は覚えておき、ページの行き来や推定法の切り替えで計算し直さない
  const rankMemo = new Map();
  const yieldToUi = () => new Promise((r) => setTimeout(r, 0));
  // 推定法を続けて切り替えたとき、古い計算の結果で上書きしない
  let rankSeq = 0;
  async function refreshRank(onProgress) { const seq = ++rankSeq; const list = await computeRank(S.rankData, onProgress); if (seq !== rankSeq) return false; S.rank = list; return true; }
  function rankProgressStep(label, prog = $("#rankProgress")) {
    return (done, total) => { if (!prog) return; prog.hidden = done >= total; $("i", prog).style.width = `${Math.round(done / total * 100)}%`; $("span", prog).textContent = `${label} ${done}/${total}`; };
  }
  async function computeRank(data, onProgress) {
    const method = $("#rankMethod")?.value || S.set.creditMethod;
    const memo = rankMemo.get(method); if (memo && memo.data === data) return memo.list;
    // 計算中に同じ要求が来たら(ページの行き来など)、同じ計算を待つ
    const factors = { tpx: idxRows("TPX"), fx: idxRows("USDJPY"), tnx: idxRows("TNX") };
    const job = (async () => {
    const list = []; let t0 = performance.now();
    for (let i = 0; i < S.preds.length; i++) {
      list.push(rankRow(S.preds[i]));
      if (performance.now() - t0 > 30) { onProgress?.(i + 1, S.preds.length); await yieldToUi(); t0 = performance.now(); }
    }
    onProgress?.(S.preds.length, S.preds.length);
    // RS スコアの順位(0〜1、1 が一番強い)
    const rsAll = list.map((x) => x.rs).filter((v) => v !== null).sort((a, b) => a - b);
    list.forEach((x) => { x.rsPct = x.rs === null || !rsAll.length ? null : rsAll.filter((v) => v <= x.rs).length / rsAll.length; });
    return list;
    })();
    rankMemo.set(method, { data, list: job });
    job.catch(() => rankMemo.delete(method));
    return job;
    function rankRow(p) {
      const d = data.details[p.code], c = data.charts[p.code]; if (d && !d.sharesFixed) { d.shares = fixShares(d.shares, d.fund, c?.splits); d.sharesFixed = true; }
      const est = d && c ? SRCredit.estimateCredit(dropErrata(d.credit), c.prices, c.splits, { method }) : { rows: [] };
      const rows = est.rows; const last = rows.at(-1) || null; const price = c?.prices.at(-1)?.c ?? p.close;
      const daily = c ? c.prices.filter((r) => r.d >= (c.dailyFrom || "0000")) : [];
      const fifo = est.method === "fifo6m" || !rows.length ? est : SRCredit.estimateCredit(dropErrata(d.credit), c.prices, c.splits, { method: "fifo6m" });
      const exp = fifo.rows?.length ? expiryWithin(fifo, price, 91) : null;
      const sens = daily.length > 120 ? SRAna.sensitivity(daily, factors, 250, { roll: false, windows: [250] }) : null;
      const ph = c?.prices?.length > 30 ? SRAna.profitHolders(c.prices.slice(-180), profitShares(p.code, d?.shares).arg, { lookback: 0 }) : null;
      return {
        code: p.code, name: p.name, industry: p.industry, close: price, chg: num(p.change1d), rank: p.rank,
        ratio: last?.ratio ?? null, buy: last?.buy ?? null, sell: last?.sell ?? null, buyAmount: last?.buyAmount ?? null, sellAmount: last?.sellAmount ?? null,
        buyPnl: last?.buyPnl ?? null, sellPnl: last?.sellPnl ?? null, warmup: last?.warmup ?? true, date: last?.date ?? null,
        profit: ph?.ratio.at(-1) ?? null, profitGap: ph?.avg.at(-1) && price ? price / ph.avg.at(-1) - 1 : null,
        buy4w: SRCredit.changeOver(rows, "buy", 4), sell4w: SRCredit.changeOver(rows, "sell", 4), buyDays: last?.buyDays ?? null,
        mcap: d?.shares && price ? d.shares * price : null, buyToMcap: d?.shares && last?.buy ? last.buy * (last.splitFactor || 1) / d.shares : null, rows, shares: d?.shares || null,
        rs: SRAna.rsScore(daily), exp3m: exp?.buy.share ?? null, exp3mAmount: exp?.buy.amount ?? null, fx: sens?.main?.fx.b ?? null, beta: sens?.main?.beta.b ?? null,
      };
    }
  }
  // 全銘柄合計(金額加重)の推定評価損益率の推移。週ごとに各銘柄の最後の観測を足し合わせる
  function aggregateSeries(list, withWarmup = false) {
    const wk = (d) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + ((5 - t.getUTCDay() + 7) % 7)); return t.toISOString().slice(0, 10); };
    const acc = new Map();
    list.forEach((x) => {
      const per = new Map(); x.rows.forEach((r) => { if (withWarmup || !r.warmup) per.set(wk(r.date), r); });
      per.forEach((r, w) => { const a = acc.get(w) || { bA: 0, bC: 0, sA: 0, sC: 0, n: 0, buy: 0, sell: 0, bAll: 0, mc: 0 }; if (r.buyAmount !== null && r.buyCost) { a.bA += r.buyAmount; a.bC += r.buyCost; } if (r.sellAmount !== null && r.sellCost) { a.sA += r.sellAmount; a.sC += r.sellCost; } if (x.shares && r.close && r.buyAmount !== null) { a.bAll += r.buyAmount; a.mc += x.shares * r.close; } a.n++; acc.set(w, a); });
    });
    const out = [...acc.entries()].sort().map(([w, a]) => ({ time: w, buyPnl: a.bC ? a.bA / a.bC - 1 : null, sellPnl: a.sC ? 1 - a.sA / a.sC : null, ratio: a.sA ? a.bA / a.sA : null, bA: a.bA, sA: a.sA, n: a.n, buyToMcap: a.mc ? a.bAll / a.mc : null }));
    const maxN = Math.max(...out.map((o) => o.n), 0);
    return out.filter((o) => o.n >= maxN * 0.6); // 対象銘柄が少ない古い週は構成が偏るので除く
  }
  async function renderRank() {
    const table = $("#rankTable");
    if (!table.dataset.bound) {
      table.dataset.bound = "1";
      const inds = [...new Set(S.preds.map((r) => r.industry).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja"));
      $("#rankIndustry").innerHTML += inds.map((x) => `<option>${esc(x)}</option>`).join("");
      ["#rankFilter", "#rankIndustry", "#rankNoWarm"].forEach((s) => $(s).addEventListener("input", drawRankTable));
      $("#rankMethod").value = S.set.creditMethod;
      $("#rankMethod").addEventListener("change", async () => { S.set.creditMethod = $("#rankMethod").value; saveSettings(); if (!S.rankData) return; if (!(await refreshRank(rankProgressStep("推定を計算中")))) return; S.mmStocks = null; drawRankAgg(); await yieldToUi(); drawRankTable(); await yieldToUi(); drawMarginModel(); });
      table.addEventListener("click", (e) => { const th = e.target.closest("th[data-sort]"); if (th) { const k = th.dataset.sort; RK.desc = RK.sort === k ? !RK.desc : true; RK.sort = k; drawRankTable(); return; } const b = e.target.closest("[data-code]"); if (b) goChart(b.dataset.code); });
    }
    // 「相関を探す」で先に読み込んだときは、合計とモデルがまだ描かれていない
    if (S.rank) { drawRankTable(); if (!$("#rankAgg").innerHTML) drawRankAgg(); if (!$("#rankRatio").innerHTML) drawRatioModel(); if (!$("#rankModel").innerHTML) drawMarginModel(); return; }
    // 信用倍率・評価損益率の予想は全銘柄のデータを待たずに出す(Future Sight の market と自分の inst/market だけで描ける)
    if (!$("#rankRatio").innerHTML) drawRatioModel();
    table.innerHTML = '<tbody><tr><td class="muted pad">全銘柄の信用残と株価を読み込んでいます…(初回は十数MBの復号があります)</td></tr></tbody>';
    try { S.rankData = await loadRankData(); } catch (e) { table.innerHTML = `<tbody><tr><td class="pad">読み込めませんでした: ${esc(e.message)}</td></tr></tbody>`; return; }
    table.innerHTML = '<tbody><tr><td class="muted pad">全銘柄の信用残の推定を計算しています…</td></tr></tbody>';
    if (!(await refreshRank(rankProgressStep("推定を計算中")))) return;
    // 表(400行)とチャートを同じタスクで作ると、チャートの寸法を測るときに表のレイアウトまで待たされるので分ける
    drawRankAgg(); await yieldToUi(); drawRankTable(); await yieldToUi(); drawRatioModel(); drawMarginModel();
  }
  const RANK_COLS = [
    ["code", "銘柄", (x) => `<button type="button" class="link" data-code="${esc(x.code)}"><b>${esc(x.code)}</b> ${esc(x.name || "")}</button><small>${esc(x.industry || "")}</small>`, "s"],
    ["close", "終値", (x) => fmtPrice(x.close)], ["chg", "前日比", (x) => pctCell(x.chg, 2)],
    ["date", "信用 申込日", (x) => esc(x.date || "—"), "s"], ["ratio", "信用倍率", (x) => (x.ratio === null ? "—" : `${fmt(x.ratio, 2)}倍`)],
    ["buy", "買残(株)", (x) => fmt(x.buy)], ["sell", "売残(株)", (x) => fmt(x.sell)],
    ["buyAmount", "買残金額", (x) => oku(x.buyAmount)], ["sellAmount", "売残金額", (x) => oku(x.sellAmount)],
    ["buyPnl", "推定 買い方<br>評価損益率", (x) => (x.warmup && $("#rankNoWarm").checked ? '<span class="muted">—</span>' : pctCell(x.buyPnl))],
    ["sellPnl", "推定 売り方<br>評価損益率", (x) => (x.warmup && $("#rankNoWarm").checked ? '<span class="muted">—</span>' : pctCell(x.sellPnl))],
    ["profit", "含み益<br>保有者(推定)", (x) => (x.profit === null ? "—" : `${(x.profit * 100).toFixed(1)}%`)],
    ["profitGap", "株主の平均<br>取得価格比", (x) => pctCell(x.profitGap)],
    ["buy4w", "買残 4週", (x) => pctCell(x.buy4w, 0)], ["sell4w", "売残 4週", (x) => pctCell(x.sell4w, 0)],
    ["buyDays", "買残/出来高", (x) => (x.buyDays === null ? "—" : `${fmt(x.buyDays, 1)}日`)], ["buyToMcap", "買残/発行株", (x) => (x.buyToMcap === null ? "—" : `${(x.buyToMcap * 100).toFixed(2)}%`)],
    ["mcap", "時価総額", (x) => oku(x.mcap)],
    ["exp3m", "期日 3か月内<br>(買残比・推定)", (x) => (x.exp3m === null ? "—" : `${Math.round(x.exp3m * 100)}%<small>${oku(x.exp3mAmount)}</small>`)],
    ["rsPct", "RS 順位", (x) => (x.rsPct === null ? "—" : `${Math.round(x.rsPct * 100)}<small>${pct(x.rs)}</small>`)],
    ["fx", "為替感応度<br>(ドル円+1%)", (x) => (x.fx === null ? "—" : `<span class="${cls(x.fx)}">${x.fx >= 0 ? "+" : ""}${x.fx.toFixed(2)}%</span>`)],
    ["beta", "β(TOPIX)", (x) => (x.beta === null ? "—" : x.beta.toFixed(2))],
  ];
  function drawRankTable() {
    if (!S.rank) return;
    const q = $("#rankFilter").value.trim().toLowerCase(), ind = $("#rankIndustry").value, noWarm = $("#rankNoWarm").checked;
    let list = S.rank.filter((x) => (!q || x.code.toLowerCase().includes(q) || (x.name || "").toLowerCase().includes(q)) && (!ind || x.industry === ind));
    const key = RK.sort; const isStr = RANK_COLS.find((c) => c[0] === key)?.[3] === "s";
    const val = (x) => { if (noWarm && x.warmup && ["buyPnl", "sellPnl"].includes(key)) return null; return x[key]; };
    list.sort((a, b) => { const va = val(a), vb = val(b); if (va === null || va === undefined) return 1; if (vb === null || vb === undefined) return -1; const c = isStr ? String(va).localeCompare(String(vb), "ja") : va - vb; return RK.desc ? -c : c; });
    $("#rankCount").textContent = `${list.length}銘柄`;
    $("#rankTable").innerHTML = `<thead><tr><th>#</th>${RANK_COLS.map(([k, l]) => `<th data-sort="${k}" class="${RK.sort === k ? (RK.desc ? "desc" : "asc") : ""}">${l}</th>`).join("")}</tr></thead><tbody>${list.map((x, i) => `<tr><td class="muted">${i + 1}</td>${RANK_COLS.map(([k, , f], j) => (j === 0 ? `<th>${f(x)}</th>` : `<td>${f(x)}</td>`)).join("")}</tr>`).join("")}</tbody>`;
  }
  // ---------- 信用倍率(2市場)の予想 ----------
  // 公表値: JPX 信用取引現在高(週次・申込日は金曜・翌週の火曜に公表。data/inst/market の margin)
  // 実データ(先回り集計): stockAI が JPX 銘柄別信用取引残高(東証・全銘柄・毎営業日・翌営業日 16時に公表)を合計したもの(Future Sight の market.creditMarket)。
  //   金曜申込分の合計は月曜に出るので、公表(火曜)の前日に信用倍率がほぼ分かる。これは集計で、予測ではない。
  // 予測: その日の制度信用(日証金。翌営業日の昼まで)と前の営業日までの合計から出す値(SRMargin.ratioForecasts。2026-11-19 から分けて表示)
  const RM = { chart: null, basis: LS.get("stockrank-ratio-basis", "sh") === "amt" ? "amt" : "sh" };
  async function drawRatioModel() {
    const box = $("#rankRatio"); if (!box) return;
    await marketCredit().catch(() => null);
    const cm = S.market?.creditMarket; const off = (S.instMarket?.margin || []).filter((r) => num(r.buy) !== null && num(r.sell));
    const head = '<div class="row-head"><h3>信用倍率・信用評価損益率(2市場)の予想</h3><small>JPX が毎週火曜に公表する東証・名証の信用倍率(買残 ÷ 売残。<b>株数ベース</b>が主で、金額ベース = 買残金額 ÷ 売残金額も併記)と、日経の信用評価損益率(買い方)を、毎営業日の全銘柄の信用残(翌営業日 16時ごろ公表)から先に出します。<b class="tag-fc">予測</b>(その日の制度信用 = 日証金の値までの情報)と<b class="tag-act">実データ</b>(全銘柄の合計。金曜の分は公表値の前日に分かる先回り集計)を分けて表示します</small></div>';
    if (S.market?.loadFailed) { box.innerHTML = `<section class="panel">${head}${empty("Future Sight の市場データ(market)を読み込めませんでした(通信の失敗か時間切れ)。")}<p class="pad"><button type="button" class="btn" id="rankRatioRetry">読み直す</button></p></section>`; $("#rankRatioRetry", box)?.addEventListener("click", () => { box.innerHTML = '<p class="muted pad">読み込み中…</p>'; drawRatioModel(); }); return; }
    if (!cm?.daily?.length) { box.innerHTML = `<section class="panel">${head}${empty("全銘柄の信用残の合計(stockAI の scripts/build_margin_market.py)がまだ公開されていません。")}</section>`; return; }
    const chk = SRMargin.ratioCheck(off, cm.daily);
    // 予測(その日の引けの時点で公表済みのデータだけ)と、実データ(全銘柄の合計 = 翌営業日に分かる先回り集計)を分ける
    const bizCal = SRCal.makeBizCal(idxRows("TPX").map((r) => r.d));
    const todayD = bizCal.next(todayJst()); // 土日・祝日なら次の営業日
    let friD = SRMargin.friday(todayD); if (!bizCal.isBiz(friD)) friD = bizCal.prev(friD); // 金曜が休みの週の申込日は前の営業日
    const jsfTot = S.instMarket?.jsfTotals || [];
    const fcRows = SRMargin.ratioForecasts(cm.daily, off, [todayD, friD], bizCal.isBiz, jsfTot);
    const fcToday = fcRows.find((r) => r.date === todayD), fcFri = friD !== todayD ? fcRows.find((r) => r.date === friD) : null;
    const lastAct = fcRows.filter((r) => r.actual !== null).at(-1);
    const graded0 = fcRows.filter((r) => r.fc !== null && r.actual !== null).slice(-40);
    const fcMae = graded0.length ? graded0.reduce((a, r) => a + Math.abs(r.fc - r.actual), 0) / graded0.length : null;
    const gJ = graded0.filter((r) => r.used === "jsf");
    const maeJ = gJ.length ? gJ.reduce((a, r) => a + Math.abs(r.fc - r.actual), 0) / gJ.length : null, maeN = gJ.length ? gJ.reduce((a, r) => a + Math.abs(r.fcNaive - r.actual), 0) / gJ.length : null;
    const basisText = (r) => (r.used === "jsf" ? `${esc(r.base)} の全銘柄の合計 + 日証金(制度信用)の ${esc(r.jsfTo)} までの変化(β 買 ${r.beta.b.toFixed(2)}・売 ${r.beta.s.toFixed(2)})` : `${esc(r.base)} の全銘柄の合計のまま(日証金の値が${jsfTot.length ? "まだ無い" : "読み込めない"}ため)`);
    const fcCover = graded0.filter((r) => r.lo !== null).length ? graded0.filter((r) => r.lo !== null && r.actual >= r.lo && r.actual <= r.hi).length / graded0.filter((r) => r.lo !== null).length : null;
    const sgn = (a, b) => (num(a) === null || num(b) === null ? "" : `${a - b >= 0 ? "+" : ""}${(a - b).toFixed(2)}`);
    const amtTxt = (v) => (num(v) === null ? "—" : v.toFixed(2));
    const fcCard = (r, label) => (r && r.fc !== null ? `<article class="is-forecast"><span>予測 · ${label}</span><strong>${r.fc.toFixed(2)}<small>倍(株数)</small></strong><em>95% の幅 ${r.lo === null ? "—" : r.lo.toFixed(2)}〜${r.hi === null ? "—" : r.hi.toFixed(2)}。金額ベース ${amtTxt(r.fcAmt)}倍(幅 ${amtTxt(r.loAmt)}〜${amtTxt(r.hiAmt)})。${basisText(r)}</em></article>` : "");
    const targets = await marginTargets().catch(() => []);
    const graded = SRMargin.gradeNowcasts(cm.nowcast, off, targets).reverse();
    const dEst = SRMargin.dailyEstimates(cm.daily, targets, off); const dLast = dEst.filter((r) => r.pl !== null).at(-1);
    const lastPl = targets.filter((o) => Number.isFinite(o.y)).at(-1);
    const pct2 = (v) => (num(v) === null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`);
    const lastOff = off.at(-1); const lastD = SRMargin.cleanDaily(cm.daily).at(-1);
    const r3 = (v) => (num(v) === null ? "—" : v.toFixed(2));
    const pctE = (v) => (num(v) === null ? "—" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(3)}%`);
    const sus = cm.daily.filter((r) => r.suspect).map((r) => r.date);
    // 表は株数ベース / 金額ベースを右上のボタンで切り替える(2026-12-09。選んだ方は端末に保存)
    const rmTable = () => {
      const A = RM.basis === "amt"; const F = A ? { fc: "fcAmt", lo: "loAmt", hi: "hiAmt", act: "actualAmt", off: "offAmt" } : { fc: "fc", lo: "lo", hi: "hi", act: "actual", off: "off" };
      const x = (v) => (num(v) === null ? "—" : `${v.toFixed(2)}倍`);
      return `<table class="grid"><thead><tr><th>申込日</th><th class="col-fc">予測<br><small>${A ? "金額" : "株数"}</small></th><th class="col-fc">元にした情報</th><th class="col-fc">95% の幅</th><th class="col-act">実データ(先回り集計)<br><small>${A ? "金額" : "株数"}</small></th><th class="col-act">判明</th><th>公表値<br><small>${A ? "金額" : "株数"}</small></th><th>予測 − 実データ</th></tr></thead><tbody>
        ${fcRows.slice().reverse().slice(0, 32).map((r) => `<tr class="${r.off !== null ? "sel" : ""}"><th>${esc(r.date)}${r.date === todayD ? " <small>今日</small>" : ""}</th><td class="col-fc">${r.fc === null ? "—" : x(r[F.fc])}</td><td class="col-fc"><small>${r.base ? (r.used === "jsf" ? `合計 ${esc(r.base.slice(5))} + 日証金 ${esc(r.jsfTo.slice(5))}` : `合計 ${esc(r.base.slice(5))} のまま`) : "—"}</small></td><td class="col-fc"><small>${num(r[F.lo]) === null ? "—" : `${r[F.lo].toFixed(2)}〜${r[F.hi].toFixed(2)}`}</small></td><td class="col-act">${r.actual === null ? '<span class="muted">未判明</span>' : x(r[F.act])}</td><td class="col-act"><small>${esc(r.actualAt || "")}</small></td><td>${r.off === null ? "" : `${x(r[F.off])}<small>${esc(r.offAt || "")}</small>`}</td><td>${sgn(r[F.fc], r[F.act])}</td></tr>`).join("")}
      </tbody></table>`;
    };
    box.innerHTML = `<section class="panel">${head}
      <div class="cards">
        <article><span>最新の公表値</span><strong>${lastOff ? r3(lastOff.buy / lastOff.sell) : "—"}<small>倍(株数)</small></strong><em>金額ベース ${lastOff && num(lastOff.buyAmount) !== null && num(lastOff.sellAmount) ? (lastOff.buyAmount / lastOff.sellAmount).toFixed(2) : "—"}倍 · ${esc(lastOff?.date || "")} 申込分 · 買残 ${lastOff ? (lastOff.buy / 1e8).toFixed(2) : "—"}億株・売残 ${lastOff ? (lastOff.sell / 1e8).toFixed(2) : "—"}億株</em></article>
        ${fcCard(fcToday, `今日(${esc(todayD)})の信用倍率`)}
        ${fcCard(fcFri, `${esc(friD)} 申込分(公表は ${esc(fcFri?.offDue || "")} の予定)`)}
        ${lastAct ? `<article class="is-actual"><span>実データ(先回り集計)· ${esc(lastAct.date)} 申込分</span><strong>${lastAct.actual.toFixed(2)}<small>倍(株数)</small></strong><em>金額ベース ${amtTxt(lastAct.actualAmt)}倍。全銘柄(${fmt(lastD?.n_issues)}銘柄)の合計 × 名証の分の比。${esc(lastAct.actualAt || "")} の16時ごろに判明した確定の値で、予測ではありません${new Date(`${lastAct.date}T00:00:00Z`).getUTCDay() === 5 && lastAct.off === null ? `。金曜の分なので、公表値(${esc(lastAct.offDue || "")} 公表の予定)とほぼ同じ値` : ""}。買残 ${lastD ? (lastD.buy_sh / 1e8).toFixed(2) : "—"}億株・売残 ${lastD ? (lastD.sell_sh / 1e8).toFixed(2) : "—"}億株</em></article>` : ""}
        <article><span>信用評価損益率 最新の公表値</span><strong class="${cls(lastPl?.y)}">${pct2(lastPl?.y)}</strong><em>${esc(lastPl?.date || "")} 申込分 · ${esc(lastPl?.src || "")}</em></article>
        ${dLast ? `<article><span>信用評価損益率の推定(${esc(dLast.date)})</span><strong class="${cls(dLast.pl)}">${pct2(dLast.pl)}</strong><em>= ${esc(dLast.anchor)} の公表値 ${pct2(dLast.anchorY)} + b ${dLast.b.toFixed(2)} × 全銘柄の約定金額ベースの変化。下の「信用評価損益率」の欄に検証あり</em></article>` : ""}
        <article class="is-forecast"><span>予測の当たり方(予測 → 実データ)</span><strong>${fcMae === null ? "—" : fcMae.toFixed(2)}<small>倍</small></strong><em>平均の誤差(直近 ${graded0.length}営業日)。実データが 95% の幅に入った割合 ${fcCover === null ? "—" : `${Math.round(fcCover * 100)}%`}${gJ.length ? `。日証金を使えた ${gJ.length}日では ${maeJ.toFixed(3)}倍(前の日の合計のままなら ${maeN.toFixed(3)}倍)` : "。日証金を使えた日はまだありません"}</em></article>
        <article class="is-actual"><span>先回り集計の精度(金曜の合計 → 公表値)</span><strong>${chk.mae === null ? "—" : chk.mae.toFixed(3)}<small>倍</small></strong><em>平均の差(${chk.weeks.length}週)。同じ金曜の残高の集計なので一致するのが当然で、予測の精度ではありません。前回の公表値のままなら ${chk.maeNaive === null ? "—" : chk.maeNaive.toFixed(2)}倍</em></article>
      </div>
      <div id="rmChart" class="mini-chart"></div>
      <div class="row-head"><h3>信用倍率: 予測と実データ</h3><small><b class="tag-fc">予測</b> = その日の制度信用(日証金の融資残・貸株残。翌営業日の昼までに出る)と、前の営業日までの全銘柄の合計から出した値。その日の全銘柄の合計(16時)より先に分かる。<b class="tag-act">実データ</b> = その日の全銘柄の合計(翌営業日の16時に判明。金曜の分は公表値の前日に分かる先回り集計)。網掛けは公表値のある金曜申込分</small><div class="seg rm-basis" role="group" aria-label="信用倍率の計算の仕方">${[["sh", "株数ベース"], ["amt", "金額ベース"]].map(([k, l]) => `<button type="button" data-rm-basis="${k}" class="${k === RM.basis ? "active" : ""}" aria-pressed="${k === RM.basis}">${l}</button>`).join("")}</div></div>
      <div class="table-wrap" id="rmTable">${rmTable()}</div>
      <div class="row-head"><h3>信用評価損益率: 毎日の推定</h3><small>各日の値は、その日より前の申込日の公表値と、その日の全銘柄の約定金額ベースの変化から(全銘柄の合計と同じく翌営業日に分かる)</small></div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>申込日</th><th>評価損益率の推定</th><th>公表値</th><th>元にした公表値</th><th>b</th></tr></thead><tbody>
        ${dEst.filter((r) => r.pl !== null || r.plOff !== null).reverse().slice(0, 30).map((r) => `<tr class="${r.plOff !== null ? "sel" : ""}"><th>${esc(r.date)}</th><td class="${cls(r.pl)}">${r.pl === null ? "—" : pct2(r.pl)}</td><td>${r.plOff === null ? "" : pct2(r.plOff)}</td><td>${r.anchor ? `${esc(r.anchor)}(${pct2(r.anchorY)})` : "—"}</td><td>${r.b === null ? "—" : r.b.toFixed(2)}</td></tr>`).join("")}
      </tbody></table></div>
      <details class="mm-detail"><summary>信用倍率の週ごとの答え合わせ</summary>
      <div class="table-wrap"><table class="grid"><thead><tr><th>申込日</th><th>公表値</th><th>推定(金曜の合計 × 比)</th><th>誤差</th><th>買残の誤差</th><th>売残の誤差</th><th>前回の公表値</th></tr></thead><tbody>
        ${chk.weeks.slice(-12).reverse().map((w) => `<tr><th>${esc(w.date)}</th><td>${r3(w.off)}</td><td>${w.est.toFixed(3)}</td><td>${(w.est - w.off >= 0 ? "+" : "")}${(w.est - w.off).toFixed(3)}</td><td>${pctE(w.buyErr)}</td><td>${pctE(w.sellErr)}</td><td>${r3(w.naive)}</td></tr>`).join("")}
      </tbody></table></div></details>
      ${graded.length ? `<details class="mm-detail" open><summary>公表前に記録した推定の答え合わせ(事前登録 ${graded.length}件)</summary><div class="table-wrap"><table class="grid"><thead><tr><th>記録した日時</th><th>元にした日</th><th>当てる週(申込日)</th><th>信用倍率の推定</th><th>公表値</th><th>誤差</th><th>評価損益率の推定</th><th>公表値</th><th>誤差</th></tr></thead><tbody>
        ${graded.slice(0, 20).map((g) => `<tr><th>${esc(String(g.madeAt || "").slice(0, 16).replace("T", " "))}</th><td>${esc(g.basisDate)}</td><td>${esc(g.targetDate)}</td><td>${r3(g.ratio)}</td><td>${r3(g.offRatio)}</td><td>${g.ratioErr === null ? "未公表" : `${g.ratioErr >= 0 ? "+" : ""}${g.ratioErr.toFixed(3)}`}</td><td>${num(g.pl) === null ? "—" : `${g.pl.toFixed(2)}%`}</td><td>${num(g.offPl) === null ? "—" : `${g.offPl.toFixed(2)}%`}</td><td>${g.plErr === null ? "未公表" : `${g.plErr >= 0 ? "+" : ""}${g.plErr.toFixed(2)}pt`}</td></tr>`).join("")}
      </tbody></table></div><p class="foot">stockAI が公表の前に推定を記録し(data/shinyo/market_nowcast_log.csv。追記だけで書き換えない)、公表後にここで突き合わせます。</p></details>` : ""}
      <p class="foot">全銘柄の合計は東証だけ(公表値は東京+名古屋)。比(公表値 ÷ 合計)はそれまでの週の中央値で、いまは買残 ${((chk.fb - 1) * 100).toFixed(3)}%・売残 ${((chk.fs - 1) * 100).toFixed(3)}% だけ公表値が大きい(名古屋の分)。
        週の途中の推定は「今の値のまま」で、幅は過去の同じ日数の動き(信用倍率の対数の変化)から付けています。${sus.length ? `次の日は JPX が集計ミスのある値をそのまま公表しているため使っていません: ${sus.map(esc).join("、")}。` : ""}
        <b>株数ベースと金額ベース</b>: 株数ベース = 買残株数 ÷ 売残株数(JPX の「信用倍率」・個別銘柄の信用倍率と同じ)。金額ベース = 買残金額 ÷ 売残金額(金額は約定ベース。信用倍率を金額で出しているサイトもあるので、数字が合わないときはどちらかを確認)。売り方の平均単価のほうが高い(値がさ株に空売りが多い)ため、金額ベースは株数ベースより低く出ます。金額ベースの実データは全銘柄の金額の合計 × 比(公表値の金額 ÷ 合計)、予測は株数ベースの予測 × 元の日の(金額の倍率 ÷ 株数の倍率)です(日証金は株数だけなので、平均単価の比は元の日のままとみなしています)。
        元データ: ${esc(cm.source || "")}(stockAI の scripts/build_margin_market.py)。</p></section>`;
    $$("[data-rm-basis]", box).forEach((b) => b.addEventListener("click", () => {
      RM.basis = b.dataset.rmBasis; LS.set("stockrank-ratio-basis", RM.basis);
      $$("[data-rm-basis]", box).forEach((x) => { const on = x.dataset.rmBasis === RM.basis; x.classList.toggle("active", on); x.setAttribute("aria-pressed", String(on)); });
      const tw = $("#rmTable", box); if (tw) tw.innerHTML = rmTable();
    }));
    RM.chart?.remove(); RM.chart = null;
    const el = $("#rmChart"); if (!el) return;
    RM.chart = LW.createChart(el, { autoSize: true, ...chartTheme(), ...PAGE_CHART, localization: { locale: "ja-JP", dateFormat: "yyyy/MM/dd" } });
    const pf = { type: "custom", formatter: (v) => `${v.toFixed(2)}倍`, minMove: 0.01 };
    const ln = (o) => RM.chart.addSeries(LW.LineSeries, { priceFormat: pf, lastValueVisible: false, priceLineVisible: false, ...o });
    const from = SRMargin.cleanDaily(cm.daily)[0]?.date || "";
    ln({ color: alpha(css("--muted") || "#888888", 0.9), lineWidth: 2, title: "実データ(先回り集計)", lastValueVisible: true }).setData(fcRows.filter((r) => r.actual !== null).map((r) => ({ time: r.date, value: r.actual })));
    ln({ color: "#ffb300", lineWidth: 1, lineStyle: LW.LineStyle.Dashed, pointMarkersVisible: true, title: "予測(引け時点)", lastValueVisible: true }).setData(fcRows.filter((r) => r.fc !== null && r.date >= from).map((r) => ({ time: r.date, value: r.fc })));
    ln({ color: css("--credit-buy") || "#ef5350", lineWidth: 2, pointMarkersVisible: true, title: "公表値", lastValueVisible: true }).setData(off.filter((r) => r.date >= from).map((r) => ({ time: r.date, value: r.buy / r.sell })));
    // 金額ベース(細い点線。株数ベースが主)
    ln({ color: alpha(css("--muted") || "#888888", 0.6), lineWidth: 1, lineStyle: LW.LineStyle.Dotted, title: "実データ(金額)" }).setData(fcRows.filter((r) => num(r.actualAmt) !== null).map((r) => ({ time: r.date, value: r.actualAmt })));
    ln({ color: alpha(css("--credit-buy") || "#ef5350", 0.6), lineWidth: 1, lineStyle: LW.LineStyle.Dotted, pointMarkersVisible: true, title: "公表値(金額)" }).setData(off.filter((r) => r.date >= from && num(r.buyAmount) !== null && num(r.sellAmount)).map((r) => ({ time: r.date, value: r.buyAmount / r.sellAmount })));
    RM.chart.timeScale().fitContent();
  }
  // ---------- 信用評価損益率(買い方・2市場)の推定モデル ----------
  // 公表値: 手で入れた値 > data/events/margin_pl.json(毎週の Claude の定期タスク)> stockAI の経済指標の発表 > IRBANK の保存
  const MM = { kg: LS.get("stockrank-mm-k", 0.1), chart: null };
  async function marginTargets() {
    if (!S.mmSrc) {
      const json = (u) => fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const [irb, econ, file] = await Promise.all([SRData.own("irbank/market").catch(() => null), S.econ && !S.econ.error ? S.econ : SRData.fs("econ").catch(() => null), json("data/events/margin_pl.json")]);
      S.mmSrc = {
        // 保存した表(最新の取得分)と、取得のたびに積み上げた行(extra.損益率)。土日の日付は昔の年のずれなので除く
        irbank: SRMargin.mergeTargets(SRMargin.parseIrbank(irb?.pages), (irb?.margin || []).filter((r) => { const w = new Date(`${r.date}T00:00:00Z`).getUTCDay(); return w > 0 && w < 6; }).map((r) => ({ date: r.date, y: r.extra?.["損益率"] ? Number(String(r.extra["損益率"]).replace(/[+%]/g, "")) : NaN, src: "IRBANK" }))),
        econ: (econ?.releases || []).filter((r) => r.series_id === "JP_MARGIN_PL").map((r) => ({ date: r.period, y: Number(r.value), src: "stockAI の経済指標" })),
        file: (file?.values || []).map((r) => ({ date: r.date, y: Number(r.value), src: r.source ? `Claude の調査(${r.source})` : "Claude の調査" })),
        fileAt: file?.updatedAt || null,
      };
    }
    const manual = LS.get("stockrank-marginpl", []).map((r) => ({ date: r.date, y: Number(r.y), src: "手で入力" }));
    return SRMargin.mergeTargets(manual, S.mmSrc.file, S.mmSrc.econ, S.mmSrc.irbank);
  }
  function marginStocks() {
    if (!S.mmStocks) S.mmStocks = (S.rank || []).map((x) => ({ code: x.code, rows: SRMargin.prepRows(x.rows), prices: S.rankData.charts[x.code]?.prices || [] })).filter((s) => s.rows.length && s.prices.length);
    return S.mmStocks;
  }
  async function drawMarginModel() {
    const box = $("#rankModel"); if (!box || !S.rank) return;
    // 計算の途中で描き直しが始まったら(推定法の切り替えなど)、古い方はそこでやめる
    const seq = (drawMarginModel.seq = (drawMarginModel.seq || 0) + 1); const stale = () => seq !== drawMarginModel.seq;
    box.innerHTML = '<section class="panel"><p class="muted">信用評価損益率のモデルを計算中…</p></section>';
    const targets = await marginTargets(); if (stale()) return; const stocks = marginStocks();
    await yieldToUi(); if (stale()) return;
    const built = SRMargin.build(stocks, MM.kg, MM.kg); const model = SRMargin.fit(targets, built);
    const days = idxRows("TPX").map((r) => r.d); const now = SRMargin.nowcast(model, built, days);
    // 比べるもの: 回転なし(先入れ先出しだけ)と、建て替えの割合を変えたもの。1つ計算するごとに画面へ制御を返す
    const comp = [];
    for (const k of [0, 0.05, 0.1, 0.2]) { await yieldToUi(); if (stale()) return; const f = k === MM.kg ? model : SRMargin.fit(targets, SRMargin.build(stocks, k, k)); comp.push({ k, mae: f.mae, rmse: f.rmse, hit: f.hit, b: f.b }); }
    // 2026-11-11: 全銘柄の約定金額ベース(JPX 銘柄別信用取引残高の全銘柄 × 終値 ÷ 約定金額。stockAI の build_margin_market.py)と、
    //   素朴な比較相手「前回の公表値 + b × TOPIX の騰落(対数)」。同じ週どうしでも比べる
    await marketCredit().catch(() => null); if (stale()) return;
    const cmDaily = S.market?.creditMarket?.daily || []; const linkOf = SRMargin.linkSeries(cmDaily);
    await yieldToUi(); if (stale()) return;
    const pdf = cmDaily.length ? SRMargin.fitX(targets, linkOf, { minTrain: 3 }) : null;
    const pdfNow = pdf ? SRMargin.nowcastX(pdf, linkOf, SRMargin.cleanDaily(cmDaily).map((r) => r.date)) : [];
    await yieldToUi(); if (stale()) return;
    const tpxOf = SRMargin.logIndex(idxRows("TPX")); const tpx = SRMargin.fitX(targets, tpxOf, { minTrain: 12 });
    const evalW = new Set((pdf?.weekly || []).filter((o) => o.pred !== null).map((o) => o.date));
    const same = evalW.size ? [["前回の公表値のまま", SRMargin.score(pdf.weekly, evalW), true], [`推定 x(建て替え ${Math.round(MM.kg * 100)}%/週)`, SRMargin.score(model.weekly, evalW)], ["TOPIX の騰落", SRMargin.score(tpx.weekly, evalW)], ["全銘柄の約定金額", SRMargin.score(pdf.weekly, evalW)]] : [];
    const pcur = pdfNow.at(-1), plast = pdf?.weekly.at(-1);
    // 毎営業日の推定(公表の無い日のおおよその値。その日より前の公表値だけを使う)
    const dailyEst = cmDaily.length ? SRMargin.dailyEstimates(cmDaily, targets, (S.instMarket?.margin || []).filter((r) => num(r.buy) !== null && num(r.sell))) : [];
    const last = model.weekly.at(-1), cur = now.at(-1), lastT = targets.at(-1);
    const f2 = (v) => (v === null || v === undefined ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`);
    const cnt = (k) => targets.filter((o) => o.src.startsWith(k)).length;
    const pdfCard = pcur ? `<article><span>全銘柄の約定金額からの推定(${esc(pcur.date)})</span><strong class="${cls(pcur.y)}">${f2(pcur.y)}</strong><em>= ${esc(plast.date)} の公表値 ${f2(plast.y)} + b ${pdf.b?.toFixed(2)} × 変化 ${pcur.x - plast.x >= 0 ? "+" : ""}${(pcur.x - plast.x).toFixed(2)}pt · 95% の幅 ${pcur.lo.toFixed(1)}〜${pcur.hi.toFixed(1)}% · 検証 ${pdf.nEval}週の誤差 ${pdf.mae?.toFixed(2) ?? "—"}pt</em></article>` : "";
    const jpxErr = cmDaily.filter((r) => r.suspect).map((r) => r.date);
    const dailyTable = "" && dailyEst.length ? `<div class="row-head"><h3>毎日の推定(信用倍率・評価損益率)</h3><small>公表は週1回(金曜申込分を翌週に)。その間の日のおおよその値を、全銘柄の毎日の信用残から出します。各日の値は、その日より前に出ていた公表値だけを使っています(先を見ない)</small></div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>申込日</th><th>信用倍率の推定</th><th>公表値</th><th>評価損益率の推定</th><th>公表値</th><th>元にした公表値</th><th>b</th></tr></thead><tbody>
        ${dailyEst.slice().reverse().slice(0, 40).map((r) => `<tr class="${r.plOff !== null || r.ratioOff !== null ? "sel" : ""}"><th>${esc(r.date)}</th><td>${r.ratio.toFixed(2)}倍</td><td>${r.ratioOff === null ? "" : `${r.ratioOff.toFixed(2)}倍`}</td><td class="${cls(r.pl)}">${r.pl === null ? "—" : f2(r.pl)}</td><td>${r.plOff === null ? "" : f2(r.plOff)}</td><td>${r.anchor ? `${esc(r.anchor)}(${f2(r.anchorY)})` : "—"}</td><td>${r.b === null ? "—" : r.b.toFixed(2)}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="foot">評価損益率の推定 = 元にした公表値 + b × (その日の全銘柄の約定金額ベースの評価損益率 − 公表日の値)。信用倍率の推定 = その日の全銘柄の合計 × 名古屋の分の比。${jpxErr.length ? `${jpxErr.map(esc).join("、")} は JPX が集計ミスのある値をそのまま公表しているため、推定を出していません。` : ""}</p>` : "";
    const pdfTables = same.length ? `<div class="row-head"><h3>同じ週で比べる(全銘柄の約定金額がある ${evalW.size}週)</h3><small>全銘柄の信用残の PDF は 2026-09-25 からなので週が少なく、差は偶然の範囲かもしれません。公表前の推定は stockAI が記録しているので(上の「信用倍率」の答え合わせ)、週が増えたら見直してください</small></div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>前回の公表値 + b × …</th><th>平均の誤差</th><th>二乗平均の誤差</th><th>向きの的中</th></tr></thead><tbody>
        ${same.map(([l, c, naive]) => `<tr><th>${esc(l)}</th><td>${(naive ? c.maeNaive : c.mae)?.toFixed(2) ?? "—"}pt</td><td>${(naive ? c.rmseNaive : c.rmse)?.toFixed(2) ?? "—"}pt</td><td>${naive || c.hit === null ? "—" : `${Math.round(c.hit * 100)}%`}</td></tr>`).join("")}
      </tbody></table></div>
      <details class="mm-detail"><summary>全銘柄の約定金額ベースの週ごとの推定</summary><div class="table-wrap"><table class="grid"><thead><tr><th>申込日</th><th>公表値</th><th>推定(先を見ない)</th><th>誤差</th><th>全銘柄の約定金額ベースの x</th><th>b</th></tr></thead><tbody>${pdf.weekly.slice().reverse().map((o) => `<tr><th>${esc(o.date)}</th><td>${f2(o.y)}</td><td>${o.pred === null ? "—" : f2(o.pred)}</td><td>${o.pred === null ? "—" : `${(o.pred - o.y >= 0 ? "+" : "")}${(o.pred - o.y).toFixed(2)}`}</td><td>${f2(o.x)}</td><td>${o.b === undefined || o.b === null ? "—" : o.b.toFixed(2)}</td></tr>`).join("")}</tbody></table></div>
        <p class="foot">x = 株価のある銘柄(買残の金額の約7割。全銘柄の株価は不定期にしか取っていない)での「Σ 買残株数 × 終値 ÷ Σ 買残金額(約定ベース) − 1」を、前日と今日の両方で株価のある銘柄だけで日々の変化を測ってつないだ値。公表値(日経)とは水準も動きの大きさも少し違い(b ≈ 0.8)、理由はまだ分かっていません。</p></details>` : "";
    box.innerHTML = `<section class="panel"><div class="row-head"><h3>信用評価損益率(買い方・2市場)の推定</h3><small>日経などが毎週公表する東証・名証の信用買い方の評価損益率を、stockAI 対象銘柄の毎日の信用残から推定します。公表は申込日(金曜)の翌週。公表を待たずに、毎営業日の終値で今週の値を推定します</small></div>
      ${model.n < 15 ? `${empty(`対象銘柄の推定 x と公表値が重なる期間が短すぎます(${model.n}週)。`)}${pdfCard ? `<div class="cards">${pdfCard}</div><div id="mmChart" class="mini-chart tall-chart"></div>` : ""}${pdfTables}${dailyTable}` : `<div class="cards">
        <article><span>最新の公表値</span><strong class="${cls(lastT?.y)}">${f2(lastT?.y)}</strong><em>${esc(lastT?.date || "")} 申込分 · ${esc(lastT?.src || "")}</em></article>
        ${cur ? `<article><span>推定(${esc(cur.date)} の終値まで)</span><strong class="${cls(cur.y)}">${f2(cur.y)}</strong><em>95% の幅 ${cur.lo.toFixed(1)}〜${cur.hi.toFixed(1)}% · 公表日から ${Math.round(cur.weeks * 10) / 10}週</em></article>
        <article><span>前回の公表からの推定変化</span><strong class="${cls(cur.y - last.y)}">${cur.y - last.y >= 0 ? "+" : ""}${(cur.y - last.y).toFixed(2)}pt</strong><em>= b ${model.b?.toFixed(2)} × 対象銘柄の推定の変化 ${cur.x - last.x >= 0 ? "+" : ""}${(cur.x - last.x).toFixed(2)}pt</em></article>`
        : `<article><span>今週の推定</span><strong>—</strong><em>最新の公表日(${esc(last?.date || "")})より後の株価がまだありません(株価は ${esc(days.at(-1) || "")} まで)。株価が更新されると毎営業日の推定が出ます</em></article>
        <article><span>最新の週の答え合わせ</span><strong class="${cls(last?.pred)}">${f2(last?.pred)}</strong><em>${esc(last?.date || "")} 申込分の推定(先を見ない) → 公表値 ${f2(last?.y)}・誤差 ${last?.pred === null || last?.pred === undefined ? "—" : `${(last.pred - last.y >= 0 ? "+" : "")}${(last.pred - last.y).toFixed(2)}pt`}</em></article>`}
        <article><span>先を見ない検証の誤差(1週先)</span><strong>${model.mae?.toFixed(2) ?? "—"}<small>pt</small></strong><em>前回値のままの予想 ${model.maeNaive?.toFixed(2) ?? "—"}pt · 変化の向きの的中 ${model.hit === null ? "—" : `${Math.round(model.hit * 100)}%`}(${model.nEval}週)</em></article>
        ${pdfCard}
      </div>
      <div id="mmChart" class="mini-chart tall-chart"></div>
      <div class="ex-params mm-ctl"><label><span>建て替えの割合(1週あたり)</span>${seg([[0, "0%(回転なし)"], [0.05, "5%"], [0.1, "10%"], [0.2, "20%"]].map(([v, l]) => [String(v), l]), String(MM.kg), "mm-k")}</label></div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>モデル</th><th>平均の誤差</th><th>二乗平均の誤差</th><th>向きの的中</th><th>b</th></tr></thead><tbody>
        <tr><th>前回の公表値のまま</th><td>${model.maeNaive?.toFixed(2)}pt</td><td>${model.rmseNaive?.toFixed(2)}pt</td><td>—</td><td>—</td></tr>
        ${comp.map((c) => `<tr class="${c.k === MM.kg ? "sel" : ""}"><th>前回値 + b × 推定の変化(建て替え ${Math.round(c.k * 100)}%/週)</th><td>${c.mae?.toFixed(2)}pt</td><td>${c.rmse?.toFixed(2)}pt</td><td>${c.hit === null ? "—" : `${Math.round(c.hit * 100)}%`}</td><td>${c.b?.toFixed(2)}</td></tr>`).join("")}
        <tr><th>前回値 + b × TOPIX の騰落(素朴な比較相手)</th><td>${tpx.mae?.toFixed(2) ?? "—"}pt</td><td>${tpx.rmse?.toFixed(2) ?? "—"}pt</td><td>${tpx.hit === null ? "—" : `${Math.round(tpx.hit * 100)}%`}</td><td>${tpx.b?.toFixed(2) ?? "—"}</td></tr>
      </tbody></table></div>
      ${pdfTables}
      ${dailyTable}

      <details class="mm-detail"><summary>直近の週ごとの公表値と推定</summary><div class="table-wrap"><table class="grid"><thead><tr><th>申込日</th><th>公表値</th><th>推定(先を見ない)</th><th>誤差</th><th>対象銘柄の推定 x</th><th>出どころ</th></tr></thead><tbody>${model.weekly.slice(-20).reverse().map((o) => `<tr><th>${esc(o.date)}</th><td>${f2(o.y)}</td><td>${o.pred === null ? "—" : f2(o.pred)}</td><td>${o.pred === null ? "—" : `${(o.pred - o.y >= 0 ? "+" : "")}${(o.pred - o.y).toFixed(2)}`}</td><td>${f2(o.x)}</td><td>${esc(o.src)}</td></tr>`).join("")}</tbody></table></div></details>`}
      <details class="mm-detail"><summary>公表値を手で入れる(日経・証券会社の発表を見て)</summary>
        <form id="mmForm" class="mm-form"><input type="date" name="date" required><input type="number" name="y" step="0.01" placeholder="例 -13.50" required><button class="btn" type="submit">追加</button></form>
        <p class="foot">入れた値はこの端末だけに保存され、同じ日の他の出どころより優先します。${LS.get("stockrank-marginpl", []).map((r) => `<span class="mm-chip">${esc(r.date)} ${f2(Number(r.y))} <button type="button" class="link" data-mm-del="${esc(r.date)}">✕</button></span>`).join(" ")}</p></details>
      <p class="foot">公表値 ${targets.length}週(IRBANK の保存 ${cnt("IRBANK")}・stockAI の経済指標 ${cnt("stockAI")}・Claude の調査 ${cnt("Claude")}${S.mmSrc.fileAt ? ` / ${esc(S.mmSrc.fileAt)} 更新` : ""}・手入力 ${cnt("手で")})。
        推定のしくみ: 銘柄ごとに信用買残の増減から建玉の取得コストを追い(増えた分はその間の VWAP、先入れ先出し、6か月で期日)、毎週その取得単価を時価との差の一定割合だけ時価に寄せます(同じ週の中での売り買いの回転・建て替え)。全銘柄を足した「時価 ÷ 取得コスト − 1」が対象銘柄の推定 x(信用残は公表された日以降だけ使い、その日の終値で値洗い)。公表値とは対象(約400銘柄と全銘柄)も回転の仕方も違い水準が合わないので、「前回の公表値 + b × x の変化」で今週の値を推定します。b はそれより前の公表値だけで決めています。
        検証では、建て替えなし(0%)より 5〜20% の方が誤差が小さく、含み益と含み損で割合を変えても良くなりませんでした。95% の幅は検証の誤差を公表日からの週数の平方根倍に広げたもので、急落の週は外れやすい点に注意。</p></section>`;
    $$("[data-mm-k]", box).forEach((b) => b.addEventListener("click", () => { MM.kg = Number(b.dataset.mmK); LS.set("stockrank-mm-k", MM.kg); drawMarginModel(); }));
    $("#mmForm")?.addEventListener("submit", (e) => { e.preventDefault(); const fd = new FormData(e.target); const d = String(fd.get("date")), y = Number(fd.get("y")); if (!d || !Number.isFinite(y)) return; const list = LS.get("stockrank-marginpl", []).filter((r) => r.date !== d); list.push({ date: d, y }); list.sort((a, b) => (a.date < b.date ? -1 : 1)); LS.set("stockrank-marginpl", list); drawMarginModel(); });
    $$("[data-mm-del]", box).forEach((b) => b.addEventListener("click", () => { LS.set("stockrank-marginpl", LS.get("stockrank-marginpl", []).filter((r) => r.date !== b.dataset.mmDel)); drawMarginModel(); }));
    MM.chart?.remove(); MM.chart = null;
    const el = $("#mmChart"); if (!el) return;
    MM.chart = LW.createChart(el, { autoSize: true, ...chartTheme(), ...PAGE_CHART, localization: { locale: "ja-JP", dateFormat: "yyyy/MM/dd" }, leftPriceScale: { visible: true, borderColor: css("--tv-border") } });
    const pf = { type: "custom", formatter: (v) => `${v.toFixed(1)}%`, minMove: 0.1 };
    const ln = (o) => MM.chart.addSeries(LW.LineSeries, { priceFormat: pf, lastValueVisible: false, priceLineVisible: false, ...o });
    const xs = ln({ color: alpha(css("--muted") || "#888888", 0.6), lineWidth: 1, priceScaleId: "left", title: "対象銘柄の推定 x" }); xs.setData([...model.weekly.map((o) => ({ time: o.date, value: o.x })), ...now.map((o) => ({ time: o.date, value: o.x }))].filter((o, i, a) => !i || o.time > a[i - 1].time));
    const off = ln({ color: css("--credit-buy") || "#ef5350", lineWidth: 2, pointMarkersVisible: true, title: "公表値", lastValueVisible: true }); off.setData(targets.map((o) => ({ time: o.date, value: o.y })));
    const pr = ln({ color: "#ffb300", lineWidth: 2, lineStyle: LW.LineStyle.Dashed, title: "推定(先を見ない)" }); pr.setData(model.weekly.filter((o) => o.pred !== null).map((o) => ({ time: o.date, value: o.pred })));
    if (pdf) {
      const pp = ln({ color: "#26a69a", lineWidth: 2, lineStyle: LW.LineStyle.Dashed, title: "全銘柄の約定金額から(先を見ない)" }); pp.setData(pdf.weekly.filter((o) => o.pred !== null).map((o) => ({ time: o.date, value: o.pred })));
      const dl = dailyEst.filter((r) => r.pl !== null);
      if (dl.length) { const pn = ln({ color: "#26a69a", lineWidth: 2, title: "毎日の推定(全銘柄から)", lastValueVisible: true }); pn.setData(dl.map((r) => ({ time: r.date, value: r.pl }))); }
    }
    if (now.length && last) {
      const head = { time: last.date, value: last.y };
      const nc = ln({ color: "#ffb300", lineWidth: 3, title: "今週の推定", lastValueVisible: true }); nc.setData([head, ...now.map((o) => ({ time: o.date, value: o.y }))]);
      [["lo", "下限"], ["hi", "上限"]].forEach(([k, l]) => { const s = ln({ color: alpha("#ffb300", 0.45), lineWidth: 1, lineStyle: LW.LineStyle.Dotted, title: l }); s.setData([head, ...now.map((o) => ({ time: o.date, value: o[k] }))]); });
    }
    [-20, -10, 0].forEach((lv) => off.createPriceLine({ price: lv, color: lv ? alpha(css("--down") || "#ef5350", 0.4) : css("--tv-grid2"), lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: !!lv, title: lv ? `${lv}%` : "" }));
    MM.chart.timeScale().fitContent();
  }

  function drawRankAgg() {
    const list = S.rank || []; const agg = aggregateSeries(list); const box = $("#rankAgg");
    const valid = list.filter((x) => x.buyAmount !== null);
    const sumB = valid.reduce((s, x) => s + x.buyAmount, 0), sumS = valid.reduce((s, x) => s + (x.sellAmount || 0), 0);
    const lastA = agg.at(-1);
    box.innerHTML = `<div class="cards"><article><span>買残金額の合計</span><strong>${oku(sumB)}<small>円</small></strong><em>${valid.length}銘柄の最新申込日</em></article><article><span>売残金額の合計</span><strong>${oku(sumS)}<small>円</small></strong><em>金額ベースの信用倍率 ${sumS ? (sumB / sumS).toFixed(2) : "—"}倍</em></article><article><span>推定 買い方評価損益率(合計)</span><strong class="${cls(lastA?.buyPnl)}">${pct(lastA?.buyPnl)}</strong><em>${esc(lastA?.time || "")} 週 · 金額加重 · ${lastA?.n ?? 0}銘柄</em></article><article><span>推定 売り方評価損益率(合計)</span><strong class="${cls(lastA?.sellPnl)}">${pct(lastA?.sellPnl)}</strong><em>同上</em></article></div>
      <section class="panel"><div class="row-head"><h3>対象銘柄合計の推定信用評価損益率と信用倍率(週次)</h3><small>点線は各銘柄の履歴の最初の約半年(慣らし期間・参考)。個別銘柄の信用残は stockAI・株探・IRBANK のどれも 2025年7〜9月からしか無いため、それより前は出せません(市場全体の信用倍率は「市場の指標」で 2002年から)。買い方が −20% 前後まで悪化すると投げ(セリング・クライマックス)が出やすい、と一般に言われる水準。あくまで stockAI の対象銘柄だけの推定</small></div><div id="rankAggChart" class="mini-chart"></div></section>`;
    rankChart?.remove(); rankChart = null;
    if (agg.length < 2) return;
    rankChart = LW.createChart($("#rankAggChart"), { autoSize: true, ...chartTheme(), ...PAGE_CHART, localization: { locale: "ja-JP", dateFormat: "yyyy/MM/dd" }, rightPriceScale: { ...chartTheme().rightPriceScale }, leftPriceScale: { visible: true, borderColor: css("--tv-border") } });
    const pf = { type: "custom", formatter: (v) => `${v.toFixed(1)}%`, minMove: 0.1 };
    // 慣らし期間: 各銘柄の信用残の履歴の最初の約半年(取得コストを「最初の日の終値」と置いた影響が残る期間)も含めた合計を、
    // 本番の線より前の部分だけ点線で出す。個別銘柄の信用残はどの取得元も 2025-07〜09 からしか無いので、これより前は出せない
    const warm = aggregateSeries(list, true).filter((o) => o.time < agg[0].time);
    if (warm.length) {
      const wl = (color, key, title, scale) => { const x = rankChart.addSeries(LW.LineSeries, { color: alpha(color, 0.6), lineWidth: 1, lineStyle: LW.LineStyle.Dotted, priceFormat: key === "ratio" ? { type: "price", precision: 2, minMove: 0.01 } : pf, title, lastValueVisible: false, priceLineVisible: false, ...(scale ? { priceScaleId: scale } : {}) }); const first = agg[0]; x.setData([...warm, first].filter((o) => o[key] !== null).map((o) => ({ time: o.time, value: key === "ratio" ? o.ratio : o[key] * 100 }))); };
      wl(css("--credit-buy") || "#ef5350", "buyPnl", ""); wl(css("--credit-sell") || "#2962ff", "sellPnl", ""); wl("#ffb300", "ratio", "", "left");
    }
    const b = rankChart.addSeries(LW.LineSeries, { color: css("--credit-buy"), lineWidth: 2, priceFormat: pf, title: "買い方" }); b.setData(agg.filter((o) => o.buyPnl !== null).map((o) => ({ time: o.time, value: o.buyPnl * 100 })));
    const s = rankChart.addSeries(LW.LineSeries, { color: css("--credit-sell"), lineWidth: 2, priceFormat: pf, title: "売り方" }); s.setData(agg.filter((o) => o.sellPnl !== null).map((o) => ({ time: o.time, value: o.sellPnl * 100 })));
    [0, -10, -20].forEach((lv) => b.createPriceLine({ price: lv, color: lv ? alpha(css("--down"), 0.5) : css("--tv-grid2"), lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: !!lv, title: lv ? `${lv}%` : "" }));
    const r = rankChart.addSeries(LW.LineSeries, { color: "#ffb300", lineWidth: 1, priceScaleId: "left", title: "信用倍率(金額)", priceFormat: { type: "price", precision: 2, minMove: 0.01 } }); r.setData(agg.filter((o) => o.ratio !== null).map((o) => ({ time: o.time, value: o.ratio })));
    rankChart.timeScale().fitContent();
  }

  // =====================================================================
  // 相関を探す(全銘柄の2つの指標の散布図・軌跡・相関の表)
  // =====================================================================
  const EX_DEF = { x: "ret", y: "dd", n: 3, m: 3, base: "m24", uni: "", ind: "", view: "scatter", rankKey: "mcap", rankMode: "none", rankN: 30, neutral: false, step: 5, count: 12, codes: "" };
  const EX = Object.assign({}, EX_DEF, LS.get("stockrank-explore", {}), { scan: null, hz: null, matrix: null });
  const EX_PRESETS = [
    ["n か月の騰落 × 調整の深さ", { x: "ret", y: "dd", view: "scatter" }],
    ["買残の増加 → その後の騰落", { x: "buyChg", y: "fret", view: "scatter" }],
    ["出来高の増え方 → その後の騰落", { x: "volRatio", y: "fret", view: "scatter" }],
    ["信用倍率 → その後の下げ", { x: "ratio", y: "fdd", view: "scatter" }],
    ["PBR × ROE", { x: "pbr", y: "roe", view: "scatter" }],
    ["モメンタム(12-1) → その後の超過", { x: "mom12_1", y: "fexcess", view: "scatter" }],
    ["軌跡: 買い方損益 → その後の騰落", { x: "buyPnl", y: "fret", view: "trail", m: 0.25, step: 5, count: 12 }],
    ["軌跡: 騰落 × 出来高の増え方", { x: "volRatioN", y: "ret", view: "trail", n: 0.25, step: 5, count: 12 }],
    ["RRG(相対回転グラフ)", { x: "rsRatio", y: "rsMom", view: "trail", step: 5, count: 10 }],
  ];
  const EX_PERIODS = [0.25, 0.5, 1, 3, 6, 12];
  const fmtNum = (v) => (v >= 1000 ? Math.round(v).toLocaleString("ja-JP") : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toPrecision(2));
  const exMetricText = (k) => SRExplore.byKey[k].label.replace(/(^| )n か月/g, `$1${SRExplore.periodLabel(EX.n)}`).replace(/(^| )m か月/g, `$1${SRExplore.periodLabel(EX.m)}`);
  // 図の値(対数目盛は log10、業種中立は 0〜1 の順位)を表示用の文字に
  const exFmt = (M, v, neutral) => { if (v === null || v === undefined) return "—"; if (neutral) return `${Math.round(v * 100)}位%`; const raw = M.log ? 10 ** v : v; return M.pct ? `${(raw * 100).toFixed(Math.abs(raw) < 0.1 ? 1 : 0)}%` : M.log ? fmtNum(raw) : Math.abs(raw) >= 100 ? raw.toFixed(0) : raw.toFixed(2); };
  const exSave = () => { const o = {}; Object.keys(EX_DEF).forEach((k) => { o[k] = EX[k]; }); LS.set("stockrank-explore", o); };
  function exStocks() {
    return S.rank.map((x) => { const c = S.rankData.charts[x.code], d = S.rankData.details[x.code]; return c && c.prices.length ? { code: x.code, name: x.name, industry: x.industry, prices: c.prices, dailyFrom: c.dailyFrom, credit: x.rows, shares: x.shares, fund: d?.fund || null, inst: S.exInst?.get(x.code) || null } : null; }).filter(Boolean);
  }
  // 機関の需給(銘柄ごとのファイル約400)を読む。読み終わるまでは「機関の需給」の指標は空
  async function loadExInst() {
    if (S.exInst) return; S.exInst = new Map();
    const codes = S.preds.map((r) => r.code); let i = 0;
    await Promise.all(Array.from({ length: 8 }, async () => { while (i < codes.length) { const c = codes[i++]; const x = await SRData.own(`inst/stocks/${c}`).catch(() => null); if (x) S.exInst.set(c, x); } }));
    const all = [...S.exInst.values()];
    const minDate = (k) => all.flatMap((x) => (x[k] || []).map((r) => r.date)).sort()[0] || "9999";
    const since = minDate("shorts"), bbSince = minDate("buyback");
    all.forEach((x) => { x.since = since; x.buybackSince = bbSince; });
    (S.exStocks || []).forEach((s) => { s.inst = S.exInst.get(s.code) || null; s._mk = null; });
  }
  const exMkt = () => idxRows("TPX").map((r) => ({ d: r.d, c: r.c }));
  // 基準日の最後の日(「その後」の指標を使うときは、その後の m か月がそろう日まで)
  function exLastDate() {
    const tpx = idxRows("TPX").map((r) => r.d); const lastDate = tpx.at(-1);
    const fut = SRExplore.byKey[EX.x].future || SRExplore.byKey[EX.y].future;
    const lim = fut ? SRCal.add(lastDate, -Math.ceil(EX.m * 30.44) + 3) : lastDate;
    let i = tpx.length - 1; while (i > 0 && tpx[i] > lim) i--; return { tpx, last: tpx[i] };
  }
  function exDates() {
    const { tpx, last } = exLastDate();
    const snap = (d) => { let i = tpx.length - 1; while (i > 0 && tpx[i] > d) i--; return tpx[i] || d; };
    if (EX.uni) { const s = S.exStocks.find((x) => x.code === EX.uni); return s ? SRExplore.weeklyDates(s).filter((d) => d <= last) : []; }
    if (EX.base === "latest") return [last];
    const months = EX.base === "m12" ? 12 : EX.base === "m60" ? 60 : 24;
    return SRExplore.monthlyDates(last, months).map(snap).filter((d, i, a) => a.indexOf(d) === i);
  }
  // 業種・上位/下位 N で絞った点。group: "top" | "bottom" | ""
  function exPoints(dates, xKey = EX.x, yKey = EX.y) {
    const mkt = exMkt(); const base = S.exStocks.filter((x) => (EX.uni ? x.code === EX.uni : !EX.ind || x.industry === EX.ind));
    let pts = dates.flatMap((T) => {
      let stocks = base; let pick = null;
      if (!EX.uni && EX.rankMode !== "none") { pick = SRExplore.pickRank(base, T, EX.rankKey, EX.rankN, EX.rankMode, EX.n, EX.m, mkt); stocks = base.filter((s) => pick.has(s.code)); }
      return SRExplore.points(stocks, T, xKey, yKey, EX.n, EX.m, { mkt }).map((p) => ({ ...p, group: pick?.get(p.code) || "" }));
    });
    if (EX.neutral && !EX.uni) pts = SRExplore.neutralize(pts);
    return { pts, stocks: base, mkt };
  }

  async function renderExplore() {
    const ctl = $("#exControls"), body = $("#exBody");
    if (!S.rank) {
      body.innerHTML = '<p class="muted pad">全銘柄の株価・信用残・業績を読み込んでいます…(ランキングと同じデータ。初回は十数MBの復号があります)</p>';
      try { S.rankData = await loadRankData($("#exProgress")); await refreshRank(); } catch (e) { body.innerHTML = `<p class="pad">読み込めませんでした: ${esc(e.message)}</p>`; return; }
    }
    if (!S.exStocks) S.exStocks = exStocks();
    if (!S.exInst) loadExInst().then(() => { if (S.view === "explore" && ["機関の需給"].some((g) => [EX.x, EX.y, EX.rankKey].some((k) => SRExplore.byKey[k].group === g))) renderExplore(); });
    const M = SRExplore.METRICS; const groups = [...new Set(M.map((m) => m.group))];
    const opts = (cur, noFuture) => groups.map((g) => { const list = M.filter((m) => m.group === g && !(noFuture && m.future)); return list.length ? `<optgroup label="${esc(g)}">${list.map((m) => `<option value="${m.key}" ${m.key === cur ? "selected" : ""}>${esc(exMetricText(m.key))}</option>`).join("")}</optgroup>` : ""; }).join("");
    const inds = [...new Set(S.exStocks.map((x) => x.industry).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja"));
    const per = (attr, cur, list) => seg(list.map((v) => [String(v), SRExplore.periodLabel(v)]), String(cur), attr);
    const isPreset = (o) => Object.entries(o).every(([k, v]) => EX[k] === v);
    ctl.innerHTML = `${seg([["scatter", "散布図"], ["trail", "軌跡(銘柄ごとにつなぐ)"], ["matrix", "相関の表(全指標)"]], EX.view, "ex-view")}
      <div class="ex-presets">${EX_PRESETS.map(([l, o], i) => `<button type="button" class="ex-preset ${isPreset(o) ? "active" : ""}" data-ex-preset="${i}">${esc(l)}</button>`).join("")}</div>
      ${EX.view === "matrix" ? "" : `<div class="ex-axes">
        <label><span>横軸 X</span><select id="exX">${opts(EX.x)}</select></label>
        <button type="button" class="btn" id="exSwap" title="X と Y を入れ替え">⇄</button>
        <label><span>縦軸 Y</span><select id="exY">${opts(EX.y)}</select></label>
      </div>`}
      <div class="ex-params">
        <label><span>n(過去の期間)</span>${per("ex-n", EX.n, EX_PERIODS)}</label>
        <label><span>m(その後の期間)</span>${per("ex-m", EX.m, EX_PERIODS.slice(0, 5))}</label>
        ${EX.view === "trail" ? `<label><span>点の間隔</span>${seg([["5", "5日"], ["10", "10日"], ["21", "1か月"], ["63", "3か月"]], String(EX.step), "ex-step")}</label>
          <label><span>点の数</span>${seg([["6", "6"], ["12", "12"], ["24", "24"]], String(EX.count), "ex-count")}</label>`
        : `<label><span>基準日</span>${seg([["latest", "最新の1日"], ["m12", "毎月末×1年"], ["m24", "毎月末×2年"], ["m60", "毎月末×5年"]], EX.base, "ex-base")}</label>`}
      </div>
      <div class="ex-params">
        <label><span>業種</span><select id="exInd"><option value="">全業種</option>${inds.map((x) => `<option ${x === EX.ind ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
        <label><span>上位・下位で絞る</span><span class="ex-rank">${seg([["none", "絞らない"], ["top", "上位"], ["bottom", "下位"], ["both", "上位と下位"]], EX.rankMode, "ex-rmode")}
          ${EX.rankMode === "none" ? "" : `<select id="exRankN">${[10, 20, 30, 50, 100].map((v) => `<option ${v === EX.rankN ? "selected" : ""}>${v}</option>`).join("")}</select><span class="muted">銘柄 ・ 並べる指標</span><select id="exRankKey">${opts(EX.rankKey, true)}</select>`}</span></label>
        ${EX.view === "scatter" ? `<label class="chk"><input type="checkbox" id="exNeutral" ${EX.neutral ? "checked" : ""}> 業種の中の順位で比べる(業種中立)</label>
          <label><span>1銘柄の時系列</span><input id="exUni" list="exCodes" placeholder="コード(空=全銘柄)" value="${esc(EX.uni)}" size="12"></label>` : ""}
        ${EX.view === "trail" ? `<label><span>銘柄を足す(コードをカンマ区切り)</span><input id="exCodesIn" list="exCodes" placeholder="例 7203,6758" value="${esc(EX.codes)}" size="18"></label>` : ""}
        <datalist id="exCodes">${S.exStocks.map((x) => `<option value="${esc(x.code)}">${esc(x.name || "")}</option>`).join("")}</datalist>
      </div>`;
    const redo = () => { EX.scan = null; EX.hz = null; EX.matrix = null; exSave(); renderExplore(); };
    $$("[data-ex-view]", ctl).forEach((b) => b.addEventListener("click", () => { EX.view = b.dataset.exView; redo(); }));
    $$("[data-ex-preset]", ctl).forEach((b) => b.addEventListener("click", () => { Object.assign(EX, EX_PRESETS[Number(b.dataset.exPreset)][1]); EX.uni = ""; redo(); }));
    $("#exX")?.addEventListener("change", (e) => { EX.x = e.target.value; EX.hz = null; exSave(); renderExplore(); });
    $("#exY")?.addEventListener("change", (e) => { EX.y = e.target.value; redo(); });
    $("#exSwap")?.addEventListener("click", () => { [EX.x, EX.y] = [EX.y, EX.x]; redo(); });
    [["n", "exN"], ["m", "exM"], ["step", "exStep"], ["count", "exCount"]].forEach(([k, a]) => $$(`[data-ex-${k}]`, ctl).forEach((b) => b.addEventListener("click", () => { EX[k] = Number(b.dataset[a]); redo(); })));
    $$("[data-ex-base]", ctl).forEach((b) => b.addEventListener("click", () => { EX.base = b.dataset.exBase; redo(); }));
    $$("[data-ex-rmode]", ctl).forEach((b) => b.addEventListener("click", () => { EX.rankMode = b.dataset.exRmode; redo(); }));
    $("#exRankN")?.addEventListener("change", (e) => { EX.rankN = Number(e.target.value); redo(); });
    $("#exRankKey")?.addEventListener("change", (e) => { EX.rankKey = e.target.value; redo(); });
    $("#exInd").addEventListener("change", (e) => { EX.ind = e.target.value; redo(); });
    $("#exNeutral")?.addEventListener("change", (e) => { EX.neutral = e.target.checked; redo(); });
    $("#exUni")?.addEventListener("change", (e) => { const v = e.target.value.trim().toUpperCase(); EX.uni = S.exStocks.some((x) => x.code === v) ? v : ""; redo(); });
    $("#exCodesIn")?.addEventListener("change", (e) => { EX.codes = e.target.value.toUpperCase().replace(/[^0-9A-Z,]/g, ""); redo(); });
    try {
      if (EX.view === "trail") exTrail(body); else if (EX.view === "matrix") exMatrix(body); else exScatter(body);
    } catch (e) { console.error(e); body.innerHTML = `<p class="pad">計算できませんでした: ${esc(e.message)}</p>`; }
  }
  const exFoot = '<p class="foot">相関があっても原因とは限りません(業種や相場全体の動きが両方を動かしていることがあります)。毎月の基準日を重ねると「その後 m」が隣の月どうしで重なるので点どうしが独立ではなく、|t| は実際より大きく出ます(目安は |t| が 2〜3 を超えるか、基準日ごとの相関が同じ向きにそろうか)。株価は分割調整済み、出来高は分割を反映、信用残は今の株数にそろえ、業績はその日までに発表された分だけを使います。「機関の需給」は取り始めてからの期間しか無いので、主に最新の基準日で使えます。2026-10-20 の JPX の訂正前の値は除いています。</p>';
  const exR = (r) => (r === null || r === undefined ? "—" : `${r >= 0 ? "+" : ""}${r.toFixed(2)}`);
  const exStrength = (r) => { const a = Math.abs(r ?? 0); return a >= 0.5 ? "強い" : a >= 0.3 ? "中くらいの" : a >= 0.1 ? "弱い" : "ほとんど無い"; };

  // ---------- 散布図 ----------
  function exScatter(body) {
    const dates = exDates(); const { pts, stocks } = exPoints(dates);
    const st = SRExplore.stats(pts); const X = SRExplore.byKey[EX.x], Y = SRExplore.byKey[EX.y];
    const nz = EX.neutral && !EX.uni; const fx = (v) => exFmt(X, v, nz), fy = (v) => exFmt(Y, v, nz);
    const multi = !EX.uni && dates.length > 1; const ic = multi ? SRExplore.icSeries(pts) : null;
    const filt = EX.rankMode !== "none" && !EX.uni ? `${{ top: "上位", bottom: "下位", both: "上位と下位" }[EX.rankMode]} ${EX.rankN}銘柄(${esc(exMetricText(EX.rankKey))}で並べる)` : "";
    const head = st.n < 10 ? empty(`点が少なすぎます(${st.n}点)。${X.future || Y.future ? "「その後」の指標は、基準日の後に m の期間の株価が必要です。" : ""}${[X, Y].some((M) => M.recent) ? "「機関の需給」は取り始めてからの期間しか無いので、基準日を「最新の1日」にしてください。" : ""}対象・期間を広げてください。`) : `
      <div class="cards ex-cards">
        <article><span>順位相関(スピアマン ρ)</span><strong class="${cls(st.rho)}">${exR(st.rho)}</strong><em>${exStrength(st.rho)}${st.rho > 0 ? "正の" : st.rho < 0 ? "負の" : ""}相関 · |t| = ${st.t === null ? "—" : Math.abs(st.t).toFixed(1)}</em></article>
        <article><span>相関係数(ピアソン r)</span><strong class="${cls(st.r)}">${exR(st.r)}</strong><em>上下1%を切り詰めて計算${nz ? " · 業種の中の順位どうし" : X.log || Y.log ? " · 対数目盛の軸は log10 で計算" : ""}</em></article>
        <article><span>点の数</span><strong>${st.n.toLocaleString("ja-JP")}</strong><em>${EX.uni ? `${esc(EX.uni)} の毎週 ${dates.length}回` : `${dates.length}回の基準日 × ${filt || `最大 ${stocks.length}銘柄`}`}</em></article>
        ${ic?.n ? `<article><span>IC(基準日ごとの ρ の平均)</span><strong class="${cls(ic.mean)}">${exR(ic.mean)}</strong><em>プラスの回 ${Math.round(ic.hit * 100)}% · IC÷ばらつき(IR) ${ic.ir === null ? "—" : ic.ir.toFixed(2)}</em></article>
          <article><span>上位20% − 下位20% の Y の平均の差</span><strong class="${cls(ic.spread)}">${Y.pct && !nz && !Y.log ? pct(ic.spread) : ic.spread.toFixed(3)}</strong><em>基準日ごとに X で並べた両端の差の平均</em></article>`
        : `<article><span>基準日</span><strong class="ex-date">${esc(dates.at(-1) || "—")}</strong><em>${X.future || Y.future ? `その後 ${SRExplore.periodLabel(EX.m)}がそろう最新の日` : "最新のデータの日"}</em></article>`}
      </div>`;
    const legend = `<b class="ex-key fit">━</b> 回帰直線 <b class="ex-key bins">●━</b> X を10等分した区間ごとの Y の中央値${EX.rankMode === "both" && !EX.uni ? ' <b class="ex-key top">●</b> 上位 <b class="ex-key bottom">●</b> 下位' : ""}。${multi ? "色が濃いほど新しい基準日。" : ""}★ = お気に入り・売買を記録した銘柄`;
    const lastT = dates.at(-1); const lastPts = pts.filter((p) => p.T === lastT).sort((a, b) => b.x - a.x);
    body.innerHTML = `${head}
      <section class="panel"><div class="row-head"><h3>${esc(exMetricText(EX.y))} <small>(縦)</small> × ${esc(exMetricText(EX.x))} <small>(横)</small></h3><small>点を押すとその銘柄のチャートへ。${legend}</small></div>
        <div id="exPlot" class="ex-plot"></div></section>
      ${st.quintiles ? `<section class="panel"><div class="row-head"><h3>X の大きさで5つに分けたときの Y</h3><small>相関係数は「直線的な関係」しか測れません。端の組だけ違う、真ん中だけ違う、のような形はこの表で見ます</small></div>
        <div class="table-wrap"><table class="grid"><thead><tr><th>X の組</th><th>X の範囲</th><th>点の数</th><th>Y の平均</th><th>Y の中央値</th><th>Y がプラスの割合</th></tr></thead><tbody>${st.quintiles.map((q) => `<tr><th>${["小さい 20%", "やや小さい", "真ん中", "やや大きい", "大きい 20%"][q.k - 1]}</th><td>${fx(q.xMin)} 〜 ${fx(q.xMax)}</td><td>${q.n}</td><td>${Y.pct && !nz && !Y.log ? pctCell(q.mean) : fy(q.mean)}</td><td>${Y.pct && !nz && !Y.log ? pctCell(q.median) : fy(q.median)}</td><td><span class="ex-bar"><i style="width:${Math.round(q.pos * 100)}%"></i></span>${Math.round(q.pos * 100)}%</td></tr>`).join("")}</tbody></table></div></section>` : ""}
      ${ic?.n > 2 ? `<section class="panel"><div class="row-head"><h3>基準日ごとの順位相関(IC)</h3><small>ファクター分析でよく使う見方。毎回同じ向きなら関係は安定、プラスとマイナスを行き来するなら偶然や相場つきの影響が大きい。IR(IC の平均 ÷ ばらつき)が 0.5 を超えると安定していると言われます</small></div><div id="exPerDate" class="ex-perdate"></div></section>` : ""}
      ${Y.future && !EX.uni ? `<section class="panel"><div class="row-head"><h3>先の期間ごとの効き方(IC の減衰)</h3><small>同じ X で、Y の「その後」の期間を 1週〜6か月に変えたときの相関。どのくらい先まで効くか、すぐ消えるかを見ます</small></div><div id="exHz">${EX.hz ? exHzHtml(EX.hz, Y) : '<button type="button" class="btn" id="exHzBtn">計算する</button>'}</div></section>` : ""}
      ${EX.uni && dates.length > 30 ? `<section class="panel"><div class="row-head"><h3>どちらが先に動くか(先行・遅行の相関)</h3><small>${esc(EX.uni)} の毎週の値で、今の X と k 週あとの Y の順位相関。右側(k &gt; 0)が高ければ X が先に動き、左側(k &lt; 0)なら Y が先</small></div><div id="exLag" class="ex-perdate"></div></section>` : ""}
      <section class="panel"><div class="row-head"><h3>「${esc(exMetricText(EX.y))}」と相関の強い指標を探す</h3><small>今の対象・基準日で、ほかの全部の指標との順位相関を計算して強い順に並べます。行を押すと横軸にします</small></div>
        <div id="exScan">${EX.scan ? exScanHtml(EX.scan) : '<button type="button" class="btn" id="exScanBtn">計算する</button>'}</div></section>
      ${lastPts.length ? `<section class="panel"><div class="row-head"><h3>銘柄の一覧(基準日 ${esc(lastT)}・X の大きい順)</h3><small>${lastPts.length}銘柄${lastPts.length > 100 ? "のうち上下 50" : ""}。CSV には全部の基準日の点が入ります</small><button type="button" class="btn" id="exCsv">CSV を保存</button></div>
        <div class="table-wrap tall"><table class="grid"><thead><tr><th>#</th><th>銘柄</th><th>業種</th><th>X: ${esc(exMetricText(EX.x))}</th><th>Y: ${esc(exMetricText(EX.y))}</th>${EX.rankMode !== "none" ? "<th>組</th>" : ""}</tr></thead><tbody>${(lastPts.length > 100 ? [...lastPts.slice(0, 50), null, ...lastPts.slice(-50)] : lastPts).map((p, i) => (p ? `<tr><td class="muted">${i < 50 || lastPts.length <= 100 ? i + 1 : lastPts.length - (100 - i)}</td><th><button type="button" class="link" data-code="${esc(p.code)}"><b>${esc(p.code)}</b> ${esc(p.name || "")}</button></th><td>${esc(p.industry || "")}</td><td>${fx(p.x)}</td><td>${fy(p.y)}</td>${EX.rankMode !== "none" ? `<td class="${p.group === "top" ? "up" : "down"}">${p.group === "top" ? "上位" : p.group === "bottom" ? "下位" : ""}</td>` : ""}</tr>` : '<tr><td colspan="6" class="muted">…</td></tr>')).join("")}</tbody></table></div></section>` : ""}
      ${exFoot}`;
    exPlot(pts, st, X, Y, fx, fy, multi ? dates : null, nz);
    if (ic?.n > 2) exBars($("#exPerDate"), ic.list.map((x) => ({ label: x.T.slice(2, 7).replace("-", "/"), v: x.ic, title: `${x.T} IC=${x.ic.toFixed(2)}(${x.n}銘柄)` })));
    if ($("#exLag")) { const s = S.exStocks.find((x) => x.code === EX.uni); const ll = SRExplore.leadLag(s, dates, EX.x, EX.y, EX.n, EX.m, 12, { mkt: exMkt() }); exBars($("#exLag"), ll.filter((x) => x.rho !== null).map((x) => ({ label: `${x.k > 0 ? "+" : ""}${x.k}週`, v: x.rho, title: `k=${x.k}週 ρ=${x.rho.toFixed(2)}(${x.n}点)` }))); }
    $("#exScanBtn")?.addEventListener("click", () => {
      $("#exScan").innerHTML = '<p class="muted">計算中…</p>';
      setTimeout(() => { const base = S.exStocks.filter((x) => (EX.uni ? x.code === EX.uni : !EX.ind || x.industry === EX.ind)); EX.scan = SRExplore.scan(base, dates, EX.y, EX.n, EX.m, { mkt: exMkt(), neutral: nz }); $("#exScan").innerHTML = exScanHtml(EX.scan); bindScan(); }, 30);
    });
    $("#exHzBtn")?.addEventListener("click", () => {
      $("#exHz").innerHTML = '<p class="muted">計算中…</p>';
      setTimeout(() => { const base = S.exStocks.filter((x) => !EX.ind || x.industry === EX.ind); const tpx = idxRows("TPX").map((r) => r.d); EX.hz = SRExplore.horizons(base, dates.filter((d) => d <= SRCal.add(tpx.at(-1), -190)), EX.x, EX.y, EX.n, [0.25, 0.5, 1, 3, 6], { mkt: exMkt(), neutral: nz }); $("#exHz").innerHTML = exHzHtml(EX.hz, Y); }, 30);
    });
    $("#exCsv")?.addEventListener("click", () => { const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`; const raw = (M, v) => (nz ? v : M.log ? 10 ** v : v); download(`explore_${EX.x}_${EX.y}.csv`, ["基準日,コード,銘柄,業種,X,Y,組", ...pts.map((p) => [p.T, p.code, q(p.name), q(p.industry), raw(X, p.x), raw(Y, p.y), p.group || ""].join(","))].join("\n")); });
    $$("[data-code]", body).forEach((b) => b.addEventListener("click", () => goChart(b.dataset.code)));
    const bindScan = () => $$("[data-ex-x]", body).forEach((b) => b.addEventListener("click", () => { EX.x = b.dataset.exX; EX.hz = null; exSave(); renderExplore(); window.scrollTo({ top: 0, behavior: "smooth" }); }));
    bindScan();
  }
  function exScanHtml(list) {
    const ic = list.some((x) => x.icMean !== null);
    return `<div class="table-wrap"><table class="grid"><thead><tr><th>指標(X)</th><th>順位相関 ρ</th><th></th><th>ピアソン r</th>${ic ? "<th>IC 平均</th><th>IC プラスの回</th>" : ""}<th>点の数</th></tr></thead><tbody>${list.map((x) => `<tr class="${x.key === EX.x ? "sel" : ""}"><th><button type="button" class="link" data-ex-x="${x.key}">${esc(exMetricText(x.key))}</button><small>${esc(x.group)}</small></th><td class="${cls(x.rho)}">${exR(x.rho)}</td><td><span class="ex-rbar ${x.rho < 0 ? "neg" : ""}"><i style="width:${Math.round(Math.min(1, Math.abs(x.rho ?? 0)) * 100)}%"></i></span></td><td>${exR(x.r)}</td>${ic ? `<td class="${cls(x.icMean)}">${exR(x.icMean)}</td><td>${x.hit === null ? "—" : `${Math.round(x.hit * 100)}%`}</td>` : ""}<td>${x.n}</td></tr>`).join("")}</tbody></table></div>`;
  }
  function exHzHtml(list, Y) {
    return `<div class="table-wrap"><table class="grid"><thead><tr><th>その後の期間</th><th>順位相関 ρ</th><th>IC 平均</th><th>IC プラスの回</th><th>上位20% − 下位20%</th><th>点の数</th></tr></thead><tbody>${list.map((x) => `<tr><th>${SRExplore.periodLabel(x.m)}</th><td class="${cls(x.rho)}">${exR(x.rho)}</td><td class="${cls(x.icMean)}">${exR(x.icMean)}</td><td>${x.hit === null ? "—" : `${Math.round(x.hit * 100)}%`}</td><td>${x.spread === null ? "—" : Y.pct && !EX.neutral ? pctCell(x.spread) : x.spread.toFixed(3)}</td><td>${x.n}</td></tr>`).join("")}</tbody></table></div><p class="foot">比べやすいように、基準日は6か月先までそろう日だけを使っています。</p>`;
  }
  // 図の軸の範囲・目盛り(上下 1% を除いた範囲)
  function exAxes(xs, ys, W, H, M) {
    const q = (a, p) => { const s = a.slice().sort((u, v) => u - v); return s[Math.round(p * (s.length - 1))]; };
    const dom = (a, p) => { let lo = q(a, p), hi = q(a, 1 - p); if (lo === hi) { lo -= 1e-9 + Math.abs(lo) * 0.1; hi += 1e-9 + Math.abs(hi) * 0.1; } const pad = (hi - lo) * 0.05; return [lo - pad, hi + pad]; };
    const p = xs.length > 200 ? 0.01 : 0; const [x0, x1] = dom(xs, p), [y0, y1] = dom(ys, p);
    const sx = (v) => M.l + (Math.min(x1, Math.max(x0, v)) - x0) / (x1 - x0) * (W - M.l - M.r), sy = (v) => H - M.b - (Math.min(y1, Math.max(y0, v)) - y0) / (y1 - y0) * (H - M.t - M.b);
    const ticks = (lo, hi) => { const step0 = (hi - lo) / 5; const mag = 10 ** Math.floor(Math.log10(step0)); const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= step0); const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12; v += step) out.push(+v.toPrecision(10)); return out; };
    return { x0, x1, y0, y1, sx, sy, ticks };
  }
  // 基準線(0%・倍率 1・RS 100 など)。業種中立なら真ん中(0.5)
  const exCenter = (Mt, nz) => (nz ? 0.5 : Mt.center !== undefined ? (Mt.log ? Math.log10(Mt.center) : Mt.center) : Mt.pct && !Mt.log ? 0 : null);
  function exGridSvg(A, X, Y, fx, fy, W, H, M, nz) {
    const cx = exCenter(X, nz), cy = exCenter(Y, nz);
    return `${A.ticks(A.x0, A.x1).map((v) => `<line x1="${A.sx(v)}" x2="${A.sx(v)}" y1="${M.t}" y2="${H - M.b}" class="ex-grid"/><text x="${A.sx(v)}" y="${H - M.b + 16}" text-anchor="middle">${esc(fx(v))}</text>`).join("")}
      ${A.ticks(A.y0, A.y1).map((v) => `<line x1="${M.l}" x2="${W - M.r}" y1="${A.sy(v)}" y2="${A.sy(v)}" class="ex-grid"/><text x="${M.l - 6}" y="${A.sy(v) + 4}" text-anchor="end">${esc(fy(v))}</text>`).join("")}
      ${cx !== null && cx > A.x0 && cx < A.x1 ? `<line x1="${A.sx(cx)}" x2="${A.sx(cx)}" y1="${M.t}" y2="${H - M.b}" class="ex-zero"/>` : ""}${cy !== null && cy > A.y0 && cy < A.y1 ? `<line x1="${M.l}" x2="${W - M.r}" y1="${A.sy(cy)}" y2="${A.sy(cy)}" class="ex-zero"/>` : ""}`;
  }
  // 散布図(SVG)。はみ出す点は縁に寄せて白抜きで描く
  function exPlot(pts, st, X, Y, fx, fy, dates, nz) {
    const box = $("#exPlot"); if (!box) return;
    const W = Math.max(300, box.clientWidth), H = isNarrow() ? 300 : 440; const M = { l: 54, r: 12, t: 10, b: 30 };
    if (!pts.length) { box.innerHTML = ""; return; }
    const A = exAxes(pts.map((p) => p.x), pts.map((p) => p.y), W, H, M);
    const mine = new Set([...S.favs, ...S.trades.map((t) => t.code)]);
    const dIdx = dates ? new Map(dates.map((d, i) => [d, i])) : null;
    const accent = css("--accent") || "#2962ff", warn = css("--warn") || "#ff9800", up = css("--up") || "#26a69a", dn = css("--down") || "#ef5350";
    const line = st.slope !== null && st.slope !== undefined ? `<line x1="${A.sx(A.x0)}" y1="${A.sy(st.intercept + st.slope * A.x0)}" x2="${A.sx(A.x1)}" y2="${A.sy(st.intercept + st.slope * A.x1)}" class="ex-fit"/>` : "";
    const order = pts.map((p, i) => i).sort((a, b) => (mine.has(pts[a].code) ? 1 : 0) - (mine.has(pts[b].code) ? 1 : 0));
    const binLine = st.bins?.length > 2 ? `<polyline points="${st.bins.map((b) => `${A.sx(b.x).toFixed(1)},${A.sy(b.y).toFixed(1)}`).join(" ")}" class="ex-bins"/>${st.bins.map((b) => `<circle cx="${A.sx(b.x).toFixed(1)}" cy="${A.sy(b.y).toFixed(1)}" r="3.5" class="ex-bindot"/>`).join("")}` : "";
    const both = EX.rankMode === "both";
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="ex-svg">${exGridSvg(A, X, Y, fx, fy, W, H, M, nz)}
      <g>${order.map((i) => { const p = pts[i]; const out = p.x < A.x0 || p.x > A.x1 || p.y < A.y0 || p.y > A.y1; const my = mine.has(p.code); const col = my ? warn : both && p.group === "top" ? up : both && p.group === "bottom" ? dn : accent; const op = dIdx ? 0.18 + 0.62 * (dIdx.get(p.T) / Math.max(1, dates.length - 1)) : pts.length < 300 ? 0.8 : 0.55; return `<circle cx="${A.sx(p.x).toFixed(1)}" cy="${A.sy(p.y).toFixed(1)}" r="${my ? 4 : pts.length < 300 ? 3.5 : 2.6}" fill="${out ? "none" : col}" stroke="${out || my ? col : "none"}" fill-opacity="${my ? 0.95 : op.toFixed(2)}"/>`; }).join("")}</g>
      ${line}${binLine}</svg><div class="ex-tip" hidden></div>`;
    exHover(box, W, H, pts.map((p) => ({ px: A.sx(p.x), py: A.sy(p.y), code: p.code, html: `<b>${esc(p.code)} ${esc(p.name || "")}</b><small>${esc(p.industry || "")} · 基準日 ${esc(p.T)}</small><span>X ${esc(fx(p.x))} · Y ${esc(fy(p.y))}</span>` })));
  }
  // 図の上の近い点を探して吹き出しを出す・押すとチャートへ
  function exHover(box, W, H, list) {
    const svg = $("svg", box), tip = $(".ex-tip", box);
    const near = (e) => { const r = svg.getBoundingClientRect(); const mx = (e.clientX - r.left) * W / r.width, my = (e.clientY - r.top) * H / r.height; let best = null, bd = 144; list.forEach((p, i) => { const d = (p.px - mx) ** 2 + (p.py - my) ** 2; if (d < bd) { bd = d; best = i; } }); return best; };
    svg.addEventListener("mousemove", (e) => {
      const i = near(e); if (i === null) { tip.hidden = true; return; }
      tip.hidden = false; tip.innerHTML = list[i].html;
      const br = box.getBoundingClientRect(); tip.style.left = `${Math.max(0, Math.min(e.clientX - br.left + 12, br.width - 220))}px`; tip.style.top = `${e.clientY - br.top + 12}px`;
    });
    svg.addEventListener("mouseleave", () => { tip.hidden = true; });
    svg.addEventListener("click", (e) => { const i = near(e); if (i !== null) goChart(list[i].code); });
  }
  // 棒グラフ(-1〜1 の相関など)
  function exBars(box, list) {
    if (!box || !list.length) return;
    const W = Math.max(300, box.clientWidth), H = 150, M = { l: 34, r: 8, t: 8, b: 22 };
    const bw = (W - M.l - M.r) / list.length; const lim = Math.max(0.3, ...list.map((x) => Math.abs(x.v))); const sy = (v) => M.t + (lim - v) / (2 * lim) * (H - M.t - M.b);
    const up = css("--up") || "#26a69a", dn = css("--down") || "#ef5350";
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="ex-svg">${[-lim, 0, lim].map((v) => `<line x1="${M.l}" x2="${W - M.r}" y1="${sy(v)}" y2="${sy(v)}" class="${v ? "ex-grid" : "ex-zero"}"/><text x="${M.l - 4}" y="${sy(v) + 4}" text-anchor="end">${v.toFixed(2)}</text>`).join("")}
      ${list.map((x, i) => `<rect x="${(M.l + i * bw + bw * 0.15).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" y="${Math.min(sy(0), sy(x.v)).toFixed(1)}" height="${Math.abs(sy(x.v) - sy(0)).toFixed(1)}" fill="${x.v >= 0 ? up : dn}"><title>${esc(x.title)}</title></rect>`).join("")}
      ${list.map((x, i) => (i % Math.ceil(list.length / 8) === 0 ? `<text x="${M.l + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(x.label)}</text>` : "")).join("")}</svg>`;
  }

  // ---------- 軌跡(銘柄ごとに n 日おきの点をつなぐ) ----------
  function exTrailStocks(last) {
    const mkt = exMkt(); let base = S.exStocks.filter((x) => !EX.ind || x.industry === EX.ind); let pick = null;
    const extra = EX.codes.split(",").filter(Boolean);
    let list;
    if (EX.rankMode !== "none") { pick = SRExplore.pickRank(base, last, EX.rankKey, EX.rankN, EX.rankMode, EX.n, EX.m, mkt); list = base.filter((s) => pick.has(s.code)); }
    else if (extra.length) list = [];
    else { const mine = new Set([...S.favs, ...S.trades.map((t) => t.code)]); list = base.filter((s) => mine.has(s.code)); if (!list.length) { pick = SRExplore.pickRank(base, last, "mcap", 15, "top", EX.n, EX.m, mkt); list = base.filter((s) => pick.has(s.code)); } }
    extra.forEach((c) => { const s = S.exStocks.find((x) => x.code === c); if (s && !list.includes(s)) list.push(s); });
    return { list: list.slice(0, 120), pick, mkt };
  }
  function exTrail(body) {
    const { tpx, last } = exLastDate();
    const dates = SRExplore.stepDates(tpx, EX.step, EX.count, last);
    const { list, pick, mkt } = exTrailStocks(last);
    const tr = SRExplore.trails(list, dates, EX.x, EX.y, EX.n, EX.m, { mkt });
    const X = SRExplore.byKey[EX.x], Y = SRExplore.byKey[EX.y]; const fx = (v) => exFmt(X, v), fy = (v) => exFmt(Y, v);
    const who = EX.rankMode !== "none" ? `${{ top: "上位", bottom: "下位", both: "上位と下位" }[EX.rankMode]} ${EX.rankN}銘柄(${esc(exMetricText(EX.rankKey))}・${esc(last)} 時点)` : EX.codes ? "指定した銘柄" : list.some((s) => S.favs.has(s.code) || S.trades.some((t) => t.code === s.code)) ? "お気に入り・売買を記録した銘柄" : "時価総額の上位 15銘柄";
    const rrg = EX.x === "rsRatio" && EX.y === "rsMom";
    body.innerHTML = `${tr.length ? "" : empty("描ける銘柄がありません。指標・期間・銘柄を変えてください。")}
      <section class="panel"><div class="row-head"><h3>軌跡: ${esc(exMetricText(EX.y))} <small>(縦)</small> × ${esc(exMetricText(EX.x))} <small>(横)</small></h3><small>${who}。${esc(dates[0] || "")} 〜 ${esc(dates.at(-1) || "")} を ${EX.step}営業日おきに ${dates.length}点。線の太い先端(●と銘柄コード)が一番新しい点。点に触れると日付と値、押すとチャートへ</small></div>
        <div id="exPlot" class="ex-plot"></div>
        ${rrg ? '<p class="foot">RRG(Relative Rotation Graph): 右上 = 先行(TOPIX より強く、勢いも増している)→ 右下 = 失速 → 左下 = 出遅れ → 左上 = 改善 → 右上… と時計回りに回りやすい、という見方です。RS-Ratio・RS-Momentum は本家の非公開の式の近似です。</p>' : ""}</section>
      ${tr.length ? `<section class="panel"><div class="row-head"><h3>銘柄ごとの最初と最後</h3><small>動いた向き(→)と距離。X・Y の変化を並べ替えに使えます</small></div>
        <div class="table-wrap"><table class="grid"><thead><tr><th>銘柄</th><th>X 最初</th><th>X 最後</th><th>Y 最初</th><th>Y 最後</th><th>点</th>${pick ? "<th>組</th>" : ""}</tr></thead><tbody>${tr.map((x) => { const a = x.path[0], b = x.path.at(-1); return `<tr><th><button type="button" class="link" data-code="${esc(x.code)}"><b>${esc(x.code)}</b> ${esc(x.name || "")}</button><small>${esc(x.industry || "")}</small></th><td>${fx(a.x)}</td><td>${fx(b.x)}</td><td>${fy(a.y)}</td><td>${fy(b.y)}</td><td>${x.path.length}</td>${pick ? `<td class="${pick.get(x.code) === "top" ? "up" : "down"}">${pick.get(x.code) === "top" ? "上位" : pick.get(x.code) === "bottom" ? "下位" : ""}</td>` : ""}</tr>`; }).join("")}</tbody></table></div></section>` : ""}
      ${exFoot}`;
    if (!tr.length) return;
    const box = $("#exPlot"); const W = Math.max(300, box.clientWidth), H = isNarrow() ? 340 : 520, M = { l: 54, r: 40, t: 10, b: 30 };
    const all = tr.flatMap((x) => x.path); const A = exAxes(all.map((p) => p.x), all.map((p) => p.y), W, H, M);
    const color = (i) => (pick && EX.rankMode === "both" ? (pick.get(tr[i].code) === "top" ? css("--up") : css("--down")) : `hsl(${(i * 137.5) % 360} 70% 50%)`);
    const quad = rrg ? [["先行", W - M.r - 6, M.t + 14, "end"], ["失速", W - M.r - 6, H - M.b - 6, "end"], ["出遅れ", M.l + 6, H - M.b - 6, "start"], ["改善", M.l + 6, M.t + 14, "start"]].map(([l, x, y, a]) => `<text x="${x}" y="${y}" text-anchor="${a}" class="ex-quad">${l}</text>`).join("") : "";
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="ex-svg">${exGridSvg(A, X, Y, fx, fy, W, H, M, false)}${quad}
      ${tr.map((x, i) => { const c = color(i); const ps = x.path.map((p) => [A.sx(p.x), A.sy(p.y)]); const segs = ps.slice(1).map((q, k) => `<line x1="${ps[k][0].toFixed(1)}" y1="${ps[k][1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}" stroke="${c}" stroke-width="${(0.8 + 2 * (k + 1) / ps.length).toFixed(1)}" stroke-opacity="${(0.25 + 0.65 * (k + 1) / ps.length).toFixed(2)}"/>`).join(""); const h = ps.at(-1); return `<g class="ex-trail">${segs}${ps.slice(0, -1).map((q) => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="1.8" fill="${c}" fill-opacity=".5"/>`).join("")}<circle cx="${h[0].toFixed(1)}" cy="${h[1].toFixed(1)}" r="4.5" fill="${c}" stroke="var(--panel)" stroke-width="1.2"/><text x="${(h[0] + 6).toFixed(1)}" y="${(h[1] - 5).toFixed(1)}" class="ex-lbl" fill="${c}">${esc(x.code)}</text></g>`; }).join("")}
      </svg><div class="ex-tip" hidden></div>`;
    exHover(box, W, H, tr.flatMap((x) => x.path.map((p, k) => ({ px: A.sx(p.x), py: A.sy(p.y), code: x.code, html: `<b>${esc(x.code)} ${esc(x.name || "")}</b><small>${esc(p.T)}(${k + 1}/${x.path.length}点目)</small><span>X ${esc(fx(p.x))} · Y ${esc(fy(p.y))}</span>` }))));
    $$("[data-code]", body).forEach((b) => b.addEventListener("click", () => goChart(b.dataset.code)));
  }

  // ---------- 相関の表(全指標どうし) ----------
  function exMatrix(body) {
    const dates = exDates();
    body.innerHTML = `<section class="panel"><div class="row-head"><h3>全指標どうしの順位相関</h3><small>基準日 ${dates.length}回(${esc(dates[0] || "")} 〜 ${esc(dates.at(-1) || "")})の全部の点で、指標を2つずつ組にして順位相関を計算します。似た指標の重なり(同じことを測っていないか)や、思わぬ関係を探すのに使います。マスを押すとその2つの散布図へ</small></div>
      <div id="exMat">${EX.matrix ? "" : '<button type="button" class="btn" id="exMatBtn">計算する(数秒かかります)</button>'}</div></section>${exFoot}`;
    const draw = () => {
      const { keys, M, N } = EX.matrix; const lab = (k) => exMetricText(k);
      const col = (r) => { if (r === null) return "transparent"; const a = Math.min(1, Math.abs(r)); return r >= 0 ? `color-mix(in srgb, var(--up) ${Math.round(a * 85)}%, transparent)` : `color-mix(in srgb, var(--down) ${Math.round(a * 85)}%, transparent)`; };
      $("#exMat").innerHTML = `<div class="table-wrap ex-mat-wrap"><table class="ex-mat"><thead><tr><th></th>${keys.map((k, j) => `<th title="${esc(lab(k))}">${j + 1}</th>`).join("")}</tr></thead><tbody>${keys.map((k, i) => `<tr><th title="${esc(SRExplore.byKey[k].group)}"><span>${i + 1}</span>${esc(lab(k))}</th>${keys.map((k2, j) => `<td style="background:${col(M[i][j])}" title="${esc(`${lab(k)} × ${lab(k2)}\nρ = ${M[i][j] === null ? "—" : M[i][j].toFixed(2)}(${N[i][j]}点)`)}" ${i !== j && M[i][j] !== null ? `data-ex-cell="${k2},${k}"` : ""}>${M[i][j] === null || i === j ? "" : Math.round(M[i][j] * 100)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <p class="foot">数字は ρ × 100(緑 = 正、赤 = 負)。両方の値がそろう点が 20 未満の組は空欄。「機関の需給」の指標は最近の基準日しか値が無いので、点が少ない点に注意。</p>`;
      $$("[data-ex-cell]", body).forEach((td) => td.addEventListener("click", () => { [EX.x, EX.y] = td.dataset.exCell.split(","); EX.view = "scatter"; EX.scan = null; EX.hz = null; exSave(); renderExplore(); window.scrollTo({ top: 0, behavior: "smooth" }); }));
    };
    if (EX.matrix) { draw(); return; }
    $("#exMatBtn").addEventListener("click", () => {
      $("#exMat").innerHTML = '<p class="muted">計算中…</p>';
      setTimeout(() => {
        const base = S.exStocks.filter((x) => !EX.ind || x.industry === EX.ind);
        const keys = SRExplore.METRICS.filter((m) => !m.future || ["fret", "fexcess", "fdd"].includes(m.key)).map((m) => m.key);
        EX.matrix = SRExplore.corrMatrix(base, dates, keys, EX.n, EX.m, { mkt: exMkt() }); draw();
      }, 30);
    });
  }

  // =====================================================================
  // 相場のスケジュール
  // =====================================================================
  const SCHED_KINDS = [["policy", "金融政策", "#e91e63"], ["macro", "経済指標", "#7e57c2"], ["earnings_fixed", "決算(日程確定)", "#ff8f00"], ["earnings", "決算(推定)", "#f7a600"], ["earnings_season", "決算シーズン", "#f7a600"], ["sq", "SQ", "#26a69a"], ["rights", "権利・配当落ち", "#ef5350"], ["dividend", "配当・分配金", "#8d6e63"], ["nisa", "積立・NISA", "#42a5f5"], ["index", "指数の入れ替え", "#5c6bc0"], ["credit", "信用期日", "#ff7043"], ["note", "stockAI のメモ", "#78909c"], ["claude", "Claude の調査", "#00acc1"]];
  const SC = { range: 30, off: new Set(LS.get("stockrank-sched-off", [])), open: new Set(), mode: LS.get("stockrank-sched-mode", "list"), weeks: LS.get("stockrank-sched-weeks", 8), shift: 0, day: null };
  const todayJst = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  async function loadSchedule() {
    if (S.sched) return S.sched;
    const json = (u) => fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [policy, claude, econ, earnings, inst] = await Promise.all([json("data/events/policy.json"), json("data/events/claude.json"), SRData.fs("econ").catch(() => null), SRData.fs("earnings").catch(() => null), S.instMarket !== undefined ? S.instMarket : SRData.own("inst/market").catch(() => null)]);
    if (S.instMarket === undefined) S.instMarket = inst;
    S.sched = { policy, claude, econ, earnings };
    return S.sched;
  }
  function scheduleEvents(from, to) {
    const tpx = idxRows("TPX"); const cal = SRCal.makeBizCal(tpx.map((r) => r.d));
    const names = Object.fromEntries(S.preds.map((r) => [r.code, r.name]));
    const d = S.sched || {}; const ev = [];
    ev.push(...SRCal.ruleEvents(from, to, cal));
    ev.push(...SRCal.estimateEarnings(d.earnings, from, to, names));
    ev.push(...SRCal.creditExpiryEvents(S.instMarket?.margin, from, to));
    (d.policy?.events || []).forEach((e) => { if (e.date >= from && e.date <= to) ev.push({ ...e, kind: "policy" }); });
    (d.econ?.notes?.upcoming || []).forEach((e) => { if (e.date >= from && e.date <= to) ev.push({ date: e.date, kind: "note", title: e.name, note: e.why ? `注目点: ${e.why}` : "" }); });
    (d.claude?.events || []).forEach((e) => { if (e.date >= from && e.date <= to) ev.push({ date: e.date, kind: e.kind === "earnings" ? "earnings_fixed" : e.kind && SCHED_KINDS.some(([k]) => k === e.kind) ? e.kind : "claude", title: e.title, note: [e.note, e.source ? `出典: ${e.source}` : ""].filter(Boolean).join(" · "), claude: true }); });
    // 日程が確定した決算(Claude の調査)がある会社は、推定の日付を出さない。
    // 題名に含まれる社名のうち一番長く一致する銘柄をその会社とみなす(「ソフトバンクグループ」を「ソフトバンク」と取り違えないため)
    const norm = (x) => String(x || "").normalize("NFKC").replace(/\s|株式会社|ホールディングス|フィナンシャル・?グループ/g, "");
    const fixedCodes = [];
    ev.filter((e) => e.kind === "earnings_fixed").forEach((e) => {
      const tt = norm(e.title); let best = null;
      S.preds.forEach((r) => { const n = norm(r.name); if (n.length >= 2 && tt.includes(n) && (!best || n.length > best.n.length)) best = { code: r.code, n }; });
      if (best) { fixedCodes.push({ code: best.code, date: e.date }); e.code = best.code; }
    });
    const near = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= 25 * 864e5;
    const out = ev.filter((e) => !(e.kind === "earnings" && fixedCodes.some((f) => f.code === e.code && near(f.date, e.date))));
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (b.strong ? 1 : 0) - (a.strong ? 1 : 0)));
  }
  async function renderSchedule() {
    const ctl = $("#schedControls"), body = $("#schedBody");
    await loadSchedule();
    const today = todayJst(); const cal = SC.mode === "cal";
    // カレンダーは月曜始まりの週を1行にする。前後へは4週ずつ動かす
    const monday = (d) => SRCal.add(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
    const from = cal ? SRCal.add(monday(today), SC.shift * 7) : today;
    const to = cal ? SRCal.add(from, SC.weeks * 7 - 1) : SRCal.add(from, SC.range);
    const all = scheduleEvents(from, to);
    const counts = Object.fromEntries(SCHED_KINDS.map(([k]) => [k, all.filter((e) => e.kind === k).length]));
    ctl.innerHTML = `${seg([["list", "リスト"], ["cal", "カレンダー(週ごと)"]], SC.mode, "sched-mode")}
      ${cal ? `${seg([[4, "4週"], [8, "8週"], [13, "3か月"], [26, "半年"]].map(([v, l]) => [String(v), l]), String(SC.weeks), "sched-weeks")}<div class="seg"><button type="button" data-sched-shift="-4">‹ 前</button><button type="button" data-sched-shift="0">今週</button><button type="button" data-sched-shift="4">次 ›</button></div>`
        : seg([[7, "1週間"], [14, "2週間"], [30, "1か月"], [90, "3か月"]].map(([v, l]) => [String(v), l]), String(SC.range), "sched-range")}
      <div class="sched-kinds">${SCHED_KINDS.filter(([k]) => counts[k]).map(([k, l, c]) => `<button type="button" class="chip-btn ${SC.off.has(k) ? "off" : ""}" data-sched-kind="${k}"><i style="background:${c}"></i>${l}<small>${counts[k]}</small></button>`).join("")}</div>`;
    const mine = new Set([...S.favs, ...S.trades.map((t) => t.code)]);
    const list = all.filter((e) => !SC.off.has(e.kind));
    const byDate = new Map(); list.forEach((e) => { if (!byDate.has(e.date)) byDate.set(e.date, []); byDate.get(e.date).push(e); });
    const wd = (d) => "日月火水木金土"[new Date(`${d}T00:00:00Z`).getUTCDay()];
    const kindOf = (k) => SCHED_KINDS.find(([x]) => x === k) || [k, k, "#999"];
    const dayHtml = (date, items) => {
      const earn = items.filter((e) => e.kind === "earnings"), other = items.filter((e) => e.kind !== "earnings");
      earn.sort((a, b) => (mine.has(b.code) ? 1 : 0) - (mine.has(a.code) ? 1 : 0) || (S.byCode.get(a.code)?.rank || 999) - (S.byCode.get(b.code)?.rank || 999));
      const open = SC.open.has(date) || earn.length <= 8;
      const earnHtml = earn.length ? `<div class="sched-item"><span class="kind" style="background:${kindOf("earnings")[2]}">決算(推定)</span><div><b>${earn.length}社</b> ${(open ? earn : earn.slice(0, 8)).map((e) => `<button type="button" class="link ${mine.has(e.code) ? "mine" : ""}" data-code="${esc(e.code)}" title="${esc(e.note)}">${mine.has(e.code) ? "★" : ""}${esc(e.code)} ${esc(S.byCode.get(e.code)?.name || "")}</button>`).join("・")}${!open ? ` <button type="button" class="link" data-sched-open="${date}">ほか ${earn.length - 8}社 ›</button>` : ""}<small>去年の同じ時期の発表日から推定(曜日をそろえて 52 週後)。正式な日付は各社の発表で確認</small></div></div>` : "";
      const otherHtml = other.map((e) => { const [, l, c] = kindOf(e.kind); return `<div class="sched-item ${e.strong ? "strong" : ""}"><span class="kind" style="background:${c}">${esc(l)}</span><div><b>${e.code ? `<button type="button" class="link ${mine.has(e.code) ? "mine" : ""}" data-code="${esc(e.code)}">${mine.has(e.code) ? "★" : ""}${esc(e.title)}</button>` : esc(e.title)}</b>${e.approx ? ' <em class="approx">目安</em>' : ""}${e.note ? `<small>${esc(e.note)}</small>` : ""}</div></div>`; }).join("");
      return `<div class="sched-day ${date === today ? "today" : ""}"><div class="sched-date"><b>${esc(date.slice(5).replace("-", "/"))}</b><span class="${["日", "土"].includes(wd(date)) ? "we" : ""}">${wd(date)}</span>${date === today ? "<em>今日</em>" : ""}</div><div class="sched-items">${otherHtml || ""}${earnHtml}</div></div>`;
    };
    let main;
    if (cal) {
      if (!SC.day || SC.day < from || SC.day > to) SC.day = today >= from && today <= to ? today : from;
      // 1日のマスに出すのは4件まで(重要なものから)。決算(推定)は「決算 N社」の1件にまとめる
      const cell = (date) => {
        const items = byDate.get(date) || []; const earn = items.filter((e) => e.kind === "earnings");
        const chips = items.filter((e) => e.kind !== "earnings").sort((a, b) => (b.strong ? 1 : 0) - (a.strong ? 1 : 0)).map((e) => { const [, l, c] = kindOf(e.kind); const star = e.code && mine.has(e.code) ? "★" : ""; return `<span class="cal-chip ${e.strong ? "strong" : ""}" style="--k:${c}" title="${esc(`${l}: ${e.title}${e.note ? `\n${e.note}` : ""}`)}">${star}${esc(e.title)}</span>`; });
        if (earn.length) { const my = earn.filter((e) => mine.has(e.code)).length; chips.push(`<span class="cal-chip" style="--k:${kindOf("earnings")[2]}" title="決算(推定) ${earn.length}社">決算 ${earn.length}社${my ? ` ★${my}` : ""}</span>`); }
        const max = 4; const more = chips.length - max;
        const dw = new Date(`${date}T00:00:00Z`).getUTCDay(); const hol = SRCal.JP_HOLIDAYS.has(date);
        const label = date.slice(8) === "01" || date === from ? `${Number(date.slice(5, 7))}/${Number(date.slice(8))}` : String(Number(date.slice(8)));
        return `<button type="button" class="cal-cell ${dw === 0 || dw === 6 || hol ? "off" : ""} ${date === today ? "today" : ""} ${date === SC.day ? "sel" : ""} ${date < today ? "past" : ""}" data-sched-day="${date}"><span class="cal-d">${label}${hol ? "<small>休</small>" : ""}</span>${chips.slice(0, more > 0 ? max - 1 : max).join("")}${more > 0 ? `<span class="cal-more">ほか ${more + 1}件</span>` : ""}</button>`;
      };
      const weeks = Array.from({ length: SC.weeks }, (_, w) => SRCal.add(from, w * 7));
      const grid = `<div class="cal-grid"><div class="cal-head"><span></span>${"月火水木金土日".split("").map((x, i) => `<span class="${i >= 5 ? "we" : ""}">${x}</span>`).join("")}</div>
        ${weeks.map((w) => `<div class="cal-week"><span class="cal-wk">${Number(w.slice(5, 7))}/${Number(w.slice(8))}<small>週</small></span>${Array.from({ length: 7 }, (_, i) => cell(SRCal.add(w, i))).join("")}</div>`).join("")}</div>`;
      const sel = byDate.get(SC.day) || [];
      main = `${grid}<section class="panel cal-detail"><div class="row-head"><h3>${esc(SC.day.slice(5).replace("-", "/"))}(${wd(SC.day)})の予定</h3><small>マスを押すとその日の詳しい予定をここに出します</small></div>${sel.length ? dayHtml(SC.day, sel) : '<p class="muted">表示するイベントはありません。</p>'}</section>`;
    } else {
      main = [...byDate.entries()].map(([date, items]) => dayHtml(date, items)).join("") || empty("この期間に表示するイベントはありません。");
    }
    const study = SRCal.eventStudy(idxRows("TPX"));
    const studyHtml = study.length ? `<section class="panel"><div class="row-head"><h3>過去の TOPIX の動き(イベント別)</h3><small>${esc(idxRows("TPX")[0]?.d || "")} からの日足。当日 = 前日の終値から当日の終値まで、前5日・後5日はその日をはさむ5営業日の騰落の平均</small></div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>イベント</th><th>回数</th><th>当日の平均</th><th>上がった割合</th><th>前5日</th><th>後5日</th></tr></thead><tbody>${study.map((x) => `<tr><th>${esc(x.label)}</th><td>${x.n}</td><td>${pctCell(x.day, 2)}</td><td>${Math.round(x.win * 100)}%</td><td>${pctCell(x.pre, 2)}</td><td>${pctCell(x.post, 2)}</td></tr>`).join("")}</tbody></table></div>
      <p class="foot">TOPIX は配当を含まない指数なので、権利落ち日は配当の分だけ下がって見えます。回数が少ないものは偶然の影響が大きい点に注意。</p></section>` : "";
    const src = [S.sched?.policy?.note, S.sched?.claude ? `Claude の調査: ${S.sched.claude.updatedAt || ""} 更新` : "Claude の調査: まだありません(毎週の定期タスクで追加)"].filter(Boolean).join(" / ");
    body.innerHTML = `${main}<p class="foot">${esc(src)}。決まりごとから計算した日付は「目安」と付けています(祝日・臨時の変更でずれることがあります)。★はお気に入り・売買を記録した銘柄。${cal ? "過去の週の決算(推定)は去年の日付からの推定のままです。" : ""}</p>${studyHtml}`;
    const re = () => renderSchedule();
    $$("[data-sched-mode]", ctl).forEach((b) => b.addEventListener("click", () => { SC.mode = b.dataset.schedMode; LS.set("stockrank-sched-mode", SC.mode); re(); }));
    $$("[data-sched-weeks]", ctl).forEach((b) => b.addEventListener("click", () => { SC.weeks = Number(b.dataset.schedWeeks); LS.set("stockrank-sched-weeks", SC.weeks); re(); }));
    $$("[data-sched-shift]", ctl).forEach((b) => b.addEventListener("click", () => { const v = Number(b.dataset.schedShift); SC.shift = v ? SC.shift + v : 0; re(); }));
    $$("[data-sched-range]", ctl).forEach((b) => b.addEventListener("click", () => { SC.range = Number(b.dataset.schedRange); re(); }));
    $$("[data-sched-kind]", ctl).forEach((b) => b.addEventListener("click", () => { const k = b.dataset.schedKind; SC.off.has(k) ? SC.off.delete(k) : SC.off.add(k); LS.set("stockrank-sched-off", [...SC.off]); re(); }));
    $$("[data-sched-day]", body).forEach((b) => b.addEventListener("click", () => { SC.day = b.dataset.schedDay; re(); requestAnimationFrame(() => $(".cal-detail")?.scrollIntoView({ behavior: "smooth", block: "nearest" })); }));
    $$("[data-sched-open]", body).forEach((b) => b.addEventListener("click", () => { SC.open.add(b.dataset.schedOpen); re(); }));
    $$("[data-code]", body).forEach((b) => b.addEventListener("click", () => goChart(b.dataset.code)));
  }

  // =====================================================================
  // マクロ・貿易
  // =====================================================================
  const MACRO_TABS = [["trade", "貿易統計"], ["export", "輸出・受注の指標"], ["econ", "経済指標"], ["markets", "市況・コモディティ"]];
  let macroChart = null; const MX = { flow: "export", area: "WORLD", item: null, cat: "all", sel: null, q: "", mk: null };
  async function renderMacro() {
    const tabs = $("#macroTabs");
    if (!tabs.dataset.built) { tabs.dataset.built = "1"; tabs.addEventListener("click", (e) => { const b = e.target.closest("[data-mtab]"); if (!b) return; S.set.macroTab = b.dataset.mtab; saveSettings(); MX.sel = null; renderMacro(); }); }
    tabs.innerHTML = MACRO_TABS.map(([k, l]) => `<button type="button" data-mtab="${k}" class="${S.set.macroTab === k ? "active" : ""}">${l}</button>`).join("");
    const body = $("#macroBody");
    if (!S.macro || !S.econ) { body.innerHTML = '<p class="muted pad">読み込み中…</p>'; [S.macro, S.econ] = await Promise.all([S.macro || SRData.fs("macro").catch(() => ({ error: true })), S.econ || SRData.fs("econ").catch(() => ({ error: true }))]); }
    macroChart?.remove(); macroChart = null;
    const fn = { trade: mxTrade, export: mxExport, econ: mxEcon, markets: mxMarkets }[S.set.macroTab] || mxTrade;
    try { body.innerHTML = fn(); } catch (e) { console.error(e); body.innerHTML = `<p class="pad">表示できませんでした: ${esc(e.message)}</p>`; }
    $("#macroSub").textContent = S.macro?.generatedAt ? `stockAI(Future Sight)の書き出し ${String(S.macro.generatedAt).slice(0, 16).replace("T", " ")}` : "";
    bindMacro(body);
  }
  function bindMacro(body) {
    const on = (sel, fn) => $$(sel, body).forEach((el) => el.addEventListener("click", () => fn(el)));
    on("[data-flow]", (el) => { MX.flow = el.dataset.flow; MX.item = null; renderMacro(); });
    on("[data-area]", (el) => { MX.area = el.dataset.area; renderMacro(); });
    on("[data-item]", (el) => { MX.item = MX.item === el.dataset.item ? null : el.dataset.item; renderMacro(); });
    on("[data-ecat]", (el) => { MX.cat = el.dataset.ecat; renderMacro(); });
    on("[data-esel]", (el) => { MX.sel = MX.sel === el.dataset.esel ? null : el.dataset.esel; renderMacro(); requestAnimationFrame(() => $("#mxDetail")?.scrollIntoView({ behavior: "smooth", block: "nearest" })); });
    on("[data-mk]", (el) => { MX.mk = MX.mk === el.dataset.mk ? null : el.dataset.mk; renderMacro(); requestAnimationFrame(() => $("#mxDetail")?.scrollIntoView({ behavior: "smooth", block: "nearest" })); });
    const q = $("#econQ", body); if (q) q.addEventListener("input", () => { MX.q = q.value; const pos = q.selectionStart; renderMacro().then(() => { const n = $("#econQ"); n?.focus(); n?.setSelectionRange(pos, pos); }); });
    const det = $("#mxDetailChart", body); if (det && det.dataset.series) drawMacroChart(det, JSON.parse(det.dataset.series), det.dataset.kind);
  }
  // [[日付, 値], ...] の系列を折れ線(kind=bar なら棒)で描く
  function drawMacroChart(el, series, kind) {
    macroChart?.remove();
    macroChart = LW.createChart(el, { autoSize: true, ...chartTheme(), ...PAGE_CHART, localization: { locale: "ja-JP", dateFormat: "yyyy/MM/dd" } });
    series.forEach((sr, i) => {
      const data = sr.points.map(([d, v]) => ({ time: normDate(d), value: num(v) })).filter((p) => p.time && p.value !== null).sort((a, b) => (a.time < b.time ? -1 : 1));
      const uniq = data.filter((p, j) => j === 0 || p.time !== data[j - 1].time);
      const maxAbs = Math.max(...uniq.map((p) => Math.abs(p.value)), 0);
      const priceFormat = { type: "custom", minMove: 0.01, formatter: (v) => v.toLocaleString("ja-JP", { maximumFractionDigits: maxAbs >= 1000 ? 0 : maxAbs >= 10 ? 1 : 2 }) };
      const s = kind === "bar" ? macroChart.addSeries(LW.HistogramSeries, { title: sr.name, priceLineVisible: false, priceFormat }) : macroChart.addSeries(LW.LineSeries, { color: sr.color || ["#2962ff", "#ff9800", "#26a69a"][i % 3], lineWidth: 2, title: sr.name, priceLineVisible: false, priceFormat });
      s.setData(kind === "bar" ? uniq.map((p) => ({ ...p, color: p.value >= 0 ? alpha(css("--up"), 0.8) : alpha(css("--down"), 0.8) })) : uniq);
    });
    macroChart.timeScale().fitContent();
  }
  function mxTrade() {
    const t = S.macro?.trade; if (!t?.available) return empty(t?.howToFetch ? `貿易統計はまだ取得されていません: ${t.howToFetch}` : "貿易統計のデータがありません。");
    const flowL = { export: "輸出", import: "輸入" }; const blocks = t.blocks?.[MX.flow] || {};
    if (!blocks[MX.area]) MX.area = "WORLD"; const rows = blocks[MX.area] || []; const n = t.months.length - 1;
    const ex = t.blocks?.export?.WORLD?.[0], im = t.blocks?.import?.WORLD?.[0];
    const bal = t.months.map((m, i) => [m, ex?.values?.[i] != null && im?.values?.[i] != null ? ex.values[i] - im.values[i] : null]);
    const focus = MX.flow === "export" ? /半導体等|自動車|鉄鋼|科学光学|電算機|原動機|非鉄金属|船舶/ : /原油|液化天然ガス|石炭|医薬品|半導体等|通信機|電算機|衣類|穀物/;
    const sel = MX.item ? rows.find((r) => r.name === MX.item) : null;
    const detail = sel ? { series: [{ name: `${sel.name}(${flowL[MX.flow]}・${t.areas[MX.area] || MX.area})`, points: t.months.map((m, i) => [m, sel.values[i]]) }], kind: "line", title: `${sel.name} の推移(億円)` } : { series: [{ name: "貿易収支", points: bal }], kind: "bar", title: "貿易収支(世界・月次・億円)" };
    const areaRows = sel ? Object.keys(t.areas).filter((a) => blocks[a]).map((a) => [a, blocks[a].find((r) => r.name === MX.item)]).filter(([, r]) => r) : [];
    return `<div class="cards"><article><span>輸出(世界・${esc(t.months[n])})</span><strong>${okuUnit(ex?.values?.[n])}</strong><em>前年比 ${pctCell(ex?.yoy)} · 3か月 ${pctCell(ex?.yoy3m)}</em></article><article><span>輸入</span><strong>${okuUnit(im?.values?.[n])}</strong><em>前年比 ${pctCell(im?.yoy)} · 3か月 ${pctCell(im?.yoy3m)}</em></article><article><span>貿易収支</span><strong class="${cls(bal[n]?.[1])}">${okuUnit(bal[n]?.[1])}</strong><em>輸出 − 輸入</em></article><article><span>期間</span><strong>${esc(t.months[0])}〜${esc(t.months[n])}</strong><em>${esc(t.fetchReport?.note || "")}</em></article></div>
      <section class="panel" id="mxDetail"><div class="row-head"><h3>${esc(detail.title)}</h3>${sel ? '<button type="button" class="btn" data-item="">収支に戻る</button>' : "<small>品目の行を押すと、その品目の推移に切り替わります</small>"}</div><div id="mxDetailChart" class="mini-chart" data-kind="${detail.kind}" data-series='${esc(JSON.stringify(detail.series))}'></div></section>
      <div class="row-head"><h3>品目別(${flowL[MX.flow]} · ${esc(t.areas[MX.area] || MX.area)} · 億円)</h3>${seg(Object.entries(flowL), MX.flow, "flow")}${seg(Object.keys(t.areas).filter((a) => blocks[a]).map((a) => [a, t.areas[a]]), MX.area, "area")}</div>
      <div class="table-wrap"><table class="grid left"><thead><tr><th>品目</th><th>${esc(t.months[n])}</th><th>前年同月比</th><th>3か月合計の前年比</th><th>3年の推移</th></tr></thead><tbody>${rows.map((r) => `<tr class="click ${r.code === "TOTAL" ? "total" : focus.test(r.name) ? "focus" : ""} ${MX.item === r.name ? "sel" : ""}" data-item="${esc(r.name)}"><th>${esc(r.name)}<small>${esc(r.code === "TOTAL" ? "" : r.code)}</small></th><td>${okuUnit(r.values[n])}</td><td>${pctCell(r.yoy)}</td><td>${pctCell(r.yoy3m)}</td><td>${spark(r.values.slice(-36), 160, 28, "var(--accent)")}</td></tr>`).join("")}</tbody></table></div>
      ${areaRows.length ? `<div class="row-head"><h3>${esc(MX.item)} の地域別</h3><small>地域別は各地域の上位20品目だけ</small></div><div class="table-wrap"><table class="grid left"><thead><tr><th>地域</th><th>${esc(t.months[n])}</th><th>前年同月比</th><th>3か月の前年比</th><th>推移</th></tr></thead><tbody>${areaRows.map(([a, r]) => `<tr><th>${esc(t.areas[a] || a)}</th><td>${okuUnit(r.values[n])}</td><td>${pctCell(r.yoy)}</td><td>${pctCell(r.yoy3m)}</td><td>${spark(r.values.slice(-36), 160, 28, "var(--accent)")}</td></tr>`).join("")}</tbody></table></div>` : ""}
      <p class="foot">太字=注目品目。${(t.notes || []).map(esc).join(" ")} 出典: ${esc(t.source || "財務省 貿易統計")}。</p>`;
  }
  const EXPORT_RE = /輸出|輸入|貿易|出荷|受注|月次売上|販売高|TSMC|SEAJ|JEITA|WSTS|工作機械|半導体|DRAM|NAND|export|shipment/i;
  function econCards(items) {
    return `<div class="ec-grid">${items.map((it) => `<button type="button" class="ec-card ${it.available ? "" : "off"} ${MX.sel === it.id ? "sel" : ""}" data-esel="${esc(it.id)}"><header><b>${esc(it.name)}</b><small>${esc(it.catLabel || "")}${it.date ? ` · ${esc(it.date)}` : ""}</small></header>${it.available ? `<div class="ec-val"><strong>${fmt(it.last, Math.abs(num(it.last)) >= 1000 ? 0 : 2)}${it.unit && !["指数", "価格"].includes(it.unit) ? `<small> ${esc(it.unit)}</small>` : ""}</strong>${it.tName ? `<span>${esc(it.tName)} ${["yoy", "chg"].includes(it.transform) ? pctCell(it.tLast) : fmt(it.tLast, 2)}</span>` : ""}</div>${spark(it.spark, 220, 34)}` : `<p class="muted">未取得</p>`}</button>`).join("")}</div>`;
  }
  function econDetail(it) {
    if (!it) return "";
    const tSeries = it.tSeries?.length >= 6 && it.transform !== "level" ? it.tSeries : null;
    const series = [{ name: it.name, points: it.levelSeries || [] }];
    const tS = tSeries ? [{ name: `${it.tName || "変化"}${["yoy", "chg"].includes(it.transform) ? "(%)" : ""}`, points: tSeries.map(([d, v]) => [d, ["yoy", "chg"].includes(it.transform) && num(v) !== null ? v * 100 : v]) }] : null;
    const box = (t, v) => (v ? `<div><b>${t}</b><p>${esc(v)}</p></div>` : "");
    const rel = it.lastRelease;
    return `<section class="panel" id="mxDetail"><div class="row-head"><h3>${esc(it.name)}</h3><small>${esc(it.catLabel || "")} · ${esc(it.source || "")}${it.key ? ` ${esc(it.key)}` : ""} · ${esc(it.release || "")}</small><button type="button" class="btn" data-esel="${esc(it.id)}">閉じる</button></div>
      <div id="mxDetailChart" class="mini-chart" data-kind="line" data-series='${esc(JSON.stringify(tS || series))}'></div>
      <p class="foot">${tS ? `${esc(it.tName || "")}の推移。水準は最新 ${fmt(it.last, 2)}(前回 ${fmt(it.prior, 2)})。` : "水準の推移。"}</p>
      ${rel ? `<div class="read"><b>最新の発表(${esc(rel.period || "")})</b><p>結果 ${esc(rel.value ?? "—")}${esc(rel.unit || "")} · 前回 ${esc(rel.prior ?? "—")} · 予想 ${esc(rel.consensus ?? "—")} · 発表 ${esc(rel.released_at || "—")}</p>${rel.note ? `<p>${esc(rel.note)}</p>` : ""}</div>` : ""}
      <div class="learn">${box("何を測るデータか", it.measures)}${box("なぜ株に効くか", it.why)}${box("上がると", it.readUp)}${box("下がると", it.readDown)}${box("関係する日本株", it.jp)}${box("落とし穴", it.pitfalls)}</div></section>`;
  }
  function mxExport() {
    const e = S.econ; if (!e || e.error) return empty("経済指標(econ.json)を読めませんでした。");
    const items = (e.series || []).filter((it) => EXPORT_RE.test(`${it.name} ${it.measures || ""} ${it.key || ""}`));
    const rel = (e.releases || []).filter((r) => EXPORT_RE.test(`${r.name || ""} ${r.indicator || ""} ${r.note || ""}`));
    const sel = items.find((it) => it.id === MX.sel);
    return `<p class="foot">輸出・出荷・受注・月次売上に関係する指標(韓国の輸出、TSMC の月次売上、SEAJ・JEITA、工作機械受注など)を抜き出しています。財務省の貿易統計は「貿易統計」タブ。</p>${econDetail(sel)}${items.length ? econCards(items) : empty("該当する指標がまだありません。")}
      ${rel.length ? `<div class="row-head"><h3>発表データ(結果・前回・市場予想)</h3></div><div class="table-wrap"><table class="grid left"><thead><tr><th>指標</th><th>期間</th><th>結果</th><th>前回</th><th>予想</th><th>発表</th><th>メモ</th></tr></thead><tbody>${rel.slice().reverse().map((r) => `<tr><th>${esc(r.name || r.indicator || "")}</th><td>${esc(r.period || "")}</td><td>${esc(r.value ?? "—")}${esc(r.unit || "")}</td><td>${esc(r.prior ?? "—")}</td><td>${esc(r.consensus ?? "—")}</td><td>${esc(r.released_at || "")}</td><td><small>${esc(r.note || "")}</small></td></tr>`).join("")}</tbody></table></div>` : ""}`;
  }
  function mxEcon() {
    const e = S.econ; if (!e || e.error) return empty("経済指標(econ.json)を読めませんでした。");
    const cats = e.categories || {}; const items = e.series || [];
    const q = MX.q.trim().toLowerCase();
    const list = items.filter((it) => (MX.cat === "all" || it.cat === MX.cat) && (!q || `${it.name} ${it.catLabel || ""} ${it.measures || ""}`.toLowerCase().includes(q))).sort((a, b) => (b.available ? 1 : 0) - (a.available ? 1 : 0));
    const sel = items.find((it) => it.id === MX.sel);
    const catList = [["all", `すべて(${items.length})`], ...Object.entries(cats).map(([k, v]) => [k, `${typeof v === "string" ? v : v?.label || k}(${items.filter((it) => it.cat === k).length})`])];
    const rg = e.regime || {};
    return `${rg.quadrant ? `<div class="cards"><article><span>景気・物価の局面</span><strong>${esc(rg.quadrant)}</strong><em>${esc(rg.tilt || "")}</em></article><article><span>成長の勢い</span><strong>${fmt(rg.growth, 2)}</strong><em>${(rg.growthParts || []).map((p) => `${esc(p[1])} ${fmt(p[2], 1)}`).join(" · ")}</em></article><article><span>物価の勢い</span><strong>${fmt(rg.inflation, 2)}</strong><em>${(rg.inflationParts || []).map((p) => `${esc(p[1])} ${fmt(p[2], 1)}`).join(" · ")}</em></article></div>` : ""}
      <div class="filters">${seg(catList, MX.cat, "ecat")}<input id="econQ" type="search" placeholder="指標名で絞り込み" value="${esc(MX.q)}"></div>${econDetail(sel)}${econCards(list)}`;
  }
  function mxMarkets() {
    const m = S.macro || {}; const groups = [...(m.markets || []).map((s) => ({ label: s.label, items: s.items })), ...(m.commodities?.groups || []).map((g) => ({ label: g.label, items: g.items }))];
    if (!groups.length) return empty("市況データがありません。");
    const all = groups.flatMap((g) => g.items); const sel = all.find((it) => it.sym === MX.mk);
    const card = (it) => `<button type="button" class="ec-card ${it.available ? "" : "off"} ${MX.mk === it.sym ? "sel" : ""}" data-mk="${esc(it.sym)}"><header><b>${esc(it.name || it.sym)}</b><small>${esc(it.sym)}${it.unit ? ` · ${esc(it.unit)}` : ""}</small></header>${it.available ? `<div class="ec-val"><strong>${fmt(it.last, it.isRatio ? 3 : Math.abs(num(it.last)) >= 1000 ? 0 : 2)}</strong><span>${esc(it.date || "")}</span></div><div class="chgs"><span>1日 ${pctCell(it.chg1)}</span><span>20日 ${pctCell(it.chg20)}</span><span>1年 ${pctCell(it.chg250, 0)}</span></div>${spark(it.spark, 220, 34)}` : '<p class="muted">未取得</p>'}</button>`;
    return `${sel ? `<section class="panel" id="mxDetail"><div class="row-head"><h3>${esc(sel.name)}(${esc(sel.sym)})</h3><small>5年の週足</small><button type="button" class="btn" data-mk="${esc(sel.sym)}">閉じる</button></div><div id="mxDetailChart" class="mini-chart" data-kind="line" data-series='${esc(JSON.stringify([{ name: sel.name, points: sel.weekly || [] }]))}'></div></section>` : ""}${groups.map((g) => `<div class="row-head"><h3>${esc(g.label)}</h3></div><div class="ec-grid">${g.items.map(card).join("")}</div>`).join("")}<p class="foot">出典: stockAI の価格取得(Yahoo Finance 等)。カードを押すと5年の週足。</p>`;
  }

  // =====================================================================
  // 市場の指標(日経VI・VIX・NT倍率など、市場全体の指標を1か所で重ねて見る)
  // =====================================================================
  // データはすべて読み込み済みのものから作る(取得はしない):
  //   index-pages(2020年〜の日足)… 日経平均・TOPIX・S&P500・NASDAQ・VIX・米10年債・ドル円 → NT倍率もここから計算
  //   market.options.volIndices(直近約2年の日足)… 日経VI・VIX の期間構造・VVIX・SKEW・MOVE など
  //   inst/market(stock_rank が JPX から取得)… 空売り比率・裁定残・東証全体の信用倍率
  //   macro.markets / commodities(5年の週足)… 上に無い市況(ドル指数・SOX・商品など)
  let miChart = null; let miSeries = [];
  const MI_PALETTE = ["#e0584f", "#2962ff", "#ff9800", "#26a69a", "#ab47bc", "#8d6e63", "#00acc1", "#7cb342", "#ec407a", "#5c6bc0", "#ffca28", "#78909c"];
  const MI_RANGES = [["1M", "1か月", 31], ["3M", "3か月", 92], ["6M", "6か月", 183], ["YTD", "年初来", 0], ["1Y", "1年", 366], ["2Y", "2年", 731], ["5Y", "5年", 1827], ["ALL", "全期間", 0]];
  // 新しく足したとき同じ段に入れる単位。ここに無い系列は新しい段
  const MI_SCALE = { NKVI: "vol", VIX: "vol", VIX9D: "vol", VIX3M: "vol", VIX6M: "vol", VXN: "vol", OVX: "vol", GVZ: "vol", VVIX: "volhi", SKEW: "volhi", MOVE: "volhi", VIXTS: "ratio1", VIX9DR: "ratio1", MARGIN: "mratio", MRATIO_D: "mratio", MBUY: "mshares", MSELL: "mshares" };

  // インジケーター(TradingView と同じく、元の系列の足から計算して重ねる/下の段に出す)。id は "F|元の系列|種類|パラメータ"
  //   [種類, 名前, 既定のパラメータ, パラメータの意味, 説明]。計算は SRInd.study
  const MI_STUDIES = [
    ["sma", "移動平均(SMA)", "25", "期間", "直近 n 本の単純平均。元の系列と同じ段に重ねる"],
    ["ema", "指数平滑移動平均(EMA)", "20", "期間", "新しい値ほど重く平均した線。SMA より早く向きが変わる"],
    ["bb", "ボリンジャーバンド", "20,2", "期間,σの倍数", "移動平均 ± k×標準偏差。外に出たら行き過ぎ、幅が狭まったら大きく動く前の目安"],
    ["macd", "MACD", "12,26,9", "短期,長期,シグナル", "短期 EMA − 長期 EMA(MACD)と、その EMA(シグナル)。ヒストグラム = MACD − シグナル。0 やシグナルとの交差で向きの変わり目を見る"],
    ["rsi", "RSI", "14", "期間", "上げ幅 ÷(上げ幅 + 下げ幅)×100(Wilder)。70 以上は上がりすぎ、30 以下は下がりすぎの目安"],
    ["stoch", "ストキャスティクス(終値)", "14,3", "期間,%D", "直近 n 本の幅の中で今の値がどこにあるか(0〜100)。この系列には高値・安値が無いので終値の最大・最小で計算"],
    ["rci", "RCI", "9", "期間", "日付の順位と値の順位の相関(−100〜100)。+80 超は上がり続けて天井圏、−80 未満は下がり続けて底値圏の目安"],
    ["dev", "移動平均乖離率", "25", "期間", "値 ÷ 移動平均 − 1(%)。0 以下を含む系列(差・z値)は値 − 移動平均"],
    ["roc", "変化率(ROC)", "20", "期間", "n 本前からの変化率(%)。0 以下を含む系列は差"],
    ["z", "z値(平均からの偏り)", "250", "期間", "(値 − n 本の平均)÷ 標準偏差。±2 を超えると、その期間の中では珍しい水準"],
  ];
  const MI_ST_COLORS = { sma: ["#f7a600", "#ab47bc", "#26a69a", "#ec407a", "#00acc1"], ema: ["#7cb342", "#5c6bc0", "#8d6e63"], bb: ["#2962ff"], macd: ["#2962ff", "#ff6d00"], rsi: ["#7e57c2"], stoch: ["#2962ff", "#ff6d00"], rci: ["#e91e63"], dev: ["#00897b"], roc: ["#6d4c41"], z: ["#c0ca33"] };
  const miIsStudy = (id) => typeof id === "string" && id.startsWith("F|");
  const miStudyId = (src, kind, params) => `F|${src}|${kind}|${String(params).replace(/[^0-9.,]/g, "")}`;
  function miStudyOf(id) {
    if (!miIsStudy(id)) return null;
    const [, src, kind, ps = ""] = id.split("|"); const def = MI_STUDIES.find((x) => x[0] === kind); const s = S.miById?.get(src);
    if (!def || !s) return null;
    const params = ps.split(",").map(Number).filter((x) => Number.isFinite(x) && x > 0);
    const pal = MI_ST_COLORS[kind] || ["#78909c"]; const h = [...ps].reduce((a, c) => a + c.charCodeAt(0), 0);
    return { id, src, kind, params, def, srcSeries: s, name: `${def[1]} ${params.join(",")}`.trim(), on: s.name, color: kind === "sma" || kind === "ema" ? pal[h % pal.length] : pal[0], desc: def[4], osc: !["sma", "ema", "bb"].includes(kind), freq: s.freq };
  }
  // 系列でもインジケーターでも
  const miGet = (id) => S.miById?.get(id) || miStudyOf(id);

  function miClean(points) {
    const m = new Map();
    (points || []).forEach(([d, v]) => { const t = normDate(d); const x = num(v); if (t && x !== null) m.set(t, x); });
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  // a の各日付 d に、b の「d より前の最新の値」(strict=true)か「d 以前の最新の値」を対応させる
  function miAsof(a, b, strict) {
    const out = []; let j = -1;
    for (const [d, v] of a) {
      while (j + 1 < b.length && (strict ? b[j + 1][0] < d : b[j + 1][0] <= d)) j++;
      if (j >= 0) out.push([d, v, b[j][1], b[j][0]]);
    }
    return out;
  }
  function miCatalog() {
    if (S.miCat) return S.miCat;
    const out = []; const have = new Set();
    const add = (o) => { const pts = miClean(o.points); if (pts.length < 2 || have.has(o.id)) return; have.add(o.id); out.push({ freq: "日足", chg: "abs", digits: 2, tz: "JP", ret: "log", ...o, points: pts }); };
    const idx = (id) => (S.idxById.get(id)?.points || []).map((a) => [a[0], a[4]]);
    const vol = new Map((S.market?.options?.volIndices || []).filter((v) => v.available).map((v) => [v.symbol, v.series || []]));
    const macroItems = [...(S.macro?.markets || []).map((g) => ({ label: g.label, items: g.items })), ...(S.macro?.commodities?.groups || []).map((g) => ({ label: g.label, items: g.items }))];
    const weeklyOf = (sym) => macroItems.flatMap((g) => g.items).find((it) => it.sym === sym && it.available)?.weekly || [];
    const G_JV = "ボラティリティ(日本)", G_UV = "ボラティリティ(米国)", G_R = "比率・差", G_I = "株価指数", G_F = "金利・為替", G_S = "需給(信用・空売り・裁定)";

    // 日経VI: 日足(約2年)。無ければ週足
    const nkvi = vol.get("NKVI") || vol.get("^JNIV");
    add({ id: "NKVI", name: "日経平均VI", group: G_JV, src: "stockAI(日経公式)", points: nkvi?.length ? nkvi : weeklyOf("NKVI"), freq: nkvi?.length ? "日足" : "週足", desc: "日経平均オプションの価格から逆算した、今後1か月の日経平均の予想変動率(年率%)。日本版の VIX。20前後が平常、30を超えると不安が強い。日経VI ÷ √250 ≒ 1日に織り込む値幅(%)" });
    // VIX: 2020年からの日足(指数ページ)を優先
    const vixPts = idx("VIX").length ? idx("VIX") : vol.get("^VIX") || [];
    add({ id: "VIX", name: "VIX", group: G_UV, src: "Yahoo Finance(^VIX)", points: vixPts, tz: "US", desc: "S&P500 オプションから逆算した、今後30日の予想変動率(年率%)。恐怖指数。20 以下は楽観、30 超はリスクオフの目安" });
    [["VIX9D", "^VIX9D", "VIX 9日", "9日先までの予想変動率。VIX より高いと目先(決算・指標・イベント)への不安が強い"], ["VIX3M", "^VIX3M", "VIX 3か月", "3か月先までの予想変動率。ふだんは VIX より高い(期間が長いほど高い=順イールド)"], ["VIX6M", "^VIX6M", "VIX 6か月", "6か月先までの予想変動率"],
      ["VXN", "^VXN", "VXN(NASDAQ100)", "NASDAQ100 の VIX。ハイテク株の不安"], ["VVIX", "^VVIX", "VVIX", "VIX そのものの予想変動率。100 超は VIX の急変を警戒している状態"], ["SKEW", "^SKEW", "SKEW", "大暴落(テール)への保険の値段。高いほど急落に備えたプット買いが多い。VIX が低いのに SKEW が高いのは『静かな警戒』"],
      ["MOVE", "^MOVE", "MOVE(米国債)", "米国債の予想変動率(債券の VIX)。金利の不安"], ["OVX", "^OVX", "OVX(原油)", "原油の予想変動率"], ["GVZ", "^GVZ", "GVZ(金)", "金の予想変動率"]]
      .forEach(([id, sym, name, desc]) => add({ id, name, group: G_UV, src: `Yahoo Finance(${sym})`, points: vol.get(sym) || [], tz: "US", desc }));

    // NT倍率 = 日経平均 ÷ TOPIX(同じ日の終値どうし)
    const n225 = miClean(idx("N225")), tpx = miClean(idx("TPX")); const tMap = new Map(tpx);
    add({ id: "NT", name: "NT倍率", group: G_R, src: "日経平均 ÷ TOPIX(終値)", points: n225.filter(([d]) => tMap.get(d) > 0).map(([d, v]) => [d, v / tMap.get(d)]), digits: 3,
      desc: "日経平均 ÷ TOPIX。上がるほど値がさ株(半導体・ファストリ・SBG など日経平均への寄与が大きい銘柄)主導、下がるほど銀行・内需など TOPIX の大型株主導" });
    const vixC = miClean(vixPts), v3 = miClean(vol.get("^VIX3M")), v9 = miClean(vol.get("^VIX9D"));
    const ratio = (a, b) => { const m = new Map(b); return a.filter(([d]) => m.get(d) > 0).map(([d, v]) => [d, v / m.get(d)]); };
    add({ id: "VIXTS", name: "VIX ÷ VIX3M", group: G_R, src: "計算", points: ratio(vixC, v3), digits: 3, tz: "US", desc: "1 を超える(短期の方が高い=逆イールド)と、目先のストレスが強い状態。1 を下回って戻ると落ち着いた合図になりやすい" });
    add({ id: "VIX9DR", name: "VIX9D ÷ VIX", group: G_R, src: "計算", points: ratio(v9, vixC), digits: 3, tz: "US", desc: "1 を超えると、ここ1〜2週間のイベントへの不安が強い" });
    // 日経VI − VIX: 日本の D の日経VI と、その時点で分かっている米国の前の営業日の VIX
    const nk = miClean(nkvi || []);
    add({ id: "NKVI_VIX", name: "日経VI − VIX", group: G_R, src: "計算(VIX は日本の前の営業日までの米国の終値)", points: miAsof(nk, vixC, true).map(([d, a, b]) => [d, a - b]), ret: "diff",
      desc: "プラスが大きいほど、米国より日本の不安(日経平均の予想変動)が大きい。ふだんは日経VI の方が数ポイント高い" });

    [["N225", "日経平均"], ["TPX", "TOPIX"]].forEach(([id, name]) => add({ id, name, group: G_I, src: "指数ページ", points: idx(id), chg: "pct", digits: 0 }));
    [["GSPC", "S&P 500"], ["IXIC", "NASDAQ総合"]].forEach(([id, name]) => add({ id, name, group: G_I, src: "指数ページ", points: idx(id), chg: "pct", digits: 0, tz: "US" }));
    add({ id: "TNX", name: "米10年国債利回り", group: G_F, src: "指数ページ(^TNX)", points: idx("TNX"), digits: 3, tz: "US", ret: "diff", unit: "%" });
    add({ id: "USDJPY", name: "ドル円", group: G_F, src: "指数ページ(JPY=X)", points: idx("USDJPY"), chg: "pct", tz: "FX" });

    // 信用残(市場全体): ランキング・信用ページや 指数→市場の信用残 と同じデータ
    //   信用倍率・買残・売残 = JPX 信用取引現在高(2002年〜の週次)> 株探の保存、の順でつないだもの(marketCredit)
    //   信用評価損益率 = 手入力 > data/events/margin_pl.json > stockAI の経済指標 > IRBANK の保存(marginTargets)
    const mc = S.miCredit?.rows || []; const mcSrc = S.miCredit?.label || "JPX 信用取引現在高";
    add({ id: "MPL", name: "信用評価損益率(買い方)", group: G_S, src: "公表値(2市場): IRBANK の保存・stockAI の経済指標・Claude の調査(stock-marketdata.com)", points: (S.miPl || []).map((r) => [r.date, r.y]), freq: "週次", digits: 2, ret: "diff", unit: "%",
      desc: "信用で買っている人の含み損益の割合(東証+名証、毎週金曜の申込分を翌週火曜に公表)。−20% 前後で投げ売りが出て底入れ、−3〜0% で天井圏の目安" });
    add({ id: "MARGIN", name: "信用倍率(2市場)", group: G_S, src: mcSrc, points: mc.map((r) => [r.date, num(r.ratio) ?? (num(r.buy) && num(r.sell) ? r.buy / r.sell : null)]), freq: "週次", digits: 2, desc: "信用買残 ÷ 信用売残(株数)。高いほど将来の売り(買い方の返済)が多い" });
    add({ id: "MBUY", name: "信用買残(2市場・株数)", group: G_S, src: mcSrc, points: mc.map((r) => [r.date, r.buy]), freq: "週次", digits: 0, chg: "pct", desc: "信用で買って返済していない株数。増えるほど上値で売りが出やすい" });
    add({ id: "MSELL", name: "信用売残(2市場・株数)", group: G_S, src: mcSrc, points: mc.map((r) => [r.date, r.sell]), freq: "週次", digits: 0, chg: "pct", desc: "信用で売って買い戻していない株数。多いほど踏み上げ(買い戻し)の燃料" });
    add({ id: "MRATIO_D", name: "信用倍率(東証・日次の合計)", group: G_S, src: "JPX 銘柄別信用取引残高の全銘柄合計(翌営業日16時に判明。名証は含まない)", points: (S.market?.creditMarket?.daily || []).map((r) => [r.date, r.ratio]), digits: 2, desc: "週次の公表(2営業日後)より早く分かる、東証の全銘柄の毎日の信用残の合計の倍率。2026-09-25 から" });
    const im = S.instMarket;
    if (im) {
      add({ id: "SHORT", name: "空売り比率", group: G_S, src: "JPX 空売り集計(売買代金ベース)", points: (im.shortRatio || []).map((r) => [r.date, num(r.ratio) === null ? null : r.ratio * 100]), digits: 1, ret: "diff", unit: "%", desc: "東証の売買代金に占める空売りの割合。40% 超が続くと売られすぎ(買い戻し待ち)の目安" });
      add({ id: "ARB", name: "裁定買い残", group: G_S, src: `JPX 裁定取引(${im.arbitrageUnit || ""})`, points: (im.arbitrage || []).map((r) => [r.date, r.buy]), freq: "週次", digits: 0, chg: "pct", desc: "積み上がるほど、解消売り(先物主導の下げ)の余地が大きい" });
    }
    // 上に無い市況は 5年の週足で
    const dailySym = new Set(["^VIX9D", "^VIX", "^VIX3M", "^VIX6M", "^VVIX", "^SKEW", "^MOVE", "^VXN", "^OVX", "^GVZ", "NKVI", "^JNIV", "^TNX", "JPY=X", "^N225", "^TPX", "^GSPC", "^IXIC", "VIX/VIX3M", "VIX9D/VIX", "NT"]);
    macroItems.forEach((g) => g.items.filter((it) => it.available && !dailySym.has(it.sym)).forEach((it) => add({ id: `W:${it.sym}`, name: it.name || it.sym, group: `${g.label}(週足)`, src: `${it.sym}${it.unit ? ` · ${it.unit}` : ""}`, points: it.weekly || [], freq: "週足", chg: it.isRatio ? "abs" : "pct", digits: it.isRatio ? 3 : Math.abs(num(it.last)) >= 1000 ? 0 : 2 })));

    out.forEach((s, i) => { s.color = MI_PALETTE[i % MI_PALETTE.length]; s.stats = miStats(s); });
    // 主役の3つの色は固定
    const fixed = { NKVI: "#e0584f", VIX: "#2962ff", NT: "#ff9800" }; out.forEach((s) => { if (fixed[s.id]) s.color = fixed[s.id]; });
    S.miCat = out; S.miById = new Map(out.map((s) => [s.id, s]));
    return out;
  }
  function miStats(s) {
    const v = s.points.map((p) => p[1]); const last = v.at(-1); const n = v.length;
    const ch = (k) => { if (n <= k) return null; const b = v[n - 1 - k]; return s.chg === "pct" ? (b ? last / b - 1 : null) : last - b; };
    const y = v.slice(s.freq === "日足" ? -250 : -52);
    const rank = (arr) => arr.length ? arr.filter((x) => x < last).length / arr.length : null;
    return { last, date: s.points.at(-1)[0], c1: ch(1), c5: ch(5), c20: ch(20), avg1y: y.reduce((p, x) => p + x, 0) / y.length, pos1y: rank(y), posAll: rank(v), hi1y: Math.max(...y), lo1y: Math.min(...y), first: s.points[0][0], n };
  }
  const miVal = (s, v) => (num(v) === null ? "—" : `${fmt(v, s.digits)}${s.unit === "%" ? "%" : ""}`);
  const miChg = (s, v) => { if (num(v) === null) return "—"; if (s.chg === "pct") return pctCell(v); const d = s.digits >= 2 ? 2 : s.digits; return `<span class="${cls(v)}">${v >= 0 ? "+" : ""}${v.toFixed(d)}</span>`; };
  const miPos = (p) => (num(p) === null ? "—" : `${Math.round(p * 100)}%`);

  // ---------- 画面(TradingView 型: ＋で指標を足し、凡例から段の移動・非表示・削除) ----------
  // 並びと段は S.set.miLayout = [{ id, pane, hidden }]。段の番号は 0 から詰める
  function miLayout() {
    let lay = Array.isArray(S.set.miLayout) ? S.set.miLayout : null;
    if (!lay) { lay = []; (S.set.miSel || ["NKVI", "VIX", "NT"]).forEach((id) => lay.push({ id, pane: miPaneFor(id, lay) })); }
    lay = lay.filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i && (S.miById.has(x.id) || (miStudyOf(x.id) && a.some((y) => y.id === miStudyOf(x.id).src))));
    const order = [...new Set(lay.map((x) => x.pane).sort((a, b) => a - b))];
    S.set.miLayout = lay.map((x) => ({ id: x.id, pane: order.indexOf(x.pane), ...(x.hidden ? { hidden: true } : {}) }));
    delete S.set.miSel; delete S.set.miMode;
    return S.set.miLayout;
  }
  // 新しく足す指標の段: 同じ単位(ボラ指数どうしなど)の段があればそこ、無ければ一番下に新しい段
  function miPaneFor(id, lay) {
    const g = MI_SCALE[id]; const same = g && lay.find((x) => MI_SCALE[x.id] === g);
    return same ? same.pane : lay.length ? Math.max(...lay.map((x) => x.pane)) + 1 : 0;
  }
  function miToggle(id) {
    const lay = miLayout();
    S.set.miLayout = lay.some((x) => x.id === id) ? lay.filter((x) => x.id !== id && miStudyOf(x.id)?.src !== id) : [...lay, { id, pane: miStudyPane(id, lay) ?? miPaneFor(id, lay) }];
    miLayout(); saveSettings();
  }
  // インジケーターの段: 重ねるもの(移動平均・ボリンジャー)は元の系列の段、オシレーターは一番下に新しい段
  function miStudyPane(id, lay) {
    const st = miStudyOf(id); if (!st) return null;
    if (!st.osc) return lay.find((x) => x.id === st.src)?.pane ?? 0;
    return lay.length ? Math.max(...lay.map((x) => x.pane)) + 1 : 0;
  }
  // 段の移動(TradingView の「上の段へ」「下の段へ」と同じ): 1人だけの段から上へ動くと上の段に重なり、
  // 他と同居している段から下へ動くとすぐ下に新しい段ができる
  function miMove(id, dir) {
    const lay = miLayout(); const e = lay.find((x) => x.id === id); if (!e) return;
    const alone = lay.filter((x) => x.pane === e.pane).length === 1; const last = Math.max(...lay.map((x) => x.pane));
    if (dir < 0) { if (e.pane === 0 && alone) return; e.pane = alone ? e.pane - 1 : e.pane - 0.5; }
    else { if (e.pane === last && alone) return; e.pane = alone ? e.pane + 1 : e.pane + 0.5; }
    miLayout(); saveSettings();
  }

  async function renderIndicators() {
    const body = $("#indBody");
    const need = [];
    if (!S.market || S.market.loadFailed) need.push(SRData.fs("market").catch(() => ({ loadFailed: true })).then((x) => { S.market = x; }));
    if (!S.macro) need.push(SRData.fs("macro").catch(() => ({ error: true })).then((x) => { S.macro = x; }));
    if (!S.miCredit) need.push(marketCredit().catch(() => null).then((x) => { S.miCredit = x || { rows: [] }; }));
    if (!S.miPl) need.push(marginTargets().catch(() => []).then((x) => { S.miPl = x || []; }));
    if (need.length) { body.innerHTML = '<p class="muted pad">読み込み中…</p>'; await Promise.all(need); S.miCat = null; }
    if (S.view !== "indicators") return;
    const cat = miCatalog();
    if (!cat.length) { body.innerHTML = empty("指標のデータがありません。"); return; }
    const lay = miLayout(); const isOn = (id) => lay.some((x) => x.id === id);
    if (!MI_RANGES.some(([k]) => k === S.set.miRange)) S.set.miRange = "1Y";
    const card = (id) => { const s = S.miById.get(id); if (!s) return ""; const st = s.stats;
      return `<button type="button" class="ec-card ${isOn(id) ? "sel" : ""}" data-mi="${esc(id)}" title="${esc(s.desc || "")}"><header><b><i class="mi-dot" style="background:${s.color}"></i>${esc(s.name)}</b><small>${esc(st.date)} · ${esc(s.freq)}</small></header><div class="ec-val"><strong>${miVal(s, st.last)}</strong><span>1年の中の位置 ${miPos(st.pos1y)}</span></div><div class="chgs"><span>1日 ${miChg(s, st.c1)}</span><span>5日 ${miChg(s, st.c5)}</span><span>20日 ${miChg(s, st.c20)}</span></div><div class="chgs"><span>1年平均 ${miVal(s, st.avg1y)}</span><span>1年の幅 ${miVal(s, st.lo1y)}〜${miVal(s, st.hi1y)}</span></div>${spark(s.points.slice(s.freq === "日足" ? -120 : -26).map((p) => p[1]), 220, 34, s.color)}</button>`; };
    const cards = `<div class="ec-grid mi-cards">${["NKVI", "VIX", "NT", "MPL", "MARGIN", "NKVI_VIX", "VIXTS"].map(card).join("")}</div>`;
    const tv = `<div class="mi-tv" id="miTv">
      <div class="tv-top"><button type="button" class="tv-tbtn" id="miAddBtn" title="指標を追加(比較)"><b>＋</b> 指標を追加</button><button type="button" class="tv-tbtn" id="miStudyBtn" title="表示中の指標に MACD・RSI・移動平均などを追加" ${lay.some((x) => !miIsStudy(x.id)) ? "" : "disabled"}><i class="fx">ƒx</i> インジケーター</button><span class="tv-sep"></span>
        <div class="tv-group" role="group" aria-label="足">${[["1d", "日"], ["1w", "週"], ["1mo", "月"]].map(([k, l]) => `<button type="button" data-mi-iv="${k}" class="${(S.set.miIv || "1d") === k ? "active" : ""}" title="${l}足">${l}</button>`).join("")}</div>
        <span class="tv-spacer"></span><button type="button" class="tv-ibtn" data-mi-act="fit" title="全体を表示">⤢</button><button type="button" class="tv-ibtn" data-mi-act="shot" title="画像で保存">📷</button><button type="button" class="tv-ibtn" data-mi-act="full" title="全画面">⛶</button></div>
      <div class="tv-chartwrap mi-wrap" id="miWrap">${lay.length ? "" : `<div class="mi-empty"><button type="button" class="btn primary" id="miAddBtn2">＋ 指標を追加</button><small>上のカード・下の一覧の行を押しても追加できます</small></div>`}<div id="miChart" class="tv-chart"></div><div id="miLegends" class="mi-legends"></div></div>
      <div class="tv-rangebar"><div class="tv-ranges" role="group" aria-label="期間">${MI_RANGES.map(([k, l]) => `<button type="button" data-mi-range="${k}" class="${S.set.miRange === k ? "active" : ""}">${l}</button>`).join("")}</div><span class="tv-spacer"></span><span class="mi-rtxt" id="miRangeTxt"></span><span class="tv-sep"></span>
        <div class="tv-scales" role="group" aria-label="価格軸">${[[2, "%", "パーセント(表示している期間の最初の値からの変化)"], [1, "log", "対数"], [0, "auto", "自動(通常)"]].map(([k, l, t]) => `<button type="button" data-mi-scale="${k}" class="${(S.set.miScale || 0) === k ? "active" : ""}" title="${t}">${l}</button>`).join("")}</div></div>
    </div>`;
    const notes = lay.map((x) => miGet(x.id)).filter((s) => s?.desc).map((s) => `<li><b style="color:${s.color}">${esc(s.name)}${s.on ? `(${esc(s.on)})` : ""}</b>: ${esc(s.desc)}</li>`).join("");
    body.innerHTML = `${cards}${tv}${notes ? `<details class="mi-notes-box"><summary>表示中の指標の見方</summary><ul class="mi-notes">${notes}</ul></details>` : ""}
      ${miCorrHtml()}
      ${miTableHtml(cat)}
      <p class="foot">出典: stockAI(Future Sight)の指数ページ・ボラティリティ指数・市況(Yahoo Finance、日経平均VI は日経公式)、stock_rank が JPX から取得した需給。日足のボラティリティ指数は直近約2年分(VIX・株価指数・金利・為替は2020年〜)。日付は各市場の現地の日付(米国の D の終値は日本の D+1 の朝に分かる)。</p>`;
    bindIndicators(body);
    drawMiChart();
  }
  function miRangeStart() {
    const k = S.set.miRange; const lay = S.set.miLayout || [];
    const last = lay.map((x) => S.miById.get(x.id)?.stats.date).filter(Boolean).sort().at(-1) || new Date().toISOString().slice(0, 10);
    if (k === "ALL") return "0000-00-00";
    if (k === "YTD") return `${last.slice(0, 4)}-01-01`;
    const days = MI_RANGES.find(([x]) => x === k)?.[2] ?? 366;
    return new Date(Date.parse(`${last}T00:00:00Z`) - days * 864e5).toISOString().slice(0, 10);
  }
  // 週足・月足: その週(月曜の日付)・その月(1日の日付)の最後の値
  function miResample(points, iv) {
    if (iv !== "1w" && iv !== "1mo") return points;
    const key = (d) => { if (iv === "1mo") return `${d.slice(0, 7)}-01`; const t = new Date(`${d}T00:00:00Z`); const wd = (t.getUTCDay() + 6) % 7; return new Date(t - wd * 864e5).toISOString().slice(0, 10); };
    const m = new Map(); points.forEach(([d, v]) => m.set(key(d), v));
    return [...m.entries()];
  }
  function drawMiChart() {
    miChart?.remove(); miChart = null; miSeries = [];
    const wrap = $("#miWrap"), el = $("#miChart"); if (!wrap || !el) return;
    const lay = S.set.miLayout || []; const nPanes = lay.length ? Math.max(...lay.map((x) => x.pane)) + 1 : 0;
    const full = document.fullscreenElement === $("#miTv");
    const paneH = full ? Math.max(120, Math.floor((window.innerHeight - 42 - 32 - 30) / Math.max(1, nPanes))) : nPanes <= 1 ? 420 : nPanes === 2 ? 260 : nPanes <= 4 ? 190 : 150;
    wrap.style.height = full ? "" : `${Math.max(1, nPanes) * paneH + 30}px`;
    $("#miLegends").innerHTML = "";
    if (!nPanes) return;
    const iv = S.set.miIv || "1d"; const mode = S.set.miScale || 0;
    miChart = LW.createChart(el, { autoSize: true, ...chartTheme(), ...PAGE_CHART, localization: { locale: "ja-JP", dateFormat: "yyyy/MM/dd" }, timeScale: { ...chartTheme().timeScale, rightOffset: 4 } });
    // 段 0 を先に作るため、段の順に足す
    lay.slice().sort((a, b) => a.pane - b.pane).forEach((e) => {
      if (miIsStudy(e.id)) { miAddStudySeries(e, iv); return; }
      const s = S.miById.get(e.id); if (!s) return;
      const pts = miResample(s.points, iv);
      const digits = Math.min(3, s.digits);
      const sr = miChart.addSeries(LW.LineSeries, { color: s.color, lineWidth: 2, title: "", visible: !e.hidden, priceLineVisible: false, lastValueVisible: !e.hidden, lineType: s.freq === "日足" || iv !== "1d" ? LW.LineType.Simple : LW.LineType.WithSteps, priceFormat: { type: "price", precision: digits, minMove: 10 ** -digits } }, e.pane);
      sr.setData(pts.map(([d, v]) => ({ time: d, value: v })));
      const ref = s.id === "VIXTS" || s.id === "VIX9DR" ? 1 : s.id === "NKVI_VIX" ? 0 : s.id === "SHORT" ? 40 : s.id === "MPL" ? -20 : null;
      if (ref !== null && mode === 0) sr.createPriceLine({ price: ref, color: css("--tv-grid2"), lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: "" });
      miSeries.push({ s, e, sr, pts });
    });
    // 価格軸: % と log は段ごとに。負の値を含む段(差など)は log・% にできないので通常のまま
    const panes = miChart.panes();
    // オシレーター(MACD・RSI など)のある段も通常のまま
    panes.forEach((p, i) => { p.setStretchFactor(1); const list = miSeries.filter((x) => x.e.pane === i); const nonPos = list.some((x) => x.st?.osc || x.pts.some(([, v]) => v <= 0)); list[0]?.sr.priceScale().applyOptions({ mode: nonPos ? 0 : mode }); });
    const from = miRangeStart(); const allDates = miSeries.flatMap((x) => x.pts.map((p) => p[0])); const to = allDates.sort().at(-1);
    if (S.set.miRange === "ALL" || !to) miChart.timeScale().fitContent();
    else { try { miChart.timeScale().setVisibleRange({ from: allDates.find((d) => d >= from) || from, to }); } catch { miChart.timeScale().fitContent(); } }
    const rt = $("#miRangeTxt"); if (rt) rt.textContent = to ? `${S.set.miRange === "ALL" ? allDates[0] : from}〜${to}` : "";
    // 各段の左上に凡例(名前・値・変化、ホバーで ↑ ↓ 👁 ✕)。カーソルの日に値が無い系列(週次・休場日)はその日以前の直近の値
    const valOf = (x, t) => { if (x.st) return miStudyVal(x, t); let i = x.pts.length - 1; if (t) { while (i >= 0 && x.pts[i][0] > t) i--; } const p = x.pts[i]; if (!p) return { v: "—", c: "" }; const prev = i > 0 ? x.pts[i - 1][1] : null; const ch = prev === null ? null : x.s.chg === "pct" ? (prev ? p[1] / prev - 1 : null) : p[1] - prev; return { v: miVal(x.s, p[1]), c: miChg(x.s, ch) }; };
    const drawLegends = () => {
      let y = 0; const out = [];
      miChart.panes().forEach((p, i) => {
        const h = p.getHeight() || paneH; // eslint-disable-line
        const rows = miSeries.filter((x) => x.e.pane === i).map((x) => { const { v, c } = valOf(x, null); return `<div class="lg-ind ${x.e.hidden ? "off" : ""}" data-mi-lg="${esc(x.s.id)}" title="${esc(x.s.desc || x.s.src)}"><i class="mi-dot" style="background:${x.s.color}"></i><b>${esc(x.s.name)}</b><span class="mi-lv" data-mi-v="${esc(x.s.id)}">${v}</span><em class="mi-lc" data-mi-c="${esc(x.s.id)}">${c}</em><small class="mi-lf">${x.st ? `${esc(x.st.on)} · ` : ""}${iv === "1d" ? esc(x.s.freq) : iv === "1w" ? "週足" : "月足"}</small><span class="lg-btns">${x.st ? "" : `<button type="button" data-lg-act="study" title="この指標にインジケーター(MACD・RSI・移動平均など)を追加">ƒ</button>`}<button type="button" data-lg-act="up" title="上の段へ">↑</button><button type="button" data-lg-act="down" title="下の段へ(他と同じ段なら新しい段へ)">↓</button><button type="button" data-lg-act="eye" title="表示/非表示">👁</button><button type="button" data-lg-act="del" title="外す">✕</button></span></div>`; }).join("");
        out.push(`<div class="mi-plg" style="top:${y + 4}px">${rows}</div>`); y += h + 1;
      });
      $("#miLegends").innerHTML = out.join("");
    };
    // 大きさの自動調整(autoSize)が後から段の高さを配り直すので、描いた直後と次のフレームで高さをそろえ直す
    // 段は同じ比率で分ける(setStretchFactor)。高さは大きさの自動調整(autoSize)の後に決まるので、次のフレームで凡例を置き直す
    drawLegends(); requestAnimationFrame(() => requestAnimationFrame(() => { if (miChart) drawLegends(); })); setTimeout(() => { if (miChart) drawLegends(); }, 150);
    // 段の境目をドラッグして高さを変えたときも凡例の位置を合わせる
    el.onpointerup = () => setTimeout(() => { if (miChart) drawLegends(); }, 30);
    miChart.subscribeCrosshairMove((param) => {
      const t = param?.time ? String(param.time) : null;
      miSeries.forEach((x) => { const { v, c } = valOf(x, t); const a = $(`[data-mi-v="${CSS.escape(x.s.id)}"]`), b = $(`[data-mi-c="${CSS.escape(x.s.id)}"]`); if (a) a.textContent = v.replace(/<[^>]+>/g, ""); if (b) b.innerHTML = c; });
    });
  }
  // ---------- インジケーター(元の系列の足 = 今の日/週/月足から計算) ----------
  function miAddStudySeries(e, iv) {
    const st = miStudyOf(e.id); if (!st) return;
    const base = miResample(st.srcSeries.points, iv); const r = SRInd.study(st.kind, base.map((p) => p[1]), st.params); if (!r) return;
    const steps = st.srcSeries.freq !== "日足" && iv === "1d";
    // 桁: 線の大きさに合わせる(NT倍率の MACD は 0.0x、日経平均の MACD は 100 前後)
    const mx = Math.max(0, ...r.lines.flatMap((l) => l.values.filter(Number.isFinite).map(Math.abs)));
    const digits = !st.osc ? Math.min(3, st.srcSeries.digits) : mx < 0.1 ? 4 : mx < 1 ? 3 : mx < 100 ? 2 : mx < 1000 ? 1 : 0;
    const pf = { type: "price", precision: digits, minMove: 10 ** -digits };
    const pal = MI_ST_COLORS[st.kind] || ["#78909c"]; const upC = css("--up") || "#26a69a", dnC = css("--down") || "#ef5350";
    let ci = 0; const lines = [];
    r.lines.forEach((l) => {
      let sr;
      if (l.hist) {
        sr = miChart.addSeries(LW.HistogramSeries, { priceLineVisible: false, lastValueVisible: false, visible: !e.hidden, priceFormat: pf }, e.pane);
        sr.setData(base.map(([d], i) => (Number.isFinite(l.values[i]) ? { time: d, value: l.values[i], color: alpha(l.values[i] >= 0 ? upC : dnC, 0.55) } : { time: d })));
      } else {
        const color = st.kind === "sma" || st.kind === "ema" ? st.color : st.kind === "bb" && l.key === "mid" ? alpha(pal[0], 0.6) : pal[Math.min(ci++, pal.length - 1)];
        sr = miChart.addSeries(LW.LineSeries, { color, lineWidth: st.osc ? 1.5 : 1, title: "", visible: !e.hidden, priceLineVisible: false, lastValueVisible: !e.hidden && st.osc, crosshairMarkerVisible: false, lineStyle: st.kind === "bb" && l.key === "mid" ? LW.LineStyle.Dashed : LW.LineStyle.Solid, lineType: steps ? LW.LineType.WithSteps : LW.LineType.Simple, priceFormat: pf }, e.pane);
        sr.setData(base.map(([d], i) => (Number.isFinite(l.values[i]) ? { time: d, value: l.values[i] } : { time: d })));
      }
      lines.push({ ...l, sr });
    });
    const main = lines.find((l) => !l.hist) || lines[0];
    (r.levels || []).forEach((lv) => main.sr.createPriceLine({ price: lv, color: css("--tv-grid2"), lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: "" }));
    const pts = base.map(([d], i) => [d, main.values[i]]).filter(([, v]) => Number.isFinite(v));
    miSeries.push({ s: { id: st.id, name: st.name, color: lines.find((l) => !l.hist)?.sr.options().color || st.color, desc: `${st.desc}(${st.on} の${iv === "1w" ? "週足" : iv === "1mo" ? "月足" : st.srcSeries.freq}から計算)`, src: st.on, freq: st.srcSeries.freq }, e, sr: main.sr, pts, st, lines, dates: base.map((p) => p[0]), digits });
  }
  // 凡例の値: カーソルの日(無ければ最新)の各線の値
  function miStudyVal(x, t) {
    let i = x.dates.length - 1; if (t) { while (i >= 0 && x.dates[i] > t) i--; }
    if (i < 0) return { v: "—", c: "" };
    const v = x.lines.filter((l) => !(x.st.kind === "bb" && l.key === "mid")).map((l) => { const y = l.values[i]; return `${x.lines.length > 1 ? `${l.name} ` : ""}${Number.isFinite(y) ? y.toFixed(x.digits) : "—"}`; }).join("  ");
    return { v, c: "" };
  }
  // ---------- インジケーターを追加するダイアログ ----------
  let miStTarget = null;
  function openMiStModal(target) {
    const srcs = (S.set.miLayout || []).filter((x) => !miIsStudy(x.id)).map((x) => x.id);
    if (!srcs.length) { toast("先に指標(NT倍率など)をチャートに追加してください"); return; }
    miStTarget = target && srcs.includes(target) ? target : srcs.includes(miStTarget) ? miStTarget : srcs.includes("NT") ? "NT" : srcs[0];
    const m = $("#miStModal"); m.hidden = false; const i = $("#miStInput"); i.value = ""; drawMiStModal(); i.focus();
  }
  function drawMiStModal() {
    const lay = S.set.miLayout || []; const srcs = lay.filter((x) => !miIsStudy(x.id)).map((x) => S.miById.get(x.id)).filter(Boolean);
    $("#miStTarget").innerHTML = srcs.map((s) => `<option value="${esc(s.id)}" ${s.id === miStTarget ? "selected" : ""}>${esc(s.name)}(${esc(s.freq)})</option>`).join("");
    const q = ($("#miStInput").value || "").trim().toLowerCase();
    const mine = lay.filter((x) => miStudyOf(x.id)?.src === miStTarget).map((x) => miStudyOf(x.id));
    const row = ([k, name, def, pdesc, desc]) => { const on = mine.filter((st) => st.kind === k); return `<div class="ind-row mi-st-row ${on.length ? "on" : ""}" data-st-kind="${k}" title="${esc(desc)}"><span class="chk">${on.length ? "✓" : ""}</span><button type="button" class="mi-st-name" data-st-add="${k}">${esc(name)}<small>${esc(desc)}</small></button><label class="mi-st-par"><small>${esc(pdesc)}</small><input type="text" inputmode="decimal" value="${esc(def)}" data-st-par="${k}" aria-label="${esc(name)} の${esc(pdesc)}"></label><button type="button" class="btn" data-st-add="${k}">追加</button></div>${on.map((st) => `<div class="ind-row mi-st-on"><span class="chk"></span><i class="mi-dot" style="background:${st.color}"></i><span class="mi-rn">${esc(st.name)}</span><button type="button" class="btn" data-st-del="${esc(st.id)}">外す</button></div>`).join("")}`; };
    const list = MI_STUDIES.filter(([k, n, , , d]) => !q || `${k} ${n} ${d}`.toLowerCase().includes(q));
    const g1 = list.filter(([k]) => ["sma", "ema", "bb"].includes(k)), g2 = list.filter(([k]) => !["sma", "ema", "bb"].includes(k));
    $("#miStList").innerHTML = (g1.length ? `<h4>チャートに重ねる(元の指標と同じ段)</h4>${g1.map(row).join("")}` : "") + (g2.length ? `<h4>オシレーター(下に段を追加)</h4>${g2.map(row).join("")}` : "") || '<p class="muted pad">見つかりません</p>';
  }
  function miStAdd(kind) {
    const inp = $(`[data-st-par="${kind}"]`, $("#miStList")); const def = MI_STUDIES.find((x) => x[0] === kind)?.[2] || "";
    const ps = (inp?.value || def).split(/[,\s、]+/).map(Number).filter((x) => Number.isFinite(x) && x > 0);
    const id = miStudyId(miStTarget, kind, (ps.length ? ps : def.split(",").map(Number)).join(","));
    const lay = miLayout(); if (lay.some((x) => x.id === id)) { toast("同じインジケーターがすでにあります"); return; }
    miToggle(id); drawMiStModal(); renderIndicators();
  }
  function bindMiStModal() {
    if (bindMiStModal.done) return; bindMiStModal.done = true;
    $("#miStInput").addEventListener("input", drawMiStModal);
    $("#miStTarget").addEventListener("change", (e) => { miStTarget = e.target.value; drawMiStModal(); });
    $("#miStList").addEventListener("click", (e) => {
      const a = e.target.closest("[data-st-add]"); if (a) { miStAdd(a.dataset.stAdd); return; }
      const d = e.target.closest("[data-st-del]"); if (d) { miToggle(d.dataset.stDel); drawMiStModal(); renderIndicators(); }
    });
    $("#miStList").addEventListener("keydown", (e) => { const p = e.target.closest("[data-st-par]"); if (p && e.key === "Enter") { e.preventDefault(); miStAdd(p.dataset.stPar); } });
  }
  // ---------- 指標を追加(TradingView の比較・インジケーターのダイアログと同じ形) ----------
  const MI_KINDS = [["all", "すべて"], ["vol", "ボラティリティ"], ["ratio", "比率・差"], ["idx", "株価指数"], ["fx", "金利・為替"], ["jpx", "需給"], ["wk", "市況(週足)"]];
  const miKindOf = (s) => (s.group.endsWith("(週足)") ? "wk" : s.group.startsWith("ボラティリティ") ? "vol" : s.group === "比率・差" ? "ratio" : s.group === "株価指数" ? "idx" : s.group === "金利・為替" ? "fx" : s.group.startsWith("需給") ? "jpx" : "wk");
  let miKind = "all";
  function openMiModal() { const m = $("#miModal"); m.hidden = false; const i = $("#miModalInput"); i.value = ""; i.focus(); drawMiModal(); }
  function miModalList() {
    const q = ($("#miModalInput").value || "").trim().toLowerCase();
    return (S.miCat || []).filter((s) => (miKind === "all" || miKindOf(s) === miKind) && (!q || `${s.name} ${s.id} ${s.src} ${s.group}`.toLowerCase().includes(q)));
  }
  function drawMiModal() {
    $("#miModalKinds").innerHTML = MI_KINDS.map(([k, l]) => `<button type="button" data-mi-kind="${k}" class="${miKind === k ? "active" : ""}">${l}</button>`).join("");
    const lay = S.set.miLayout || []; const list = miModalList();
    const groups = [...new Set(list.map((s) => s.group))];
    $("#miModalList").innerHTML = groups.map((g) => `<h4>${esc(g)}</h4>${list.filter((s) => s.group === g).map((s) => { const on = lay.some((x) => x.id === s.id); return `<button type="button" class="ind-row mi-row ${on ? "on" : ""}" data-mi-pick="${esc(s.id)}"><span class="chk">${on ? "✓" : ""}</span><i class="mi-dot" style="background:${s.color}"></i><span class="mi-rn">${esc(s.name)}<small>${esc(s.src)} · ${esc(s.freq)} · ${esc(s.stats.first)}〜</small></span><span class="num">${miVal(s, s.stats.last)}</span><span class="num">${miChg(s, s.stats.c1)}</span></button>`; }).join("")}`).join("") || '<p class="muted pad">見つかりません</p>';
  }
  function bindMiModal() {
    if (bindMiModal.done) return; bindMiModal.done = true;
    $("#miModalInput").addEventListener("input", drawMiModal);
    $("#miModalInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { const f = miModalList()[0]; if (f) { miToggle(f.id); drawMiModal(); renderIndicators(); } } });
    $("#miModalKinds").addEventListener("click", (e) => { const b = e.target.closest("[data-mi-kind]"); if (!b) return; miKind = b.dataset.miKind; drawMiModal(); });
    $("#miModalList").addEventListener("click", (e) => { const b = e.target.closest("[data-mi-pick]"); if (!b) return; miToggle(b.dataset.miPick); drawMiModal(); renderIndicators(); });
    document.addEventListener("fullscreenchange", () => { if (S.view === "indicators") drawMiChart(); });
  }
  // 表示中の日足の系列どうしの日々の変化の相関。日本の D と米国の系列は「D より前の米国の最新の値」を対応させる
  function miCorrHtml() {
    const from = miRangeStart();
    const shown = (S.set.miLayout || []).filter((x) => !x.hidden).map((x) => S.miById.get(x.id)).filter(Boolean);
    const list = shown.filter((s) => s.freq === "日足"); const weekly = shown.filter((s) => s.freq !== "日足");
    if (list.length < 2) return "";
    const chg = (s) => { const p = s.points.filter(([d]) => d >= from); const out = []; for (let i = 1; i < p.length; i++) { const a = p[i - 1][1], b = p[i][1]; const x = s.ret === "log" ? (a > 0 && b > 0 ? Math.log(b / a) : null) : b - a; if (x !== null && Number.isFinite(x)) out.push([p[i][0], x]); } return out; };
    const C = list.map(chg);
    const corr = (i, j) => {
      const a = list[i], b = list[j]; let pairs;
      const us = (s) => s.tz === "US";
      if (us(a) === us(b)) { const m = new Map(C[j]); pairs = C[i].filter(([d]) => m.has(d)).map(([d, x]) => [x, m.get(d)]); }
      else { const [jp, u, flip] = us(a) ? [C[j], C[i], true] : [C[i], C[j], false]; const used = new Set(); pairs = miAsof(jp, u, true).filter(([, , , ud]) => (used.has(ud) ? false : used.add(ud))).map(([, x, y]) => (flip ? [y, x] : [x, y])); }
      const n = pairs.length; if (n < 20) return { r: null, n };
      const mx = pairs.reduce((p, q) => p + q[0], 0) / n, my = pairs.reduce((p, q) => p + q[1], 0) / n;
      let sxy = 0, sxx = 0, syy = 0; pairs.forEach(([x, y]) => { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; });
      return { r: sxx && syy ? sxy / Math.sqrt(sxx * syy) : null, n };
    };
    const cell = (i, j) => { if (i === j) return "<td>—</td>"; const { r, n } = corr(i, j); if (r === null) return `<td title="${n}組">—</td>`; return `<td title="${n}組" style="background:${alpha(r >= 0 ? "#2962ff" : "#e0584f", Math.min(0.55, Math.abs(r) * 0.6))}">${r.toFixed(2)}</td>`; };
    return `<section class="panel"><div class="row-head"><h3>日々の変化の相関</h3><small>下の期間バーで選んだ期間 · 非表示(👁)の指標は除く · 水準は対数の変化、金利・差・比率(%)は差分 · 日本の日付 D には、その時点で分かっている米国の前の営業日の値を対応(同じ市場どうしは同じ日)· セルにカーソルで組の数</small></div><div class="table-wrap"><table class="grid"><thead><tr><th></th>${list.map((s) => `<th>${esc(s.name)}</th>`).join("")}</tr></thead><tbody>${list.map((s, i) => `<tr><th>${esc(s.name)}</th>${list.map((_, j) => cell(i, j)).join("")}</tr>`).join("")}</tbody></table></div>${weekly.length ? `<p class="foot">週足・週次の系列(${weekly.map((s) => esc(s.name)).join("・")})は日付が日足と揃わないので相関から除いています。</p>` : ""}</section>`;
  }
  function miTableHtml(cat) {
    const rows = cat.map((s) => { const st = s.stats; return `<tr class="${(S.set.miLayout || []).some((x) => x.id === s.id) ? "sel" : ""}" data-mi="${esc(s.id)}" title="${esc(s.desc || "")}"><th><i class="mi-dot" style="background:${s.color}"></i>${esc(s.name)}<small>${esc(s.group)}</small></th><td>${miVal(s, st.last)}</td><td><small>${esc(st.date)}</small></td><td>${miChg(s, st.c1)}</td><td>${miChg(s, st.c5)}</td><td>${miChg(s, st.c20)}</td><td>${miVal(s, st.avg1y)}</td><td>${miPos(st.pos1y)}</td><td>${miPos(st.posAll)}</td><td><small>${esc(st.first)}〜 · ${esc(s.freq)}</small></td><td><small>${esc(s.src)}</small></td></tr>`; }).join("");
    return `<section class="panel"><div class="row-head"><h3>指標の一覧(${cat.length})</h3><small>行を押すとチャートに追加・削除 · 変化は株価指数・為替・週足の市況は %、それ以外は差(ポイント)· 週足は 1本=1週 · 「位置」はその期間の中で今の値より低かった日の割合</small></div><div class="table-wrap tall"><table class="grid mi-table"><thead><tr><th>指標</th><th>最新</th><th>日付</th><th>1本前比</th><th>5本前比</th><th>20本前比</th><th>1年平均</th><th>1年の中の位置</th><th>全期間の位置</th><th>期間</th><th>出典</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }
  function bindIndicators(body) {
    bindMiModal(); bindMiStModal();
    $("#miStudyBtn", body)?.addEventListener("click", () => openMiStModal());
    const re = () => { saveSettings(); renderIndicators(); };
    $$("[data-mi]", body).forEach((el) => el.addEventListener("click", () => { miToggle(el.dataset.mi); renderIndicators(); }));
    ["#miAddBtn", "#miAddBtn2"].forEach((sel) => $(sel, body)?.addEventListener("click", openMiModal));
    $$("[data-mi-iv]", body).forEach((el) => el.addEventListener("click", () => { S.set.miIv = el.dataset.miIv; re(); }));
    $$("[data-mi-range]", body).forEach((el) => el.addEventListener("click", () => { S.set.miRange = el.dataset.miRange; re(); }));
    $$("[data-mi-scale]", body).forEach((el) => el.addEventListener("click", () => { S.set.miScale = Number(el.dataset.miScale); re(); }));
    $$("[data-mi-act]", body).forEach((el) => el.addEventListener("click", () => {
      const act = el.dataset.miAct;
      if (act === "fit") miChart?.timeScale().fitContent();
      if (act === "shot" && miChart) { const a = document.createElement("a"); a.href = miChart.takeScreenshot().toDataURL("image/png"); a.download = `market_indicators_${new Date().toISOString().slice(0, 10)}.png`; a.click(); }
      if (act === "full") { const tv = $("#miTv"); if (document.fullscreenElement) document.exitFullscreen(); else tv.requestFullscreen?.().catch(() => toast("全画面にできませんでした")); }
    }));
    $("#miLegends", body)?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-lg-act]"); const row = e.target.closest("[data-mi-lg]"); if (!b || !row) return;
      const id = row.dataset.miLg; const act = b.dataset.lgAct;
      if (act === "study") { openMiStModal(id); return; }
      if (act === "del") miToggle(id);
      if (act === "up" || act === "down") miMove(id, act === "up" ? -1 : 1);
      if (act === "eye") { const x = S.set.miLayout.find((y) => y.id === id); if (x) { if (x.hidden) delete x.hidden; else x.hidden = true; saveSettings(); } }
      renderIndicators();
    });
  }

  // =====================================================================
  // 保存データ(株探=毎週の定期取得 / IRBANK=一度きりの保存)
  // =====================================================================
  async function renderArchive() {
    const body = $("#archiveBody");
    const need = ARCHIVE_SOURCES.filter(([k]) => S.archiveIndex[k] === undefined);
    if (need.length) {
      body.innerHTML = '<p class="muted pad">読み込み中…</p>';
      await Promise.all(need.map(async ([k]) => { S.archiveIndex[k] = await SRData.own(`${k}/index`).catch(() => null); }));
    }
    const how = `<section class="panel prose"><h3>データの分担(二度取りしない)</h3><ol>
      <li><b>stockAI(Future Sight)が取るもの</b>: 株価・株探の決算・個別の信用残(日次)・EDINET の有報・経済指標。stock_rank は取得せず、stockAI が公開している暗号化データを読みます。</li>
      <li><b>stock_rank が取るもの</b>: JPX の空売り残高報告・空売り比率・裁定残・信用取引現在高・投資部門別、日証金の貸借・品貸料、EDINET の大量保有・自己株買付(GitHub Actions で毎日)。stockAI はこれを <code>data/manifest.json</code> の場所から読みます(<code>scripts/shared_data.py</code>)。</li>
      <li><b>株探・IRBANK の保存</b>: 2026-10 までの一度きりの保存です。もう取得しません(IRBANK は情報源として使わない・株探の決算と信用残は stockAI と重なるため)。過去の信用残の履歴として、stockAI に無い日付だけをつなぎます。</li></ol></section>`;
    const section = ([key, label]) => {
      const ix = S.archiveIndex[key]; const name = label.replace("保存", "");
      const role = "2026-10 までの保存・もう更新しない";
      if (!ix) return `<section class="panel"><div class="row-head"><h3>${esc(name)}(${role})</h3></div>${empty("まだ保存データがありません(ワークフローが一度も成功していません)。")}</section>`;
      const stocks = Object.entries(ix.stocks || {}).sort((a, b) => a[0].localeCompare(b[0]));
      const done = stocks.filter(([, s]) => s.status === "ok").length;
      const pageNames = [...new Set(stocks.flatMap(([, s]) => Object.keys(s.pages || {})))].sort();
      return `<section class="panel"><div class="row-head"><h3>${esc(name)}(${role})</h3><small>最終更新 ${esc(String(ix.updatedAt || "").slice(0, 16).replace("T", " "))} · リクエスト累計 ${fmt(ix.requests)} 回</small></div>
        <div class="cards"><article><span>取得済み銘柄</span><strong>${done}<small>/ ${S.preds.length}</small></strong><em>${stocks.length - done ? `失敗 ${stocks.length - done}` : "失敗なし"}</em></article><article><span>信用残の履歴を持つ銘柄</span><strong>${stocks.filter(([, s]) => s.marginRows > 0).length}</strong><em>最古 ${esc(stocks.map(([, s]) => s.marginFrom).filter(Boolean).sort()[0] || "—")} · 最新 ${esc(stocks.map(([, s]) => s.marginTo).filter(Boolean).sort().at(-1) || "—")}</em></article><article><span>保存したページの種類</span><strong>${pageNames.length}</strong><em>${esc(pageNames.slice(0, 8).join(", "))}${pageNames.length > 8 ? "…" : ""}</em></article><article><span>生 HTML のアーカイブ</span><strong>${(ix.releases || []).length}<small>本</small></strong><em>${esc((ix.releases || []).at(-1)?.tag || "—")}</em></article></div>
        <div class="table-wrap tall"><table class="grid left"><thead><tr><th>銘柄</th><th>状態</th><th>取得日時</th><th>信用残の履歴</th><th>期間</th>${pageNames.map((p) => `<th>${esc(p)}</th>`).join("")}</tr></thead><tbody>${stocks.map(([code, s]) => `<tr><th><button type="button" class="link" data-arch="${esc(code)}" data-archsrc="${key}"><b>${esc(code)}</b> ${esc(S.byCode.get(code)?.name || s.name || "")}</button></th><td>${s.status === "ok" ? `<span class="up">ok</span>${s.lastError ? ` <small title="${esc(s.lastError)}">(直近の失敗あり)</small>` : ""}` : `<span class="down">${esc(s.status || "")}</span>`}</td><td>${esc(String(s.fetchedAt || "").slice(0, 16).replace("T", " "))}</td><td>${fmt(s.marginRows)}回</td><td>${esc(s.marginFrom || "")}〜${esc(s.marginTo || "")}</td>${pageNames.map((p) => `<td>${s.pages?.[p] === undefined ? "" : s.pages[p] === 200 ? "✓" : esc(s.pages[p])}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>`;
    };
    body.innerHTML = ARCHIVE_SOURCES.map(section).join("") + how;
    $$("[data-arch]", body).forEach((b) => b.addEventListener("click", () => { S.set.bottomTab = "saved"; S.savedSrc = b.dataset.archsrc; S.irPage = null; saveSettings(); goChart(b.dataset.arch); }));
  }

  // =====================================================================
  // 損益(楽天証券の取引履歴・実現損益の CSV → 銘柄別の損益ランキング・資産の推移・日々の損益)
  // CSV はこの端末の localStorage だけに置く(SRPnl.KEY)。計算は assets/js/pnl.js
  // =====================================================================
  const PN_DEF = { range: "all", mode: "all", capital: 0, exclude: "", sort: "pnl", showAll: false, loadOpen: false, navs: {} };
  const PN = Object.assign({}, PN_DEF, LS.get("stockrank-pnl-view", {}));
  const savePn = () => LS.set("stockrank-pnl-view", { range: PN.range, mode: PN.mode, capital: PN.capital, exclude: PN.exclude, sort: PN.sort, showAll: PN.showAll, loadOpen: PN.loadOpen, navs: PN.navs });
  let pnlChart = null;
  const pnlState = { data: null, ver: 0, prices: {}, priceTried: new Set(), res: null, resKey: "" };
  const yen = (v, sign = true) => { const x = num(v); if (x === null) return "—"; const r = Math.round(x); return `${sign && r > 0 ? "+" : ""}${r.toLocaleString("ja-JP")}`; };
  const yenCell = (v) => `<span class="${cls(Math.round(num(v) ?? 0))}">${yen(v)}</span>`;
  const PNL_TYPES = { trades: "国内株の取引履歴", realized: "国内株の実現損益", us: "米国株の取引履歴", realizedUS: "米国株の実現損益", funds: "投資信託の取引履歴", futures: "先物・FX の年間損益" };
  const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
  const pnlData = () => { if (!pnlState.data) pnlState.data = SRPnl.load(); return pnlState.data; };
  const pnlExclude = () => new Set(String(PN.exclude || "").split(/[\s,、]+/).map((s) => s.trim().toUpperCase()).filter((s) => /^[0-9][0-9A-Z]{3}$/.test(s)));

  async function importPnlFiles(files) {
    const data = pnlData(); const msgs = [];
    for (const f of files) {
      try {
        const p = SRPnl.parse(SRPnl.decode(await f.arrayBuffer()), f.name);
        if (!p.rows.length) { msgs.push(`${f.name}: 行がありません`); continue; }
        data[p.type] = SRPnl.merge(data[p.type], p, f.name);
        msgs.push(p.type === "futures" ? `${PNL_TYPES[p.type]}(${p.rows[0].year}年・${p.from} 時点の年初来 ${yen(p.rows[0].items.reduce((s2, x) => s2 + x.pl, 0))} 円)${data[p.type].replaced ? "・同じ日の分を置き換え" : ""}` : `${PNL_TYPES[p.type]} ${p.rows.length}件(${p.from}〜${p.to})${data[p.type].replaced ? `・重なる期間の ${data[p.type].replaced}件を置き換え` : ""}`);
      } catch (e) { msgs.push(`${f.name}: ${e.message}`); }
    }
    if (!SRPnl.save(data)) msgs.push("この端末に保存できませんでした(容量不足かプライベートモード)。このタブを閉じるまでは表示できます");
    pnlState.ver++; pnlState.res = null; toast(msgs.join(" / ")); renderPnl();
  }
  // 引けで持ち越した銘柄の株価を stockAI(Future Sight)のチャートから読む。stockAI の対象外の銘柄は株価なし
  async function loadPnlPrices(codes, onStep) {
    const need = codes.filter((c) => !pnlState.priceTried.has(c));
    let done = 0; const queue = need.slice();
    const worker = async () => {
      while (queue.length) {
        const c = queue.shift(); pnlState.priceTried.add(c);
        try { const doc = await SRData.chartDoc(c); if (doc) pnlState.prices[c] = SRPnl.priceSeries(SRData.decodeChart(doc)); } catch (e) { console.warn(e); pnlState.priceTried.delete(c); }
        onStep?.(++done, need.length);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }
  function pnlRangeIdx(res) {
    const dates = res.dates; const last = dates.at(-1); const b = dates.length - 1;
    const back = (m) => { const t = new Date(`${last}T00:00:00Z`); t.setUTCMonth(t.getUTCMonth() - m); return t.toISOString().slice(0, 10); };
    const start = { m1: back(1), m3: back(3), m6: back(6), ytd: `${last.slice(0, 4)}-01-01`, y1: back(12), all: "" }[PN.range] ?? "";
    const a = start ? dates.findIndex((d) => d >= start) : 0;
    return { a: a < 0 ? b : a, b, start };
  }

  async function renderPnl() {
    const body = $("#pnlBody"); const data = pnlData();
    const has = (x) => !!(x && x.rows && x.rows.length);
    const fileRow = (type, label, x) => has(x)
      ? `<tr><th>${label}</th><td>${type === "futures" ? `${fmt(x.rows.length)}回分` : `${fmt(x.rows.length)}件`}</td><td>${esc(x.from)} 〜 ${esc(x.to)}</td><td class="left">${esc((x.files || []).slice(-2).join("、"))}</td><td>${esc(String(x.loadedAt || "").slice(0, 16).replace("T", " "))}</td><td><button type="button" class="link" data-pnl-clear="${type}">消す</button></td></tr>`
      : `<tr><th>${label}</th><td colspan="4" class="left muted">まだ読み込んでいません</td><td></td></tr>`;
    const loader = `<section class="panel"><div class="row-head"><h3>CSV の読み込み</h3><small>この端末のブラウザだけに保存し、GitHub などには送りません</small><button type="button" class="link" data-pnl-loadtoggle>${PN.loadOpen || !has(data.trades) ? "たたむ" : "開く"}</button></div>
      ${PN.loadOpen || !has(data.trades) ? `<label class="pnl-drop" data-pnl-drop><input type="file" accept=".csv,.txt" multiple data-pnl-file hidden><span><b>ここに CSV をドロップ</b>、またはクリックして選ぶ(まとめて選べます)</span><small>楽天証券の取引履歴(国内株式 tradehistory(JP)・米国株式 tradehistory(US)・投資信託 tradehistory(INVST))、実現損益(国内株式 realized_pl(JP)・米国株式 realized_pl(US))、先物・FX の年間損益(FuturesFxTaxReturnYYYYMMDD)。種類は中身で自動判定。新しい CSV を足すと、そのファイルの期間だけ置き換え、期間の外の行は残します(先物の年間損益は読み込んだ日ごとに残し、前回との差をその日の損益にします)</small></label>` : ""}
      <div class="table-wrap"><table class="grid left"><thead><tr><th>種類</th><th>件数</th><th>期間</th><th>ファイル</th><th>読み込んだ日時</th><th></th></tr></thead><tbody>${Object.entries(PNL_TYPES).map(([k, l]) => fileRow(k, l, data[k])).join("")}</tbody></table></div>
      ${has(data.trades) ? `<div class="set-actions"><button type="button" class="btn" data-pnl-totrades>チャートに売買を表示する(売買記録に取り込む)</button></div>` : ""}</section>`;
    const hasAny = Object.keys(PNL_TYPES).some((k) => has(data[k]));
    if (!hasAny) {
      body.innerHTML = loader + empty("CSV を読み込むと、銘柄別の損益ランキング・資産の推移・日々の損益を出します。取引履歴(建玉・投資信託の値洗いに使う)と実現損益(証券会社が計算した確定損益)の両方があると正確です。");
      bindPnl(body); return;
    }
    // 株価(引けで持ち越した銘柄だけ)
    const exclude = pnlExclude();
    const held = has(data.trades) ? SRPnl.heldCodes(data.trades.rows) : [];
    const needPrices = held.filter((c) => !pnlState.priceTried.has(c));
    if (needPrices.length) {
      body.innerHTML = `${loader}<div class="progress"><i></i><span>株価を読み込み中…</span></div>`; bindPnl(body);
      const bar = $(".progress i", body), lab = $(".progress span", body);
      await loadPnlPrices(held, (i, nAll) => { if (bar) bar.style.width = `${(i / nAll) * 100}%`; if (lab) lab.textContent = `株価を読み込み中 ${i}/${nAll}`; });
      pnlState.res = null;
      if (S.view !== "pnl") return;
    }
    const navs = PN.navs || {};
    const key = `${pnlState.ver}|${[...exclude].join(",")}|${Object.keys(pnlState.prices).length}|${JSON.stringify(navs)}`;
    if (!pnlState.res || pnlState.resKey !== key) { pnlState.res = SRPnl.build(data, pnlState.prices, { exclude, navs }); pnlState.resKey = key; }
    const res = pnlState.res;
    if (!res || !res.dates.length) { body.innerHTML = loader + (res?.futures?.length ? pnlFuturesHtml(res) : "") + empty(res?.futures?.length ? "先物の年間損益だけでは日々の推移は出せません。株式・投資信託の CSV か、別の日にもう一度先物の年間損益を読み込むと、その間の差が日々の損益に入ります。" : "損益を計算できる行がありませんでした。"); bindPnl(body); return; }
    const mode = has(data.trades) || has(data.us) || has(data.funds) ? PN.mode : "realized";
    const { a, b } = pnlRangeIdx(res);
    const sm = SRPnl.summarize(res, a, b, mode);
    const capital = num(PN.capital) || 0;
    const ctl = `<div class="pnl-controls">${seg([["m1", "1か月"], ["m3", "3か月"], ["m6", "6か月"], ["ytd", "今年"], ["y1", "1年"], ["all", "全期間"]], PN.range, "pnl-range")}
      ${mode !== "realized" || has(data.trades) || has(data.us) || has(data.funds) ? seg([["all", "評価損益込み"], ["realized", "実現損益だけ"]], mode, "pnl-mode") : ""}
      <label title="入金した元本。入れると折れ線が「資産」(元本+累計の損益)になります">元本 <input type="number" step="10000" min="0" value="${capital || ""}" placeholder="0" data-pnl-capital> 円</label>
      ${has(data.trades) ? `<label title="長期保有の優待株など、評価損益に入れない銘柄(コードを空白区切り)">評価から外す <input type="text" value="${esc(PN.exclude)}" placeholder="例: 9432 9434" data-pnl-exclude></label>` : ""}</div>`;
    const winRate = sm.winDays + sm.loseDays ? sm.winDays / (sm.winDays + sm.loseDays) : null;
    const cards = `<div class="cards">
      <article><span>期間の損益(${mode === "realized" ? "実現" : "評価込み"})</span><strong class="${cls(sm.pnl)}">${yen(sm.pnl)}<small>円</small></strong><em>${esc(res.dates[a])} 〜 ${esc(res.dates[b])}</em></article>
      <article><span>実現損益</span><strong class="${cls(sm.realized)}">${yen(sm.realized)}<small>円</small></strong><em>${res.realizedRange || res.realizedRangeUS ? `${[res.realizedRange ? `国内株 ${esc(res.realizedRange[0])}〜${esc(res.realizedRange[1])}` : "", res.realizedRangeUS ? `米国株 ${esc(res.realizedRangeUS[0])}〜${esc(res.realizedRangeUS[1])}` : ""].filter(Boolean).join("・")} は実現損益 CSV の値、それ以外は取引履歴から計算` : "取引履歴から計算(実現損益 CSV を入れると証券会社の値)"}</em></article>
      ${mode === "realized" ? "" : `<article><span>評価損益の増減</span><strong class="${cls(sm.dU)}">${yen(sm.dU)}<small>円</small></strong><em>期末の含み損益 ${yen(sm.U)} 円</em></article>`}
      <article><span>勝ち日 / 負け日</span><strong>${sm.winDays}<small>勝</small> ${sm.loseDays}<small>敗</small></strong><em>日次の勝率 ${winRate === null ? "—" : `${(winRate * 100).toFixed(1)}%`}</em></article>
      <article><span>最大の利益 / 損失(1日)</span><strong><span class="up">${yen(sm.best)}</span></strong><em class="down">${yen(sm.worst)} 円</em></article>
      <article><span>最大ドローダウン</span><strong class="down">${yen(sm.maxDD)}<small>円</small></strong><em>期間内の累計損益の山から谷まで</em></article>
      ${(res.futures || []).slice(-1).map((y) => `<article><span>先物・FX(${esc(y.year)}年・年初来)</span><strong class="${cls(y.last.total)}">${yen(y.last.total)}<small>円</small></strong><em>${esc(y.last.d)} 時点(楽天の年間損益・手数料込み)。${y.snaps > 1 ? `グラフ・日々の損益に入るのは ${esc(y.base.d)} より後の差分 ${yen(y.dated)} 円だけ` : "日付の内訳が無いので、グラフ・日々の損益には入れていません"}</em></article>`).join("")}</div>`;
    // 銘柄別ランキング
    const rk = SRPnl.ranking(res, a, b, mode);
    const sorters = { pnl: (x, y) => y.pnl - x.pnl, loss: (x, y) => x.pnl - y.pnl, trades: (x, y) => y.trades - x.trades || y.pnl - x.pnl };
    rk.sort(sorters[PN.sort] || sorters.pnl);
    const maxAbs = Math.max(1, ...rk.map((r) => Math.abs(r.pnl)));
    const shown = PN.showAll ? rk : rk.slice(0, 30);
    const totalWin = rk.filter((r) => r.pnl > 0).length;
    const mktChip = (code) => { const m = res.mktOf?.get(code); return m === "US" ? ' <span class="chip">米国</span>' : m === "FUND" ? ' <span class="chip">投信</span>' : m === "FUT" ? ' <span class="chip">先物</span>' : ""; };
    const nameCell = (r) => {
      const m = res.mktOf?.get(r.code);
      if (m === "FUND" || m === "FUT") return `${esc(r.name || r.code.replace(/^(投信|先物):/, ""))}${mktChip(r.code)}`;
      const nm = S.byCode.get(r.code)?.name || r.name;
      return (S.byCode.has(r.code) ? `<button type="button" class="link" data-code="${esc(r.code)}"><b>${esc(r.code)}</b> ${esc(nm)}</button>` : `<b>${esc(r.code)}</b> ${esc(nm)}`) + mktChip(r.code);
    };
    const rankRows = shown.map((r, i) => `<tr><td>${i + 1}</td><th>${nameCell(r)}${r.missingDays && r.mkt === "JP" ? ` <span class="chip" title="stockAI に株価が無く、${r.missingDays}日分の持ち越しを取得単価で評価">株価なし</span>` : ""}</th>
      <td class="pnl-barcell"><span class="pnl-bar ${r.pnl >= 0 ? "pos" : "neg"}" style="width:${(Math.abs(r.pnl) / maxAbs * 100).toFixed(1)}%"></span><b class="${cls(Math.round(r.pnl))}">${yen(r.pnl)}</b></td>
      <td>${yenCell(r.realized)}</td>${mode === "realized" ? "" : `<td>${yenCell(r.dU)}</td>`}<td>${r.closes || "—"}</td><td>${r.closes ? `${Math.round(r.wins / r.closes * 100)}%` : "—"}</td><td>${r.trades || "—"}</td>${mode === "realized" ? "" : `<td>${Math.abs(r.U) > 0.5 ? yenCell(r.U) : "—"}</td>`}</tr>`).join("");
    const ranking = `<section class="panel"><div class="row-head"><h3>銘柄別の損益ランキング</h3><small>${rk.length}銘柄(プラス ${totalWin} / マイナス ${rk.length - totalWin})。損益 = 期間内の実現損益${mode === "realized" ? "" : " + 評価損益の増減(期間末 − 期間の初め)"}</small>${seg([["pnl", "利益の大きい順"], ["loss", "損失の大きい順"], ["trades", "約定の多い順"]], PN.sort, "pnl-sort")}<button type="button" class="btn" data-pnl-rankcsv>CSV で保存</button></div>
      <div class="table-wrap tall"><table class="grid pnl-rank"><thead><tr><th>順位</th><th>銘柄</th><th>損益(円)</th><th>うち実現</th>${mode === "realized" ? "" : "<th>評価の増減</th>"}<th>決済</th><th>勝率</th><th>約定</th>${mode === "realized" ? "" : "<th>期末の含み損益</th>"}</tr></thead><tbody>${rankRows || `<tr><td colspan="9" class="muted">この期間の売買はありません</td></tr>`}</tbody></table></div>
      ${rk.length > 30 ? `<button type="button" class="link" data-pnl-showall>${PN.showAll ? "上位 30 だけ表示" : `すべて表示(${rk.length}銘柄)`}</button>` : ""}
      <p class="foot">決済・勝率は実現損益 CSV の行(1回の返済・売却)ごと。約定は取引履歴の行数。</p></section>`;
    // 保有中
    const open = res.open.slice().sort((x, y) => (y.price ?? 0) * y.qty - (x.price ?? 0) * x.qty);
    // 投資信託: 単価は「基準価額」(ふつう1万口あたり)で見せる。売買の無い期間は直前の基準価額のままなので、手入力で今の値を足せる
    const fundCells = (o) => {
      const fi = res.funds?.get(o.code) || {}; const u = fi.unit;
      if (!u || fi.foreign) return null;
      const per = Math.round(1 / u); const unitLab = per === 1 ? "" : `<small>/${per === 10000 ? "1万" : fmt(per)}口</small>`;
      const nav = o.price === null ? "—" : `${fmt(Math.round(o.price / u))}${unitLab}<br><small class="muted">${esc(fi.last || "")}${fi.manual ? "(手入力)" : "(約定の単価)"}</small>`;
      const input = `<input type="number" min="0" step="1" class="pnl-nav" value="${fi.manual ? esc(fi.manual.nav) : ""}" placeholder="今の基準価額" title="売買の無い日の基準価額を入れると、その日(既定は今日)の値で評価します。空にすると消えます" data-pnl-nav="${esc(o.code)}">`;
      return { cost: o.cost === null ? "不明" : `${fmt(Math.round(o.cost / u))}${unitLab}`, nav: `${nav}${input}` };
    };
    const openHtml = open.length ? `<section class="panel"><div class="row-head"><h3>保有中の建玉(${esc(res.dates.at(-1))} の終値で評価)</h3><small>取引履歴から作った建玉。CSV の最後の日より後の売買は入っていません。米国株は時価が無いので評価額の欄は取得額(灰色)。投資信託は取引履歴の単価(約定日の基準価額)で評価し、売買の無い日は直前の値のまま</small></div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>銘柄</th><th>種類</th><th>株数</th><th>平均取得単価</th><th>現在値</th><th>評価額</th><th>含み損益</th></tr></thead><tbody>${open.map((o) => { const fc = o.mkt === "FUND" ? fundCells(o) : null; return `<tr class="${o.excluded ? "warm" : ""}"><th>${nameCell({ code: o.code, name: res.names.get(o.code) || "" })}${o.excluded ? ' <span class="chip">評価から外す</span>' : ""}</th><td>${esc(o.kind)}</td><td>${fmt(Math.round(o.qty))}${o.mkt === "FUND" ? "口" : ""}</td><td>${fc ? fc.cost : o.cost === null ? "不明" : o.mkt === "FUND" ? fmtPrice(o.cost) : fmtPrice(o.cost)}</td><td>${fc ? fc.nav : o.price === null ? (o.mkt ? "—" : "株価なし") : fmtPrice(o.price)}</td><td>${o.price === null ? (o.cost === null ? "—" : `<span class="muted" title="取得額">${fmt(o.cost * o.qty)}</span>`) : fmt(Math.round(o.price * o.qty))}</td><td>${o.pnl === null ? "—" : yenCell(o.pnl)}</td></tr>`; }).join("")}</tbody></table></div></section>` : "";
    // 月別
    const months = SRPnl.monthly(res, a, b, mode).reverse();
    const mMax = Math.max(1, ...months.map((m) => Math.abs(m.pnl)));
    const monthHtml = `<section class="panel"><div class="row-head"><h3>月別の損益</h3></div><div class="table-wrap tall"><table class="grid pnl-rank"><thead><tr><th>月</th><th>損益(円)</th><th>うち実現</th>${mode === "realized" ? "" : "<th>評価の増減</th>"}<th>勝ち日</th><th>負け日</th></tr></thead><tbody>${months.map((m) => `<tr><th>${esc(m.month)}</th><td class="pnl-barcell"><span class="pnl-bar ${m.pnl >= 0 ? "pos" : "neg"}" style="width:${(Math.abs(m.pnl) / mMax * 100).toFixed(1)}%"></span><b class="${cls(Math.round(m.pnl))}">${yen(m.pnl)}</b></td><td>${yenCell(m.realized)}</td>${mode === "realized" ? "" : `<td>${yenCell(m.dU)}</td>`}<td>${m.win}</td><td>${m.lose}</td></tr>`).join("")}</tbody></table></div></section>`;
    // 注意
    const miss = [...res.missing.entries()].filter(([c]) => !res.mktOf?.get(c)).sort((x, y) => y[1] - x[1]);
    const hasForeign = [...(res.mktOf?.values() || [])].some((m) => m === "US" || m === "FUND");
    const notes = `<section class="panel prose"><h3>計算のしかた</h3><ul>
      <li>日々の損益 = その日の実現損益 + (その日の引けの含み損益 − 前の営業日の引けの含み損益)。含み損益は、取引履歴から作った建玉(信用の買建・売建、現物)をその日の終値で評価します。同じ日の中は「建て・買付」を先に、「返済・売付・現引・現渡」を後に入れます。</li>
      <li>実現損益: 国内株は${res.realizedRange ? `${esc(res.realizedRange[0])}〜${esc(res.realizedRange[1])} を実現損益 CSV の値(楽天証券の計算。手数料・金利などを引いた後)、それより後は` : ""}取引履歴から計算(信用は受渡金額、現物は移動平均の取得単価)。${res.realizedRange && data.trades?.to > res.realizedRange[1] ? `<b>実現損益 CSV を ${esc(data.trades.to)} まで取り直して入れると、その期間も証券会社の値になります。</b>` : ""}</li>
      ${hasForeign ? `<li>米国株は円建て(為替の損益も含む)。${res.realizedRangeUS ? `${esc(res.realizedRangeUS[0])}〜${esc(res.realizedRangeUS[1])} は米国株の実現損益 CSV の値(楽天の計算)、それ以外は` : ""}取引履歴から計算(買いは約定日の為替で手数料込みの取得額、売りは受渡金額。信用はドルの損益を決済日の為替で円に)。米国株の時価は手元に無いので、持っている間の評価損益は出さず、売ったときに実現損益として入ります。</li>
      <li>投資信託は、取引履歴の「単価」(約定日の基準価額)を1口あたりの円に直した値で毎日評価します(積立の日はその日の値、売買の無い日は直前の値のまま)。保有中の表で今の基準価額を手入力すると、その日の値で評価します。解約・売却は受渡金額 − 平均取得額、分配金の再投資はその日の受け取り(実現損益)として数えます。外貨建て(米ドル MMF など)は受渡金額 ÷ 口数(為替込み)。</li>` : ""}
      ${res.futures?.length ? `<li>先物・FX は楽天の「年間損益計算・確定申告サポート」の CSV(年の初めからの累計・手数料込み)。日付ごとの内訳が無いので、その年に最初に読み込んだ分は日々の損益・グラフ・ランキングに入れず、上のカードと「先物・FX」の表だけに出します。別の日にもう一度読み込むと、前回からの差をその日(ファイル名の日付)の実現損益として入れます。</li>` : ""}
      ${res.unknownCost?.length ? `<li class="down">取得額が分からない入庫(旧NISA などからの移管)を売った分は損益に入れていません: ${res.unknownCost.map((u) => `${esc(res.names.get(u.code) || u.code)} ${esc(u.d)} 受渡 ${fmt(u.amount)} 円`).join("、")}</li>` : ""}
      <li>株価は stockAI(Future Sight)の日足(古い期間は週足)。分割調整済みの終値を当時の値に割り戻し、建玉も権利落ち日に株数を比率倍・単価を比率分の1にします。</li>
      <li>折れ線は${capital ? `元本 ${fmt(capital)} 円 + 最初からの累計損益(資産)` : "期間の初めを 0 とした累計損益。元本を入れると資産の推移になります"}。入出金・配当金・配当落調整金は CSV に無いので入りません。</li>
      ${miss.length ? `<li>stockAI に株価が無い国内株(${miss.length}銘柄)は、持ち越した日を取得単価で評価しています(その日の評価損益は 0、返済した日にまとめて実現損益に入る): ${miss.slice(0, 30).map(([c, n2]) => `${esc(c)} ${esc(res.names.get(c) || "")}(${n2}日)`).join("、")}${miss.length > 30 ? " ほか" : ""}</li>` : ""}
      ${res.unmatched.length ? `<li class="down">建玉と対応しない返済・売却が ${res.unmatched.length}件ありました(取引履歴の期間より前に建てた分など): ${res.unmatched.slice(0, 10).map((u) => `${esc(u.code)} ${esc(u.what)} ${fmt(u.qty)}株`).join("、")}</li>` : ""}
    </ul><div class="set-actions"><button type="button" class="btn" data-pnl-dailycsv>日々の損益を CSV で保存</button></div></section>`;
    body.innerHTML = `${loader}${ctl}${cards}<section class="panel"><div class="row-head"><h3>${capital ? "資産の推移" : "累計損益の推移"}と日々の損益</h3><small>上: ${capital ? "資産(元本 + 累計損益)" : "累計損益"}${mode === "realized" ? "" : "・点線は実現損益だけの累計"} / 下: その日の損益</small></div><div class="pnl-legend" id="pnlLegend"></div><div id="pnlChart" class="pnl-chart"></div></section>${ranking}${openHtml}${pnlFuturesHtml(res)}${monthHtml}${notes}`;
    bindPnl(body);
    drawPnlChart(res, a, b, mode, capital);
    // CSV
    $$("[data-pnl-rankcsv]", body).forEach((x) => x.addEventListener("click", () => download(`pnl_ranking_${res.dates[a]}_${res.dates[b]}.csv`, [csvLine(["順位", "コード", "銘柄名", "損益", "実現損益", "評価の増減", "決済", "勝ち", "約定", "期末の含み損益"]), ...rk.map((r, i) => csvLine([i + 1, r.code, r.name, Math.round(r.pnl), Math.round(r.realized), Math.round(r.dU), r.closes, r.wins, r.trades, Math.round(r.U)]))].join("\n"))));
    $$("[data-pnl-dailycsv]", body).forEach((x) => x.addEventListener("click", () => { let cr = 0, ct = 0; download("pnl_daily.csv", [csvLine(["日付", "実現損益", "評価損益の増減", "日次損益", "実現損益の累計", "累計損益", "含み損益", "買い建玉の評価額", "売り建玉の評価額"]), ...res.dates.map((d, i) => { cr += res.realized[i]; ct += res.total[i]; return csvLine([d, Math.round(res.realized[i]), Math.round(res.dU[i]), Math.round(res.total[i]), Math.round(cr), Math.round(ct), Math.round(res.U[i]), Math.round(res.long[i]), Math.round(res.short[i])]); })].join("\n")); }));
  }
  // 先物・FX(楽天の年間損益)の表
  function pnlFuturesHtml(res) {
    return (res.futures || []).slice().reverse().map((y) => {
      const items = y.last.items.filter((x) => x.qty || x.pl || x.gross || x.fees);
      return `<section class="panel"><div class="row-head"><h3>先物・FX(${esc(y.year)}年の年間損益)</h3><small>${esc(y.last.d)} 時点の年初来(楽天の年間損益・確定申告サポート)。${y.snaps > 1 ? `${esc(y.base.d)} → ${esc(y.last.d)} の差 ${yen(y.dated)} 円は日々の損益に入っています` : "1回分だけなので日々の損益には入れていません(別の日に読み込むと、その差がその日に入ります)"}</small></div>
      <div class="table-wrap"><table class="grid"><thead><tr><th>商品</th><th>種類</th><th>決済数量</th><th>差金決済の損益</th><th>手数料など</th><th>損益(手数料込み)</th></tr></thead><tbody>${items.map((x) => `<tr><td>${esc(x.cat)}</td><th>${esc(x.name)}</th><td>${x.qty ? fmt(x.qty) : "—"}</td><td>${yenCell(x.gross)}</td><td>${x.fees ? fmt(x.fees) : "—"}</td><td>${yenCell(x.pl)}</td></tr>`).join("") || `<tr><td colspan="6" class="muted">決済はありません</td></tr>`}
      <tr><th colspan="5">合計</th><td><b>${yenCell(y.last.total)}</b></td></tr></tbody></table></div></section>`;
    }).join("");
  }
  function bindPnl(body) {
    const re = () => { savePn(); renderPnl(); };
    $$("[data-pnl-file]", body).forEach((inp) => inp.addEventListener("change", () => { if (inp.files.length) importPnlFiles([...inp.files]); }));
    $$("[data-pnl-drop]", body).forEach((z) => {
      z.addEventListener("dragover", (e) => { e.preventDefault(); z.classList.add("over"); });
      z.addEventListener("dragleave", () => z.classList.remove("over"));
      z.addEventListener("drop", (e) => { e.preventDefault(); z.classList.remove("over"); const fs2 = [...(e.dataTransfer?.files || [])]; if (fs2.length) importPnlFiles(fs2); });
    });
    $$("[data-pnl-clear]", body).forEach((x) => x.addEventListener("click", () => {
      const t = x.dataset.pnlClear; const label = PNL_TYPES[t] || t;
      if (!confirm(`この端末に保存した${label}の CSV を消します。`)) return;
      const data = pnlData(); data[t] = null; SRPnl.save(data); pnlState.ver++; pnlState.res = null; renderPnl();
    }));
    $$("[data-pnl-loadtoggle]", body).forEach((x) => x.addEventListener("click", () => { PN.loadOpen = !PN.loadOpen; re(); }));
    $$("[data-pnl-totrades]", body).forEach((x) => x.addEventListener("click", () => {
      const rows = pnlData().trades?.rows || [];
      const add = rows.map((t, i) => { const side = /買/.test(t.side) ? "buy" : /売/.test(t.side) ? "sell" : null; return side && t.price ? { id: SRTrades.newId(), code: t.code, date: t.d, side, price: t.price, qty: t.qty, note: `${t.kind} ${t.side}`.trim(), seq: i } : null; }).filter(Boolean);
      const m = SRTrades.mergeTrades(S.trades, add); S.trades = m.list; saveTrades(); toast(`売買記録に ${m.added}件を追加しました(チャートに買・売の印が出ます)`);
    }));
    $$("[data-pnl-range]", body).forEach((x) => x.addEventListener("click", () => { PN.range = x.dataset.pnlRange; re(); }));
    $$("[data-pnl-mode]", body).forEach((x) => x.addEventListener("click", () => { PN.mode = x.dataset.pnlMode; re(); }));
    $$("[data-pnl-sort]", body).forEach((x) => x.addEventListener("click", () => { PN.sort = x.dataset.pnlSort; re(); }));
    $$("[data-pnl-showall]", body).forEach((x) => x.addEventListener("click", () => { PN.showAll = !PN.showAll; re(); }));
    $$("[data-pnl-capital]", body).forEach((x) => x.addEventListener("change", () => { PN.capital = Math.max(0, Number(x.value) || 0); re(); }));
    $$("[data-pnl-exclude]", body).forEach((x) => x.addEventListener("change", () => { PN.exclude = x.value; re(); }));
    $$("[data-pnl-nav]", body).forEach((x) => x.addEventListener("change", () => {
      const code = x.dataset.pnlNav; const v = Number(x.value); PN.navs = { ...(PN.navs || {}) };
      if (v > 0) PN.navs[code] = { d: todayIso(), nav: v }; else delete PN.navs[code];
      re();
    }));
    $$("[data-code]", body).forEach((x) => x.addEventListener("click", () => goChart(x.dataset.code)));
  }
  function drawPnlChart(res, a, b, mode, capital) {
    pnlChart?.remove(); pnlChart = null;
    const el = $("#pnlChart"); if (!el) return;
    pnlChart = LW.createChart(el, { autoSize: true, ...chartTheme(), ...PAGE_CHART, localization: { locale: "ja-JP", dateFormat: "yyyy/MM/dd", priceFormatter: (v) => Math.round(v).toLocaleString("ja-JP") } });
    const up = css("--up") || "#089981", down = css("--down") || "#f23645";
    // 累計: 元本があれば最初からの累計 + 元本(資産)、無ければ期間の初めを 0 にする
    let cumT = 0, cumR = 0; const baseT = [], baseR = [];
    res.dates.forEach((d, i) => { cumT += mode === "realized" ? res.realized[i] : res.total[i]; cumR += res.realized[i]; baseT.push(cumT); baseR.push(cumR); });
    const offT = capital ? capital : -(a > 0 ? baseT[a - 1] : 0), offR = capital ? capital : -(a > 0 ? baseR[a - 1] : 0);
    const pts = []; const ptsR = []; const bars = [];
    for (let i = a; i <= b; i++) {
      const t = res.dates[i]; const v = mode === "realized" ? res.realized[i] : res.total[i];
      pts.push({ time: t, value: baseT[i] + offT }); ptsR.push({ time: t, value: baseR[i] + offR });
      bars.push({ time: t, value: v, color: v >= 0 ? alpha(up, 0.85) : alpha(down, 0.85) });
    }
    const main = pnlChart.addSeries(LW.AreaSeries, { lineColor: css("--primary") || "#2962ff", topColor: alpha(css("--primary") || "#2962ff", 0.25), bottomColor: alpha(css("--primary") || "#2962ff", 0.02), lineWidth: 2, title: capital ? "資産" : "累計損益", priceLineVisible: false });
    main.setData(pts);
    if (!capital) main.createPriceLine({ price: 0, color: css("--tv-grid2") || "#888", lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: "" });
    else main.createPriceLine({ price: capital, color: css("--tv-grid2") || "#888", lineStyle: LW.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: "元本" });
    let rl = null;
    if (mode !== "realized") { rl = pnlChart.addSeries(LW.LineSeries, { color: "#ffb300", lineWidth: 1, lineStyle: LW.LineStyle.Dotted, title: "実現の累計", priceLineVisible: false, lastValueVisible: false }); rl.setData(ptsR); }
    const hist = pnlChart.addSeries(LW.HistogramSeries, { priceLineVisible: false, lastValueVisible: false, title: "その日の損益" }, 1);
    hist.setData(bars);
    const panes = pnlChart.panes(); if (panes[0]) panes[0].setStretchFactor(2.2); if (panes[1]) panes[1].setStretchFactor(1);
    pnlChart.timeScale().fitContent();
    const legend = $("#pnlLegend");
    const show = (i) => {
      if (!legend || i < a || i > b) return;
      const v = mode === "realized" ? res.realized[i] : res.total[i];
      legend.innerHTML = `<b>${esc(res.dates[i])}</b> ${capital ? "資産" : "累計"} <b>${fmt(pts[i - a].value)}</b> 円 · その日の損益 <b class="${cls(Math.round(v))}">${yen(v)}</b> 円${mode === "realized" ? "" : `(実現 ${yen(res.realized[i])} / 評価の増減 ${yen(res.dU[i])})· 建玉 買 ${oku(res.long[i])} 売 ${oku(res.short[i])}`}`;
    };
    show(b);
    const idxOf = new Map(res.dates.map((d, i) => [d, i]));
    pnlChart.subscribeCrosshairMove((param) => { const t = param?.time ? timeKey(param.time) : null; show(t && idxOf.has(t) ? idxOf.get(t) : b); });
  }

  boot();
})();
