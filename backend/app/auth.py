"""Accounts. Supabase Auth handles passwords; this server checks each session with Supabase.

Every account picks one display name (for a school, the school's name). Requests, listings
and credits belong to that name. An admin is an account whose Supabase app_metadata has
"role": "admin", which only the project owner can set.
"""
import hashlib
import json
import os
import time
import unicodedata
import urllib.error
import urllib.request

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from app.store import IntegrityError, db

CACHE_SECONDS = 60
RESERVED_STARTS = ("sample", "demo", "edu-ex", "eduex")
RESERVED_NAMES = ("admin", "administrator")
_cache: dict = {}  # hash of token -> (account, expiry)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class User(BaseModel):
    id: str
    email: str
    name: str | None
    is_admin: bool


def settings():
    return os.getenv("SUPABASE_URL", "").strip().rstrip("/"), os.getenv("SUPABASE_ANON_KEY", "").strip()


def fetch_account(token: str):
    """Asks Supabase who owns this session. Returns None if the session is not valid."""
    url, key = settings()
    if not url or not key:
        raise HTTPException(503, "Accounts are not set up on the server yet.")
    request = urllib.request.Request(f"{url}/auth/v1/user", headers={"apikey": key, "Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        if error.code in (401, 403):
            return None
        raise HTTPException(503, "Could not check your login. Try again shortly.")
    except (urllib.error.URLError, TimeoutError, ValueError):
        raise HTTPException(503, "Could not check your login. Try again shortly.")


def current_user(authorization: str = Header(default="")) -> User:
    scheme, _, token = authorization.partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not token or len(token) > 4000 or not token.isascii():
        raise HTTPException(401, "Please log in.")
    key, now = hashlib.sha256(token.encode()).hexdigest(), time.time()
    cached = _cache.get(key)
    if cached and cached[1] > now:
        account = cached[0]
    else:
        account = fetch_account(token)
        if not account or not account.get("id"):
            raise HTTPException(401, "Your session ended. Please log in again.")
        if len(_cache) > 1000:
            _cache.clear()
        _cache[key] = (account, now + CACHE_SECONDS)
    with db() as con:
        row = con.execute("SELECT name FROM profiles WHERE user_id=?", (account["id"],)).fetchone()
    return User(id=account["id"], email=account.get("email") or "", name=row["name"] if row else None,
                is_admin=(account.get("app_metadata") or {}).get("role") == "admin")


def require_user(user: User = Depends(current_user)) -> User:
    if not user.name:
        raise HTTPException(403, "Choose your display name on the Account page first.")
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if not user.is_admin:
        raise HTTPException(403, "Only an admin can do this.")
    return user


class Profile(BaseModel):
    name: str = Field(min_length=2, max_length=60)


@router.get("/me")
def me(user: User = Depends(current_user)):
    return user


@router.post("/profile", status_code=201)
def create_profile(body: Profile, user: User = Depends(current_user)):
    name = " ".join(unicodedata.normalize("NFKC", body.name).split())
    # Invisible characters could be used to copy another account's name.
    if len(name) < 2 or any(unicodedata.category(c).startswith("C") for c in name):
        raise HTTPException(422, "Use at least 2 visible characters.")
    key = name.casefold()  # the app treats names that match this way as the same person
    if name.casefold().startswith(RESERVED_STARTS) or name.casefold() in RESERVED_NAMES:
        raise HTTPException(409, "That name is reserved. Choose another.")
    if user.name:
        raise HTTPException(409, "Your display name is already set.")
    try:
        with db(lock=True) as con:
            # Names used before accounts existed cannot be claimed along with their credits.
            for table, column in (("requests", "requester"), ("listings", "donor"), ("orders", "buyer"),
                                  ("grants", '"user"')):
                if con.execute(f"SELECT 1 FROM {table} WHERE lower({column})=lower(?) LIMIT 1", (name,)).fetchone():
                    raise HTTPException(409, "That name is taken. Choose another.")
            con.execute("INSERT INTO profiles(user_id, name, name_key) VALUES(?,?,?)", (user.id, name, key))
    except IntegrityError:
        raise HTTPException(409, "That name is taken. Choose another.")
    return user.model_copy(update={"name": name})
