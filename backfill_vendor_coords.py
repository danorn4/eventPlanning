import os
import time
from dotenv import load_dotenv
import psycopg
from psycopg.rows import dict_row

from api import _resolve_coordinates

load_dotenv()

APP_URL = os.getenv("DATABASE_URL_APP")
if not APP_URL:
    raise RuntimeError("Missing DATABASE_URL_APP in .env")


def main():
    updated = 0
    skipped = 0

    with psycopg.connect(APP_URL, row_factory=dict_row) as conn:
        vendors = conn.execute(
            """
            SELECT id, name, city, county, latitude, longitude
            FROM vendors
            WHERE latitude IS NULL OR longitude IS NULL
            ORDER BY id ASC
            """
        ).fetchall()

        print(f"Found {len(vendors)} vendors missing coordinates.")

        for v in vendors:
            lat, lng = _resolve_coordinates(
                v.get("city") or "",
                v.get("county") or "",
                v.get("latitude"),
                v.get("longitude"),
            )

            if lat is not None and lng is not None:
                conn.execute(
                    """
                    UPDATE vendors
                    SET latitude = %s, longitude = %s
                    WHERE id = %s
                    """,
                    (lat, lng, v["id"]),
                )
                updated += 1
                print(f"  [OK] #{v['id']} {v['name']} ({v['city']}, {v['county']}) -> {lat:.5f}, {lng:.5f}")
            else:
                skipped += 1
                print(f"  [SKIP] #{v['id']} {v['name']} ({v['city']}, {v['county']}) -> could not geocode")

            time.sleep(1.1)

        conn.commit()

    print(f"Done. Updated: {updated}, Skipped: {skipped}")


if __name__ == "__main__":
    main()