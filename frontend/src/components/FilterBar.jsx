import { useEffect, useState } from "react";

export default function FilterBar({
  categories,
  filters,
  onChange,
  onReset,
  onApplyLocation,
  onUseMyLocation,
}) {
  const [locationDraft, setLocationDraft] = useState(filters.location || "");

  useEffect(() => {
    setLocationDraft(filters.location || "");
  }, [filters.location]);

  function handleField(name) {
    return (e) => onChange({ ...filters, [name]: e.target.value, offset: 0 });
  }

  function handleLocationSubmit(e) {
    e.preventDefault();
    onApplyLocation(locationDraft.trim());
  }

  const hasLocation = Boolean(filters.location || (filters.lat && filters.lng));

  // Warn if the user picks a Mon-Thu date (seeded availability is Fri/Sat/Sun only)
  const isWeekday = (() => {
    if (!filters.date) return false;
    const [y, m, d] = filters.date.split("-").map(Number);
    const day = new Date(y, m - 1, d).getDay(); // 0=Sun, 5=Fri, 6=Sat
    return day >= 1 && day <= 4;
  })();

  return (
    <form
      className="filter-bar"
      aria-label="Vendor filters"
      onSubmit={handleLocationSubmit}
    >
      <div className="filter-grid">
        <label className="field field-wide">
          <span>Search</span>
          <input
            type="text"
            placeholder="Name, style, or service..."
            value={filters.q}
            onChange={handleField("q")}
          />
        </label>

        <label className="field">
          <span>Category</span>
          <select value={filters.category} onChange={handleField("category")}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Location (City or ZIP)</span>
          <input
            type="text"
            placeholder="e.g. Provo, UT or 84604"
            value={locationDraft}
            onChange={(e) => setLocationDraft(e.target.value)}
          />
        </label>

        <label className="field">
          <span>Radius</span>
          <select
            value={filters.radius_miles}
            onChange={handleField("radius_miles")}
            disabled={!hasLocation && !locationDraft.trim()}
          >
            <option value="15">Within 15 miles</option>
            <option value="25">Within 25 miles</option>
            <option value="35">Within 35 miles</option>
            <option value="50">Within 50 miles</option>
            <option value="100">Within 100 miles</option>
          </select>
        </label>

        <label className="field">
          <span>Guests</span>
          <input
            type="number"
            min="1"
            placeholder="e.g. 100"
            value={filters.guests}
            onChange={handleField("guests")}
          />
        </label>

        <label className="field">
          <span>Event Date (Fri–Sun)</span>
          <input
            type="date"
            value={filters.date}
            onChange={handleField("date")}
          />
        </label>

        <label className="field">
          <span>Min Price ($)</span>
          <input
            type="number"
            min="0"
            placeholder="0"
            value={filters.min_price}
            onChange={handleField("min_price")}
          />
        </label>

        <label className="field">
          <span>Max Price ($)</span>
          <input
            type="number"
            min="0"
            placeholder="5000"
            value={filters.max_price}
            onChange={handleField("max_price")}
          />
        </label>

        <label className="field">
          <span>Sort By</span>
          <select value={filters.sort} onChange={handleField("sort")}>
            <option value="rating">Highest Rated</option>
            <option value="distance">Closest First</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </label>
      </div>

      <div className="filter-footer">
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button type="submit" className="btn-primary">
            Search Area
          </button>
          <button type="button" className="btn-secondary" onClick={onUseMyLocation}>
            Use My Location
          </button>
          {isWeekday && (
            <p className="hint-warn" style={{ margin: 0 }}>
              Heads up: seeded vendor availability is for Fridays, Saturdays, and Sundays only.
            </p>
          )}
        </div>
        <button type="button" className="btn-secondary" onClick={onReset}>
          Reset Filters
        </button>
      </div>
    </form>
  );
}