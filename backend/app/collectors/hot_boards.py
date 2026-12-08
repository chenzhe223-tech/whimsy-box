from __future__ import annotations

import math
from typing import Any
from urllib.parse import quote

from app.collectors.base import BaseCollector, clean_html, make_item_hash, utc_now_iso
from app.core.config import settings
from app.models.item import RawItemCreate


def _rank_to_score(rank: int, raw_heat: float | int | None = None) -> float:
    rank_part = max(15.0, 95.0 - (rank - 1) * 1.8)
    if raw_heat and raw_heat > 0:
        heat_bonus = min(15.0, math.log10(float(raw_heat) + 1.0) * 2.0)
        return round(min(100.0, rank_part * 0.85 + heat_bonus), 2)
    return round(min(100.0, rank_part), 2)


class WeiboHotCollector(BaseCollector):
    source_id = "hot_weibo"
    name = "微博热搜榜"
    platform = "weibo"
    category = "社媒热榜"
    tier = "L1"
    description = "微博实时热搜与文娱热点（社会/娱综首发阵地）"

    ENDPOINT = "https://weibo.com/ajax/side/hotSearch"

    def parse_payload(self, data: dict[str, Any]) -> list[RawItemCreate]:
        realtime = data.get("data", {}).get("realtime", [])
        fetched_at = utc_now_iso()
        items: list[RawItemCreate] = []
        for idx, row in enumerate(realtime[:40], start=1):
            word = (row.get("word") or row.get("note") or "").strip()
            if not word:
                continue
            num = row.get("num") or 0
            label = (row.get("category") or row.get("label_name") or "").strip()
            category = "娱乐综艺" if any(k in label for k in ("剧", "综", "娱", "音乐", "电影")) else self.category
            url = f"https://s.weibo.com/weibo?q={quote(word)}"
            summary = f"热度 {num}" + (f" · {label}" if label else "")
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, word, url),
                    source_id=self.source_id,
                    platform=self.platform,
                    category=category,
                    title=word,
                    summary=summary,
                    url=url,
                    rank=idx,
                    hot_score=_rank_to_score(idx, num),
                    metrics={"raw_heat": num, "label": label},
                    fetched_at=fetched_at,
                )
            )
        return items

    async def collect(self) -> list[RawItemCreate]:
        async with self.create_client() as client:
            if settings.dailyhot_api_base:
                return await _collect_via_dailyhot(
                    client, self, "weibo", self.category
                )
            resp = await client.get(
                self.ENDPOINT,
                headers={"Referer": "https://weibo.com/"},
            )
            resp.raise_for_status()
            return self.parse_payload(resp.json())


class DouyinHotCollector(BaseCollector):
    source_id = "hot_douyin"
    name = "抖音热点榜"
    platform = "douyin"
    category = "短视频热榜"
    tier = "L1"
    description = "抖音实时热点上升词与短视频热门话题"

    ENDPOINT = "https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/"

    def parse_payload(self, data: dict[str, Any]) -> list[RawItemCreate]:
        word_list = data.get("word_list") or data.get("data", {}).get("word_list") or []
        fetched_at = utc_now_iso()
        items: list[RawItemCreate] = []
        for idx, row in enumerate(word_list[:40], start=1):
            word = (row.get("word") or "").strip()
            if not word:
                continue
            hot_val = row.get("hot_value") or 0
            label_code = row.get("label") or 0
            label_map = {1: "新", 2: "荐", 3: "热", 4: "爆", 5: "首发"}
            label_text = label_map.get(label_code, "")
            video_count = row.get("video_count") or 0
            url = f"https://www.douyin.com/search/{quote(word)}"
            summary_parts = [f"抖音热度值 {hot_val}"]
            if label_text:
                summary_parts.append(f"标签:{label_text}")
            if video_count:
                summary_parts.append(f"衍生视频 {video_count}")
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, word, url),
                    source_id=self.source_id,
                    platform=self.platform,
                    category=self.category,
                    title=word,
                    summary=" · ".join(summary_parts),
                    url=url,
                    rank=idx,
                    hot_score=_rank_to_score(idx, hot_val),
                    metrics={
                        "hot_value": hot_val,
                        "label": label_text,
                        "label_code": label_code,
                        "video_count": video_count,
                        "dimension": "hot_word",
                    },
                    fetched_at=fetched_at,
                )
            )
        return items

    async def collect(self) -> list[RawItemCreate]:
        async with self.create_client() as client:
            if settings.dailyhot_api_base:
                return await _collect_via_dailyhot(
                    client, self, "douyin", self.category
                )
            resp = await client.get(self.ENDPOINT)
            resp.raise_for_status()
            return self.parse_payload(resp.json())


class DouyinAwemeHotCollector(BaseCollector):
    source_id = "hot_douyin_aweme"
    name = "抖音热门视频榜"
    platform = "douyin"
    category = "短视频热榜"
    tier = "L1"
    description = "抖音实时高互动爆款视频榜单（标题、作者、热度与互动数据）"

    ENDPOINT = "https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/aweme/"

    def parse_payload(self, data: dict[str, Any]) -> list[RawItemCreate]:
        aweme_list = data.get("aweme_list") or data.get("data", {}).get("aweme_list") or []
        fetched_at = utc_now_iso()
        items: list[RawItemCreate] = []
        for idx, row in enumerate(aweme_list[:30], start=1):
            aweme = row.get("aweme_info") or row
            desc = (aweme.get("desc") or row.get("word") or "").strip()
            if not desc:
                continue
            aweme_id = str(aweme.get("aweme_id") or "")
            author_obj = aweme.get("author") or {}
            author = (author_obj.get("nickname") or "").strip()
            stats = aweme.get("statistics") or {}
            digg = int(stats.get("digg_count") or 0)
            comment = int(stats.get("comment_count") or 0)
            share = int(stats.get("share_count") or 0)
            hot_val = int(row.get("hot_value") or digg or 0)
            duration_ms = int((aweme.get("video") or {}).get("duration") or 0)
            duration_sec = round(duration_ms / 1000) if duration_ms > 0 else 0
            url = (
                f"https://www.douyin.com/video/{aweme_id}"
                if aweme_id
                else f"https://www.douyin.com/search/{quote(desc[:40])}"
            )
            summary_parts = [f"抖音爆款视频 · 热度 {hot_val}"]
            if digg:
                summary_parts.append(f"点赞 {digg}")
            if comment:
                summary_parts.append(f"评论 {comment}")
            if duration_sec:
                summary_parts.append(f"时长 {duration_sec}s")
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, f"aweme|{aweme_id or desc}", url),
                    source_id=self.source_id,
                    platform=self.platform,
                    category=self.category,
                    title=desc[:120],
                    summary=" · ".join(summary_parts),
                    url=url,
                    author=author,
                    rank=idx,
                    hot_score=_rank_to_score(idx, hot_val),
                    metrics={
                        "hot_value": hot_val,
                        "digg_count": digg,
                        "comment_count": comment,
                        "share_count": share,
                        "duration_sec": duration_sec,
                        "aweme_id": aweme_id,
                        "dimension": "hot_video",
                    },
                    fetched_at=fetched_at,
                )
            )
        return items

    async def collect(self) -> list[RawItemCreate]:
        async with self.create_client() as client:
            if settings.apify_token and settings.apify_douyin_video_actor:
                rows = await _fetch_apify_dataset(
                    client,
                    settings.apify_douyin_video_actor,
                    settings.apify_token,
                    prefer_last_run=settings.apify_prefer_last_run,
                )
                if rows:
                    return _parse_apify_douyin_videos(self, rows)
            resp = await client.get(self.ENDPOINT)
            resp.raise_for_status()
            return self.parse_payload(resp.json())


class DouyinMusicHotCollector(BaseCollector):
    source_id = "hot_douyin_music"
    name = "抖音爆款BGM榜"
    platform = "douyin"
    category = "短视频热榜"
    tier = "L1"
    description = "抖音当前起量热门背景音乐与洗脑配乐榜"

    ENDPOINT = "https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/music/"

    def parse_payload(self, data: dict[str, Any]) -> list[RawItemCreate]:
        music_list = data.get("music_list") or data.get("data", {}).get("music_list") or []
        fetched_at = utc_now_iso()
        items: list[RawItemCreate] = []
        for idx, row in enumerate(music_list[:25], start=1):
            music = row.get("music_info") or row
            title = (music.get("title") or "").strip()
            if not title:
                continue
            author = (music.get("author") or "").strip()
            user_count = int(music.get("user_count") or row.get("hot_value") or 0)
            duration_sec = int(music.get("duration") or 0)
            url = f"https://www.douyin.com/search/{quote(title + ' BGM')}"
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, f"music|{title}|{author}", url),
                    source_id=self.source_id,
                    platform=self.platform,
                    category=self.category,
                    title=f"🎵 {title}" + (f" - {author}" if author else ""),
                    summary=f"抖音起量 BGM · 使用人数 {user_count}" + (f" · 时长 {duration_sec}s" if duration_sec else ""),
                    url=url,
                    author=author,
                    rank=idx,
                    hot_score=_rank_to_score(idx, user_count),
                    metrics={
                        "hot_value": user_count,
                        "user_count": user_count,
                        "duration_sec": duration_sec,
                        "dimension": "hot_music",
                    },
                    fetched_at=fetched_at,
                )
            )
        return items

    async def collect(self) -> list[RawItemCreate]:
        async with self.create_client() as client:
            if settings.apify_token and settings.apify_douyin_music_actor:
                rows = await _fetch_apify_dataset(
                    client,
                    settings.apify_douyin_music_actor,
                    settings.apify_token,
                    prefer_last_run=settings.apify_prefer_last_run,
                )
                if rows:
                    return _parse_apify_douyin_music(self, rows)
            resp = await client.get(self.ENDPOINT)
            resp.raise_for_status()
            return self.parse_payload(resp.json())


def _normalize_actor_id(actor_id: str) -> str:
    return actor_id.strip().replace("/", "~")


async def _fetch_apify_dataset(
    client: Any,
    actor_id: str,
    token: str,
    prefer_last_run: bool = True,
    limit: int = 35,
) -> list[dict[str, Any]]:
    norm_id = _normalize_actor_id(actor_id)
    if prefer_last_run:
        last_url = (
            f"https://api.apify.com/v2/acts/{norm_id}/runs/last/dataset/items"
            f"?token={quote(token)}&limit={limit}&clean=true"
        )
        try:
            r = await client.get(last_url, timeout=15.0)
            if r.status_code == 200:
                payload = r.json()
                if isinstance(payload, list) and payload:
                    return payload
        except Exception:
            pass

    sync_url = (
        f"https://api.apify.com/v2/acts/{norm_id}/run-sync-get-dataset-items"
        f"?token={quote(token)}&limit={limit}&clean=true"
    )
    run_input: dict[str, Any] = {}
    if "trending-sounds" in norm_id.lower():
        run_input = {"mode": "charts", "charts": ["hot"]}
    r = await client.post(sync_url, json=run_input, timeout=90.0)
    r.raise_for_status()
    payload = r.json()
    return payload if isinstance(payload, list) else []


def _parse_apify_douyin_videos(
    collector: BaseCollector, rows: list[dict[str, Any]]
) -> list[RawItemCreate]:
    fetched_at = utc_now_iso()
    items: list[RawItemCreate] = []
    for idx, row in enumerate(rows[:35], start=1):
        desc = str(
            row.get("desc")
            or row.get("title")
            or row.get("text")
            or row.get("videoTitle")
            or row.get("word")
            or ""
        ).strip()
        if not desc:
            continue
        author_raw = row.get("author")
        author = (
            str(author_raw.get("nickname") or author_raw.get("name") or "")
            if isinstance(author_raw, dict)
            else str(row.get("authorName") or author_raw or "")
        ).strip()
        stats = row.get("statistics") if isinstance(row.get("statistics"), dict) else {}
        digg = int(
            stats.get("digg_count")
            or row.get("diggCount")
            or row.get("likes")
            or row.get("likeCount")
            or 0
        )
        comment = int(
            stats.get("comment_count")
            or row.get("commentCount")
            or row.get("comments")
            or 0
        )
        share = int(
            stats.get("share_count")
            or row.get("shareCount")
            or row.get("shares")
            or 0
        )
        hot_val = int(row.get("hot_value") or row.get("hotValue") or digg or 0)
        aweme_id = str(row.get("aweme_id") or row.get("awemeId") or row.get("id") or "")
        url = str(
            row.get("url")
            or row.get("webVideoUrl")
            or row.get("shareUrl")
            or (f"https://www.douyin.com/video/{aweme_id}" if aweme_id else f"https://www.douyin.com/search/{quote(desc[:40])}")
        ).strip()
        summary_parts = [f"Apify 抖音爆款视频 · 热度 {hot_val}"]
        if digg:
            summary_parts.append(f"点赞 {digg}")
        if comment:
            summary_parts.append(f"评论 {comment}")
        if share:
            summary_parts.append(f"转发 {share}")
        items.append(
            RawItemCreate(
                item_hash=make_item_hash(collector.platform, f"apify_vid|{aweme_id or desc}", url),
                source_id=collector.source_id,
                platform=collector.platform,
                category=collector.category,
                title=desc[:120],
                summary=" · ".join(summary_parts),
                url=url,
                author=author,
                rank=idx,
                hot_score=_rank_to_score(idx, hot_val),
                metrics={
                    "hot_value": hot_val,
                    "digg_count": digg,
                    "comment_count": comment,
                    "share_count": share,
                    "dimension": "hot_video",
                    "provider": "apify",
                },
                fetched_at=fetched_at,
            )
        )
    return items


def _parse_apify_douyin_music(
    collector: BaseCollector, rows: list[dict[str, Any]]
) -> list[RawItemCreate]:
    fetched_at = utc_now_iso()
    items: list[RawItemCreate] = []
    for idx, row in enumerate(rows[:30], start=1):
        title = str(
            row.get("title")
            or row.get("musicTitle")
            or row.get("soundName")
            or row.get("name")
            or ""
        ).strip()
        if not title:
            continue
        author = str(row.get("author") or row.get("artist") or row.get("authorName") or "").strip()
        user_count = int(
            row.get("user_count")
            or row.get("useCount")
            or row.get("usageCount")
            or row.get("hot_value")
            or row.get("hotValue")
            or 0
        )
        duration_sec = int(row.get("duration") or row.get("durationSec") or 0)
        url = str(
            row.get("url")
            or row.get("playUrl")
            or row.get("musicUrl")
            or f"https://www.douyin.com/search/{quote(title + ' BGM')}"
        ).strip()
        items.append(
            RawItemCreate(
                item_hash=make_item_hash(collector.platform, f"apify_music|{title}|{author}", url),
                source_id=collector.source_id,
                platform=collector.platform,
                category=collector.category,
                title=f"🎵 {title}" + (f" - {author}" if author else ""),
                summary=f"Apify 抖音起量 BGM · 使用量 {user_count}" + (f" · 时长 {duration_sec}s" if duration_sec else ""),
                url=url,
                author=author,
                rank=idx,
                hot_score=_rank_to_score(idx, user_count),
                metrics={
                    "hot_value": user_count,
                    "user_count": user_count,
                    "duration_sec": duration_sec,
                    "dimension": "hot_music",
                    "provider": "apify",
                },
                fetched_at=fetched_at,
            )
        )
    return items


class ToutiaoHotCollector(BaseCollector):
    source_id = "hot_toutiao"
    name = "今日头条热榜"
    platform = "toutiao"
    category = "社会新闻"
    tier = "L1"
    description = "今日头条全网社会热点与大众资讯风向"

    ENDPOINT = "https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc"

    def parse_payload(self, data: dict[str, Any]) -> list[RawItemCreate]:
        rows = data.get("data", [])
        fetched_at = utc_now_iso()
        items: list[RawItemCreate] = []
        for idx, row in enumerate(rows[:40], start=1):
            title = (row.get("Title") or "").strip()
            if not title:
                continue
            hot_val = int(row.get("HotValue") or 0)
            url = (row.get("Url") or "").strip()
            label = (row.get("LabelDesc") or "").strip()
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, title, url),
                    source_id=self.source_id,
                    platform=self.platform,
                    category=self.category,
                    title=title,
                    summary=f"头条热度 {hot_val}" + (f" · {label}" if label else ""),
                    url=url,
                    rank=idx,
                    hot_score=_rank_to_score(idx, hot_val),
                    metrics={"hot_value": hot_val, "label": label},
                    fetched_at=fetched_at,
                )
            )
        return items

    async def collect(self) -> list[RawItemCreate]:
        async with self.create_client() as client:
            if settings.dailyhot_api_base:
                return await _collect_via_dailyhot(
                    client, self, "toutiao", self.category
                )
            resp = await client.get(self.ENDPOINT)
            resp.raise_for_status()
            return self.parse_payload(resp.json())


class BilibiliHotCollector(BaseCollector):
    source_id = "hot_bilibili"
    name = "B站热门视频"
    platform = "bilibili"
    category = "娱乐综艺"
    tier = "L1"
    description = "B站全站热门，捕捉年轻群体娱乐、影视与知识爆款"

    ENDPOINT = "https://api.bilibili.com/x/web-interface/popular?ps=30&pn=1"

    def parse_payload(self, data: dict[str, Any]) -> list[RawItemCreate]:
        rows = data.get("data", {}).get("list", [])
        fetched_at = utc_now_iso()
        items: list[RawItemCreate] = []
        for idx, row in enumerate(rows[:30], start=1):
            title = (row.get("title") or "").strip()
            if not title:
                continue
            bvid = row.get("bvid") or ""
            url = f"https://www.bilibili.com/video/{bvid}" if bvid else ""
            stat = row.get("stat") or {}
            views = stat.get("view") or 0
            author = (row.get("owner", {}).get("name") or "").strip()
            desc = clean_html(row.get("desc") or row.get("rcmd_reason", {}).get("content") or "")
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, title, url),
                    source_id=self.source_id,
                    platform=self.platform,
                    category=self.category,
                    title=title,
                    summary=desc or f"播放量 {views}",
                    url=url,
                    author=author,
                    rank=idx,
                    hot_score=_rank_to_score(idx, views),
                    metrics={
                        "view": views,
                        "like": stat.get("like") or 0,
                        "reply": stat.get("reply") or 0,
                    },
                    fetched_at=fetched_at,
                )
            )
        return items

    async def collect(self) -> list[RawItemCreate]:
        async with self.create_client() as client:
            if settings.dailyhot_api_base:
                return await _collect_via_dailyhot(
                    client, self, "bilibili", self.category
                )
            resp = await client.get(self.ENDPOINT)
            resp.raise_for_status()
            return self.parse_payload(resp.json())


class BaiduHotCollector(BaseCollector):
    source_id = "hot_baidu"
    name = "百度热搜"
    platform = "baidu"
    category = "社会新闻"
    tier = "L1"
    description = "百度实时热搜，反映大众主动搜索需求"

    ENDPOINT = "https://top.baidu.com/api/board?platform=wise&tab=realtime"

    def parse_payload(self, data: dict[str, Any]) -> list[RawItemCreate]:
        cards = data.get("data", {}).get("cards", [])
        content = cards[0].get("content", []) if cards else []
        fetched_at = utc_now_iso()
        items: list[RawItemCreate] = []
        for idx, row in enumerate(content[:40], start=1):
            title = (row.get("word") or row.get("query") or "").strip()
            if not title:
                continue
            hot_val = int(row.get("hotScore") or 0)
            url = (row.get("rawUrl") or row.get("url") or f"https://www.baidu.com/s?wd={quote(title)}").strip()
            desc = clean_html(row.get("desc") or "")
            items.append(
                RawItemCreate(
                    item_hash=make_item_hash(self.platform, title, url),
                    source_id=self.source_id,
                    platform=self.platform,
                    category=self.category,
                    title=title,
                    summary=desc or f"百度热搜指数 {hot_val}",
                    url=url,
                    rank=idx,
                    hot_score=_rank_to_score(idx, hot_val),
                    metrics={"hot_score": hot_val},
                    fetched_at=fetched_at,
                )
            )
        return items

    async def collect(self) -> list[RawItemCreate]:
        async with self.create_client() as client:
            if settings.dailyhot_api_base:
                return await _collect_via_dailyhot(
                    client, self, "baidu", self.category
                )
            resp = await client.get(self.ENDPOINT)
            resp.raise_for_status()
            return self.parse_payload(resp.json())


async def _collect_via_dailyhot(
    client,
    collector: BaseCollector,
    route: str,
    category: str,
) -> list[RawItemCreate]:
    base = settings.dailyhot_api_base.rstrip("/")
    resp = await client.get(f"{base}/{route}")
    resp.raise_for_status()
    payload = resp.json()
    rows = payload.get("data", [])
    fetched_at = utc_now_iso()
    items: list[RawItemCreate] = []
    for idx, row in enumerate(rows[:40], start=1):
        title = (row.get("title") or "").strip()
        if not title:
            continue
        url = (row.get("url") or row.get("mobileUrl") or "").strip()
        hot_val = row.get("hot") or 0
        try:
            hot_num = float(hot_val)
        except (TypeError, ValueError):
            hot_num = 0.0
        items.append(
            RawItemCreate(
                item_hash=make_item_hash(collector.platform, title, url),
                source_id=collector.source_id,
                platform=collector.platform,
                category=category,
                title=title,
                summary=clean_html(row.get("desc") or ""),
                url=url,
                author=(row.get("author") or "").strip(),
                rank=idx,
                hot_score=_rank_to_score(idx, hot_num),
                metrics={"raw_hot": hot_val},
                fetched_at=fetched_at,
            )
        )
    return items


def build_default_hot_collectors() -> list[BaseCollector]:
    return [
        WeiboHotCollector(),
        DouyinHotCollector(),
        DouyinAwemeHotCollector(),
        DouyinMusicHotCollector(),
        ToutiaoHotCollector(),
        BilibiliHotCollector(),
        BaiduHotCollector(),
    ]
