"""Public material only. Carry over rank observations from the last Pages build."""
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen, Request
from urllib.parse import urlencode
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
import re, json, zipfile

queries = {
    "现场": "演唱会 收官 OR 安可 OR 哽咽 OR 散场 OR 发言",
    "文化": "新专辑 OR 首映 OR 谢幕 OR 复出",
    "赛场": "赛后 采访 OR 退役 OR 夺冠",
    "出行": "乘机 OR 签证 OR 高铁 OR 文旅 新规",
    "科技": "人工智能 OR 新品 发布 OR 开源",
    "生活": "新规 OR 涨价 OR 降价 OR 停售 OR 召回",
    "商业": "零售 OR 供应链 OR 外贸 最新",
    "前瞻": "即将 开幕 OR 发布会 OR 生效 OR 开售",
}
previous = "https://chenzhe223-tech.github.io/whimsy-box/api/v1/newsroom.json"


def get(url):
    with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0 RADAR/4"}), timeout=8) as r:
        return r.read(12000000)


def collect(label):
    try:
        if label == "history":
            return json.loads(get(previous))["history"]
        query = urlencode(dict(q="("+queries[label]+") when:1d", hl="zh-CN", gl="CN", ceid="CN:zh-Hans"))
        root = ET.fromstring(get("https://news.google.com/rss/search?"+query))
        rows = []
        for i in root.findall("./channel/item")[:35]:
            try:
                src = i.findtext("source") or "Google News"
                title = i.findtext("title").removesuffix(" - "+src)
                stamp = parsedate_to_datetime(i.findtext("pubDate")).astimezone(timezone.utc).isoformat()
                if title and i.findtext("link").startswith("https://"):
                    rows.append(dict(title=title, platform=src, source_id="rss_"+label,
                                     published_at=stamp, url=i.findtext("link")))
            except (TypeError, ValueError, AttributeError):
                continue
        return rows
    except Exception as e:
        print("[newsroom]", label, type(e).__name__)
        return { } if label == "history" else []


def export_newsroom(out, items, stamp, live=True):
    with ThreadPoolExecutor(max_workers=9) as pool:
        jobs = {k:pool.submit(collect,k) for k in [*queries,"history"]} if live else {}
        old = jobs.pop("history").result() if live else {}
        extra = {k:v.result() for k,v in jobs.items()}
    now = int(datetime.fromisoformat(stamp).timestamp())
    history = {k:v for k,v in old.items() if v and v[-1][0] > now-86400*7}
    unique = {}
    for i in [*items,*(r for rows in extra.values() for r in rows)]:
        platform = i.get("platform") or i.get("source_id") or "其他"
        title = (i.get("title") or "").strip()[:240]
        key = platform+"|"+re.sub(r"\s+", "", title).lower()
        if not title or key in unique:
            continue
        row = {k:i.get(k) for k in ("url","published_at","source_id","rank","fetched_at")}
        row.update(title=title, platform=platform, summary=(i.get("summary") or "")[:360])
        points = history.get(key, [])
        if points and points[-1][0] < now-48*3600:
            points = []
        if not points or points[-1][0] < now-60:
            points = [*points,[now,row["rank"]]]
        history[key] = points[:1]+points[1:][-23:]
        unique[key] = row
    history = dict(sorted(history.items(), key=lambda a:a[1][-1][0], reverse=True)[:9000])
    doc = dict(generated_at=stamp, items=list(unique.values()), history=history,
               feeds={k:len(v) for k,v in extra.items()}, continued=bool(old))
    (out/"newsroom.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",",":")),encoding="utf-8")
    ext = Path(__file__).resolve().parents[2]/"frontend"/"bridge"
    if ext.is_dir():
        with zipfile.ZipFile(out/"RADAR-Bridge.zip","w",zipfile.ZIP_DEFLATED) as z:
            for name in ("manifest.json","popup.html","popup.js","read.js","worker.js"):
                z.write(ext/name,name)
    print("[newsroom]", len(unique), doc["feeds"])
