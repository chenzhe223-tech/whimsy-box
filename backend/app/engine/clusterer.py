from __future__ import annotations

import hashlib
import math
import re
from collections import Counter
from dataclasses import dataclass, field

from app.models.item import RawItemOut


STOPWORDS = {
    "的", "了", "在", "是", "我", "有", "和", "就", "不", "人", "都", "一", "一个",
    "上", "也", "很", "到", "说", "要", "去", "你", "会", "着", "没有", "看", "好",
    "自己", "这", "最新", "回应", "曝光", "热搜", "消息", "今日", "刚刚", "重磅",
}


def extract_features(text: str) -> list[str]:
    """提取中英文混合语义特征：英文词元 + 中文 2-gram / 3-gram，适配跨平台短标题聚类。"""
    cleaned = re.sub(r"[^\w\u4e00-\u9fff]+", " ", text.lower()).strip()
    if not cleaned:
        return []

    tokens: list[str] = []
    # 英文/数字词元
    for word in re.findall(r"[a-z0-9]{2,}", cleaned):
        if word not in STOPWORDS:
            tokens.append(word)

    # 中文连续片段切分 2-gram 与 3-gram
    for segment in re.findall(r"[\u4e00-\u9fff]{2,}", cleaned):
        n = len(segment)
        if n == 2:
            if segment not in STOPWORDS:
                tokens.append(segment)
            continue
        for i in range(n - 1):
            bg = segment[i : i + 2]
            if bg not in STOPWORDS:
                tokens.append(bg)
        for i in range(n - 2):
            tg = segment[i : i + 3]
            tokens.append(tg)

    return tokens


def _build_tfidf_vectors(docs: list[list[str]]) -> list[dict[str, float]]:
    n_docs = len(docs)
    if n_docs == 0:
        return []

    use_idf = n_docs >= 20
    df: Counter[str] = Counter()
    if use_idf:
        for tokens in docs:
            for tok in set(tokens):
                df[tok] += 1

    vectors: list[dict[str, float]] = []
    for tokens in docs:
        tf = Counter(tokens)
        vec: dict[str, float] = {}
        norm_sq = 0.0
        for tok, count in tf.items():
            idf = (math.log((n_docs + 1.0) / (df[tok] + 1.0)) + 1.0) if use_idf else 1.0
            weight = (1.0 + math.log(count)) * idf
            vec[tok] = weight
            norm_sq += weight * weight
        norm = math.sqrt(norm_sq) or 1.0
        vectors.append({k: v / norm for k, v in vec.items()})
    return vectors


def _cosine(a: dict[str, float], b: dict[str, float]) -> float:
    if not a or not b:
        return 0.0
    if len(a) > len(b):
        a, b = b, a
    return sum(val * b.get(k, 0.0) for k, val in a.items())


def _dice_similarity(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    overlap = len(a & b)
    return (2.0 * overlap) / (len(a) + len(b))


@dataclass
class RawCluster:
    lead_item: RawItemOut
    items: list[tuple[RawItemOut, float]] = field(default_factory=list)
    centroid: dict[str, float] = field(default_factory=dict)
    title_feature_set: set[str] = field(default_factory=set)

    @property
    def cluster_key(self) -> str:
        raw = f"{self.lead_item.title.strip().lower()}|{self.lead_item.category}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def cluster_items(
    items: list[RawItemOut],
    similarity_threshold: float = 0.24,
) -> list[RawCluster]:
    """基于平滑 TF-IDF 余弦 + 标题特征 Dice 相似度的跨平台话题聚合。"""
    if not items:
        return []

    ordered = sorted(items, key=lambda x: (x.hot_score, len(x.title)), reverse=True)
    docs: list[list[str]] = []
    title_sets: list[set[str]] = []
    for it in ordered:
        title_feats = extract_features(it.title)
        title_sets.append(set(title_feats))
        summary_text = (
            it.summary[:50]
            if it.summary and not re.match(r"^(热度|抖音热度|头条热度|百度热搜|播放量)", it.summary)
            else ""
        )
        summary_feats = extract_features(summary_text)
        docs.append(title_feats * 3 + summary_feats)
    vectors = _build_tfidf_vectors(docs)

    clusters: list[RawCluster] = []
    for item, vec, tset in zip(ordered, vectors, title_sets):
        best_idx = -1
        best_sim = 0.0
        for idx, cluster in enumerate(clusters):
            sim = max(_cosine(vec, cluster.centroid), _dice_similarity(tset, cluster.title_feature_set))
            if sim > best_sim:
                best_sim = sim
                best_idx = idx

        if best_idx >= 0 and best_sim >= similarity_threshold:
            target = clusters[best_idx]
            target.items.append((item, round(best_sim, 4)))
            target.title_feature_set |= tset
            merged: dict[str, float] = dict(target.centroid)
            n = len(target.items)
            for k, v in vec.items():
                merged[k] = merged.get(k, 0.0) + v / n
            norm = math.sqrt(sum(v * v for v in merged.values())) or 1.0
            target.centroid = {k: v / norm for k, v in merged.items()}
        else:
            clusters.append(
                RawCluster(
                    lead_item=item,
                    items=[(item, 1.0)],
                    centroid=vec,
                    title_feature_set=set(tset),
                )
            )

    return clusters
