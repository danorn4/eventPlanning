import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getCategories, getVendors } from "../api/client";
import FilterBar from "../components/FilterBar";
import VendorCard from "../components/VendorCard";
import VendorMap from "../components/VendorMap";

const EMPTY_FILTERS = {
  q: "",
  category: "",
  location: "",
  radius_miles: "35",
  lat: "",
  lng: "",
  guests: "",
  date: "",
  min_price: "",
  max_price: "",
  sort: "rating",
  limit: 12,
  offset: 0,
};

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const eventId = searchParams.get("eventId") || "";
  const eventName = searchParams.get("eventName") || "";

  const [categories, setCategories] = useState([]);
  const [filters, setFilters] = useState(() => ({
    ...EMPTY_FILTERS,
    guests: searchParams.get("guests") || "",
    date: searchParams.get("date") || "",
    max_price: searchParams.get("max_price") || "",
  }));
  const [data, setData] = useState({ items: [], total: 0 });
  const [mapCenter, setMapCenter] = useState(null);
  const [viewMode, setViewMode] = useState("split"); // "split" | "map" | "list"
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    getCategories()
      .then(setCategories)
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");

    const hasLocation = Boolean(filters.location || (filters.lat && filters.lng));
    const queryParams = {
      ...filters,
      radius_miles: hasLocation ? filters.radius_miles : "",
    };

    const timer = setTimeout(() => {
      getVendors(queryParams)
        .then((res) => {
          if (cancelled) return;
          if (Array.isArray(res)) {
            setData({ items: res, total: res.length });
          } else {
            setData({
              items: Array.isArray(res?.items) ? res.items : [],
              total: Number(res?.total ?? (Array.isArray(res?.items) ? res.items.length : 0)),
            });
          }
        })
        .catch((err) => {
          if (!cancelled) setError(err.message);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filters]);

  async function handleApplyLocation(locationText) {
    if (!locationText) {
      setMapCenter(null);
      setFilters((f) => ({
        ...f,
        location: "",
        lat: "",
        lng: "",
        sort: f.sort === "distance" ? "rating" : f.sort,
        offset: 0,
      }));
      return;
    }

    setFilters((f) => ({
      ...f,
      location: locationText,
      lat: "",
      lng: "",
      sort: "distance",
      offset: 0,
    }));

    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        locationText
      )}&format=json&limit=1&countrycodes=us`;
      const res = await fetch(url);
      const results = await res.json();
      if (Array.isArray(results) && results.length > 0) {
        setMapCenter([Number(results[0].lat), Number(results[0].lon)]);
      }
    } catch {
      // Backend still geocodes; map will fall back to vendor pins
    }
  }

  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported by your browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setMapCenter([lat, lng]);
        setFilters((f) => ({
          ...f,
          location: "Current Location",
          lat: String(lat),
          lng: String(lng),
          sort: "distance",
          offset: 0,
        }));
      },
      () => setError("Could not access your current location.")
    );
  }

  function handleReset() {
    setFilters(EMPTY_FILTERS);
    setMapCenter(null);
    setSearchParams({});
  }

  const hasLocation = Boolean(filters.location || (filters.lat && filters.lng));
  const page = Math.floor(filters.offset / filters.limit) + 1;
  const totalPages = Math.max(1, Math.ceil(data.total / filters.limit));

  return (
    <main className="container">
      <section className="hero">
        <h1>Find Utah Event Vendors</h1>
        <p>Search DJs, venues, photographers, caterers, florists, and more.</p>
      </section>

      {eventId && (
        <div className="notice-box">
          <span>
            Finding vendors for <strong>{eventName || `Event #${eventId}`}</strong>
            {filters.date ? ` · ${filters.date}` : ""}
            {filters.guests ? ` · ${filters.guests} guests` : ""}
            {filters.max_price ? ` · up to $${Number(filters.max_price).toLocaleString()}` : ""}
          </span>
          <Link to="/events" className="back-link">
            ← Back to Events
          </Link>
        </div>
      )}

      <FilterBar
        categories={categories}
        filters={filters}
        onChange={setFilters}
        onReset={handleReset}
        onApplyLocation={handleApplyLocation}
        onUseMyLocation={handleUseMyLocation}
      />

      {error && (
        <div className="status-box status-error">
          Could not load vendors. Make sure FastAPI is running on localhost:8000. ({error})
        </div>
      )}

      {!error && (
        <div className="results-bar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span>
            {loading
              ? "Searching..."
              : `Showing ${(data?.items ?? []).length} of ${data?.total ?? 0} vendors`}
          </span>

          <div className="service-controls">
            <button
              type="button"
              className={viewMode === "split" ? "btn-primary" : "btn-secondary"}
              onClick={() => setViewMode("split")}
            >
              Map + List
            </button>
            <button
              type="button"
              className={viewMode === "map" ? "btn-primary" : "btn-secondary"}
              onClick={() => setViewMode("map")}
            >
              Map
            </button>
            <button
              type="button"
              className={viewMode === "list" ? "btn-primary" : "btn-secondary"}
              onClick={() => setViewMode("list")}
            >
              List
            </button>
          </div>
        </div>
      )}

      {!error && viewMode !== "list" && (
        <VendorMap
          vendors={data?.items ?? []}
          center={mapCenter}
          radiusMiles={hasLocation ? Number(filters.radius_miles) : 0}
        />
      )}

      {!loading && !error && (data?.items ?? []).length === 0 && (
        <div className="status-box">
          No vendors matched those filters. Try widening your search or resetting filters.
        </div>
      )}

      {viewMode !== "map" && (
        <section className="vendor-grid">
          {(data?.items ?? []).map((vendor) => (
            <VendorCard
              key={vendor.id}
              vendor={vendor}
              guests={filters.guests}
              eventId={eventId}
            />
          ))}
        </section>
      )}

      {totalPages > 1 && (
        <div className="pagination">
          <button
            type="button"
            className="btn-secondary"
            disabled={page <= 1}
            onClick={() =>
              setFilters((f) => ({ ...f, offset: Math.max(0, f.offset - f.limit) }))
            }
          >
            Previous
          </button>
          <span>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn-secondary"
            disabled={page >= totalPages}
            onClick={() => setFilters((f) => ({ ...f, offset: f.offset + f.limit }))}
          >
            Next
          </button>
        </div>
      )}
    </main>
  );
}