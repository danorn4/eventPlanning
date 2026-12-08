"""Supabase Auth verification and client lookup for FastAPI."""
import os
import httpx
from fastapi import Header, HTTPException

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")


def verify_supabase_token(authorization: str | None) -> dict:
    """Validate a Bearer token against Supabase Auth and return the auth user payload."""
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        raise HTTPException(
            status_code=500,
            detail="SUPABASE_URL and SUPABASE_ANON_KEY must be set in .env",
        )

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")

    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    try:
        res = httpx.get(
            f"{SUPABASE_URL}/auth/v1/user",
            headers={
                "Authorization": f"Bearer {token}",
                "apikey": SUPABASE_ANON_KEY,
            },
            timeout=5.0,
        )
    except httpx.RequestError:
        raise HTTPException(status_code=503, detail="Could not reach auth service")

    if res.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid or expired session")

    return res.json()


def get_or_create_client(conn, auth_user: dict) -> dict:
    """Find the clients row for this Supabase user, creating one on first login."""
    auth_uid = auth_user["id"]
    email = (auth_user.get("email") or "").strip().lower()
    meta = auth_user.get("user_metadata") or {}

    client = conn.execute(
        "SELECT id, first_name, last_name, email FROM clients WHERE auth_user_id = %s",
        (auth_uid,),
    ).fetchone()
    if client:
        return client

    # If a seeded/existing client already has this email, link it
    if email:
        existing = conn.execute(
            "SELECT id, first_name, last_name, email FROM clients WHERE LOWER(email) = %s",
            (email,),
        ).fetchone()
        if existing:
            conn.execute(
                "UPDATE clients SET auth_user_id = %s WHERE id = %s",
                (auth_uid, existing["id"]),
            )
            conn.commit()
            return existing

    # Otherwise create a brand-new client profile
    first_name = (meta.get("first_name") or email.split("@")[0] or "Guest").strip()
    last_name = (meta.get("last_name") or "").strip()

    created = conn.execute(
        """
        INSERT INTO clients (auth_user_id, first_name, last_name, email)
        VALUES (%s, %s, %s, %s)
        RETURNING id, first_name, last_name, email
        """,
        (auth_uid, first_name, last_name, email),
    ).fetchone()
    conn.commit()
    return created