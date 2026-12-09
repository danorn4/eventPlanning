"""FastAPI backend for the Event Services Marketplace.

Run locally:
    uvicorn api:app --reload

Needs in .env: DATABASE_URL_READONLY, DATABASE_URL_APP, SUPABASE_URL, SUPABASE_ANON_KEY, OPENAI_API_KEY, OPENAI_MODEL
Optional in .env: CORS_ORIGINS (comma-separated, defaults to localhost:5173 and localhost:3000)
"""
from contextlib import asynccontextmanager
from datetime import date
import os
import secrets
import string
from typing import Literal, Optional
import math
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import json

from dotenv import load_dotenv
from psycopg import sql
load_dotenv()

from fastapi import Depends, FastAPI, Header, HTTPException, Query, params
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, Field

import auth as auth_utils
import nl_query as nlq

READONLY_URL = os.getenv("DATABASE_URL_READONLY")
APP_URL = os.getenv("DATABASE_URL_APP")
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",")
    if o.strip()
]

pool: Optional[ConnectionPool] = None
app_pool: Optional[ConnectionPool] = None
openai_client: Optional[OpenAI] = None
cached_schema: Optional[str] = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Open DB connection pools on startup and close them cleanly on shutdown."""
    global pool, app_pool, openai_client, cached_schema
    if not READONLY_URL:
        raise RuntimeError("Missing DATABASE_URL_READONLY in .env")
    if not APP_URL:
        raise RuntimeError("Missing DATABASE_URL_APP in .env")

    pool = ConnectionPool(
        conninfo=READONLY_URL,
        min_size=1,
        max_size=5,
        kwargs={"row_factory": dict_row},
        open=False,
    )
    pool.open()

    app_pool = ConnectionPool(
        conninfo=APP_URL,
        min_size=1,
        max_size=5,
        kwargs={"row_factory": dict_row},
        open=False,
    )
    app_pool.open()

    with pool.connection() as conn:
        cached_schema = nlq.get_schema_text(conn)

    if os.getenv("OPENAI_API_KEY"):
        openai_client = OpenAI()

    try:
        yield
    finally:
        pool.close()
        app_pool.close()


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


class EventCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    event_type: Literal["wedding", "birthday", "corporate", "anniversary", "graduation", "other"] = "wedding"
    event_date: date
    city: str = Field(..., min_length=2, max_length=80)
    county: Optional[str] = None
    guest_count: int = Field(..., ge=1, le=5000)
    budget: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = None
    client_id: int = Field(default=1, ge=1)


class EventUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    event_type: Literal["wedding", "birthday", "corporate", "anniversary", "graduation", "other"] = "wedding"
    event_date: date
    city: str = Field(..., min_length=2, max_length=80)
    county: Optional[str] = None
    guest_count: int = Field(..., ge=1, le=5000)
    budget: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = None


class BookingCreate(BaseModel):
    service_id: int = Field(..., ge=1)
    quantity: int = Field(default=1, ge=1, le=100)


class BoardCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    is_shared: bool = False
    client_id: int = Field(default=1, ge=1)


class BoardItemCreate(BaseModel):
    vendor_id: int = Field(..., ge=1)
    service_id: Optional[int] = Field(default=None, ge=1)
    image_url: Optional[str] = None
    note: Optional[str] = Field(default=None, max_length=300)


class ReviewCreate(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1000)

class VendorProfileUpsert(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    category_id: int = Field(..., ge=1)
    description: Optional[str] = Field(default=None, max_length=1000)
    city: str = Field(..., min_length=2, max_length=80)
    county: str = Field(..., min_length=2, max_length=80)
    email: Optional[str] = None
    phone: Optional[str] = None
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    service_radius_miles: int = Field(default=35, ge=1, le=500)


class ServiceUpsert(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=1000)
    base_price: Optional[float] = Field(default=None, ge=0)
    price_unit: Literal["flat", "per_hour", "per_person", "per_item"] = "flat"
    min_guests: Optional[int] = Field(default=None, ge=1)
    max_guests: Optional[int] = Field(default=None, ge=1)
    min_hours: Optional[int] = Field(default=None, ge=1)
    is_add_on: bool = False
    parent_service_id: Optional[int] = Field(default=None, ge=1)


class AvailabilityToggle(BaseModel):
    date: date
    is_booked: Optional[bool] = False  # False = Open, True = Blocked, None = Not scheduled


class AvailabilityBulk(BaseModel):
    start_date: date
    end_date: date
    weekdays: list[int] = Field(..., min_length=1)  # 0=Mon ... 6=Sun
    is_booked: Optional[bool] = False


def generate_confirmation_code() -> str:
    alphabet = string.ascii_uppercase + string.digits
    return "EVT-" + "".join(secrets.choice(alphabet) for _ in range(6))


def get_current_client(authorization: Optional[str] = Header(default=None)) -> dict:
    auth_user = auth_utils.verify_supabase_token(authorization)
    with app_pool.connection() as conn:
        return auth_utils.get_or_create_client(conn, auth_user)

def get_current_auth_user(authorization: Optional[str] = Header(default=None)) -> dict:
    return auth_utils.verify_supabase_token(authorization)


def get_current_vendor(auth_user: dict = Depends(get_current_auth_user)) -> dict:
    with app_pool.connection() as conn:
        vendor = conn.execute(
            "SELECT id, auth_user_id, name, category_id, city, county FROM vendors WHERE auth_user_id = %s",
            (auth_user["id"],),
        ).fetchone()
    if not vendor:
        raise HTTPException(status_code=404, detail="No vendor profile found for this account.")
    return vendor

def geocode_location(location_query: str) -> Optional[tuple[float, float]]:
    """Resolve a city/state/ZIP string to (lat, lng) via Nominatim."""
    q = (location_query or "").strip()
    if not q:
        return None
    params = urlencode({"q": q, "format": "json", "limit": 1, "countrycodes": "us"})
    req = Request(
        f"https://nominatim.openstreetmap.org/search?{params}",
        headers={"User-Agent": "EventServicesMarketplace/1.0"},
    )
    try:
        with urlopen(req, timeout=4) as resp:
            results = json.loads(resp.read().decode("utf-8"))
        if results:
            return float(results[0]["lat"]), float(results[0]["lon"])
    except Exception:
        return None
    return None

def _resolve_coordinates(
    city: str,
    county: str,
    latitude: Optional[float],
    longitude: Optional[float],
    state: str = "UT",
) -> tuple[Optional[float], Optional[float]]:
    if latitude is not None and longitude is not None:
        return latitude, longitude

    clean_city = (city or "").strip()
    clean_county = (county or "").strip()
    if clean_county.lower().endswith(" county"):
        clean_county = clean_county[:-7].strip()

    candidates: list[str] = []
    if clean_city and state:
        candidates.append(f"{clean_city}, {state}")
    if clean_city and clean_county and clean_county.lower() != clean_city.lower():
        candidates.append(f"{clean_city}, {clean_county} County, {state}")
    if clean_city:
        candidates.append(clean_city)

    # Deduplicate while preserving order
    seen = set()
    unique_candidates = [c for c in candidates if not (c.lower() in seen or seen.add(c.lower()))]

    for query in unique_candidates:
        params = urlencode({
            "q": query,
            "format": "json",
            "limit": 1,
            "countrycodes": "us",
        })
        req = Request(
            f"https://nominatim.openstreetmap.org/search?{params}",
            headers={
                "User-Agent": "UtahEventHub/1.0 (admin@utaheventhub.local)",
                "Accept": "application/json",
            },
        )
        try:
            with urlopen(req, timeout=6) as resp:
                results = json.loads(resp.read().decode("utf-8"))
            if results:
                return float(results[0]["lat"]), float(results[0]["lon"])
        except Exception as exc:
            print(f"  [WARN] Nominatim error for query '{query}': {exc}")

    return None, None

@app.get("/me")
def get_me(client: dict = Depends(get_current_client)):
    return client


@app.get("/health")
def health():
    with pool.connection() as conn:
        conn.execute("SELECT 1").fetchone()
    with app_pool.connection() as conn:
        conn.execute("SELECT 1").fetchone()
    return {"status": "ok"}


@app.get("/categories")
def list_categories():
    with pool.connection() as conn:
        rows = conn.execute("SELECT id, name FROM categories ORDER BY name").fetchall()
    return rows


HAVERSINE_MILES_SQL = """
ROUND((
  3958.8 * 2 * ASIN(SQRT(
    POWER(SIN(RADIANS(v.latitude - %(search_lat)s) / 2), 2) +
    COS(RADIANS(%(search_lat)s)) * COS(RADIANS(v.latitude)) *
    POWER(SIN(RADIANS(v.longitude - %(search_lng)s) / 2), 2)
  ))
)::numeric, 1)
"""


@app.get("/vendors")
@app.get("/vendors")
def list_vendors(
    q: Optional[str] = None,
    category: Optional[str] = None,
    county: Optional[str] = None,
    city: Optional[str] = None,
    location: Optional[str] = None,
    radius_miles: Optional[float] = Query(default=None, ge=1, le=500),
    lat: Optional[float] = Query(default=None, ge=-90, le=90),
    lng: Optional[float] = Query(default=None, ge=-180, le=180),
    date_str: Optional[date] = Query(default=None, alias="date"),
    guests: Optional[int] = Query(default=None, ge=1),
    max_price: Optional[float] = Query(default=None, ge=0),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    sort: Literal["rating", "price_asc", "price_desc", "name", "distance"] = "rating",
    limit: int = Query(default=12, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
):
    search_lat, search_lng = lat, lng
    if (search_lat is None or search_lng is None) and location:
        search_lat, search_lng = _resolve_coordinates(location, "", None, None)

    has_origin = search_lat is not None and search_lng is not None
    distance_expr = (
        f"CASE WHEN v.latitude IS NOT NULL AND v.longitude IS NOT NULL THEN {HAVERSINE_MILES_SQL} ELSE NULL END"
        if has_origin
        else "NULL::numeric"
    )

    conditions = ["1=1"]
    params: dict = {
        "search_lat": search_lat,
        "search_lng": search_lng,
        "radius_miles": radius_miles,
    }

    if q:
        conditions.append("(v.name ILIKE %(q)s OR v.description ILIKE %(q)s OR c.name ILIKE %(q)s)")
        params["q"] = f"%{q.strip()}%"
    if category:
        conditions.append("LOWER(c.name) = LOWER(%(category)s)")
        params["category"] = category.strip()
    if county:
        conditions.append("LOWER(v.county) = LOWER(%(county)s)")
        params["county"] = county.strip()
    if city:
        conditions.append("LOWER(v.city) = LOWER(%(city)s)")
        params["city"] = city.strip()

    if radius_miles is not None and has_origin:
        conditions.append("v.latitude IS NOT NULL AND v.longitude IS NOT NULL")
        conditions.append(
            f"""(
                (LOWER(c.name) = 'venue' AND {HAVERSINE_MILES_SQL} <= %(radius_miles)s)
                OR (
                    LOWER(c.name) <> 'venue'
                    AND {HAVERSINE_MILES_SQL} <= COALESCE(v.service_radius_miles, 35)
                )
            )"""
        )

    if date_str is not None:
        conditions.append(
            """
            EXISTS (
                SELECT 1 FROM availability a
                WHERE a.vendor_id = v.id
                  AND a.date = %(date_str)s
                  AND a.is_booked = false
            )
            """
        )
        params["date_str"] = date_str

    if guests is not None:
        conditions.append(
            """
            EXISTS (
                SELECT 1 FROM services s
                WHERE s.vendor_id = v.id
                  AND (s.min_guests IS NULL OR s.min_guests <= %(guests)s)
                  AND (s.max_guests IS NULL OR s.max_guests >= %(guests)s)
            )
            """
        )
        params["guests"] = guests

    if max_price is not None:
        conditions.append(
            """
            EXISTS (
                SELECT 1 FROM services s
                WHERE s.vendor_id = v.id
                  AND s.base_price IS NOT NULL
                  AND s.base_price <= %(max_price)s
            )
            """
        )
        params["max_price"] = max_price

    order_map = {
        "rating": "COALESCE(AVG(r.rating), 0) DESC, COUNT(r.id) DESC, v.name ASC",
        "price_asc": "MIN(s.base_price) ASC NULLS LAST, v.name ASC",
        "price_desc": "MAX(s.base_price) DESC NULLS LAST, v.name ASC",
        "name": "v.name ASC",
        "distance": (
            f"CASE WHEN v.latitude IS NOT NULL AND v.longitude IS NOT NULL THEN {HAVERSINE_MILES_SQL} ELSE 999999 END ASC, v.name ASC"
            if has_origin
            else "COALESCE(AVG(r.rating), 0) DESC, v.name ASC"
        ),
    }

    having_clause = ""
    if min_rating is not None:
        having_clause = "HAVING COALESCE(AVG(r.rating), 0) >= %(min_rating)s"
        params["min_rating"] = min_rating

    sql = f"""
        SELECT
            v.id,
            v.name,
            c.name AS category,
            v.city,
            v.county,
            v.latitude,
            v.longitude,
            v.service_radius_miles,
            {distance_expr} AS distance_miles,
            v.description,
            ROUND(AVG(r.rating)::numeric, 1) AS avg_rating,
            COUNT(DISTINCT r.id)::int AS review_count,
            MIN(s.base_price) AS starting_price
        FROM vendors v
        JOIN categories c ON c.id = v.category_id
        LEFT JOIN reviews r ON r.vendor_id = v.id
        LEFT JOIN services s ON s.vendor_id = v.id
        WHERE {" AND ".join(conditions)}
        GROUP BY v.id, c.name
        {having_clause}
        ORDER BY {order_map[sort]}
    """

    with app_pool.connection() as conn:
        rows = conn.execute(sql, params).fetchall()
    total = len(rows)
    paginated = rows[offset : offset + limit]
    return {"items": paginated, "total": total}


@app.get("/vendors/{vendor_id}")
def get_vendor(
    vendor_id: int,
    event_date: Optional[date] = Query(default=None, alias="date"),
):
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
                   min_guests, max_guests, min_hours, is_add_on, parent_service_id
            FROM services
            WHERE vendor_id = %s
            ORDER BY is_add_on ASC, base_price ASC NULLS LAST, id ASC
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

        checked_date_status = None
        if event_date is not None:
            avail = conn.execute(
                "SELECT is_booked FROM availability WHERE vendor_id = %s AND date = %s",
                (vendor_id, event_date),
            ).fetchone()
            if avail is None:
                checked_date_status = "unavailable"
            elif avail["is_booked"]:
                checked_date_status = "booked"
            else:
                checked_date_status = "available"

    return {
        "vendor": vendor,
        "services": services,
        "reviews": reviews,
        "next_free_dates": [r["date"] for r in free_dates],
        "checked_date": event_date,
        "checked_date_status": checked_date_status,
    }


@app.get("/events")
def list_events(client: dict = Depends(get_current_client)):
    """List events for the logged-in user along with their live budget summary."""
    with app_pool.connection() as conn:
        rows = conn.execute(
            """
            SELECT
                e.id, e.client_id, e.name, e.event_type, e.event_date,
                e.city, e.county, e.guest_count, e.budget, e.status, e.notes,
                s.total_cost, s.budget_remaining, s.within_budget
            FROM events e
            JOIN event_budget_summary s ON s.event_id = e.id
            WHERE e.client_id = %s
            ORDER BY e.event_date ASC, e.id DESC
            """,
            (client["id"],),
        ).fetchall()
    return rows


@app.post("/events", status_code=201)
def create_event(body: EventCreate, client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        row = conn.execute(
            """
            INSERT INTO events (client_id, name, event_type, event_date, city, county, guest_count, budget, notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                client["id"],
                body.name.strip(),
                body.event_type,
                body.event_date,
                body.city.strip(),
                body.county.strip() if body.county else None,
                body.guest_count,
                body.budget,
                body.notes.strip() if body.notes else None,
            ),
        ).fetchone()
        conn.commit()
        event_id = row["id"]

        created = conn.execute(
            """
            SELECT
                e.id, e.client_id, e.name, e.event_type, e.event_date,
                e.city, e.county, e.guest_count, e.budget, e.status, e.notes,
                s.total_cost, s.budget_remaining, s.within_budget
            FROM events e
            JOIN event_budget_summary s ON s.event_id = e.id
            WHERE e.id = %s
            """,
            (event_id,),
        ).fetchone()
    return created


@app.get("/events/{event_id}")
def get_event(event_id: int, client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        event = conn.execute(
            """
            SELECT
                e.id, e.client_id, e.name, e.event_type, e.event_date,
                e.city, e.county, e.guest_count, e.budget, e.status, e.notes,
                s.total_cost, s.budget_remaining, s.within_budget
            FROM events e
            JOIN event_budget_summary s ON s.event_id = e.id
            WHERE e.id = %s AND e.client_id = %s
            """,
            (event_id, client["id"]),
        ).fetchone()

        if not event:
            raise HTTPException(status_code=404, detail="Event not found")

        bookings = conn.execute(
            """
            SELECT
                b.id, b.event_id, b.service_id, b.quantity, b.agreed_price,
                b.status, b.confirmation_code, b.created_at,
                s.name AS service_name, s.price_unit, s.base_price, s.is_add_on,
                v.id AS vendor_id, v.name AS vendor_name, c.name AS category,
                r.id AS review_id, r.rating AS review_rating, r.comment AS review_comment
            FROM bookings b
            JOIN services s ON s.id = b.service_id
            JOIN vendors v ON v.id = s.vendor_id
            JOIN categories c ON c.id = v.category_id
            LEFT JOIN reviews r ON r.booking_id = b.id
            WHERE b.event_id = %s
            ORDER BY b.created_at DESC, b.id DESC
            """,
            (event_id,),
        ).fetchall()

    return {"event": event, "bookings": bookings}


@app.patch("/events/{event_id}")
def update_event(event_id: int, body: EventUpdate, client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        row = conn.execute(
            """
            UPDATE events
            SET name = %s,
                event_type = %s,
                event_date = %s,
                city = %s,
                county = %s,
                guest_count = %s,
                budget = %s,
                notes = %s
            WHERE id = %s AND client_id = %s
            RETURNING id
            """,
            (
                body.name.strip(),
                body.event_type,
                body.event_date,
                body.city.strip(),
                body.county.strip() if body.county else None,
                body.guest_count,
                body.budget,
                body.notes.strip() if body.notes else None,
                event_id,
                client["id"],
            ),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Event not found")
        conn.commit()

        updated = conn.execute(
            """
            SELECT
                e.id, e.client_id, e.name, e.event_type, e.event_date,
                e.city, e.county, e.guest_count, e.budget, e.status, e.notes,
                s.total_cost, s.budget_remaining, s.within_budget
            FROM events e
            JOIN event_budget_summary s ON s.event_id = e.id
            WHERE e.id = %s
            """,
            (event_id,),
        ).fetchone()
    return updated


@app.delete("/events/{event_id}")
def delete_event(event_id: int, client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        row = conn.execute(
            "DELETE FROM events WHERE id = %s AND client_id = %s RETURNING id",
            (event_id, client["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Event not found")
        conn.commit()
    return {"deleted": True, "id": event_id}


@app.post("/events/{event_id}/bookings", status_code=201)
def add_booking(event_id: int, body: BookingCreate, client: dict = Depends(get_current_client)):
    """Add a service to an event and compute agreed_price from price_unit."""
    with app_pool.connection() as conn:
        event = conn.execute(
            "SELECT id, guest_count FROM events WHERE id = %s AND client_id = %s",
            (event_id, client["id"]),
        ).fetchone()
        if not event:
            raise HTTPException(status_code=404, detail="Event not found")

        service = conn.execute(
            """
            SELECT id, base_price, price_unit, min_hours, parent_service_id
            FROM services
            WHERE id = %s
            """,
            (body.service_id,),
        ).fetchone()
        if not service:
            raise HTTPException(status_code=404, detail="Service not found")

        if service["base_price"] is None:
            raise HTTPException(
                status_code=400,
                detail="Custom quote services cannot be booked directly. Contact the vendor for pricing.",
            )

        if service["parent_service_id"] is not None:
            has_parent = conn.execute(
                """
                SELECT 1 FROM bookings
                WHERE event_id = %s AND service_id = %s AND status <> 'cancelled'
                LIMIT 1
                """,
                (event_id, service["parent_service_id"]),
            ).fetchone()
            if not has_parent:
                raise HTTPException(
                    status_code=400,
                    detail="You must book the required base service before adding this add-on.",
                )

        if (
            service["price_unit"] == "per_hour"
            and service["min_hours"]
            and body.quantity < service["min_hours"]
        ):
            raise HTTPException(
                status_code=400,
                detail=f"This service requires a minimum of {service['min_hours']} hours.",
            )

        existing = conn.execute(
            """
            SELECT id FROM bookings
            WHERE event_id = %s AND service_id = %s AND status <> 'cancelled'
            LIMIT 1
            """,
            (event_id, body.service_id),
        ).fetchone()
        if existing:
            raise HTTPException(
                status_code=409,
                detail="This service is already added to this event.",
            )

        if service["price_unit"] == "per_person":
            qty = 1
            agreed_price = float(service["base_price"]) * event["guest_count"]
        else:
            qty = body.quantity
            agreed_price = float(service["base_price"]) * qty

        booking = conn.execute(
            """
            INSERT INTO bookings (event_id, service_id, quantity, agreed_price, status)
            VALUES (%s, %s, %s, %s, 'pending')
            RETURNING id, event_id, service_id, quantity, agreed_price, status, confirmation_code, created_at
            """,
            (event_id, service["id"], qty, round(agreed_price, 2)),
        ).fetchone()
        conn.commit()

    return booking


@app.patch("/bookings/{booking_id}/confirm")
def confirm_booking(booking_id: int, client: dict = Depends(get_current_client)):
    """Confirm a pending booking, generate a confirmation code, and lock vendor availability."""
    with app_pool.connection() as conn:
        booking = conn.execute(
            """
            SELECT b.id, b.event_id, b.status, b.confirmation_code,
                   e.event_date, s.vendor_id
            FROM bookings b
            JOIN events e ON e.id = b.event_id
            JOIN services s ON s.id = b.service_id
            WHERE b.id = %s AND e.client_id = %s
            """,
            (booking_id, client["id"]),
        ).fetchone()

        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found")
        if booking["status"] == "cancelled":
            raise HTTPException(status_code=400, detail="Cannot confirm a cancelled booking")
        if booking["status"] == "confirmed":
            return {
                "id": booking["id"],
                "event_id": booking["event_id"],
                "status": booking["status"],
                "confirmation_code": booking["confirmation_code"],
            }

        avail = conn.execute(
            """
            SELECT id, is_booked
            FROM availability
            WHERE vendor_id = %s AND date = %s
            FOR UPDATE
            """,
            (booking["vendor_id"], booking["event_date"]),
        ).fetchone()

        if avail and avail["is_booked"]:
            raise HTTPException(
                status_code=409,
                detail="This vendor is already booked on that event date.",
            )

        code = generate_confirmation_code()
        updated = conn.execute(
            """
            UPDATE bookings
            SET status = 'confirmed', confirmation_code = %s
            WHERE id = %s
            RETURNING id, event_id, status, confirmation_code
            """,
            (code, booking_id),
        ).fetchone()

        if avail:
            conn.execute(
                "UPDATE availability SET is_booked = true WHERE id = %s",
                (avail["id"],),
            )

        conn.commit()

    return updated


@app.patch("/bookings/{booking_id}/cancel")
def cancel_booking(booking_id: int, client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        booking = conn.execute(
            """
            SELECT b.id, b.event_id, b.status, e.event_date, s.vendor_id
            FROM bookings b
            JOIN events e ON e.id = b.event_id
            JOIN services s ON s.id = b.service_id
            WHERE b.id = %s AND e.client_id = %s
            """,
            (booking_id, client["id"]),
        ).fetchone()

        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found")

        row = conn.execute(
            """
            UPDATE bookings
            SET status = 'cancelled'
            WHERE id = %s
            RETURNING id, event_id, status
            """,
            (booking_id,),
        ).fetchone()

        if booking["status"] == "confirmed":
            other = conn.execute(
                """
                SELECT 1
                FROM bookings b
                JOIN events e ON e.id = b.event_id
                JOIN services s ON s.id = b.service_id
                WHERE s.vendor_id = %s
                  AND e.event_date = %s
                  AND b.status = 'confirmed'
                  AND b.id <> %s
                LIMIT 1
                """,
                (booking["vendor_id"], booking["event_date"], booking_id),
            ).fetchone()

            if not other:
                conn.execute(
                    "UPDATE availability SET is_booked = false WHERE vendor_id = %s AND date = %s",
                    (booking["vendor_id"], booking["event_date"]),
                )

        conn.commit()
    return row


@app.post("/bookings/{booking_id}/review", status_code=201)
def create_review(booking_id: int, body: ReviewCreate, client: dict = Depends(get_current_client)):
    """Leave a verified review for a confirmed booking (one review per booking)."""
    with app_pool.connection() as conn:
        booking = conn.execute(
            """
            SELECT b.id, b.status, e.client_id, s.vendor_id
            FROM bookings b
            JOIN events e ON e.id = b.event_id
            JOIN services s ON s.id = b.service_id
            WHERE b.id = %s AND e.client_id = %s
            """,
            (booking_id, client["id"]),
        ).fetchone()

        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found")
        if booking["status"] != "confirmed":
            raise HTTPException(
                status_code=400,
                detail="Only confirmed bookings can be reviewed.",
            )

        existing = conn.execute(
            "SELECT id FROM reviews WHERE booking_id = %s",
            (booking_id,),
        ).fetchone()
        if existing:
            raise HTTPException(
                status_code=409,
                detail="This booking has already been reviewed.",
            )

        review = conn.execute(
            """
            INSERT INTO reviews (client_id, vendor_id, booking_id, rating, comment)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING id, client_id, vendor_id, booking_id, rating, comment, created_at
            """,
            (
                booking["client_id"],
                booking["vendor_id"],
                booking_id,
                body.rating,
                body.comment.strip() if body.comment else None,
            ),
        ).fetchone()
        conn.commit()

    return review


@app.get("/boards")
def list_boards(client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        rows = conn.execute(
            """
            SELECT b.id, b.client_id, b.name, b.is_shared, b.created_at,
                   COUNT(bi.id) AS item_count
            FROM boards b
            LEFT JOIN board_items bi ON bi.board_id = b.id
            WHERE b.client_id = %s
            GROUP BY b.id
            ORDER BY b.created_at DESC, b.id DESC
            """,
            (client["id"],),
        ).fetchall()
    return rows


@app.post("/boards", status_code=201)
def create_board(body: BoardCreate, client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        row = conn.execute(
            """
            INSERT INTO boards (client_id, name, is_shared)
            VALUES (%s, %s, %s)
            RETURNING id, client_id, name, is_shared, created_at
            """,
            (client["id"], body.name.strip(), body.is_shared),
        ).fetchone()
        conn.commit()
    row["item_count"] = 0
    return row


@app.delete("/boards/{board_id}")
def delete_board(board_id: int, client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        board = conn.execute(
            "SELECT id FROM boards WHERE id = %s AND client_id = %s",
            (board_id, client["id"]),
        ).fetchone()
        if not board:
            raise HTTPException(status_code=404, detail="Board not found")

        conn.execute("DELETE FROM board_items WHERE board_id = %s", (board_id,))
        conn.execute("DELETE FROM boards WHERE id = %s", (board_id,))
        conn.commit()
    return {"deleted": True, "id": board_id}


@app.get("/boards/{board_id}")
def get_board(board_id: int, client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        board = conn.execute(
            """
            SELECT id, client_id, name, is_shared, created_at
            FROM boards
            WHERE id = %s AND (client_id = %s OR is_shared = true)
            """,
            (board_id, client["id"]),
        ).fetchone()
        if not board:
            raise HTTPException(status_code=404, detail="Board not found")

        items = conn.execute(
            """
            SELECT bi.id, bi.board_id, bi.vendor_id, bi.service_id,
                   bi.image_url, bi.note, bi.created_at,
                   v.name AS vendor_name, v.city, v.county, v.description AS vendor_description,
                   c.name AS category,
                   vr.avg_rating, COALESCE(vr.review_count, 0) AS review_count,
                   s.name AS service_name, s.base_price, s.price_unit
            FROM board_items bi
            JOIN vendors v ON v.id = bi.vendor_id
            JOIN categories c ON c.id = v.category_id
            LEFT JOIN vendor_ratings vr ON vr.vendor_id = v.id
            LEFT JOIN services s ON s.id = bi.service_id
            WHERE bi.board_id = %s
            ORDER BY bi.created_at DESC, bi.id DESC
            """,
            (board_id,),
        ).fetchall()

    return {"board": board, "items": items}


@app.post("/boards/{board_id}/items", status_code=201)
def add_board_item(board_id: int, body: BoardItemCreate, client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        board = conn.execute(
            "SELECT id FROM boards WHERE id = %s AND client_id = %s",
            (board_id, client["id"]),
        ).fetchone()
        if not board:
            raise HTTPException(status_code=404, detail="Board not found")

        existing = conn.execute(
            """
            SELECT id FROM board_items
            WHERE board_id = %s AND vendor_id = %s
            LIMIT 1
            """,
            (board_id, body.vendor_id),
        ).fetchone()
        if existing:
            raise HTTPException(
                status_code=409,
                detail="This vendor is already saved to this board.",
            )

        item = conn.execute(
            """
            INSERT INTO board_items (board_id, vendor_id, service_id, image_url, note)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING id, board_id, vendor_id, service_id, image_url, note, created_at
            """,
            (
                board_id,
                body.vendor_id,
                body.service_id,
                body.image_url.strip() if body.image_url else None,
                body.note.strip() if body.note else None,
            ),
        ).fetchone()
        conn.commit()
    return item


@app.delete("/board-items/{item_id}")
def delete_board_item(item_id: int, client: dict = Depends(get_current_client)):
    with app_pool.connection() as conn:
        row = conn.execute(
            """
            DELETE FROM board_items bi
            USING boards b
            WHERE bi.id = %s AND bi.board_id = b.id AND b.client_id = %s
            RETURNING bi.id
            """,
            (item_id, client["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Board item not found")
        conn.commit()
    return {"deleted": True, "id": item_id}


# --- Vendor Portal Endpoints ---

@app.get("/vendor/me")
def get_my_vendor(auth_user: dict = Depends(get_current_auth_user)):
    """Return the logged-in user's vendor profile, services, and upcoming availability."""
    with app_pool.connection() as conn:
        vendor = conn.execute(
                """
                SELECT v.id, v.name, v.category_id, c.name AS category,
                        v.description, v.city, v.county, v.email, v.phone,
                        v.latitude, v.longitude, v.service_radius_miles
                FROM vendors v
                JOIN categories c ON c.id = v.category_id
                WHERE v.auth_user_id = %s
                """,
                (auth_user["id"],),
            ).fetchone()

        if not vendor:
            return {"vendor": None, "services": [], "availability": []}

        services = conn.execute(
            """
            SELECT id, name, description, base_price, price_unit,
                   min_guests, max_guests, min_hours, is_add_on, parent_service_id
            FROM services
            WHERE vendor_id = %s
            ORDER BY is_add_on ASC, base_price ASC NULLS LAST, id ASC
            """,
            (vendor["id"],),
        ).fetchall()

        availability = conn.execute(
            """
            SELECT id, date, is_booked
            FROM availability
            WHERE vendor_id = %s AND date >= CURRENT_DATE
            ORDER BY date ASC
            LIMIT 365
            """,
            (vendor["id"],),
        ).fetchall()

    return {"vendor": vendor, "services": services, "availability": availability}


@app.post("/vendor/profile", status_code=201)
def create_vendor_profile(
    body: VendorProfileUpsert,
    auth_user: dict = Depends(get_current_auth_user),
):
    lat, lng = _resolve_coordinates(body.city, body.county, body.latitude, body.longitude)
    with app_pool.connection() as conn:
        existing = conn.execute(
            "SELECT id FROM vendors WHERE auth_user_id = %s",
            (auth_user["id"],),
        ).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="You already have a vendor profile.")

        row = conn.execute(
            """
            INSERT INTO vendors (
                auth_user_id, name, category_id, city, county,
                email, phone, description, latitude, longitude, service_radius_miles
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING *
            """,
            (
                auth_user["id"],
                body.name,
                body.category_id,
                body.city,
                body.county,
                body.email,
                body.phone,
                body.description,
                lat,
                lng,
                body.service_radius_miles,
            ),
        ).fetchone()
        conn.commit()
    return row


@app.put("/vendor/profile")
def update_vendor_profile(body: VendorProfileUpsert, vendor: dict = Depends(get_current_vendor)):
    # If city or county changed and explicit coords weren't passed, re-geocode
    location_changed = (
        body.city.strip().lower() != (vendor.get("city") or "").strip().lower()
        or body.county.strip().lower() != (vendor.get("county") or "").strip().lower()
    )
    explicit_lat = body.latitude if body.latitude is not None else (None if location_changed else vendor.get("latitude"))
    explicit_lng = body.longitude if body.longitude is not None else (None if location_changed else vendor.get("longitude"))
    lat, lng = _resolve_coordinates(body.city, body.county, explicit_lat, explicit_lng)

    with app_pool.connection() as conn:
        row = conn.execute(
            """
            UPDATE vendors
            SET name = %s,
                category_id = %s,
                city = %s,
                county = %s,
                email = %s,
                phone = %s,
                description = %s,
                latitude = %s,
                longitude = %s,
                service_radius_miles = %s
            WHERE id = %s
            RETURNING *
            """,
            (
                body.name,
                body.category_id,
                body.city,
                body.county,
                body.email,
                body.phone,
                body.description,
                lat,
                lng,
                body.service_radius_miles,
                vendor["id"],
            ),
        ).fetchone()
        conn.commit()
    return row


@app.patch("/vendor/profile")
def patch_vendor_profile(body: VendorProfileUpsert, vendor: dict = Depends(get_current_vendor)):
    location_changed = (
        body.city.strip().lower() != (vendor.get("city") or "").strip().lower()
        or body.county.strip().lower() != (vendor.get("county") or "").strip().lower()
    )
    explicit_lat = body.latitude if body.latitude is not None else (None if location_changed else vendor.get("latitude"))
    explicit_lng = body.longitude if body.longitude is not None else (None if location_changed else vendor.get("longitude"))
    lat, lng = _resolve_coordinates(body.city, body.county, explicit_lat, explicit_lng)

    with app_pool.connection() as conn:
        row = conn.execute(
            """
            UPDATE vendors
            SET name = %s,
                category_id = %s,
                description = %s,
                city = %s,
                county = %s,
                email = %s,
                phone = %s,
                latitude = %s,
                longitude = %s,
                service_radius_miles = %s
            WHERE id = %s
            RETURNING id, name, category_id, description, city, county, email, phone,
                      latitude, longitude, service_radius_miles
            """,
            (
                body.name.strip(),
                body.category_id,
                body.description.strip() if body.description else None,
                body.city.strip(),
                body.county.strip(),
                body.email.strip() if body.email else None,
                body.phone.strip() if body.phone else None,
                lat,
                lng,
                body.service_radius_miles,
                vendor["id"],
            ),
        ).fetchone()
        conn.commit()
    return row


@app.post("/vendor/services", status_code=201)
def create_vendor_service(body: ServiceUpsert, vendor: dict = Depends(get_current_vendor)):
    parent_id = body.parent_service_id if body.is_add_on else None
    with app_pool.connection() as conn:
        if parent_id is not None:
            parent = conn.execute(
                "SELECT id FROM services WHERE id = %s AND vendor_id = %s AND is_add_on = false",
                (parent_id, vendor["id"]),
            ).fetchone()
            if not parent:
                raise HTTPException(status_code=400, detail="Invalid parent_service_id.")

        row = conn.execute(
            """
            INSERT INTO services (
                vendor_id, name, description, base_price, price_unit,
                min_guests, max_guests, min_hours, is_add_on, parent_service_id
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id, name, description, base_price, price_unit,
                      min_guests, max_guests, min_hours, is_add_on, parent_service_id
            """,
            (
                vendor["id"],
                body.name.strip(),
                body.description.strip() if body.description else None,
                body.base_price,
                body.price_unit,
                body.min_guests,
                body.max_guests,
                body.min_hours,
                body.is_add_on,
                parent_id,
            ),
        ).fetchone()
        conn.commit()
    return row


@app.patch("/vendor/services/{service_id}")
def update_vendor_service(service_id: int, body: ServiceUpsert, vendor: dict = Depends(get_current_vendor)):
    parent_id = body.parent_service_id if body.is_add_on else None
    if parent_id == service_id:
        raise HTTPException(status_code=400, detail="A service cannot depend on itself.")

    with app_pool.connection() as conn:
        if parent_id is not None:
            parent = conn.execute(
                "SELECT id FROM services WHERE id = %s AND vendor_id = %s AND is_add_on = false",
                (parent_id, vendor["id"]),
            ).fetchone()
            if not parent:
                raise HTTPException(status_code=400, detail="Invalid parent_service_id.")

        row = conn.execute(
            """
            UPDATE services
            SET name = %s, description = %s, base_price = %s, price_unit = %s,
                min_guests = %s, max_guests = %s, min_hours = %s,
                is_add_on = %s, parent_service_id = %s
            WHERE id = %s AND vendor_id = %s
            RETURNING id, name, description, base_price, price_unit,
                      min_guests, max_guests, min_hours, is_add_on, parent_service_id
            """,
            (
                body.name.strip(),
                body.description.strip() if body.description else None,
                body.base_price,
                body.price_unit,
                body.min_guests,
                body.max_guests,
                body.min_hours,
                body.is_add_on,
                parent_id,
                service_id,
                vendor["id"],
            ),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Service not found.")
        conn.commit()
    return row


@app.delete("/vendor/services/{service_id}")
def delete_vendor_service(service_id: int, vendor: dict = Depends(get_current_vendor)):
    with app_pool.connection() as conn:
        row = conn.execute(
            "DELETE FROM services WHERE id = %s AND vendor_id = %s RETURNING id",
            (service_id, vendor["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Service not found.")
        conn.commit()
    return {"deleted": True, "id": service_id}


@app.post("/vendor/availability/toggle")
def toggle_vendor_availability(body: AvailabilityToggle, vendor: dict = Depends(get_current_vendor)):
    """Set a date to open (False), blocked (True), or not scheduled (None)."""
    with app_pool.connection() as conn:
        if body.is_booked is None:
            conn.execute(
                "DELETE FROM availability WHERE vendor_id = %s AND date = %s",
                (vendor["id"], body.date),
            )
            conn.commit()
            return {"deleted": True, "date": body.date}

        existing = conn.execute(
            "SELECT id FROM availability WHERE vendor_id = %s AND date = %s",
            (vendor["id"], body.date),
        ).fetchone()
        if existing:
            row = conn.execute(
                "UPDATE availability SET is_booked = %s WHERE id = %s RETURNING id, date, is_booked",
                (body.is_booked, existing["id"]),
            ).fetchone()
        else:
            row = conn.execute(
                "INSERT INTO availability (vendor_id, date, is_booked) VALUES (%s, %s, %s) RETURNING id, date, is_booked",
                (vendor["id"], body.date, body.is_booked),
            ).fetchone()
        conn.commit()
    return row


@app.post("/vendor/availability/bulk")
def bulk_open_availability(body: AvailabilityBulk, vendor: dict = Depends(get_current_vendor)):
    """Bulk-open, bulk-block, or clear matching weekdays in a date range."""
    from datetime import timedelta

    if body.end_date < body.start_date:
        raise HTTPException(status_code=400, detail="end_date must be on or after start_date.")
    if (body.end_date - body.start_date).days > 180:
        raise HTTPException(status_code=400, detail="Range cannot exceed 180 days.")

    target_weekdays = set(body.weekdays)
    dates_to_process = []
    curr = body.start_date
    while curr <= body.end_date:
        if curr.weekday() in target_weekdays:
            dates_to_process.append(curr)
        curr += timedelta(days=1)

    changed = 0
    with app_pool.connection() as conn:
        if body.is_booked is None:
            for d in dates_to_process:
                res = conn.execute(
                    "DELETE FROM availability WHERE vendor_id = %s AND date = %s RETURNING id",
                    (vendor["id"], d),
                ).fetchone()
                if res:
                    changed += 1
        else:
            for d in dates_to_process:
                existing = conn.execute(
                    "SELECT id, is_booked FROM availability WHERE vendor_id = %s AND date = %s",
                    (vendor["id"], d),
                ).fetchone()
                if not existing:
                    conn.execute(
                        "INSERT INTO availability (vendor_id, date, is_booked) VALUES (%s, %s, %s)",
                        (vendor["id"], d, body.is_booked),
                    )
                    changed += 1
                elif existing["is_booked"] != body.is_booked:
                    conn.execute(
                        "UPDATE availability SET is_booked = %s WHERE id = %s",
                        (body.is_booked, existing["id"]),
                    )
                    changed += 1
        conn.commit()

    return {"added": changed, "total_matched": len(dates_to_process)}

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