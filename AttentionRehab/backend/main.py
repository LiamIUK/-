"""FastAPI 后端：认证、患者管理、训练记录、资料审核、评估报告与干预方案。"""
import json
import os
import time
from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import auth, db, scoring

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")
UPLOAD_DIR = db.UPLOAD_DIR
os.makedirs(UPLOAD_DIR, exist_ok=True)

app = FastAPI(title="注意力康复训练系统", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

require_therapist = auth.require_role("therapist", "admin")
require_admin = auth.require_role("admin")


# ---------------------------------------------------------------- schemas
class PatientIn(BaseModel):
    name: str
    age: Optional[int] = None
    gender: Optional[str] = "未知"
    phone: Optional[str] = ""
    note: Optional[str] = ""


class TrialIn(BaseModel):
    is_target: Optional[bool] = False
    responded: Optional[bool] = False
    correct: Optional[bool] = False
    rt: Optional[float] = None
    congruent: Optional[bool] = None
    stimulus: Optional[str] = None


class SessionIn(BaseModel):
    patient_id: int
    task_type: str
    level: Optional[int] = 1
    duration_sec: Optional[float] = 0
    trials: List[TrialIn] = []


class RegisterIn(BaseModel):
    username: str
    password: str
    name: str
    age: Optional[int] = None
    gender: Optional[str] = "未知"


class LoginIn(BaseModel):
    username: str
    password: str


class ReviewIn(BaseModel):
    status: str = "已审核"
    annotation: Optional[str] = ""


class ReportIn(BaseModel):
    title: str
    content: str


class UserIn(BaseModel):
    username: str
    password: str
    name: str
    role: str = "therapist"


TASK_TYPES = {"cpt", "gonogo", "stroop"}


@app.on_event("startup")
def _startup():
    db.init_db()
    _seed_default_users()


# ---------------------------------------------------------------- 默认账号
def _seed_default_users():
    with db.db() as conn:
        if conn.execute("SELECT COUNT(*) c FROM users").fetchone()["c"] > 0:
            return
        now = db.now_str()
        conn.execute(
            "INSERT INTO users (username, password_hash, role, name, created_at) VALUES (?,?,?,?,?)",
            ("admin", auth.hash_password("admin123"), "admin", "系统管理员", now),
        )
        conn.execute(
            "INSERT INTO users (username, password_hash, role, name, created_at) VALUES (?,?,?,?,?)",
            ("therapist", auth.hash_password("therapist123"), "therapist", "王康复师", now),
        )


# ---------------------------------------------------------------- helpers
def _patient_row(conn, pid):
    row = conn.execute(
        """SELECT p.*,
                  (SELECT COUNT(*) FROM sessions s WHERE s.patient_id = p.id) AS session_count,
                  (SELECT MAX(created_at) FROM sessions s WHERE s.patient_id = p.id) AS last_session_at,
                  (SELECT score FROM sessions s WHERE s.patient_id = p.id ORDER BY id DESC LIMIT 1) AS last_score,
                  (SELECT level FROM sessions s WHERE s.patient_id = p.id ORDER BY id DESC LIMIT 1) AS level
           FROM patients p WHERE p.id = ?""",
        (pid,),
    ).fetchone()
    if not row:
        raise HTTPException(404, "患者不存在")
    return dict(row)


def _own_patient_id(user, pid):
    """康复师/管理员可访问任意患者；患者仅能访问自己。"""
    if user["role"] in ("therapist", "admin"):
        return pid
    with db.db() as conn:
        row = conn.execute("SELECT id FROM patients WHERE user_id = ?", (user["id"],)).fetchone()
    if row and row["id"] == pid:
        return pid
    raise HTTPException(403, "无权访问该患者数据")


def _streak_days(sessions):
    dayset = {datetime.strptime(s["created_at"][:10], "%Y-%m-%d").date() for s in sessions}
    cur = date.today()
    if cur not in dayset:
        cur -= timedelta(days=1)
    streak = 0
    while cur in dayset:
        streak += 1
        cur -= timedelta(days=1)
    return streak


def _public_user(u):
    return {"id": u["id"], "username": u["username"], "role": u["role"], "name": u["name"]}


# ---------------------------------------------------------------- 认证
@app.post("/api/auth/register")
def register(body: RegisterIn):
    username = (body.username or "").strip()
    password = body.password or ""
    name = (body.name or "").strip()
    if len(username) < 2:
        raise HTTPException(400, "用户名至少 2 位")
    if not name:
        raise HTTPException(400, "姓名不能为空")
    if len(password) < 4:
        raise HTTPException(400, "密码至少 4 位")
    if body.age is not None and not (0 < body.age < 120):
        raise HTTPException(400, "年龄不合法")
    with db.db() as conn:
        if conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone():
            raise HTTPException(400, "该用户名已被注册")
        ph = auth.hash_password(password)
        cur = conn.execute(
            "INSERT INTO users (username, password_hash, role, name, created_at) VALUES (?,?,?,?,?)",
            (username, ph, "patient", name, db.now_str()),
        )
        uid = cur.lastrowid
        pcur = conn.execute(
            "INSERT INTO patients (name, age, gender, note, user_id, phone, created_at) VALUES (?,?,?,?,?,?,?)",
            (name, body.age, body.gender or "未知", "", uid, "", db.now_str()),
        )
        pid = pcur.lastrowid
        token = auth.make_token(uid, "patient")
        return {
            "token": token,
            "user": {"id": uid, "username": username, "role": "patient", "name": name},
            "patient_id": pid,
        }


@app.post("/api/auth/login")
def login(body: LoginIn):
    with db.db() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE username = ?", ((body.username or "").strip(),)
        ).fetchone()
        if not row or not auth.verify_password(body.password or "", row["password_hash"]):
            raise HTTPException(401, "用户名或密码错误")
        u = dict(row)
        token = auth.make_token(u["id"], u["role"])
        patient_id = None
        if u["role"] == "patient":
            p = conn.execute("SELECT id FROM patients WHERE user_id = ?", (u["id"],)).fetchone()
            patient_id = p["id"] if p else None
        return {"token": token, "user": _public_user(u), "patient_id": patient_id}


@app.get("/api/auth/me")
def me(user=Depends(auth.get_current_user)):
    with db.db() as conn:
        patient_id = None
        if user["role"] == "patient":
            p = conn.execute("SELECT id FROM patients WHERE user_id = ?", (user["id"],)).fetchone()
            patient_id = p["id"] if p else None
        return {"user": _public_user(user), "patient_id": patient_id}


# ---------------------------------------------------------------- 账号管理（管理员）
@app.get("/api/users")
def list_users(user=Depends(require_admin)):
    with db.db() as conn:
        rows = conn.execute(
            "SELECT id, username, role, name, created_at FROM users ORDER BY id ASC"
        ).fetchall()
    return {"items": [dict(r) for r in rows]}


@app.post("/api/users")
def create_user(body: UserIn, user=Depends(require_admin)):
    username = (body.username or "").strip()
    name = (body.name or "").strip()
    if len(username) < 2 or not name:
        raise HTTPException(400, "用户名和姓名不能为空")
    if len(body.password or "") < 4:
        raise HTTPException(400, "密码至少 4 位")
    if body.role not in ("therapist", "admin", "patient"):
        raise HTTPException(400, "角色不合法")
    with db.db() as conn:
        if conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone():
            raise HTTPException(400, "该用户名已被注册")
        ph = auth.hash_password(body.password)
        cur = conn.execute(
            "INSERT INTO users (username, password_hash, role, name, created_at) VALUES (?,?,?,?,?)",
            (username, ph, body.role, name, db.now_str()),
        )
        return {"id": cur.lastrowid, "username": username, "role": body.role, "name": name}


# ---------------------------------------------------------------- meta
@app.get("/api/health")
def health():
    return {"status": "ok", "time": db.now_str()}


@app.get("/api/overview")
def overview(user=Depends(require_therapist)):
    with db.db() as conn:
        total_patients = conn.execute("SELECT COUNT(*) c FROM patients").fetchone()["c"]
        total_sessions = conn.execute("SELECT COUNT(*) c FROM sessions").fetchone()["c"]
        today = date.today().strftime("%Y-%m-%d")
        today_sessions = conn.execute(
            "SELECT COUNT(*) c FROM sessions WHERE created_at LIKE ?", (today + "%",)
        ).fetchone()["c"]
        pending = conn.execute(
            "SELECT COUNT(*) c FROM materials WHERE status = '待审核'"
        ).fetchone()["c"]
        avg = conn.execute("SELECT AVG(score) a FROM sessions").fetchone()["a"] or 0
    return {
        "total_patients": total_patients,
        "total_sessions": total_sessions,
        "today_sessions": today_sessions,
        "pending_materials": pending,
        "avg_score": round(avg, 1),
    }


@app.get("/api/tasks")
def task_meta(user=Depends(auth.get_current_user)):
    return {
        "items": [
            {
                "type": "cpt",
                "name": scoring.TASK_NAMES["cpt"],
                "short": "持续注意",
                "desc": "屏幕会快速闪现字母，看到目标字母 X 时立刻按空格，其余字母不反应。",
                "trials": 40,
                "minutes": 1,
            },
            {
                "type": "gonogo",
                "name": scoring.TASK_NAMES["gonogo"],
                "short": "反应抑制",
                "desc": "出现绿色圆形时按空格，出现红色方块时保持不动，训练冲动抑制。",
                "trials": 32,
                "minutes": 1,
            },
            {
                "type": "stroop",
                "name": scoring.TASK_NAMES["stroop"],
                "short": "干扰抑制",
                "desc": "忽略字义，选择文字显示的颜色。例如“红”字用绿色显示时，选“绿”。",
                "trials": 32,
                "minutes": 2,
            },
        ]
    }


# ---------------------------------------------------------------- patients
@app.get("/api/patients")
def list_patients(user=Depends(require_therapist)):
    with db.db() as conn:
        rows = conn.execute(
            """SELECT p.*,
                      (SELECT COUNT(*) FROM sessions s WHERE s.patient_id = p.id) AS session_count,
                      (SELECT MAX(created_at) FROM sessions s WHERE s.patient_id = p.id) AS last_session_at,
                      (SELECT score FROM sessions s WHERE s.patient_id = p.id ORDER BY id DESC LIMIT 1) AS last_score,
                      (SELECT level FROM sessions s WHERE s.patient_id = p.id ORDER BY id DESC LIMIT 1) AS level,
                      (SELECT COUNT(*) FROM materials m WHERE m.patient_id = p.id AND m.status = '待审核') AS pending_materials
               FROM patients p ORDER BY p.id DESC"""
        ).fetchall()
    return {"items": [dict(r) for r in rows]}


@app.post("/api/patients")
def create_patient(body: PatientIn, user=Depends(require_therapist)):
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(400, "姓名不能为空")
    if body.age is not None and not (0 < body.age < 120):
        raise HTTPException(400, "年龄不合法")
    with db.db() as conn:
        cur = conn.execute(
            "INSERT INTO patients (name, age, gender, phone, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (name, body.age, body.gender or "未知", body.phone or "", body.note or "", db.now_str()),
        )
        pid = cur.lastrowid
        return _patient_row(conn, pid)


@app.get("/api/patients/{pid}")
def get_patient(pid: int, user=Depends(auth.get_current_user)):
    _own_patient_id(user, pid)
    with db.db() as conn:
        return _patient_row(conn, pid)


@app.delete("/api/patients/{pid}")
def delete_patient(pid: int, user=Depends(require_therapist)):
    with db.db() as conn:
        _patient_row(conn, pid)
        conn.execute("DELETE FROM patients WHERE id = ?", (pid,))
    return {"ok": True}


# ---------------------------------------------------------------- sessions
@app.post("/api/sessions")
def create_session(body: SessionIn, user=Depends(auth.get_current_user)):
    _own_patient_id(user, body.patient_id)
    if body.task_type not in TASK_TYPES:
        raise HTTPException(400, "未知任务类型")
    if not body.trials:
        raise HTTPException(400, "试次数据为空")

    trials = [t.dict() for t in body.trials]
    try:
        m = scoring.compute(body.task_type, trials)
    except ValueError as exc:
        raise HTTPException(400, str(exc))

    with db.db() as conn:
        _patient_row(conn, body.patient_id)
        prev = conn.execute(
            "SELECT level FROM sessions WHERE patient_id = ? ORDER BY id DESC LIMIT 1",
            (body.patient_id,),
        ).fetchone()
        prev_level = body.level if body.level else (prev["level"] if prev else 1)
        nxt = scoring.next_level(prev_level, m["score"])

        cur = conn.execute(
            """INSERT INTO sessions
               (patient_id, task_type, level, duration_sec, total_trials, hits, misses,
                false_alarms, correct_rejections, mean_rt, rt_sd, accuracy, score, detail, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                body.patient_id, body.task_type, prev_level, body.duration_sec or 0,
                m["total_trials"], m["hits"], m["misses"], m["false_alarms"],
                m["correct_rejections"], m["mean_rt"], m["rt_sd"], m["accuracy"],
                m["score"], json.dumps(m.get("extra", {}), ensure_ascii=False),
                db.now_str(),
            ),
        )
        sid = cur.lastrowid
        row = conn.execute("SELECT * FROM sessions WHERE id = ?", (sid,)).fetchone()

    result = dict(row)
    result["detail"] = json.loads(result["detail"] or "{}")
    result["next_level"] = nxt
    result["comment"] = scoring.score_comment(m["score"])
    return result


@app.get("/api/patients/{pid}/sessions")
def list_sessions(pid: int, task_type: Optional[str] = None, limit: int = 50,
                  user=Depends(auth.get_current_user)):
    _own_patient_id(user, pid)
    with db.db() as conn:
        _patient_row(conn, pid)
        sql = "SELECT * FROM sessions WHERE patient_id = ?"
        args = [pid]
        if task_type:
            sql += " AND task_type = ?"
            args.append(task_type)
        sql += " ORDER BY id DESC LIMIT ?"
        args.append(max(1, min(200, limit)))
        rows = conn.execute(sql, args).fetchall()
    items = []
    for r in rows:
        d = dict(r)
        d["detail"] = json.loads(d["detail"] or "{}")
        items.append(d)
    return {"items": items}


# ---------------------------------------------------------------- stats & plan
@app.get("/api/patients/{pid}/stats")
def patient_stats(pid: int, user=Depends(auth.get_current_user)):
    _own_patient_id(user, pid)
    with db.db() as conn:
        patient = _patient_row(conn, pid)
        rows = [dict(r) for r in conn.execute(
            "SELECT * FROM sessions WHERE patient_id = ? ORDER BY id ASC", (pid,)
        ).fetchall()]
        agg = [dict(r) for r in conn.execute(
            """SELECT task_type, COUNT(*) AS n, AVG(score) AS avg_score, MAX(score) AS best
               FROM sessions WHERE patient_id = ? GROUP BY task_type""",
            (pid,),
        ).fetchall()]

    if rows:
        scores = [r["score"] for r in rows]
        avg_score = round(sum(scores) / len(scores), 1)
        best_score = round(max(scores), 1)
        latest = rows[-1]
        level = latest["level"] or 1
        recommended = scoring.next_level(level, latest["score"])
        focus = min(agg, key=lambda x: x["avg_score"])["task_type"]
        trend = [
            {"date": r["created_at"][:10], "score": r["score"],
             "task_type": r["task_type"], "level": r["level"]}
            for r in rows[-12:]
        ]
    else:
        avg_score = 0
        best_score = 0
        level = 1
        recommended = 1
        focus = "cpt"
        trend = []

    for a in agg:
        a["avg_score"] = round(a["avg_score"], 1)
        a["name"] = scoring.TASK_SHORT.get(a["task_type"], a["task_type"])

    return {
        "patient": patient,
        "total_sessions": len(rows),
        "avg_score": avg_score,
        "best_score": best_score,
        "streak_days": _streak_days(rows),
        "level": level,
        "level_label": scoring.LEVEL_LABELS.get(level, "L1 · 入门"),
        "trend": trend,
        "by_task": agg,
        "plan": {
            "focus": focus,
            "focus_name": scoring.TASK_NAMES.get(focus, focus),
            "level": recommended,
            "level_label": scoring.LEVEL_LABELS.get(recommended, "L1 · 入门"),
            "suggestions": scoring.PLAN_TIPS.get(focus, []) + scoring.GENERAL_TIPS,
            "frequency": "每周 3-5 次，每次 15-20 分钟",
            "review": "每 2 周复评；连续 3 次得分 ≥ 85 可提升难度",
        },
    }


# ---------------------------------------------------------------- 资料（患者提交 / 康复师审核）
@app.post("/api/patients/{pid}/materials")
async def create_material(
    pid: int,
    title: str = Form(...),
    category: str = Form("其他"),
    content: str = Form(""),
    file: Optional[UploadFile] = File(None),
    user=Depends(auth.get_current_user),
):
    _own_patient_id(user, pid)
    if not (title or "").strip():
        raise HTTPException(400, "标题不能为空")

    file_name, file_path = "", ""
    if file is not None and file.filename:
        safe = os.path.basename(file.filename)
        stored = f"{pid}_{int(time.time() * 1000)}_{safe}"
        dest = os.path.join(UPLOAD_DIR, stored)
        with open(dest, "wb") as f:
            f.write(await file.read())
        file_name = safe
        file_path = "/uploads/" + stored

    with db.db() as conn:
        _patient_row(conn, pid)
        cur = conn.execute(
            """INSERT INTO materials (patient_id, category, title, content, file_name, file_path, status, annotation, created_at)
               VALUES (?, ?, ?, ?, ?, ?, '待审核', '', ?)""",
            (pid, (category or "其他").strip(), title.strip(), content or "", file_name, file_path, db.now_str()),
        )
        row = conn.execute("SELECT * FROM materials WHERE id = ?", (cur.lastrowid,)).fetchone()
    return dict(row)


@app.get("/api/patients/{pid}/materials")
def list_materials(pid: int, user=Depends(auth.get_current_user)):
    _own_patient_id(user, pid)
    with db.db() as conn:
        _patient_row(conn, pid)
        rows = conn.execute(
            "SELECT * FROM materials WHERE patient_id = ? ORDER BY id DESC", (pid,)
        ).fetchall()
    return {"items": [dict(r) for r in rows]}


@app.post("/api/materials/{mid}/review")
def review_material(mid: int, body: ReviewIn, user=Depends(require_therapist)):
    with db.db() as conn:
        row = conn.execute("SELECT id FROM materials WHERE id = ?", (mid,)).fetchone()
        if not row:
            raise HTTPException(404, "资料不存在")
        conn.execute(
            "UPDATE materials SET status = ?, annotation = ? WHERE id = ?",
            (body.status, body.annotation or "", mid),
        )
    return {"ok": True}


@app.delete("/api/materials/{mid}")
def delete_material(mid: int, user=Depends(auth.get_current_user)):
    with db.db() as conn:
        row = conn.execute("SELECT * FROM materials WHERE id = ?", (mid,)).fetchone()
        if not row:
            raise HTTPException(404, "资料不存在")
        _own_patient_id(user, row["patient_id"])
        if row["file_path"]:
            fp = os.path.join(db.DATA_DIR, row["file_path"].lstrip("/").replace("/", os.sep))
            if os.path.exists(fp):
                os.remove(fp)
        conn.execute("DELETE FROM materials WHERE id = ?", (mid,))
    return {"ok": True}


# ---------------------------------------------------------------- 评估报告
@app.get("/api/patients/{pid}/reports")
def list_reports(pid: int, user=Depends(auth.get_current_user)):
    _own_patient_id(user, pid)
    with db.db() as conn:
        _patient_row(conn, pid)
        rows = conn.execute(
            """SELECT r.*, u.name AS therapist_name
               FROM reports r LEFT JOIN users u ON u.id = r.therapist_id
               WHERE r.patient_id = ? ORDER BY r.id DESC""",
            (pid,),
        ).fetchall()
    return {"items": [dict(r) for r in rows]}


@app.post("/api/patients/{pid}/reports")
def create_report(pid: int, body: ReportIn, user=Depends(require_therapist)):
    if not (body.title or "").strip() or not (body.content or "").strip():
        raise HTTPException(400, "标题和内容不能为空")
    with db.db() as conn:
        _patient_row(conn, pid)
        now = db.now_str()
        cur = conn.execute(
            "INSERT INTO reports (patient_id, therapist_id, title, content, created_at, updated_at) VALUES (?,?,?,?,?,?)",
            (pid, user["id"], body.title.strip(), body.content.strip(), now, now),
        )
        row = conn.execute(
            """SELECT r.*, u.name AS therapist_name FROM reports r
               LEFT JOIN users u ON u.id = r.therapist_id WHERE r.id = ?""",
            (cur.lastrowid,),
        ).fetchone()
    return dict(row)


@app.put("/api/reports/{rid}")
def update_report(rid: int, body: ReportIn, user=Depends(require_therapist)):
    if not (body.title or "").strip() or not (body.content or "").strip():
        raise HTTPException(400, "标题和内容不能为空")
    with db.db() as conn:
        row = conn.execute("SELECT id FROM reports WHERE id = ?", (rid,)).fetchone()
        if not row:
            raise HTTPException(404, "报告不存在")
        conn.execute(
            "UPDATE reports SET title = ?, content = ?, updated_at = ? WHERE id = ?",
            (body.title.strip(), body.content.strip(), db.now_str(), rid),
        )
        out = conn.execute(
            """SELECT r.*, u.name AS therapist_name FROM reports r
               LEFT JOIN users u ON u.id = r.therapist_id WHERE r.id = ?""",
            (rid,),
        ).fetchone()
    return dict(out)


@app.delete("/api/reports/{rid}")
def delete_report(rid: int, user=Depends(require_therapist)):
    with db.db() as conn:
        if not conn.execute("SELECT id FROM reports WHERE id = ?", (rid,)).fetchone():
            raise HTTPException(404, "报告不存在")
        conn.execute("DELETE FROM reports WHERE id = ?", (rid,))
    return {"ok": True}


# ---------------------------------------------------------------- demo seed
DEMO_SESSIONS = [
    (14, "cpt",    1, 52.0, 0.72, 612, 158),
    (12, "gonogo", 1, 57.5, 0.76, 588, 142),
    (10, "cpt",    1, 60.0, 0.80, 560, 130),
    (8,  "stroop", 2, 65.0, 0.84, 742, 168),
    (6,  "cpt",    2, 69.5, 0.87, 512, 112),
    (4,  "gonogo", 2, 74.0, 0.90, 505, 104),
    (2,  "stroop", 3, 78.5, 0.92, 688, 138),
    (1,  "cpt",    3, 83.0, 0.94, 470, 92),
]


def _ensure_demo_user(conn, pid):
    row = conn.execute("SELECT id FROM users WHERE username = 'patient'").fetchone()
    if row:
        uid = row["id"]
    else:
        cur = conn.execute(
            "INSERT INTO users (username, password_hash, role, name, created_at) VALUES (?,?,?,?,?)",
            ("patient", auth.hash_password("patient123"), "patient", "李明", db.now_str()),
        )
        uid = cur.lastrowid
    conn.execute("UPDATE patients SET user_id = ? WHERE id = ?", (uid, pid))


def _ensure_demo_materials(conn, pid):
    if conn.execute("SELECT COUNT(*) c FROM materials WHERE patient_id = ?", (pid,)).fetchone()["c"] > 0:
        return
    now = db.now_str()
    conn.execute(
        "INSERT INTO materials (patient_id, category, title, content, file_name, file_path, status, annotation, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (pid, "量表测评", "初诊评估量表（SNAP-IV）", "家长填写：注意力不集中 8/9 项阳性，多动/冲动 6/9 项阳性。", "", "", "待审核", "", now),
    )
    conn.execute(
        "INSERT INTO materials (patient_id, category, title, content, file_name, file_path, status, annotation, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (pid, "病史资料", "老师观察记录", "上课频繁走神、作业拖拉，成绩中下。", "", "", "已审核", "与家长反馈一致，建议重点训练持续注意力", now),
    )


@app.post("/api/demo/seed")
def seed_demo(user=Depends(require_therapist)):
    with db.db() as conn:
        existing = conn.execute(
            "SELECT id FROM patients WHERE note LIKE '[DEMO]%' ORDER BY id LIMIT 1"
        ).fetchone()
        if existing:
            pid = existing["id"]
            _ensure_demo_user(conn, pid)
            _ensure_demo_materials(conn, pid)
            return {"created": False, "patient_id": pid, "message": "演示数据已存在"}

        cur = conn.execute(
            "INSERT INTO patients (name, age, gender, note, created_at) VALUES (?, ?, ?, ?, ?)",
            ("演示患者 · 李明", 9, "男", "[DEMO] 注意力不集中、易分心（系统演示数据）", db.now_str()),
        )
        pid = cur.lastrowid

        for days_ago, task, level, score, acc, rt, sd in DEMO_SESSIONS:
            when = (datetime.now() - timedelta(days=days_ago)).strftime("%Y-%m-%d %H:%M:%S")
            if task == "stroop":
                total = 32
                hits = round(total * acc)
                misses = total - hits
                fa, cr = 0, 0
            else:
                total, targets, nontargets = 40, 8, 32
                hits = round(targets * min(0.98, acc + 0.05))
                misses = targets - hits
                fa = round(nontargets * (1 - acc) * 0.6)
                cr = nontargets - fa
            conn.execute(
                """INSERT INTO sessions
                   (patient_id, task_type, level, duration_sec, total_trials, hits, misses,
                    false_alarms, correct_rejections, mean_rt, rt_sd, accuracy, score, detail, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (pid, task, level, 60, total, hits, misses, fa, cr,
                 rt, sd, acc, score, "{}", when),
            )
        _ensure_demo_user(conn, pid)
        _ensure_demo_materials(conn, pid)
        return {"created": True, "patient_id": pid, "message": "演示数据已创建（患者账号 patient / patient123）"}


# ---------------------------------------------------------------- static
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
