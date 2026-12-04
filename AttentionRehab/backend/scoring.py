"""注意力指标计算与干预建议。

设计说明（便于后续扩展）：
- CPT / Go-NoGo 使用信号检测论计算 d'，并结合正确率、反应速度、反应稳定性。
- Stroop 使用正确率、反应时与与干扰量（不一致 - 一致）计算得分。
- 所有得分归一到 0-100，分数越高注意力表现越好。
"""
from statistics import mean, pstdev, NormalDist

TASK_NAMES = {
    "cpt": "持续注意力测验 (CPT)",
    "gonogo": "反应抑制 (Go / No-Go)",
    "stroop": "干扰抑制 (Stroop)",
}

TASK_SHORT = {"cpt": "持续注意", "gonogo": "反应抑制", "stroop": "干扰抑制"}

LEVEL_LABELS = {
    1: "L1 · 入门",
    2: "L2 · 基础",
    3: "L3 · 进阶",
    4: "L4 · 熟练",
    5: "L5 · 稳定",
}

PLAN_TIPS = {
    "cpt": [
        "训练时保持坐姿稳定，眼睛注视屏幕中央，出现目标再按键。",
        "从 60 秒短时训练开始，逐步延长到 3-5 分钟。",
        "每天固定时段训练，减少环境噪音与手机干扰。",
    ],
    "gonogo": [
        "先求准确再求速度：出现绿色圆形按键，红色方块保持不动。",
        "记录冲动按键次数，冲动越多越要放慢节奏。",
        "可加入“先数 1 秒再反应”的自语策略，帮助抑制冲动。",
    ],
    "stroop": [
        "把注意力放在“字的颜色”而不是“字本身”。",
        "先慢速准确命名，再逐步提升速度。",
        "日常可用卡片做颜色命名练习，每次 5 分钟。",
    ],
}

GENERAL_TIPS = [
    "每周训练 3-5 次，每次 15-20 分钟，避免疲劳训练。",
    "训练前静坐 1 分钟，训练中不中途切换应用。",
    "每 2 周复评一次，结合家长/老师观察记录共同判断。",
]


def _clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(hi, x))


def _dprime(hit_rate, fa_rate):
    """信号检测论辨别力指标 d'，对极端比例做 0.01 截断。"""
    z = NormalDist().inv_cdf
    hr = _clamp(hit_rate, 0.01, 0.99)
    fr = _clamp(fa_rate, 0.01, 0.99)
    return z(hr) - z(fr)


def _base_metrics(trials):
    total = len(trials)
    targets = [t for t in trials if t.get("is_target")]
    nontargets = [t for t in trials if not t.get("is_target")]
    hits = [t for t in targets if t.get("correct")]
    misses = len(targets) - len(hits)
    false_alarms = [t for t in nontargets if t.get("responded")]
    correct_rejections = len(nontargets) - len(false_alarms)
    rts = [float(t["rt"]) for t in hits if t.get("rt") is not None]
    accuracy = (len(hits) + correct_rejections) / total if total else 0.0
    hit_rate = len(hits) / len(targets) if targets else 0.0
    fa_rate = len(false_alarms) / len(nontargets) if nontargets else 0.0
    return {
        "total_trials": total,
        "hits": len(hits),
        "misses": misses,
        "false_alarms": len(false_alarms),
        "correct_rejections": correct_rejections,
        "accuracy": round(accuracy, 4),
        "hit_rate": hit_rate,
        "fa_rate": fa_rate,
        "rts": rts,
        "dprime": _dprime(hit_rate, fa_rate),
    }


def _rt_stats(rts):
    if not rts:
        return 0.0, 0.0
    return round(mean(rts), 1), round(pstdev(rts), 1) if len(rts) > 1 else 0.0


def compute(task_type, trials):
    """根据原始试次数据返回 session 需要的各项指标。"""
    if not trials:
        raise ValueError("trials 不能为空")
    if task_type == "stroop":
        return _compute_stroop(trials)
    return _compute_signal(task_type, trials)


def _compute_signal(task_type, trials):
    m = _base_metrics(trials)
    mean_rt, rt_sd = _rt_stats(m["rts"])

    # 速度分：250ms 满分，850ms 归零
    speed = _clamp(1 - max(0.0, mean_rt - 250) / 600) if mean_rt else 0.0
    # 稳定性分：反应时标准差 0 满分，250ms 归零
    stability = _clamp(1 - rt_sd / 250) if m["rts"] else 0.0
    # d' 0-4 映射到 0-1
    dprime_score = _clamp(m["dprime"] / 4)

    score = 35 * dprime_score + 25 * m["accuracy"] + 20 * speed + 20 * stability
    return {
        "total_trials": m["total_trials"],
        "hits": m["hits"],
        "misses": m["misses"],
        "false_alarms": m["false_alarms"],
        "correct_rejections": m["correct_rejections"],
        "mean_rt": mean_rt,
        "rt_sd": rt_sd,
        "accuracy": round(m["accuracy"], 4),
        "score": round(_clamp(score / 1.0, 0, 100), 1),
        "extra": {"dprime": round(m["dprime"], 2), "hit_rate": round(m["hit_rate"], 3),
                  "fa_rate": round(m["fa_rate"], 3)},
    }


def _compute_stroop(trials):
    total = len(trials)
    correct = [t for t in trials if t.get("correct")]
    accuracy = len(correct) / total if total else 0.0
    rts = [float(t["rt"]) for t in correct if t.get("rt") is not None]
    mean_rt, rt_sd = _rt_stats(rts)

    cong = [float(t["rt"]) for t in correct if t.get("congruent") and t.get("rt") is not None]
    incong = [float(t["rt"]) for t in correct if t.get("congruent") is False and t.get("rt") is not None]
    interference = 0.0
    if cong and incong:
        interference = max(0.0, mean(incong) - mean(cong))

    speed = _clamp(1 - max(0.0, mean_rt - 450) / 800) if mean_rt else 0.0
    interference_score = _clamp(1 - interference / 400)

    score = 55 * accuracy + 25 * interference_score + 20 * speed
    return {
        "total_trials": total,
        "hits": len(correct),
        "misses": total - len(correct),
        "false_alarms": 0,
        "correct_rejections": 0,
        "mean_rt": mean_rt,
        "rt_sd": rt_sd,
        "accuracy": round(accuracy, 4),
        "score": round(_clamp(score, 0, 100), 1),
        "extra": {"interference_ms": round(interference, 1)},
    }


def next_level(prev_level, score):
    """自适应难度：高分升一级，低分降一级，其余保持。"""
    prev_level = max(1, min(5, int(prev_level or 1)))
    if score >= 85:
        return min(5, prev_level + 1)
    if score < 60:
        return max(1, prev_level - 1)
    return prev_level


def level_from_score(score):
    if score >= 90:
        return 5
    if score >= 80:
        return 4
    if score >= 65:
        return 3
    if score >= 50:
        return 2
    return 1


def score_comment(score):
    if score >= 85:
        return "表现良好，注意保持训练节奏，可尝试提升难度。"
    if score >= 70:
        return "表现中等偏上，建议继续巩固当前难度。"
    if score >= 55:
        return "表现一般，建议降低干扰、放慢节奏，先保证准确率。"
    return "本次表现偏弱，建议缩短单次时长并增加休息，必要时复评。"
