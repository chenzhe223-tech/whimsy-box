import { day, type Data } from "./model.ts";
export type Signal = {
  title: string;
  url?: string;
  summary?: string | null;
  platform: string;
  source_id: string;
  rank?: number | null;
  published_at?: string | null;
  fetched_at?: string | null;
  due?: string;
};
export type Feed = {
  generated_at: string;
  items: Signal[];
  history: Record<string, [number, number | null][]>;
  feeds: Record<string, number>;
  continued: boolean;
};
export const pools = ["正在爆发", "即将升温", "灵感发现", "长期价值"];
const lenses: [RegExp, string, string, string][] = [
  [
    /(?:影院|院线|大银幕|票房).*演唱会|演唱会.*(?:影院|票房|大银幕|电影)/,
    "银幕与现场",
    "隔着银幕，观众为什么还要一起应援？",
    "查明是直播、录播还是演唱会电影。对照票价、现场距离和观众参与方式，找一处影院独有的细节，核实票房统计口径。",
  ],
  [
    /经济运行|社会消费品零售|工业增加值|居民收入|统计局|CPI|GDP/i,
    "数字与体感",
    "这组数字和日常感受为什么会有距离？",
    "找到原始统计表，区分同比、环比和累计值。挑一项和日常开销有关的分项，解释平均数掩盖了什么。",
  ],
  [
    /演唱会|安可|谢幕|散场|乐队重聚|巡演/,
    "现场与记忆",
    "散场时，哪句话让人舍不得走？",
    "找完整现场和时间码，核实前后两句。把一个动作、一首歌和观众当年的生活并排画出来，结尾邀请读者补上自己的年份。",
  ],
  [
    /专辑|新歌|歌手|乐队|音乐节/,
    "作品与代际",
    "第一次听和今天听，变的是谁？",
    "核实首发时间和作品名单，选三个时间节点，用当年的听歌设备与今天的生活对照，避免搬运歌词。",
  ],
  [
    /赛后|夺冠|退役|逆转|决赛|破纪录/,
    "竞技转折",
    "结果之外，哪一刻改变了局面？",
    "核实赛程和比分，拆出转折前、关键动作、赛后反应，区分选手原话和解说。",
  ],
  [
    /乘机|航空|充电宝|签证|高铁|航班|机场/,
    "出行决策",
    "下一趟出门，要多检查什么？",
    "核对主管部门原文，分清征求意见和生效日期，按出发前、现场、例外情况列清单。",
  ],
  [
    /新规|生效|调整|补贴|召回|停售|实施|政策/,
    "规则变化",
    "同一件事，新旧规则差在哪？",
    "查原文和适用地区，用同一个家庭对比变化前后，再列不适用的人群和办理入口。",
  ],
  [
    /苹果|手机|iPhone|iOS|系统更新|机型/i,
    "设备选择",
    "手上的旧设备还能用吗？",
    "核对官方兼容表，分清可安装与功能可用，按机型给出操作路径和限制。",
  ],
  [
    /大模型|人工智能|开源|智能体|\bAI\b|GPT|Gemini|Claude/i,
    "可复现实测",
    "同一项工作，实际省了哪一步？",
    "查版本、地区和费用，用同一输入做前后测试，保留失败案例与可复用步骤。",
  ],
  [
    /涨价|降价|成本|零售|供应链|关税|贸易|财报|价格/,
    "一笔账",
    "成本变化，最后落到了谁身上？",
    "找原始公告和计价单位，用一个商品拆采购、运输和零售价，缺数留空。",
  ],
  [
    /文旅|旅游|景区|古镇|开通|地铁|日出/,
    "地方生活",
    "如果只有半天，哪段最值得留？",
    "查地图、开放时间和交通，按真实路线给出一个小发现和一个避坑点。",
  ],
  [
    /首映|电影|票房|展览|开幕/,
    "文化现场",
    "银幕外的人为什么聚在一起？",
    "对照首映前后两个现场，核实主办信息和观众反应，用一处细节串起变化。",
  ],
  [
    /型号|辨别|辨认|分辨|区分|识别图鉴/,
    "识别图鉴",
    "普通人怎样一眼分辨？",
    "找两个容易混淆的实物，对照同一视角的可见特征，最后留一道看图辨认题。",
  ],
  [
    /回应|发言|采访|哽咽|谈及|致辞/,
    "人物原话",
    "把前后两句放回来，意思变了吗？",
    "追到原始采访并核对语境，分开记录事实、说话者判断与公众解读。",
  ],
  [
    /.*/,
    "事件脉络",
    "这件事究竟改变了什么？",
    "找最早公告、后续变化和受影响者。没有可核实的差异就继续观察。",
  ],
];
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const key = (s: Signal) =>
  s.platform + "|" + s.title.replace(/\s/g, "").toLowerCase();
const clean = (s: string) => s.split(" - ")[0].replace(/^#|#$/g, "");
function anchor(t: string) {
  const m = clean(t).match(
    /^([\u4e00-\u9fa5]{2,4}?)(?:发布|发|推出|的|时隔\d+年)?(新专辑|演唱会|巡演)/,
  );
  return m && !/^(今日|最新|现场|今晚|首场|官宣|全国)$/.test(m[1])
    ? m[1] + m[2] + (t.match(/广州|上海|北京|深圳|杭州|成都|香港/)?.[0] ?? "")
    : "";
}
const grams = (s: string) =>
  new Set(Array.from(s.slice(1), (_, i) => s.slice(i, i + 2)));
function similar(a: string, b: string) {
  if (a === b) return true;
  if (
    Math.min(a.length, b.length) < 6 ||
    Math.max(a.length, b.length) > Math.min(a.length, b.length) * 2.3
  )
    return false;
  if ((a.match(/\d+/g) || []).join() !== (b.match(/\d+/g) || []).join())
    return false;
  const x = grams(a),
    y = grams(b);
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return n >= 5 && (2 * n) / (x.size + y.size) >= 0.72;
}
function source(s: Signal) {
  return s.platform.includes("gnews") || s.source_id?.includes("gnews")
    ? s.title.split(" - ")[1] || s.platform
    : s.platform.replace(/douyin.*/, "douyin");
}
function calendar(title: string, now: number) {
  const hit = title.match(
    /(?:(20\d\d)年)?(\d{1,2})月(\d{1,2})日(?:起|将|正式|开始|举行|开幕|生效|开售|上线|举办|发布|实施|启用)/,
  );
  if (!hit) return;
  const base = day(now);
  for (const y of hit[1]
    ? [+hit[1]]
    : [+base.slice(0, 4), +base.slice(0, 4) + 1]) {
    const dt = [y, hit[2].padStart(2, "0"), hit[3].padStart(2, "0")].join("-");
    if (
      dt >= base &&
      dt <= day(now + 7 * 86400000) &&
      Number.isFinite(Date.parse(dt)) &&
      day(Date.parse(dt)) === dt
    )
      return dt;
  }
}
export function rankEvents(
  items: Signal[],
  history: Feed["history"],
  now: number,
  feedback: Record<string, number> = {},
) {
  const index = new Map<string, Set<number>>(),
    groups: { id: string; name: string; refs: Signal[] }[] = [],
    seen = new Set<string>();
  for (const s of items) {
    if (!s.title || seen.has(key(s))) continue;
    seen.add(key(s));
    const name = norm(clean(s.title)),
      a = anchor(s.title);
    if (!name) continue;
    const tags = [...grams(name), "=" + name];
    if (a) tags.push("@" + a);
    const ids = new Set<number>();
    for (const t of tags) for (const i of index.get(t) ?? []) ids.add(i);
    const match = [...ids].find(
      (i) => (a && groups[i].id === a) || similar(name, groups[i].name),
    );
    if (match != null) {
      groups[match].refs.push(s);
      continue;
    }
    for (const t of tags) {
      if (!index.has(t)) index.set(t, new Set());
      index.get(t)!.add(groups.length);
    }
    groups.push({ name, id: a || name, refs: [s] });
  }
  return groups
    .map(({ id, refs }) => {
      const sources = [...new Set(refs.map(source))];
      const title = clean(
        refs.reduce((a, b) => (a.title.length >= b.title.length ? a : b)).title,
      );
      const body = refs
        .map(
          (s) =>
            clean(s.title) + " " + (s.summary || "").replace(/&nbsp;.*$/, ""),
        )
        .join("\n");
      const chosen = lenses.find(([r]) => r.test(title))!;
      const [, lens, question, outline] =
        chosen[1] === "事件脉络" ? lenses.find(([r]) => r.test(body))! : chosen;
      const quote = body.match(/[“「]([^”」\n]{3,75})[”」]/)?.[1];
      const moment =
        /散场|谢幕|安可|哽咽|收官|告别|落泪|发言|赛后|离场|致辞/.test(body);
      const due = refs.find((x) => x.due)?.due || calendar(title, now);
      const upcoming =
        !!due && due >= day(now) && due <= day(now + 7 * 86400000);
      let rise = 0,
        best = Infinity,
        age = Infinity,
        sampled = false;
      for (const s of refs) {
        const points = history[key(s)] ?? [];
        const stamp =
          s.published_at && s.published_at !== s.fetched_at
            ? Date.parse(s.published_at)
            : NaN;
        if (Number.isFinite(stamp) && stamp <= now)
          age = Math.min(age, (now - stamp) / 3600000);
        if (!s.source_id?.startsWith("hot_") || !s.rank) continue;
        best = Math.min(best, s.rank);
        const last = points.at(-1),
          prior = points
            .slice(0, -1)
            .reverse()
            .find(
              (p) => last && last[0] - p[0] >= 600 && last[0] - p[0] <= 10800,
            );
        if (
          last &&
          prior?.[1] &&
          last[1] === s.rank &&
          now / 1000 - last[0] < 10800
        ) {
          sampled = true;
          rise = Math.max(rise, prior[1] - s.rank);
        }
      }
      const lasting = [
        "规则变化",
        "设备选择",
        "可复现实测",
        "出行决策",
        "地方生活",
        "识别图鉴",
        "一笔账",
        "数字与体感",
      ].includes(lens);
      const pool =
        upcoming || /明日|下周|将于|预告|即将|倒计时|定档/.test(title)
          ? 1
          : rise >= 4
            ? 0
            : moment ||
                quote ||
                lens === "作品与代际" ||
                lens === "银幕与现场" ||
                lens === "文化现场" ||
                lens === "现场与记忆"
              ? 2
              : lasting
                ? 3
                : 4;
      const factors = {
        榜位: best < Infinity ? Math.max(0, 18 - Math.floor(best / 2)) : 0,
        上升: Math.min(18, rise * 2),
        来源广度: Math.min(18, 9 * (sources.length - 1)),
        时效:
          age <= 3
            ? 12
            : age <= 12
              ? 8
              : age <= 24
                ? 4
                : age > 36 && isFinite(age)
                  ? -12
                  : 0,
        转化线索: lens === "事件脉络" ? 0 : 12,
        细节: (moment ? 10 : 0) + (quote ? 5 : 0) + (upcoming ? 8 : 0),
        反馈: Math.min(5, feedback[lens] || 0),
        风险: /遇难|身亡|死亡|逝世|遇害|网传|疑似|辟谣|伤亡|猝死|凶手|杀人|谋杀|遇袭|丧生/.test(
          title,
        )
          ? -60
          : 0,
      };
      return {
        id,
        title,
        lens,
        question,
        outline,
        quote,
        pool,
        due,
        refs,
        sources,
        ageHours: isFinite(age) ? Math.floor(age) : null,
        rise,
        sampled,
        factors,
        score: Object.values(factors).reduce((a, b) => a + b, 0),
      };
    })
    .sort((a, b) => b.score - a.score || b.sources.length - a.sources.length);
}
export type Story = ReturnType<typeof rankEvents>[number];
export type Ticket = {
  story: Story;
  status: string;
  created: number;
  at: number;
  taskId: string;
  published?: number;
  post?: string;
  url?: string;
  artifact?: string;
  log?: { at: number; status: string; score: number }[];
};
export function shortlist(list: Story[]) {
  const picks: Story[] = [];
  const safe = list.filter(
    (s) => s.score >= 15 && s.lens !== "事件脉络" && !s.factors.风险,
  );
  for (const s of safe)
    if (!picks.some((x) => x.lens === s.lens) && picks.length < 4)
      picks.push(s);
  if (!picks.some((x) => x.pool === 3)) {
    const guide = safe.find(
      (x) => x.pool === 3 && !picks.some((y) => y.lens === x.lens),
    );
    if (guide) {
      if (picks.length >= 4) picks.pop();
      picks.push(guide);
    }
  }
  const wild = safe.find(
    (s) =>
      s.pool === 2 &&
      (s.quote || s.lens === "现场与记忆" || s.lens === "银幕与现场") &&
      !picks.includes(s) &&
      !picks.some((x) => x.lens === s.lens),
  );
  if (wild) picks.push(wild);
  return picks;
}
export function results(t: Ticket, d: Data) {
  if (!t.published) return [];
  return d.rows.filter(
    (r) =>
      r.id === t.taskId ||
      !!(!r.id && r.url && r.url === t.url) ||
      (!r.id &&
        r.title === t.post &&
        r.date === day(t.published!) &&
        (!r.url || !t.url)),
  );
}
export function learn(tasks: Ticket[], d: Data) {
  const samples = tasks.flatMap((t) => {
    const row = results(t, d).find((r) => r.period === "7天");
    return row && row.v[0] && row.v[3] != null
      ? [{ lens: t.story.lens, n: row.v[0], f: row.v[3] }]
      : [];
  });
  const rates: Record<string, number> = {};
  if (samples.length >= 10) {
    const mean =
      samples.reduce((s, r) => s + r.f, 0) /
      samples.reduce((s, r) => s + r.n, 0);
    for (const lens of new Set(samples.map((s) => s.lens))) {
      const rows = samples.filter((r) => r.lens === lens);
      if (rows.length >= 3 && mean > 0)
        rates[lens] = Math.max(
          0,
          Math.min(
            5,
            Math.round(
              5 *
                (rows.reduce((s, r) => s + r.f, 0) /
                  rows.reduce((s, r) => s + r.n, 0) /
                  mean -
                  1),
            ),
          ),
        );
    }
  }
  return rates;
}
export function brief(s: Story) {
  return [
    s.title,
    s.question,
    s.outline,
    "仅以链接为查证起点，线索不可直接当作事实或引语。核验日期、人物、上下文和素材权利。",
    "微信贴图 3:4，1080×1440，逐张独立，标题不超过16字，By DAVYLAB。",
    ...s.refs.map((r) =>
      [r.platform, r.title, r.summary, r.url].filter(Boolean).join(" · "),
    ),
  ].join("\n");
}
