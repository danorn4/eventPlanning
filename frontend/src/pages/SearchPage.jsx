import { useEffect, useState } from "react";
import { getCategories, getVendors } from "../api/client";
import FilterBar from "../components/FilterBar";
import VendorCard from "../components/VendorCard";

const INITIAL_FILTERS = {
  q: "",
  category: "",
  city: "",
  guests: "",
  date: "",
  min_price: "",
  max_price: "",
  sort: "rating",
  limit: 12,
  offset: 0,
};

export default function SearchPage() {
  const [categories, setCategories] = useState([]);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [data, setData] = useState({ items: [], total: 0 });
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

    // Short debounce so typing in Search/City doesn't fire a request on every keystroke
    const timer = setTimeout(() => {
      getVendors(filters)
        .then((res) => {
          if (!cancelled) setData(res);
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

  const page = Math.floor(filters.offset / filters.limit) + 1;
  const totalPages = Math.max(1, Math.ceil(data.total / filters.limit));

  return (
    <main className="container">
      <section className="hero">
        <h1>Find Utah Event Vendors</h1>
        <p>Search DJs, venues, photographers, caterers, florists, and more.</p>
      </section>

      <FilterBar
        categories={categories}
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
      />

      {error && (
        <div className="status-box status-error">
          Could not load vendors. Make sure FastAPI is running on localhost:8000. ({error})
        </div>
      )}

      {!error && (
        <div className="results-bar">
          <span>
            {loading
              ? "Searching..."
              : `Showing ${data.items.length} of ${data.total} vendors`}
          </span>
        </div>
      )}

      {!loading && !error && data.items.length === 0 && (
        <div className="status-box">
          No vendors matched those filters. Try widening your search or resetting filters.
        </div>
      )}

      <section className="vendor-grid">
        {data.items.map((vendor) => (
          <VendorCard key={vendor.id} vendor={vendor} guests={filters.guests} />
        ))}
      </section>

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