from __future__ import annotations

import re

from app.collectors.rss_news import RSSCollector
from app.models.item import RawItemCreate

EMBODIED_KEYWORDS = (
    "具身智能",
    "人形机器人",
    "机器人",
    "机械臂",
    "灵巧手",
    "足式",
    "仿生",
    "宇树",
    "unitree",
    "智元",
    "agibot",
    "银河通用",
    "优必选",
    "傅利叶",
    "星动纪元",
    "众擎",
    "optimus",
    "figure",
    "boston dynamics",
    "波士顿动力",
    "humanoid",
    "embodied",
    "robotics",
    "robot",
    "dexterous",
    "manipulation",
    "locomotion",
    "legged",
    "agility robotics",
    "apptronik",
    "sanctuary ai",
    "physical intelligence",
    "vla",
)

COMPUTE_KEYWORDS = (
    "英伟达",
    "nvidia",
    "blackwell",
    "b200",
    "h200",
    "h100",
    "gb200",
    "gpu",
    "算力",
    "芯片",
    "光模块",
    "昇腾",
    "寒武纪",
    "摩尔线程",
    "海光",
    "台积电",
    "tsmc",
    "amd",
    "broadcom",
    "博通",
    "groq",
    "cerebras",
    "数据中心",
    "液冷",
    "hbm",
    "cuda",
    "tpu",
    "chip",
    "semiconductor",
    "datacenter",
    "data center",
)

LLM_AGENT_KEYWORDS = (
    "大模型",
    "llm",
    "agent",
    "智能体",
    "多模态",
    "推理模型",
    "openai",
    "gpt",
    "chatgpt",
    "claude",
    "anthropic",
    "gemini",
    "deepseek",
    "深度求索",
    "通义",
    "千问",
    "qwen",
    "豆包",
    "kimi",
    "月之暗面",
    "智谱",
    "glm",
    "minimax",
    "阶跃星辰",
    "文心",
    "混元",
    "llama",
    "mistral",
    "sora",
    "可灵",
    "kling",
    "seedance",
    "vidu",
    "mcp",
    "rag",
    "微调",
    "开源模型",
    "transformer",
    "token",
    "cursor",
    "codex",
    "copilot",
    "deepmind",
    "hugging face",
    "huggingface",
    "foundation model",
    "generative ai",
)

POLICY_FUNDING_KEYWORDS = (
    "融资",
    "估值",
    "ipo",
    "监管",
    "法案",
    "政策",
    "补贴",
    "出口管制",
    "tariff",
    "export control",
    "funding",
    "series a",
    "series b",
    "series c",
    "valuation",
    "acquisition",
    "regulation",
    "antitrust",
)

GENERAL_AI_KEYWORDS = (
    "人工智能",
    "aigc",
    "自动驾驶",
    "智驾",
    "fsd",
    "端侧ai",
    "ai手机",
    "ai眼镜",
    "ai医疗",
    "ai制药",
    "artificial intelligence",
    "machine learning",
    "neural network",
    "autonomous",
)

US_SIGNALS = (
    "openai",
    "anthropic",
    "claude",
    "nvidia",
    "英伟达",
    "google",
    "deepmind",
    "gemini",
    "meta",
    "llama",
    "microsoft",
    "微软",
    "tesla",
    "特斯拉",
    "optimus",
    "figure",
    "boston dynamics",
    "波士顿动力",
    "xai",
    "grok",
    "perplexity",
    "apple",
    "amazon",
    "aws",
    "amd",
    "intel",
    "qualcomm",
    "硅谷",
    "美国",
    "美股",
    "华尔街",
    "stanford",
    "mit",
    "berkeley",
    "physical intelligence",
    "apptronik",
    "agility robotics",
    "cursor",
    "hugging face",
    "huggingface",
    "techcrunch",
    "silicon valley",
)

CN_SIGNALS = (
    "deepseek",
    "深度求索",
    "通义",
    "千问",
    "qwen",
    "阿里",
    "字节",
    "豆包",
    "腾讯",
    "混元",
    "百度",
    "文心",
    "华为",
    "昇腾",
    "智谱",
    "kimi",
    "月之暗面",
    "minimax",
    "百川",
    "阶跃星辰",
    "零一万物",
    "宇树",
    "unitree",
    "智元",
    "agibot",
    "银河通用",
    "优必选",
    "傅利叶",
    "星动纪元",
    "众擎",
    "寒武纪",
    "摩尔线程",
    "海光",
    "商汤",
    "旷视",
    "科大讯飞",
    "小米",
    "小鹏",
    "蔚来",
    "理想",
    "比亚迪",
    "中国",
    "国产",
    "工信部",
    "北京",
    "上海",
    "深圳",
    "杭州",
    "中关村",
    "机器之心",
    "量子位",
)

_AI_WORD_RE = re.compile(r"(?<![a-z0-9])ai(?![a-z0-9])", re.IGNORECASE)
_CJK_RE = re.compile(r"[\u4e00-\u9fff]")

ENTERTAINMENT_NOISE_FOR_AI = (
    "整活",
    "小剧场",
    "吐槽",
    "鬼畜",
    "搞笑",
    "沙雕",
    "放映厅",
    "星光大赏",
    "演唱会",
    "电视剧",
    "票房",
    "恋情",
    "塌房",
    "综艺",
    "灭霸",
    "猫和老鼠",
    "谈文学",
)

FINANCE_REFINE_KEYWORDS = (
    "巴菲特",
    "buffett",
    "道指",
    "纳斯达克",
    "标普",
    "美股",
    "a股",
    "港股",
    "股市",
    "股价",
    "财报",
    "营收",
    "市值",
    "央行",
    "美联储",
    "降息",
    "利率",
    "ipo",
    "基金",
    "黄金",
    "汇率",
    "房价",
    "涨停",
    "概念股",
    "券商",
    "银行",
    "earnings",
    "stock market",
    "wall street",
)

TECH_GADGET_KEYWORDS = (
    "华为mate",
    "mate x",
    "iphone",
    "手机测评",
    "测评",
    "上手体验",
    "屏幕太",
    "鸿蒙",
    "数码",
    "显卡",
    "笔记本",
)

ENTERTAINMENT_REFINE_KEYWORDS = (
    "电影",
    "票房",
    "电视剧",
    "综艺",
    "明星",
    "演员",
    "歌手",
    "演唱会",
    "春晚",
    "星光大赏",
    "影评",
    "剧集",
    "动漫",
    "番剧",
    "游戏",
    "电竞",
    "音乐",
    "专辑",
    "红毯",
    "相声",
    "脱口秀",
    "搞笑",
    "整活",
    "小剧场",
    "吐槽",
    "鬼畜",
    "开机",
    "杀青",
    "定档",
    "播完",
    "恋情",
    "剧透",
    "提线木偶",
)


def _contains_any(text: str, keywords: tuple[str, ...]) -> bool:
    return any(kw in text for kw in keywords)


def refine_item_category(
    title: str,
    summary: str = "",
    current_category: str = "",
    sub_sector: str = "",
) -> str:
    """基于标题与摘要语义修正频道归属，避免 B站/外电硬编码分类导致专题文不对题。"""
    title_l = title.lower()
    combined = f"{title} {summary[:120]}".lower()

    if sub_sector and not _contains_any(title_l, ENTERTAINMENT_NOISE_FOR_AI):
        return "AI与具身智能"

    if _contains_any(title_l, ENTERTAINMENT_REFINE_KEYWORDS):
        return "娱乐综艺"

    if _contains_any(title_l, TECH_GADGET_KEYWORDS):
        return "科技资讯"

    if _contains_any(combined, FINANCE_REFINE_KEYWORDS):
        return "财经资讯"

    if current_category == "娱乐综艺" and any(
        k in title_l for k in ("文学", "历史", "教授", "政策", "医院", "学校", "受贿", "法院")
    ):
        return "社会新闻"

    return current_category


def classify_ai_region_and_sector(
    title: str,
    summary: str = "",
    default_region: str = "",
    force_ai: bool = False,
) -> tuple[bool, str, str]:
    """自动识别条目是否属于 AI/具身智能范畴，并输出 (is_ai, region, sub_sector)。"""
    title_lower = title.lower()
    combined = f"{title} {summary[:220]}".lower()

    # 娱乐整活/搞笑/文学访谈等非专业 AI 内容直接排除
    if not force_ai and _contains_any(title_lower, ENTERTAINMENT_NOISE_FOR_AI):
        return False, "", ""

    is_embodied = _contains_any(combined, EMBODIED_KEYWORDS)
    is_compute = _contains_any(combined, COMPUTE_KEYWORDS)
    is_llm = _contains_any(combined, LLM_AGENT_KEYWORDS)
    # 独立词 'ai' 仅在标题中匹配，避免摘要/URL 里的杂散字母误判
    is_general_ai = _contains_any(title_lower, GENERAL_AI_KEYWORDS) or bool(_AI_WORD_RE.search(title_lower))

    is_ai = force_ai or is_embodied or is_compute or is_llm or is_general_ai
    if not is_ai:
        return False, "", ""

    if is_embodied:
        sub_sector = "具身智能与机器人"
    elif is_compute:
        sub_sector = "算力芯片与产业"
    elif is_llm:
        sub_sector = "大模型与Agent"
    elif _contains_any(combined, POLICY_FUNDING_KEYWORDS):
        sub_sector = "投融资与政策"
    else:
        sub_sector = "AI应用与生态"

    has_us = _contains_any(combined, US_SIGNALS)
    has_cn = _contains_any(combined, CN_SIGNALS)

    if has_cn and not has_us:
        region = "CN"
    elif has_us and not has_cn:
        region = "US"
    elif has_cn and has_us:
        # 中美同时出现时，优先按标题中最早出现的主语归属
        title_lower = title.lower()
        cn_pos = min((title_lower.find(k) for k in CN_SIGNALS if k in title_lower), default=9999)
        us_pos = min((title_lower.find(k) for k in US_SIGNALS if k in title_lower), default=9999)
        if cn_pos < us_pos:
            region = "CN"
        elif us_pos < cn_pos:
            region = "US"
        else:
            region = default_region or "GLOBAL"
    else:
        if default_region in ("US", "CN", "GLOBAL"):
            region = default_region
        else:
            cjk_count = len(_CJK_RE.findall(title))
            region = "CN" if cjk_count >= 4 else "GLOBAL"

    return True, region, sub_sector


class AiRSSCollector(RSSCollector):
    def __init__(
        self,
        source_id: str,
        name: str,
        platform: str,
        feed_url: str,
        default_region: str,
        default_sector: str = "",
        description: str = "",
        max_items: int = 25,
    ) -> None:
        super().__init__(
            source_id=source_id,
            name=name,
            platform=platform,
            category="AI与具身智能",
            feed_url=feed_url,
            description=description,
            max_items=max_items,
        )
        self.default_region = default_region
        self.default_sector = default_sector

    def parse_feed(self, raw_xml: str) -> list[RawItemCreate]:
        items = super().parse_feed(raw_xml)
        enriched: list[RawItemCreate] = []
        for item in items:
            _, region, sub_sector = classify_ai_region_and_sector(
                item.title,
                item.summary,
                default_region=self.default_region,
                force_ai=True,
            )
            if self.default_sector and sub_sector == "AI应用与生态":
                sub_sector = self.default_sector
            item.region = region
            item.sub_sector = sub_sector
            item.hot_score = round(min(96.0, item.hot_score + 12.0), 2)
            item.metrics = {
                **item.metrics,
                "region": region,
                "sub_sector": sub_sector,
            }
            enriched.append(item)
        return enriched


def build_ai_radar_collectors() -> list[AiRSSCollector]:
    return [
        AiRSSCollector(
            source_id="ai_us_techcrunch",
            name="TechCrunch AI (US)",
            platform="techcrunch_ai",
            feed_url="https://techcrunch.com/category/artificial-intelligence/feed/",
            default_region="US",
            description="美国硅谷 AI 创业、投融资与大模型前沿动态",
        ),
        AiRSSCollector(
            source_id="ai_us_openai",
            name="OpenAI News (US)",
            platform="openai_news",
            feed_url="https://openai.com/news/rss.xml",
            default_region="US",
            default_sector="大模型与Agent",
            description="OpenAI 官方模型发布、研究进展与政策动态",
        ),
        AiRSSCollector(
            source_id="ai_us_huggingface",
            name="HuggingFace Blog (US/Global)",
            platform="huggingface_blog",
            feed_url="https://huggingface.co/blog/feed.xml",
            default_region="US",
            default_sector="大模型与Agent",
            description="全球开源大模型、具身 VLA 与工程生态一线文章",
        ),
        AiRSSCollector(
            source_id="ai_us_robotreport",
            name="The Robot Report · 具身智能 (US)",
            platform="robot_report",
            feed_url="https://www.therobotreport.com/feed/",
            default_region="US",
            default_sector="具身智能与机器人",
            description="美国与全球人形机器人、工业自动化与具身智能产业报道",
        ),
        AiRSSCollector(
            source_id="ai_global_arxiv_ro",
            name="arXiv Robotics cs.RO (Global)",
            platform="arxiv_robotics",
            feed_url="https://rss.arxiv.org/rss/cs.RO",
            default_region="GLOBAL",
            default_sector="具身智能与机器人",
            description="全球具身智能、机器人控制与 VLA 最新学术论文雷达",
        ),
        AiRSSCollector(
            source_id="ai_cn_jiqizhixin",
            name="机器之心 · 中国 AI",
            platform="jiqizhixin",
            feed_url="https://www.jiqizhixin.com/rss",
            default_region="CN",
            description="中国 AI 大模型、具身智能与算力产业深度追踪",
        ),
        AiRSSCollector(
            source_id="ai_cn_qbitai",
            name="量子位 · 中国 AI",
            platform="qbitai",
            feed_url="https://www.qbitai.com/feed",
            default_region="CN",
            description="中国人工智能、具身机器人与科技产业一线快讯",
        ),
    ]


AI_SOURCE_IDS: list[str] = [c.source_id for c in build_ai_radar_collectors()]
