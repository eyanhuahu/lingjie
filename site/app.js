const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const LOG_SECTION_ID = "log";
const Sheets = window.SheetsContent || {};
const PRIMARY_IMAGE_BASE_PATH = Sheets.PRIMARY_IMAGE_BASE_PATH || "images/";
const DEFAULT_PLACEHOLDER_IMAGE = Sheets.DEFAULT_PLACEHOLDER_IMAGE || "images/placeholder.jpg";

function scrollTrigger() {
  const value = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
  return Number.isFinite(value) ? value : 156;
}

// 顶栏是 fixed 的，正文靠 --mast-h 让位。顶栏里文字换行、字体加载完、窗口变窄
// 都会让它的真实高度和 CSS 里写死的 132px 对不上，于是侧栏第一行会被顶栏盖住。
// 这里量一次真实高度写回去（min-height 用的是另一个变量，不会自反馈）。
//
// 手机端（≤640px）CSS 把顶栏改成 static、把「搜索 + 卷目」改成吸顶，
// 这时锚点跳转要避开的是**吸顶那条**的高度，不是顶栏高度，所以分开算。
function syncMastHeight() {
  const mast = $(".masthead");
  if (!mast) return;
  const h = Math.round(mast.getBoundingClientRect().height);
  if (!h) return;
  const fixed = getComputedStyle(mast).position === "fixed";
  let pad;
  if (fixed) {
    pad = h + 24;
  } else {
    const rail = $(".rail");
    pad = rail ? Math.round(rail.getBoundingClientRect().height) + 12 : 12;
  }
  document.documentElement.style.setProperty("--mast-h", `${fixed ? h : 0}px`);
  document.documentElement.style.scrollPaddingTop = `${pad}px`;
}

// ===== 中英切换 =====
// 界面文案的两套词；条目名/卷目名走 data.json 里的「英文名」字段（见 build_content.py）。
// 中文是默认语言，切到英文只影响显示，不改任何内容数据。
const LANG_KEY = "lj-wiki-lang";
const I18N = {
  zh: {
    skip: "跳到主内容",
    railLabel: "卷目",
    joinGroup: "加入 mod 讨论群",
    search: "搜索",
    clear: "清空",
    clearSearch: "清空搜索",
    emptySearch: "没有匹配的条目。",
    emptySearchHint: "可以清空搜索后再试。",
    emptySection: "暂无条目",
    detail: "查看详情",
    fullLog: "完整更新",
    noDetail: "暂无详情。",
    logMore: "（共 {n} 条，点卡片查看完整更新）",
    altarChip: "需祭坛",
    altarChipTitle: "必须站在已修复的残骸祭坛旁制作",
    langButton: "EN",
    langTitle: "切换成英文",
    qqGroup: "QQ 群",
    copyQq: "复制群号",
    copied: "已复制",
    toTop: "回到顶部",
    closeModal: "关闭弹窗",
    counterL: "本界已纳",
    counterLUnit: "道仙缘",
    counterR: "问道道友",
    counterRUnit: "位",
  },
  en: {
    skip: "Skip to content",
    railLabel: "Sections",
    joinGroup: "Join the mod group",
    search: "Search",
    clear: "Clear",
    clearSearch: "Clear search",
    emptySearch: "No matching entries.",
    emptySearchHint: "Try clearing the search and browsing all sections.",
    emptySection: "No entries yet",
    detail: "View details",
    fullLog: "Full changelog",
    noDetail: "No details yet.",
    logMore: "({n} entries in total — click the card for the full changelog)",
    altarChip: "Altar",
    altarChipTitle: "Must be crafted beside a repaired Remains Altar",
    langButton: "中",
    langTitle: "Switch to Chinese",
    qqGroup: "QQ group",
    copyQq: "Copy group ID",
    copied: "Copied",
    toTop: "Back to top",
    closeModal: "Close dialog",
    counterL: "Immortal fates received",
    counterLUnit: "",
    counterR: "Fellow cultivators",
    counterRUnit: "",
  },
};

function t(key) {
  const table = I18N[state.lang] || I18N.zh;
  return table[key] || I18N.zh[key] || key;
}

// 取条目/卷目的显示名：英文模式下优先用「英文名」，没有就退回中文
function pickName(obj) {
  if (!obj) return "";
  return state.lang === "en" ? (obj.nameEn || obj.name || "") : (obj.name || "");
}

function pickSectionName(section) {
  if (!section) return "";
  return state.lang === "en" ? (section.nameEn || section.name || "") : (section.name || "");
}

function pickSectionShortName(section) {
  if (!section) return "";
  if (state.lang === "en") return section.shortNameEn || section.nameEn || section.name || "";
  return section.shortName || section.name || "";
}

// 取条目的标签 / 简介 / 详情：英文模式优先用英文，没翻就退回中文
function pickTags(item) {
  if (!item) return [];
  if (state.lang === "en" && (item.tagsEn || []).length) return item.tagsEn;
  return item.tags || [];
}

function pickSummary(item) {
  if (!item) return "";
  if (state.lang === "en" && item.summaryEn) return item.summaryEn;
  return item.summary || "";
}

// 更新日志卡片上最多列几条：卡片只给个概要，全部条目在「完整更新」弹窗里看
// （原来卡片把十几条全列出来，跟弹窗内容一模一样，弹窗就没意义了）
const LOG_PREVIEW_COUNT = 3;

// 更新日志条目：英文模式优先用英文内容，没翻就退回中文
function pickLogEntries(log) {
  if (log && state.lang === "en" && (log.entriesEn || []).length) return log.entriesEn;
  return (log && log.entries) || [];
}

// 配方：英文模式优先用英文配方（材料名已由 build_content.py 的 MATERIAL_EN 转好）
function pickRecipe(item) {
  if (!item) return "";
  if (state.lang === "en" && item.recipeEn) return item.recipeEn;
  return item.recipe || "";
}

const state = {
  data: null,
  lang: "zh",
  modalItemId: "",
  query: "",
  activeSec: "",
  pendingItem: "",
  itemById: new Map(),
  itemByName: new Map(),
  autoXrefByTerm: new Map(),
  autoXrefPattern: null,
  autoXrefTermsByFirstChar: null,
  carousel: new Map(),
  reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  lastFocus: null,
  modalMode: "",
  locked: false,
  lockTimer: 0,
  ticking: false
};
let spyCards = null;

// ---------------------------------------------------------------------------
// 侧边栏底部的「加入 mod 讨论群」按钮（要换群 / 换链接改这里就行）
// QQ_GROUP_INVITE_URL 是 QQ 群设置里「分享群链接」复制出来的地址，
// 任何浏览器都能打开加群页面（含二维码）；authKey 那种参数是 QQ 生成的，
// 万一哪天失效，按钮会退回用 scheme 唤起 QQ，群号也一直显示在旁边可以手搜。
// ---------------------------------------------------------------------------
const QQ_GROUP_NUMBER = "767318372";
const QQ_GROUP_NAME = "【灵界】渡劫办事处";
const QQ_GROUP_INVITE_URL = "https://qun.qq.com/universal-share/share?ac=1"
  + "&authKey=QyAiF93GwBtDmUvMv0yL9TPnf42OggZXHjzmT%2BY4OWrRsvy%2FV8bxee0zHAULratp"
  + "&busi_data=eyJncm91cENvZGUiOiI3NjczMTgzNzIiLCJ0b2tlbiI6IlMxaEFHQU5XRlVNT08yTzlFVHdoNW0yVUp4ZXA0clVMTTZKbUNtaU92dUx6OVJ4LzE3Z0pOZzd4Y0RzM1F5MnIiLCJ1aW4iOiI3ODYyNTYzOCJ9"
  + "&data=wHS830Gr8gsVN5SkT3Q49xnPZH75_JKrDvfkv2Wj8KhzXT4iePgYWpin5P2eZOhzl_sKaLJwGAvuKE0myAkQnw"
  + "&svctype=4&tempid=h5_group_info";
const QQ_GROUP_SCHEME = "mqqapi://card/show_pslcard?src_type=internal&version=1&card_type=group"
  + `&uin=${QQ_GROUP_NUMBER}&source=qrcode`;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalize(value) {
  return String(value ?? "").toLowerCase().trim();
}

function stripHtml(value) {
  const box = document.createElement("div");
  box.innerHTML = String(value ?? "");
  return box.textContent || "";
}

function debounce(fn, delay = 160) {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), delay);
  };
}

function ensureShell() {
  document.body.innerHTML = `
    <a class="skip-link" href="#main">${t("skip")}</a>
    <header class="masthead">
      <div class="mast-center">
        <div class="serif site-name" id="siteName">灵界</div>
        <div class="site-sub-row">
          <span class="site-name-wrap">
            <span class="site-name-en" id="siteNameEn"></span>
            <span class="site-ver-badge" id="siteVersion">V0.1.0</span>
          </span>
        </div>
        <div class="ornament" aria-hidden="true"><i></i><b></b><i></i></div>
        <div class="site-ver" id="siteMeta">预留作者</div>
      </div>
      <div class="mast-tools">
        <button class="btn-lang" type="button" id="langToggle" title="${t("langTitle")}">${t("langButton")}</button>
        <button class="btn-qq btn-qq-flat" type="button" id="joinGroupTopBtn">${t("joinGroup")}</button>
      </div>
    </header>

    <div class="shell">
      <aside class="rail" id="rail" aria-label="${t("railLabel")}">
        <div class="rail-inner">
          <form class="rail-search" id="searchForm" role="search">
            <label class="sr-only" for="searchInput">${t("search")}</label>
            <div class="search"><i class="ti ti-search" aria-hidden="true"></i><input id="searchInput" type="search" autocomplete="off" placeholder="${t("search")}"></div>
            <button class="btn-clear" type="button" id="clearSearchBtn">${t("clear")}</button>
          </form>
          <div class="rail-divider" aria-hidden="true"></div>
          <ul class="nav" id="nav"></ul>
          <div class="rail-foot">
            <button class="btn-qq" type="button" id="joinGroupBtn">${t("joinGroup")}</button>
            <p class="qq-hint" id="qqHint" hidden>${t("qqGroup")}「${QQ_GROUP_NAME}」<b id="qqNumber">${QQ_GROUP_NUMBER}</b><button class="btn-copy" type="button" id="copyQqBtn">${t("copyQq")}</button></p>
          </div>
        </div>
      </aside>
      <main class="content" id="main" tabindex="-1">
        <div class="content-inner">
          <section class="editor-panel" id="editorPanel" hidden></section>
          <div class="empty-state" id="emptyState" hidden>
            <strong>${t("emptySearch")}</strong>
            <span>${t("emptySearchHint")}</span>
            <button class="btn-clear" type="button" id="emptyClearBtn">${t("clearSearch")}</button>
          </div>
          <div id="sectionsRoot"></div>
        </div>
      </main>
    </div>

    <footer class="site-footer">
      <span class="site-counter">
        <span id="ljCounterPvPart">${t("counterL")} <b id="ljCounterPv">—</b> ${t("counterLUnit")}</span><span id="ljCounterUvPart"> ·
        ${t("counterR")} <b id="ljCounterUv">—</b> ${t("counterRUnit")}</span>
      </span>
    </footer>

    <button class="to-top" type="button" id="toTopBtn" aria-label="${t("toTop")}">${t("toTop")}</button>

    <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
      <pattern id="yun" width="40" height="34" patternUnits="userSpaceOnUse">
        <path d="M0,34 V22 Q10,8 20,22 Q30,8 40,22 V34 Z" fill="var(--c-white)"/>
      </pattern>
    </defs></svg>

    <div class="modal-mask" id="modal" hidden aria-hidden="true">
      <div class="modal-backdrop" data-close="modal"></div>
      <section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabindex="-1">
        <button class="modal-close" type="button" data-close="modal" aria-label="${t("closeModal")}">×</button>
        <h3 id="modalTitle"></h3>
        <div class="modal-body" id="modalBody"></div>
      </section>
    </div>
  `;
  mountVisitorCounter();
}

// 访客统计：GoatCounter（自己的账号）。
// 埋点只在正式域名加载，本地预览不计入，避免把真实数据搞脏。
// 页尾数字读它的公开接口 /counter/TOTAL.json；接口没开或失败就保持「—」。
const GOATCOUNTER_URL = "https://lingjie.goatcounter.com";
const GOATCOUNTER_COUNT_URL = GOATCOUNTER_URL + "/counter/TOTAL.json";

function isLocalHost() {
  const h = location.hostname;
  return h === "localhost" || h === "127.0.0.1" || h === "" || h === "0.0.0.0";
}

function mountVisitorCounter() {
  if (!window.__ljVisitorMounted) {
    window.__ljVisitorMounted = true;
    if (!isLocalHost()) {
      const script = document.createElement("script");
      script.async = true;
      script.dataset.goatcounter = GOATCOUNTER_URL + "/count";
      script.src = "https://gc.zgo.at/count.js";
      script.onerror = () => {};
      document.body.appendChild(script);
    }
    fetchVisitorCount();
  }
}

async function fetchVisitorCount() {
  try {
    const resp = await fetch(GOATCOUNTER_COUNT_URL, { cache: "no-store" });
    if (!resp.ok) return;
    const data = await resp.json();
    const toNum = (v) => {
      const n = Number(String(v).replace(/[^0-9]/g, ""));
      return Number.isFinite(n) ? n : null;
    };
    const pv = toNum(data && (data.count !== undefined ? data.count : data));
    const uv = toNum(data && data.count_unique);
    if (pv === null) return;
    const el = document.getElementById("ljCounterPv");
    if (el) el.textContent = pv.toLocaleString("en-US");
    const el2 = document.getElementById("ljCounterUv");
    if (el2 && uv !== null) el2.textContent = uv.toLocaleString("en-US");
  } catch (err) {
    /* 读不到就保持「—」，不影响页面 */
  }
}

function parseHash() {
  const raw = location.hash.replace(/^#/, "");
  const params = new URLSearchParams(raw);
  state.query = params.get("q") || "";
  state.activeSec = params.get("sec") || "";
  if (state.activeSec === "changelog") state.activeSec = LOG_SECTION_ID;
  state.pendingItem = params.get("item") || "";
}

function writeHash(extra = {}) {
  const params = new URLSearchParams();
  let sec = extra.sec ?? state.activeSec;
  if (sec === "changelog") sec = LOG_SECTION_ID;
  const q = extra.q ?? state.query;
  const item = extra.item ?? "";
  if (item) params.set("item", item);
  else if (sec) params.set("sec", sec);
  if (q) params.set("q", q);
  const next = params.toString() ? `#${params.toString()}` : `${location.pathname}${location.search}`;
  history.replaceState(null, "", next);
}

async function loadData() {
  if (!Sheets.loadContentJson) {
    throw new Error("缺少 data.json 读取脚本，请确认 site/js/sheetsContent.js 已正确加载。");
  }
  const result = await Sheets.loadContentJson();
  if (!result.data.sections.length || !result.data.items.length) {
    throw new Error("data.json 内容为空，请确认 sections 与 items 两个数组都有条目。");
  }
  return result.data;
}

function buildIndex() {
  state.itemById.clear();
  state.itemByName.clear();
  state.autoXrefByTerm.clear();
  state.autoXrefPattern = null;
  (state.data.items || []).forEach((item) => {
    state.itemById.set(item.id, item);
    state.itemByName.set(item.name, item);
  });
  // 自动跳转词表：所有条目按名称登记，tele 只用于别名（例如「魔兽森林」→ 蝴蝶岛）。
  // 这样任何卡片正文里写到别的条目名都会变成可点链接，不再需要逐条维护词条。
  const xrefTerms = typeof Sheets.buildXrefTerms === "function"
    ? Sheets.buildXrefTerms(state.data.items, state.data.tele)
    : [];
  xrefTerms.forEach((row) => {
    const target = state.itemById.get(row.id);
    if (target) state.autoXrefByTerm.set(normalize(row.term), target);
  });
  // 兼容旧路径：万一站点脚本版本不匹配，退回只按 tele 表登记
  if (!xrefTerms.length) {
    (state.data.tele || []).forEach((row) => {
      const terms = splitTeleTerms(row.field);
      const target = state.itemById.get(row.target_id)
        || state.itemByName.get(row.target_id)
        || (terms.length === 1 ? state.itemByName.get(terms[0]) : null);
      if (!target) return;
      terms.forEach((term) => {
        state.autoXrefByTerm.set(normalize(term), target);
      });
    });
  }
  const terms = Array.from(state.autoXrefByTerm.keys())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  state.autoXrefPattern = terms.length ? new RegExp(terms.map(escapeRegExp).join("|"), "gi") : null;
  // 首字索引：给 collectXrefMatches 用（避免每次都比一遍全部词）。
  state.autoXrefTermsByFirstChar = new Map();
  terms.forEach((term) => {
    const lowerTerm = term.toLowerCase();
    const key = lowerTerm.charAt(0);
    if (!key) return;
    const list = state.autoXrefTermsByFirstChar.get(key) || [];
    list.push({ term, lowerTerm });
    state.autoXrefTermsByFirstChar.set(key, list);
  });
}

function sectionIds() {
  return new Set((state.data.sections || []).map((section) => section.id));
}

function itemSearchText(item) {
  // 中英都进索引：切到英文时搜英文名 / 英文简介也能命中
  return normalize([
    item.name,
    item.nameEn,
    ...(item.tags || []),
    ...(item.tagsEn || []),
    item.summary,
    item.summaryEn,
    item.detailText,
    item.detailTextEn,
    stripHtml(item.detailHtml)
  ].join(" "));
}

function matchesQuery(item) {
  return !state.query || itemSearchText(item).includes(normalize(state.query));
}

function highlightEscaped(text) {
  const raw = String(text ?? "");
  const query = String(state.query || "").trim();
  if (!query) return escapeHtml(raw);
  const safeQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const reg = new RegExp(safeQuery, "ig");
  const matches = raw.match(reg);
  if (!matches) return escapeHtml(raw);
  const parts = raw.split(reg);
  return parts.map((part, index) => {
    const hit = matches[index] ? `<mark>${escapeHtml(matches[index])}</mark>` : "";
    return `${escapeHtml(part)}${hit}`;
  }).join("");
}

function escapeRegExp(value) {
  return String(value ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function splitTeleTerms(value) {
  return String(value ?? "")
    .split(/[，,、|;\n\r]+/)
    .map((term) => term.trim())
    .filter(Boolean);
}

function xrefTargetHtml(label, item) {
  if (!item) return escapeHtml(label);
  return `<a href="#item=${encodeURIComponent(item.id)}" class="xref" data-target="${escapeHtml(item.id)}">${highlightEscaped(label)}</a>`;
}

function xrefHtml(name) {
  const item = state.itemByName.get(name);
  return xrefTargetHtml(name, item);
}

// 收集所有跳转候选（含重叠），再按「长词优先、起点靠后优先」挑出不重叠的一组。
// 为什么不直接用联合正则从左往右扫：词表里有「入魔」这种短报名词，
// 扫到「注入魔核」时会先命中「入魔」（把「注入」的「入」也算进去），「魔核」就丢链了。
// 改成先收集全部候选、再挑：同样长度时起点靠后的优先，于是「注入魔核」里的「魔核」胜出。
function collectXrefMatches(source) {
  const found = [];
  if (!source || !state.autoXrefByTerm.size) return found;
  const byFirst = state.autoXrefTermsByFirstChar || new Map();
  const lower = source.toLowerCase();
  for (let i = 0; i < lower.length; i += 1) {
    const terms = byFirst.get(lower[i]);
    if (!terms) continue;
    terms.forEach(({ term, lowerTerm }) => {
      const item = state.autoXrefByTerm.get(normalize(term));
      if (item && lower.startsWith(lowerTerm, i)) found.push({ index: i, term, item });
    });
  }
  found.sort((a, b) => (b.term.length - a.term.length) || (b.index - a.index));
  const taken = [];
  found.forEach((cand) => {
    const end = cand.index + cand.term.length;
    const clash = taken.some((t) => cand.index < t.index + t.term.length && t.index < end);
    if (!clash) taken.push(cand);
  });
  taken.sort((a, b) => a.index - b.index);
  return taken;
}

function renderAutoXrefs(text) {
  const source = String(text ?? "");
  if (!source || !state.autoXrefPattern) return highlightEscaped(source);
  let html = "";
  let lastIndex = 0;
  collectXrefMatches(source).forEach((m) => {
    html += highlightEscaped(source.slice(lastIndex, m.index));
    html += xrefTargetHtml(m.term, m.item);
    lastIndex = m.index + m.term.length;
  });
  html += highlightEscaped(source.slice(lastIndex));
  return html;
}

// 详情正文里提到的条目，名字前面挂一张对应小图标（同上：缺失就悄悄降级，不留破图）。
// 图标优先用配方那种 64×64 小图标，没有就退回该条目的展示图；
// 卡片图是占位图（该条目本来就没图）时不再试第二次，省一次必然 404 的请求。
function xrefIconNode(item) {
  if (!item || !item.id) return null;
  const icon = resolveImagePath(`images/lingjie/icons/${item.id}.png`);
  const cardImage = item.resolved_image && item.resolved_image !== DEFAULT_PLACEHOLDER_IMAGE
    ? resolveImagePath(item.resolved_image)
    : "";
  const img = document.createElement("img");
  img.className = "xref-icon";
  img.alt = "";
  img.loading = "lazy";
  img.setAttribute("aria-hidden", "true");
  let tried = 0;
  img.addEventListener("error", () => {
    tried += 1;
    if (tried === 1 && cardImage && cardImage !== icon) {
      img.src = cardImage;
      return;
    }
    img.hidden = true;
  });
  img.src = icon;
  return img;
}

// 名字前面已经有一个行内小图标（配方那种 [路径] 图标）时不再重复加，否则会「大图小图」挤一起
function hasRecipeIconBefore(container) {
  const prev = container.lastElementChild;
  return Boolean(prev && prev.tagName === "IMG" && prev.classList.contains("recipe-icon"));
}

function appendAutoXrefs(container, text) {
  const source = String(text ?? "");
  if (!source || !state.autoXrefPattern) {
    container.appendChild(document.createTextNode(source));
    return;
  }
  let lastIndex = 0;
  collectXrefMatches(source).forEach((m) => {
    container.appendChild(document.createTextNode(source.slice(lastIndex, m.index)));
    const icon = hasRecipeIconBefore(container) ? null : xrefIconNode(m.item);
    if (icon) container.appendChild(icon);
    const a = document.createElement("a");
    a.className = "xref";
    a.href = `#item=${encodeURIComponent(m.item.id)}`;
    a.dataset.target = m.item.id;
    a.textContent = m.term;
    container.appendChild(a);
    lastIndex = m.index + m.term.length;
  });
  container.appendChild(document.createTextNode(source.slice(lastIndex)));
}

// 行内小图标：单个中括号里放图片路径，写法与制作配方一致。
// 只有图片扩展名才会被当成图标，其他方括号内容照旧。
const INLINE_IMAGE_RE = /^\[([^[\]]+\.(?:png|jpe?g|webp|gif|svg))\]$/i;
const INLINE_IMAGE_SPLIT_RE = /(\[\[[^\]]+\]\]|\[[^[\]]+\.(?:png|jpe?g|webp|gif|svg)\])/gi;

function renderTextWithXrefs(text, options = {}) {
  const auto = options.auto !== false;
  return String(text ?? "").split(INLINE_IMAGE_SPLIT_RE).map((part) => {
    const imageMarker = part.match(/^\[\[(?:图片|image):/i);
    if (!imageMarker) {
      const inlineImage = part.match(INLINE_IMAGE_RE);
      if (inlineImage) {
        const html = imageTag(inlineImage[1], "", "recipe-icon");
        if (html) return html;
      }
    }
    const match = part.match(/^\[\[([^\]]+)\]\]$/);
    if (!imageMarker && match) return xrefHtml(match[1].trim());
    return auto ? renderAutoXrefs(part) : highlightEscaped(part);
  }).join("");
}

// 标题里尾部括号的补充说明（「合婴丹（丹劫）」「噬魂蛇（隐藏 Boss）」）：
// 卡片标题 —— 作者要求**整个去掉**：标签里已经有「丹劫」了，标题上再挂一遍重复。
// 详情弹窗标题 —— 作者要求**去掉括号、改成一个圆点「·」，字号不变**。
function splitTitleSuffix(name) {
  const raw = String(name ?? "");
  const m = raw.match(/^(.*?)\s*[（(]([^（()）]+)[)）]\s*$/);
  if (!m || !m[1].trim()) return [raw, ""];
  return [m[1].trim(), m[2].trim()];
}

function renderCardTitle(name) {
  return renderTextWithXrefs(splitTitleSuffix(name)[0], { auto: false });
}

function renderModalTitle(name) {
  const [main, suffix] = splitTitleSuffix(name);
  return suffix ? `${main}·${suffix}` : main;
}

function parseRecipe(recipe) {  const raw = String(recipe ?? "");
  if (!raw.trim()) return "";
  // 材料之间用「、」分隔；每一份材料（图标 + 名字 + 数量）各自包一个 .recipe-entry，
  // 靠 CSS 的 white-space:nowrap 让它**整体换行** —— 不然会出现图标留在上一行、
  // 名字和数量掉到下一行的断裂（作者反馈过）。
  // 材料之间用「、」分隔；每一份材料（图标 + 名字 + 数量）各自包一个 .recipe-entry，
  // 靠 CSS 的 white-space:nowrap 让它**整体换行** —— 不然会出现图标留在上一行、
  // 名字和数量掉到下一行的断裂（作者反馈过）。
  // 顿号一律不输出：换行时行尾会挂一个孤零零的「、」，而 CSS 判断不出哪一份在行尾，
  // 所以改用间距分隔（每份材料自带图标，本来就不需要顿号）。
  return raw.split("、").filter((chunk) => chunk.trim()).map((chunk) => {
    const html = chunk.split(/(\[\[[^\]]+\]\]|\[[^\]]+\])/g).filter(Boolean).map((part) => {
      const xref = part.match(/^\[\[([^\]]+)\]\]$/);
      if (xref) return xrefHtml(xref[1].trim());
      const image = part.match(/^\[([^\]]+)\]$/);
      if (image) return `<img class="recipe-icon" src="${escapeHtml(image[1].trim())}" alt="" loading="lazy" onerror="this.style.display='none'">`;
      // 材料名和正文一样自动变链接：有同名卡片的（灵界的材料基本都有）点一下就跳过去，
      // 原版材料站里没词条，匹配不到就保持纯文本，不会出现点了没反应的假链接。
      return `<span>${renderAutoXrefs(part)}</span>`;
    }).join("");
    // 整份材料（图标 + 名字 + 数量）都能点：名字本身已经是链接，这里把同一份材料的
    // 图标和数量也挂上同一个目标，免得玩家点了图标没反应。一份里塞了两样东西的
    // （「A 或 B」这种）不挂，否则点没词条的那一样也会跳到另一样去。
    const targets = Array.from(new Set(Array.from(html.matchAll(/data-target="([^"]+)"/g), (m) => m[1])));
    const entryTarget = targets.length === 1 && !chunk.includes("或") ? ` data-target="${escapeHtml(targets[0])}"` : "";
    return `<span class="recipe-entry"${entryTarget}>${html}</span>`;
  }).join("");
}

function isHttpUrl(value) {
  if (Sheets.isHttpUrl) return Sheets.isHttpUrl(value);
  return /^https?:\/\//i.test(String(value ?? "").trim());
}

function looksLikeImageFilename(value) {
  if (Sheets.looksLikeImageFilename) return Sheets.looksLikeImageFilename(value);
  const text = String(value ?? "").trim();
  if (!text || isHttpUrl(text) || /[\\/]/.test(text)) return false;
  return /\.(jpe?g|png|webp|gif|svg)$/i.test(text);
}

function toLocalImagePath(filename) {
  if (Sheets.toLocalImagePath) return Sheets.toLocalImagePath(filename);
  const clean = String(filename ?? "").trim().replace(/^\/+/, "");
  if (!clean) return "";
  if (clean.startsWith(PRIMARY_IMAGE_BASE_PATH)) return clean;
  return `${PRIMARY_IMAGE_BASE_PATH}${clean}`;
}

function resolveImagePath(path) {
  if (Sheets.resolveImagePath) return Sheets.resolveImagePath(path);
  const clean = String(path ?? "").trim();
  if (!clean) return "";
  if (isHttpUrl(clean) || clean.startsWith(PRIMARY_IMAGE_BASE_PATH) || /[\\/]/.test(clean)) return clean;
  if (looksLikeImageFilename(clean)) return toLocalImagePath(clean);
  return clean;
}

function imageTag(path, alt, className = "") {
  const src = resolveImagePath(path);
  if (!src) return "";
  return `<img class="${className}" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" onerror="this.style.display='none'">`;
}

function renderCarousel(item) {
  const images = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
  if (!images.length) return "";
  const current = Math.min(state.carousel.get(item.id) || 0, images.length - 1);
  state.carousel.set(item.id, current);
  const controls = images.length > 1 ? `
    <div class="carNav">
      <button class="carBtn" type="button" data-action="prev" data-id="${escapeHtml(item.id)}" aria-label="上一张">‹</button>
      <button class="carBtn" type="button" data-action="next" data-id="${escapeHtml(item.id)}" aria-label="下一张">›</button>
    </div>
    <div class="dots" aria-label="图片分页">
      ${images.map((_, index) => `<button class="dot ${index === current ? "active" : ""}" type="button" data-action="dot" data-id="${escapeHtml(item.id)}" data-index="${index}" aria-label="第 ${index + 1} 张"></button>`).join("")}
    </div>
  ` : "";
  return `<div class="card-media">${imageTag(images[current], `${pickName(item)} ${current + 1}`, "")}${controls}</div>`;
}

function yunFoot() {
  const head = `<svg class="yun-head" style="left:6px" width="30" height="26" viewBox="0 0 24 22" aria-hidden="true"><path d="M12,21 C6,21 1,17 2,10 C2.6,5 8,5 9,10 C9.4,12 14.6,12 15,10 C16,5 21.4,5 22,10 C23,17 18,21 12,21 Z" fill="#FFFFFF"/></svg>`;
  return `<svg class="yun-band" aria-hidden="true"><rect width="100%" height="34" fill="url(#yun)"/></svg>${head}${head.replace("left:6px", "right:6px;transform:scaleX(-1)")}`;
}

function renderCard(item) {
  const altarChip = item.needsAltar
    ? `<span class="chip-altar" title="${escapeHtml(t("altarChipTitle"))}">${escapeHtml(t("altarChip"))}</span>`
    : "";
  const tags = altarChip + pickTags(item).map((tag) => `<span class="tag">${highlightEscaped(tag)}</span>`).join("");
  const recipeText = pickRecipe(item);
  const recipe = recipeText ? `<div class="card-recipe">${parseRecipe(recipeText)}</div>` : "";
  const hasImages = Array.isArray(item.images) && item.images.filter(Boolean).length > 0;
  return `
    <article class="card${hasImages ? "" : " no-media"}${item.layout === "竖版" ? " card-stack" : ""}" id="${escapeHtml(item.id)}" data-item-id="${escapeHtml(item.id)}" tabindex="0">
      <div class="card-top">
        ${renderCarousel(item)}
        <div class="card-summary">
          <div class="card-head-row">
            <h3 class="card-title card-title-preview serif">${renderCardTitle(pickName(item))}</h3>
            <div class="card-tags">${tags}</div>
          </div>
          <p class="card-desc card-preview-desc">${renderTextWithXrefs(pickSummary(item))}</p>
          ${recipe}
        </div>
      </div>
      <div class="card-foot"><button class="btn-detail" type="button" data-action="detail" data-id="${escapeHtml(item.id)}">${t("detail")}</button></div>
    </article>
  `;
}

function renderHeader() {
  const site = state.data.site || {};
  const name = site.name || "灵界";
  const enName = String(site.en_name || "").trim();
  // 站名一行、英文名 + 版本徽章一行（陛下要求英文与版本号放到中文下面）
  $("#siteName").textContent = name;
  $("#siteNameEn").textContent = enName;
  // 英文模式下标题用「Spirit Realm · 灵界」，中文模式还是「灵界 Spirit Realm」
  document.title = state.lang === "en"
    ? (enName ? `${enName} · ${name}` : name)
    : (enName ? `${name} ${enName}` : name);
  $("#siteVersion").textContent = String(site.version || "v0.1.0").toUpperCase();
  $("#siteMeta").textContent = site.author || "预留作者";
}

function validItems() {
  const ids = sectionIds();
  return (state.data.items || []).filter((item) => ids.has(item.section));
}

function sectionItems(sectionId) {
  return validItems().filter((item) => item.section === sectionId);
}

function isLogSection(section) {
  return section?.id === LOG_SECTION_ID;
}

function openGroup(li) {
  const ul = $(".nav-sub", li);
  if (!ul) return;
  li.classList.add("open");
  // 量不到高度（元素当时不可见）时别把 max-height 写成 0，否则子条目会被压成一条线
  const height = ul.scrollHeight;
  ul.style.maxHeight = height ? `${height}px` : "none";
}

function closeGroup(li) {
  const ul = $(".nav-sub", li);
  if (!ul) return;
  li.classList.remove("open");
  ul.style.maxHeight = "0px";
}

function toggleGroup(li) {
  if (!li) return;
  li.classList.contains("open") ? closeGroup(li) : openGroup(li);
}

function syncOpenHeights() {
  $$(".nav-group.open").forEach(openGroup);
}

function clearActive() {
  $$(".nav-row.on,.nav-sub a.on").forEach((el) => el.classList.remove("on"));
}

function setActiveSection(gid) {
  clearActive();
  $(`.nav-row[data-sec="${CSS.escape(gid)}"]`)?.classList.add("on");
}

function setActiveItemByAnchor(a) {
  clearActive();
  a.classList.add("on");
  const li = a.closest(".nav-group");
  $(".nav-row", li)?.classList.add("on");
  openGroup(li);
}

function setActiveItemById(itemId) {
  const a = $(`.nav-sub a[data-item="${CSS.escape(itemId)}"]`);
  if (a) setActiveItemByAnchor(a);
}

function sectionSpyCards(sectionId) {
  if (!spyCards) spyCards = new Map();
  if (!spyCards.has(sectionId)) {
    spyCards.set(sectionId, $$(`#sec-${CSS.escape(sectionId)} .card[data-item-id]`));
  }
  return spyCards.get(sectionId);
}

// 滚动时定位当前读到哪一条：卡片按 DOM 顺序自上而下排列，用二分找最后一张越过分隔线的卡片
function currentItemId(sectionId) {
  const cards = sectionSpyCards(sectionId);
  if (!cards.length) return null;
  const trigger = scrollTrigger();
  let lo = 0;
  let hi = cards.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cards[mid].getBoundingClientRect().top - trigger <= 0) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found < 0 ? null : cards[found].dataset.itemId || null;
}

function setActiveSubItem(itemId) {
  $$(".nav-sub a.on").forEach((el) => el.classList.remove("on"));
  if (!itemId) return;
  $(`.nav-sub a[data-item="${CSS.escape(itemId)}"]`)?.classList.add("on");
}

function renderNav(sections) {
  const nav = $("#nav");
  // 签名里必须带上语言：侧栏文案随语言变，不带的话切中英时签名不变，
  // 这里会直接 return，侧栏就停在旧语言（作者报的「切换没同步」就是这个）。
  const signature = `${state.lang}|` + sections.map((section) => {
    const count = isLogSection(section) ? (state.data.changelog || []).length : sectionItems(section.id).length;
    return `${section.id}:${count}`;
  }).join("|");
  if (nav.dataset.signature === signature) {
    setActiveSection(state.activeSec);
    syncOpenHeights();
    return;
  }
  nav.dataset.signature = signature;
  nav.innerHTML = sections.map((section) => {
    const subs = isLogSection(section)
      ? (state.data.changelog || []).slice().reverse().map((log) => `<li><a data-log="${escapeHtml(log.version)}">${escapeHtml(log.version)} · ${escapeHtml(log.date || "")}</a></li>`).join("")
      : sectionItems(section.id).map((item) => `<li><a data-item="${escapeHtml(item.id)}">${escapeHtml(pickName(item))}</a></li>`).join("");
    return `
      <li class="nav-group${state.activeSec === section.id ? " open" : ""}" data-g="${escapeHtml(section.id)}">
        <div class="nav-row${state.activeSec === section.id ? " on" : ""}" data-sec="${escapeHtml(section.id)}">
          <span class="nav-lbl"><span class="nav-lbl-full">${escapeHtml(pickSectionName(section))}</span><span class="nav-lbl-short">${escapeHtml(pickSectionShortName(section))}</span></span>
          <i class="ti ti-chevron-right nav-chev" aria-hidden="true"></i>
        </div>
        <ul class="nav-sub">${subs}</ul>
      </li>
    `;
  }).join("");
  syncOpenHeights();
}

// 各卷目为空时的提示文案：默认「暂无条目」；
// 「人物」还没实装，作者要求写成「敬请期待！」；英文模式下走 I18N。
const EMPTY_SECTION_TEXT = { renwu: "敬请期待！" };
const EMPTY_SECTION_TEXT_EN = { renwu: "Coming soon!" };

function emptySectionText(sectionId) {
  if (state.lang === "en") return EMPTY_SECTION_TEXT_EN[sectionId] || t("emptySection");
  return EMPTY_SECTION_TEXT[sectionId] || t("emptySection");
}

function renderChangelog(section) {
  const logs = [...(state.data.changelog || [])].reverse();
  const body = logs.length ? `<div class="cards">${logs.map((log) => `
    <article class="card no-media log-card" data-action="changelog" title="点击查看完整更新">
      <div class="card-head"><div class="card-main"><h3 class="card-title serif">${escapeHtml(log.version)}</h3><div class="card-tags"><span class="tag">${escapeHtml(log.date || "")}</span></div></div></div>
      <p class="card-desc log-list">${(() => {
        const all = pickLogEntries(log);
        const shown = all.slice(0, LOG_PREVIEW_COUNT);
        const body = shown.map((entry) => renderTextWithXrefs(entry)).join("<br>");
        const rest = all.length - shown.length;
        return rest > 0 ? `${body}<br><span class="log-more">${escapeHtml(t("logMore").replace("{n}", String(all.length)))}</span>` : body;
      })()}</p>
      <div class="card-foot"><button class="btn-detail" type="button" data-action="changelog">${t("fullLog")}</button></div>
      ${yunFoot()}
    </article>
  `).join("")}</div>` : `<p class="sec-empty">${escapeHtml(emptySectionText(section.id))}</p>`;
  return `<section class="section" id="sec-${escapeHtml(section.id)}" data-section="${escapeHtml(section.id)}"><div class="sec-head"><h2 class="sec-title serif">${escapeHtml(pickSectionName(section))}</h2></div>${body}</section>`;
}

function renderSections() {
  const sections = state.data.sections || [];
  renderNav(sections);
  let visibleCount = 0;
  const html = sections.map((section) => {
    if (isLogSection(section)) return renderChangelog(section);
    const items = sectionItems(section.id).filter(matchesQuery);
    if (!items.length && state.query) return "";
    visibleCount += items.length;
    const body = items.length ? `<div class="cards">${items.map(renderCard).join("")}</div>` : `<p class="sec-empty">${escapeHtml(emptySectionText(section.id))}</p>`;
    return `<section class="section" id="sec-${escapeHtml(section.id)}" data-section="${escapeHtml(section.id)}"><div class="sec-head"><h2 class="sec-title serif">${escapeHtml(pickSectionName(section))}</h2></div>${body}</section>`;
  }).join("");
  $("#sectionsRoot").innerHTML = html;
  spyCards = null;
  $("#emptyState").hidden = Boolean(visibleCount || !state.query);
  $("#searchInput").value = state.query;
  renderEditorPanel();
  syncOpenHeights();
  requestAnimationFrame(updateSpy);
}

function renderEditorPanel() {
  const panel = $("#editorPanel");
  const editorEnabled = new URLSearchParams(location.search).get("editor") === "1";
  if (!editorEnabled) {
    panel.hidden = true;
    return;
  }
  const ids = sectionIds();
  const issues = [];
  (state.data.items || []).forEach((item) => {
    if (!ids.has(item.section)) issues.push(`section 失配：${item.name} -> ${item.section}`);
  });
  (state.data.sections || []).forEach((section) => {
    if ("icon" in section) issues.push(`sections 不应包含 icon：${section.id}`);
  });
  panel.hidden = false;
  panel.innerHTML = `<h2>editor 自检：${issues.length} 个问题</h2><ul>${issues.map((issue) => `<li>${escapeHtml(issue)}</li>`).join("") || "<li>未发现问题。</li>"}</ul>`;
}

function lockSpy(ms = 700) {
  state.locked = true;
  window.clearTimeout(state.lockTimer);
  state.lockTimer = window.setTimeout(() => {
    state.locked = false;
    updateSpy();
  }, state.reducedMotion ? 80 : ms);
}

function clickJump(id) {
  const target = document.getElementById(id);
  if (!target) return;
  const trigger = scrollTrigger();
  lockSpy();
  const y = target.getBoundingClientRect().top + window.scrollY - (trigger - 8);
  window.scrollTo({ top: Math.max(0, y), behavior: state.reducedMotion ? "auto" : "smooth" });
  // 以前这里会给目标卷加一个 .flash 类，闪一圈金色内阴影当「落到这里」的提示；
  // 用户觉得那圈金框抢眼，去掉了。滚动本身 + 侧栏高亮已经够表明位置。
}

function visibleSections() {
  return $$('.content section[id^="sec-"]').filter((section) => section.offsetParent !== null);
}

function currentSectionId() {
  const secs = visibleSections();
  if (!secs.length) return null;
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) return secs[secs.length - 1].id;
  const trigger = scrollTrigger();
  let active = secs[0].id;
  for (const section of secs) {
    if (section.getBoundingClientRect().top - trigger <= 0) active = section.id;
    else break;
  }
  return active;
}

function updateSpy() {
  if (state.locked) return;
  const sectionId = currentSectionId();
  if (!sectionId) return;
  const gid = sectionId.replace(/^sec-/, "");
  if (gid !== state.activeSec) {
    state.activeSec = gid;
    setActiveSection(gid);
    writeHash({ sec: gid });
  } else {
    setActiveSection(gid);
  }
  setActiveSubItem(currentItemId(sectionId));
}

function scheduleScrollSpy() {
  if (state.ticking) return;
  state.ticking = true;
  requestAnimationFrame(() => {
    state.ticking = false;
    syncToTopBtn();
    updateSpy();
  });
}

// 右下角「回到顶部」：往下滚过一屏的一半才出现，回到顶部后自己淡出
const TO_TOP_AT = 400;

function syncToTopBtn() {
  $("#toTopBtn")?.classList.toggle("show", window.scrollY > TO_TOP_AT);
}

function wireToTop() {
  syncToTopBtn();
  $("#toTopBtn")?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: state.reducedMotion ? "auto" : "smooth" });
  });
}

function scrollToSection(sectionId, write = true) {
  if (!document.getElementById(`sec-${sectionId}`)) return;
  state.activeSec = sectionId;
  setActiveSection(sectionId);
  openGroup($(`.nav-group[data-g="${CSS.escape(sectionId)}"]`));
  clickJump(`sec-${sectionId}`);
  if (write) writeHash({ sec: sectionId });
}

function jumpToItem(itemId, write = true) {
  const card = document.getElementById(itemId);
  if (!card) return;
  const item = state.itemById.get(itemId);
  if (item) state.activeSec = item.section;
  setActiveItemById(itemId);
  clickJump(itemId);
  card.focus({ preventScroll: true });
  if (write) writeHash({ sec: state.activeSec, item: "" });
}

function openItemModal(itemId, trigger = document.activeElement, write = true) {
  const item = state.itemById.get(itemId);
  if (!item) return;
  state.lastFocus = trigger;
  state.modalMode = "item";
  state.modalItemId = itemId;   // 记住当前弹窗是哪一条，切换语言时照新语言重画
  $("#modalTitle").innerHTML = (item.needsAltar
    ? `<span class="chip-altar" title="${escapeHtml(t("altarChipTitle"))}">${escapeHtml(t("altarChip"))}</span>`
    : "") + escapeHtml(renderModalTitle(pickName(item)));
  const body = $("#modalBody");
  body.textContent = "";
  if (pickRecipe(item)) {
    const recipe = document.createElement("div");
    recipe.className = "card-recipe";
    recipe.innerHTML = parseRecipe(pickRecipe(item));
    body.appendChild(recipe);
  }
  const detail = document.createElement("div");
  detail.className = "detail-content";
  const detailText = (state.lang === "en" ? item.detailTextEn : "")
    || item.detailText
    || (item.detailHtml ? (Sheets.plainTextFromHtml ? Sheets.plainTextFromHtml(item.detailHtml) : stripHtml(item.detailHtml)) : "")
    || pickSummary(item)
    || t("noDetail");
  const blocks = Sheets.parseDetailBlocks ? Sheets.parseDetailBlocks(detailText) : [{ type: "paragraph", text: detailText }];
  if (Sheets.renderDetailBlocks) {
    Sheets.renderDetailBlocks(blocks, detail, {
      resolveXref: (name) => state.itemByName.get(name),
      appendText: appendAutoXrefs
    });
  } else {
    detail.textContent = detailText;
  }
  body.appendChild(detail);
  openModal();
  requestAnimationFrame(() => positionModalCard(trigger));
  if (write) writeHash({ item: itemId });
}

function openChangelogModal(trigger = document.activeElement) {
  state.lastFocus = trigger;
  state.modalMode = "changelog";
  $("#modalTitle").textContent = t("fullLog");
  const logs = [...(state.data.changelog || [])].reverse();
  $("#modalBody").innerHTML = logs.map((log) => `
    <section class="log-detail">
      <h3>${escapeHtml(log.version)} <small>${escapeHtml(log.date || "")}</small></h3>
      <ul>${pickLogEntries(log).map((entry) => `<li>${renderTextWithXrefs(entry)}</li>`).join("")}</ul>
    </section>
  `).join("") || "<p>暂无更新记录。</p>";
  openModal();
  requestAnimationFrame(() => positionModalCard(trigger));
}

function openModal() {
  const modal = $("#modal");
  modal.hidden = false;
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  $(".modal-card").focus();
}

// 详情弹窗跟着「点开它的那张卡片」走：横向对齐卡片中轴、纵向对齐卡片上沿，
// 超出视口就往回收。以前它按整个浏览器窗口居中，而卡片在菜单栏右边那一列，
// 所以看起来总是偏左一点（用户反馈「点了是歪的」）。
// 没有来源卡片时（深链 #item=xxx 直接打开、更新日志弹窗）保持窗口居中。
function positionModalCard(trigger) {
  const mask = $("#modal");
  const card = $(".modal-card", mask);
  if (!mask || !card) return;
  const anchor = trigger && trigger.closest ? trigger.closest(".card") : null;
  if (!anchor || mask.hidden) {
    mask.classList.remove("anchored");
    return;
  }
  const rect = anchor.getBoundingClientRect();
  if (!rect.width && !rect.height) {
    mask.classList.remove("anchored");
    return;
  }
  const pad = 16;
  const vw = window.innerWidth;
  // 用 visualViewport 的高度更准（移动端/带地址栏时 innerHeight 会偏大，
  // 按它算出来的 top 会让卡片底部被截在屏幕外）
  const vh = Math.round((window.visualViewport && window.visualViewport.height) || window.innerHeight);
  const maxH = Math.max(240, vh - pad * 2);
  const maxW = Math.max(240, vw - pad * 2);
  // 锚定状态下把卡片的宽高上限都钉在可视区内：卡片超出屏幕时，
  // 内容由卡片自身滚动，而不是整块被截掉（作者反馈过滚轮也看不到底部）
  mask.style.setProperty("--modal-max-h", `${maxH}px`);
  mask.classList.add("anchored");
  // ★ 宽度必须显式给死：定位改成 absolute 之后，`.modal-card{width:100%}` 是按
  //   遮罩（含内边距）算的，会比视口宽，右边缘就被挤出屏幕（作者反馈「弹窗没做自适应」）。
  const cw = Math.min(640, maxW);
  mask.style.setProperty("--modal-w", `${Math.round(cw)}px`);
  // ★ 高度必须在**加完 anchored、宽度定下来之后**再量一次：
  //   加类前后布局不同，按变化前的高度算 top，底边仍会出屏（实测 497 宽时 bottom 704 > 627）。
  const ch = Math.min(card.offsetHeight || maxH, maxH);
  // 左边界夹在 [pad, vw - cw - pad]、上边界夹在 [pad, vh - ch - pad]，
  // 保证四个边都在屏幕里
  const left = Math.max(pad, Math.min(rect.left + rect.width / 2 - cw / 2, vw - cw - pad));
  const top = Math.max(pad, Math.min(rect.top, vh - ch - pad));
  mask.style.setProperty("--modal-left", `${Math.round(left)}px`);
  mask.style.setProperty("--modal-top", `${Math.round(top)}px`);
}

function closeModal() {
  const modal = $("#modal");
  if (modal.hidden) return;
  modal.hidden = true;
  modal.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
  if (state.modalMode === "item") writeHash({ item: "", sec: state.activeSec });
  state.modalMode = "";
  state.modalItemId = "";
  if (state.lastFocus && typeof state.lastFocus.focus === "function") state.lastFocus.focus();
}

function trapFocus(event) {
  if ($("#modal").hidden || event.key !== "Tab") return;
  const panel = $(".modal-card");
  const focusables = $$("a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])", panel);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function clearSearch() {
  state.query = "";
  writeHash({ q: "", item: "" });
  renderSections();
  $("#searchInput").focus();
}

function handleAction(action) {
  const id = action.dataset.id;
  const item = id ? state.itemById.get(id) : null;
  if (action.dataset.action === "detail" && item) openItemModal(id, action);
  if (action.dataset.action === "changelog") openChangelogModal(action);
  if ((action.dataset.action === "prev" || action.dataset.action === "next" || action.dataset.action === "dot") && item) {
    const images = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
    if (images.length < 2) return;
    let index = state.carousel.get(id) || 0;
    if (action.dataset.action === "prev") index = (index - 1 + images.length) % images.length;
    if (action.dataset.action === "next") index = (index + 1) % images.length;
    if (action.dataset.action === "dot") index = Number(action.dataset.index || 0);
    state.carousel.set(id, Math.max(0, Math.min(index, images.length - 1)));
    renderSections();
  }
}

// 点一下就能申请入群：优先打开 QQ 的分享链接（全平台都能用），
// 万一链接失效则退回用 scheme 唤起 QQ；两种情况下都把群号显示出来 + 复制按钮兜底。
// 侧边栏与顶部菜单栏各有一个按钮，共用这一段逻辑。
function wireJoinGroup() {
  const openGroup = () => {
    const hint = $("#qqHint");
    if (hint) hint.hidden = false;
    if (QQ_GROUP_INVITE_URL) {
      window.open(QQ_GROUP_INVITE_URL, "_blank", "noopener");
      return;
    }
    try {
      window.location.href = QQ_GROUP_SCHEME;
    } catch (err) {
      // 浏览器不支持这个 scheme 时忽略即可，群号已经在侧边栏显示出来了
    }
  };

  ["#joinGroupBtn", "#joinGroupTopBtn"].forEach((selector) => {
    const btn = $(selector);
    if (btn) btn.addEventListener("click", openGroup);
  });

  const copy = $("#copyQqBtn");
  if (!copy) return;
  copy.addEventListener("click", () => {
    const done = () => {
      copy.textContent = "已复制";
      window.setTimeout(() => { copy.textContent = t("copyQq"); }, 1600);
    };
    const fail = () => { copy.textContent = "请手动复制"; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(QQ_GROUP_NUMBER).then(done).catch(fail);
    } else {
      fail();
    }
  });
}

// 刷新「外壳」里写死的界面文案。
// 侧栏卷目名与条目名由 renderSections() → renderNav() 负责，这里只管：
// 跳过链接、侧栏 aria-label、搜索框 placeholder、清空、两个加群按钮、
// 空搜索结果提示、回到顶部、弹窗关闭 aria、QQ 提示的「QQ 群」前缀。
// 切换语言时必须调用，否则会出现「正文变英文了、侧栏还是中文」的错位。
function applyShellText() {
  const skip = $(".skip-link");
  if (skip) skip.textContent = t("skip");
  const rail = $("#rail");
  if (rail) rail.setAttribute("aria-label", t("railLabel"));
  const input = $("#searchInput");
  if (input) {
    input.placeholder = t("search");
    const label = $('label[for="searchInput"]');
    if (label) label.textContent = t("search");
  }
  const clear = $("#clearSearchBtn");
  if (clear) clear.textContent = t("clear");
  ["#joinGroupTopBtn", "#joinGroupBtn"].forEach((sel) => {
    const el = $(sel);
    if (el) el.textContent = t("joinGroup");
  });
  const copy = $("#copyQqBtn");
  if (copy) copy.textContent = t("copyQq");
  const hint = $("#qqHint");
  if (hint && hint.firstChild && hint.firstChild.nodeType === 3) {
    hint.firstChild.textContent = `${t("qqGroup")}「`;
  }
  const empty = $("#emptyState");
  if (empty) {
    const strong = empty.querySelector("strong");
    if (strong) strong.textContent = t("emptySearch");
    const span = empty.querySelector("span");
    if (span) span.textContent = t("emptySearchHint");
  }
  const emptyClear = $("#emptyClearBtn");
  if (emptyClear) emptyClear.textContent = t("clearSearch");
  const toTop = $("#toTopBtn");
  if (toTop) {
    toTop.textContent = t("toTop");
    toTop.setAttribute("aria-label", t("toTop"));
  }
  const modalClose = $(".modal-close");
  if (modalClose) modalClose.setAttribute("aria-label", t("closeModal"));
}

// 切换语言：只改显示用的语言，内容数据一行不动。
// 记住选择（localStorage），并把 <html lang> 一起改掉（利于无障碍与浏览器翻译提示）。
function setLang(lang) {
  state.lang = lang === "en" ? "en" : "zh";
  try {
    window.localStorage.setItem(LANG_KEY, state.lang);
  } catch (error) {
    // 隐私模式下 localStorage 可能不可用，忽略即可
  }
  document.documentElement.lang = state.lang === "en" ? "en" : "zh-CN";
  const btn = $("#langToggle");
  if (btn) {
    btn.textContent = t("langButton");
    btn.title = t("langTitle");
  }
  applyShellText();
  renderHeader();
  // renderSections() 里会连带 renderNav()，所以侧栏卷目名与条目名一起换掉
  renderSections();
  // 详情弹窗开着的话，按新语言重画一遍（否则弹窗正文会停在旧语言）
  if (!$("#modal").hidden && state.modalItemId) {
    openItemModal(state.modalItemId, state.lastFocus || document.body, false);
  }
}

function readStoredLang() {
  // 优先认地址里的 #lang=zh / #lang=en（方便直接分享某一语言的链接，也便于截图核对），
  // 其次读上次的选择，最后默认中文。
  const raw = String(location.hash || "").replace(/^#/, "");
  const fromHash = new URLSearchParams(raw).get("lang");
  if (fromHash === "en" || fromHash === "zh") return fromHash;
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === "en" || saved === "zh") return saved;
  } catch (error) {
    // 同上，读不到就用默认中文
  }
  return "zh";
}

function wireEvents() {
  $("#searchForm").addEventListener("submit", (event) => event.preventDefault());
  $("#searchInput").addEventListener("input", debounce((event) => {
    state.query = event.target.value.trim();
    writeHash({ q: state.query });
    renderSections();
  }));
  $("#clearSearchBtn").addEventListener("click", clearSearch);
  $("#emptyClearBtn").addEventListener("click", clearSearch);
  $("#langToggle")?.addEventListener("click", () => {
    setLang(state.lang === "en" ? "zh" : "en");
  });
  wireJoinGroup();

  document.addEventListener("click", (event) => {
    const close = event.target.closest("[data-close='modal']");
    if (close) {
      closeModal();
      return;
    }
    const chev = event.target.closest(".nav-chev");
    if (chev) {
      event.preventDefault();
      event.stopPropagation();
      toggleGroup(chev.closest(".nav-group"));
      return;
    }
    const row = event.target.closest(".nav-row");
    if (row) {
      const li = row.closest(".nav-group");
      const gid = row.dataset.sec;
      // 已经展开、而且点的就是当前这一卷 → 再点一次把它收起来（以前这里只会 openGroup，
      // 所以点标题永远收不回去，只有右边的小箭头能收）。收起时不跳转，避免"收菜单还把页面拉走"。
      if (li.classList.contains("open") && state.activeSec === gid) {
        closeGroup(li);
        return;
      }
      openGroup(li);
      state.activeSec = gid;
      setActiveSection(gid);
      clickJump(`sec-${gid}`);
      writeHash({ sec: gid });
      return;
    }
    const subItem = event.target.closest(".nav-sub a[data-item]");
    if (subItem) {
      event.preventDefault();
      jumpToItem(subItem.dataset.item);
      return;
    }
    const subLog = event.target.closest(".nav-sub a[data-log]");
    if (subLog) {
      event.preventDefault();
      scrollToSection(LOG_SECTION_ID);
      return;
    }
    const xref = event.target.closest(".xref");
    if (xref) {
      event.preventDefault();
      event.stopPropagation();
      closeModal();
      jumpToItem(xref.dataset.target);
      return;
    }
    // 配方里整份材料都当链接：点图标或数量也跳到同一个词条（名字本身是 .xref，上面已接住）
    const recipeEntry = event.target.closest(".recipe-entry[data-target]");
    if (recipeEntry) {
      event.preventDefault();
      event.stopPropagation();
      closeModal();
      jumpToItem(recipeEntry.dataset.target);
      return;
    }
    const action = event.target.closest("[data-action]");
    if (action) {
      event.stopPropagation();
      handleAction(action);
      return;
    }
    const card = event.target.closest(".card[data-item-id]");
    if (card) openItemModal(card.dataset.itemId, card);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeModal();
    trapFocus(event);
    const card = event.target.closest?.(".card[data-item-id]");
    if (card && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openItemModal(card.dataset.itemId, card);
    }
  });

  window.addEventListener("hashchange", () => {
    parseHash();
    renderSections();
    if (state.pendingItem) openItemModal(state.pendingItem, document.body, false);
    else if (state.activeSec) requestAnimationFrame(() => scrollToSection(state.activeSec, false));
  });
  window.addEventListener("scroll", scheduleScrollSpy, { passive: true });
  window.addEventListener("resize", () => {
    syncMastHeight();
    syncOpenHeights();
    scheduleScrollSpy();
    // 弹窗开着时窗口尺寸变了，重新贴回卡片
    if (!$("#modal").hidden) positionModalCard(state.lastFocus);
  });
}

async function init() {
  // 语言要在建外壳之前定下来：外壳里的界面文案就是按语言渲染的
  state.lang = readStoredLang();
  document.documentElement.lang = state.lang === "en" ? "en" : "zh-CN";
  ensureShell();
  syncMastHeight();
  wireToTop();
  parseHash();
  state.data = await loadData();
  buildIndex();
  renderHeader();
  renderSections();
  wireEvents();
  // 字体加载完标题高度可能变，再量一次顶栏（否则侧栏第一行会被顶栏盖住）
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncMastHeight).catch(() => {});
  if (state.pendingItem) openItemModal(state.pendingItem, document.body, false);
  else if (state.activeSec) requestAnimationFrame(() => scrollToSection(state.activeSec, false));
}

init().catch((err) => {
  console.error(err);
  ensureShell();
  $("#sectionsRoot").innerHTML = `<div class="empty-state"><strong>未找到或无法解析 data.json。</strong><span>${escapeHtml(err.message || "请确认 data.json 位于仓库一级目录，并包含 site / sections / items / changelog / tele 五个数组。")}</span></div>`;
});
