"""认证与鉴权：密码哈希、token 签发/校验、FastAPI 依赖。

纯标准库实现（hashlib + hmac + base64），零额外依赖，方便离线部署。
"""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

SECRET_KEY = os.environ.get("AR_SECRET", "attention-rehab-dev-secret-2026")
TOKEN_TTL = 60 * 60 * 24 * 7  # 7 天
PBKDF2_ITER = 120_000

_bearer = HTTPBearer(auto_error=False)


# ---------------------------------------------------------------- 密码哈希
def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ITER)
    return f"pbkdf2_sha256${PBKDF2_ITER}${salt}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, iters, salt, hex_dk = stored.split("$")
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), int(iters))
        return hmac.compare_digest(dk.hex(), hex_dk)
    except Exception:
        return False


# ---------------------------------------------------------------- token
def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("utf-8").rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def make_token(user_id: int, role: str) -> str:
    payload = {"uid": user_id, "role": role, "exp": int(time.time()) + TOKEN_TTL}
    body = _b64(json.dumps(payload).encode("utf-8"))
    sig = _b64(hmac.new(SECRET_KEY.encode("utf-8"), body.encode("utf-8"), hashlib.sha256).digest())
    return f"{body}.{sig}"


def verify_token(token: str):
    try:
        body, sig = token.split(".", 1)
        expected = _b64(hmac.new(SECRET_KEY.encode("utf-8"), body.encode("utf-8"), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        payload = json.loads(_unb64(body).decode("utf-8"))
        if int(payload.get("exp", 0)) < time.time():
            return None
        return payload
    except Exception:
        return None


# ---------------------------------------------------------------- 依赖
def get_current_user(cred: HTTPAuthorizationCredentials = Depends(_bearer)):
    if cred is None or not cred.credentials:
        raise HTTPException(401, "未登录")
    payload = verify_token(cred.credentials)
    if not payload:
        raise HTTPException(401, "登录已过期，请重新登录")
    from . import db
    with db.db() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (payload["uid"],)).fetchone()
    if not row:
        raise HTTPException(401, "账号不存在")
    return dict(row)


def require_role(*roles):
    def _dep(user=Depends(get_current_user)):
        if user["role"] not in roles:
            raise HTTPException(403, "没有权限执行此操作")
        return user
    return _dep
