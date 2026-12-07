"""FastAPI backend for the Event Services Marketplace (read-only endpoints + AI Q&A).

Run locally:
    uvicorn api:app --reload

Needs in .env: DATABASE_URL_READONLY, OPENAI_API_KEY, OPENAI_MODEL
Optional in .env: CORS_ORIGINS (comma-separated, defaults to localhost:5173 and localhost:3000)
"""
from contextlib import asynccontextmanager
from datetime import date
import os
from typing import Literal, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, Field

import nl_query as nlq

load_dotenv()

READONLY_URL = os.getenv("DATABASE_URL_READONLY")
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",")
    if o.strip()
]

pool: Optional[ConnectionPool] = None
openai_client: Optional[OpenAI] = None
cached_schema: Optional[str] = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Open the DB connection pool on startup and close it cleanly on shutdown."""
    global pool, openai_client, cached_schema
    if not READONLY_URL:
        raise RuntimeError("Missing DATABASE_URL_READONLY in .env")

    pool = ConnectionPool(
        conninfo=READONLY_URL,
        min_size=1,
        max_size=5,
        kwargs={"row_factory": dict_row},
        open=False,
    )
    pool.open()

    with pool.connection() as conn:
        cached_schema = nlq.get_schema_text(conn)

    if os.getenv("OPENAI_API_KEY"):
        openai_client = OpenAI()

    try:
        yield
    finally:
        pool.close()


app = FastAPI(title="Event Services Marketplace API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AskRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=500)
    strategy: Literal["zero_shot", "single_domain", "cross_domain"] = "single_domain"
    use_notes: bool = True


@app.get("/health")
def health():
    with pool.connection() as conn:
        conn.execute("SELECT 1").fetchone()
    return {"status": "ok"}


@app.get("/categories")
def list_categories():
    with pool.connection() as conn:
        rows = conn.execute("SELECT id, name FROM categories ORDER BY name").fetchall()
    return rows


@app.get("/vendors")
def list_vendors(
    category: Optional[str] = None,
    city: Optional[str] = None,
    county: Optional[str] = None,
    q: Optional[str] = None,
    guests: Optional[int] = Query(default=None, ge=1),
    event_date: Optional[date] = Query(default=None, alias="date"),
    min_price: Optional[float] = Query(default=None, ge=0),
    max_price: Optional[float] = Query(default=None, ge=0),
    sort: Literal["rating", "price_asc", "price_desc", "name"] = "rating",
    limit: int = Query(default=12, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
):
    """Search and filter vendors.

    'starting_price' is the cheapest main (non-add-on) service that fits `guests`,
    with per_person prices multiplied by `guests` when `guests` is provided.
    """
    params = {
        "category": category,
        "city": city,
        "county": county,
        "q": f"%{q.strip()}%" if q and q.strip() else None,
        "guests": guests,
        "event_date": event_date,
        "min_price": min_price,
        "max_price": max_price,
        "limit": limit,
        "offset": offset,
    }

    where_clauses = []
    if category:
        where_clauses.append("LOWER(c.name) = LOWER(%(category)s)")
    if city:
        where_clauses.append("v.city ILIKE %(city)s")
    if county:
        where_clauses.append("v.county ILIKE %(county)s")
    if params["q"]:
        where_clauses.append(
            "(v.name ILIKE %(q)s OR v.description ILIKE %(q)s OR v.city ILIKE %(q)s)"
        )
    if event_date:
        where_clauses.append(
            "EXISTS (SELECT 1 FROM availability a "
            "WHERE a.vendor_id = v.id AND a.date = %(event_date)s AND a.is_booked = false)"
        )
    if guests is not None:
        where_clauses.append("sp.starting_price IS NOT NULL")
    if min_price is not None:
        where_clauses.append("sp.starting_price >= %(min_price)s")
    if max_price is not None:
        where_clauses.append("sp.starting_price <= %(max_price)s")

    where_sql = ("WHERE " + " AND ".join(where_clauses)) if where_clauses else ""

    order_map = {
        "rating": "vr.avg_rating DESC NULLS LAST, vr.review_count DESC NULLS LAST, v.name ASC",
        "price_asc": "sp.starting_price ASC NULLS LAST, v.name ASC",
        "price_desc": "sp.starting_price DESC NULLS LAST, v.name ASC",
        "name": "v.name ASC",
    }
    order_sql = order_map[sort]

    base_from = """
        FROM vendors v
        JOIN categories c ON c.id = v.category_id
        LEFT JOIN vendor_ratings vr ON vr.vendor_id = v.id
        LEFT JOIN LATERAL (
            SELECT
                CASE
                    WHEN s.price_unit = 'per_person' AND CAST(%(guests)s AS INT) IS NOT NULL
                    THEN s.base_price * CAST(%(guests)s AS INT)
                    ELSE s.base_price
                END AS starting_price,
                s.price_unit AS starting_price_unit,
                s.name AS starting_service_name
            FROM services s
            WHERE s.vendor_id = v.id
              AND s.is_add_on = false
              AND (CAST(%(guests)s AS INT) IS NULL OR s.min_guests IS NULL OR s.min_guests <= CAST(%(guests)s AS INT))
              AND (CAST(%(guests)s AS INT) IS NULL OR s.max_guests IS NULL OR s.max_guests >= CAST(%(guests)s AS INT))
            ORDER BY
                CASE
                    WHEN s.price_unit = 'per_person' AND CAST(%(guests)s AS INT) IS NOT NULL
                    THEN s.base_price * CAST(%(guests)s AS INT)
                    ELSE s.base_price
                END ASC
            LIMIT 1
        ) sp ON true
    """

    count_sql = f"SELECT COUNT(*) AS total {base_from} {where_sql}"
    items_sql = f"""
        SELECT
            v.id,
            v.name,
            c.name AS category,
            v.description,
            v.city,
            v.county,
            vr.avg_rating,
            COALESCE(vr.review_count, 0) AS review_count,
            sp.starting_price,
            sp.starting_price_unit,
            sp.starting_service_name
        {base_from}
        {where_sql}
        ORDER BY {order_sql}
        LIMIT %(limit)s OFFSET %(offset)s
    """

    with pool.connection() as conn:
        total = conn.execute(count_sql, params).fetchone()["total"]
        items = conn.execute(items_sql, params).fetchall()

    return {"items": items, "total": total, "limit": limit, "offset": offset}


@app.get("/vendors/{vendor_id}")
def get_vendor(vendor_id: int):
    with pool.connection() as conn:
        vendor = conn.execute(
            """
            SELECT v.id, v.name, c.name AS category, v.description,
                   v.city, v.county, v.email, v.phone,
                   vr.avg_rating, COALESCE(vr.review_count, 0) AS review_count
            FROM vendors v
            JOIN categories c ON c.id = v.category_id
            LEFT JOIN vendor_ratings vr ON vr.vendor_id = v.id
            WHERE v.id = %s
            """,
            (vendor_id,),
        ).fetchone()

        if not vendor:
            raise HTTPException(status_code=404, detail="Vendor not found")

        services = conn.execute(
            """
            SELECT id, name, description, base_price, price_unit,
                   min_guests, max_guests, is_add_on
            FROM services
            WHERE vendor_id = %s
            ORDER BY is_add_on ASC, base_price ASC
            """,
            (vendor_id,),
        ).fetchall()

        reviews = conn.execute(
            """
            SELECT r.id,
                   c.first_name || ' ' || LEFT(c.last_name, 1) || '.' AS reviewer,
                   r.rating, r.comment, r.created_at
            FROM reviews r
            JOIN clients c ON c.id = r.client_id
            WHERE r.vendor_id = %s
            ORDER BY r.created_at DESC, r.id DESC
            LIMIT 10
            """,
            (vendor_id,),
        ).fetchall()

        free_dates = conn.execute(
            """
            SELECT date
            FROM availability
            WHERE vendor_id = %s AND date >= CURRENT_DATE AND is_booked = false
            ORDER BY date ASC
            LIMIT 10
            """,
            (vendor_id,),
        ).fetchall()

    return {
        "vendor": vendor,
        "services": services,
        "reviews": reviews,
        "next_free_dates": [r["date"] for r in free_dates],
    }


@app.post("/ask")
def ask_ai(body: AskRequest):
    if not openai_client or not nlq.SQL_MODEL:
        raise HTTPException(status_code=503, detail="OpenAI is not configured in .env")

    with pool.connection() as conn:
        entry, answer, usage = nlq.ask(
            openai_client,
            conn,
            cached_schema,
            body.question,
            body.strategy,
            body.use_notes,
        )

    return {
        "answer": answer,
        "sql": entry["sql"],
        "success": entry["success"],
        "row_count": entry.get("row_count", 0),
        "error": entry["error"],
        "prompt_tokens": usage.prompt,
        "completion_tokens": usage.completion,
        "est_cost_usd": round(usage.cost(), 6),
    }