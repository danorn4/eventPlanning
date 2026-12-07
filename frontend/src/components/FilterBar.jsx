export default function FilterBar({ categories, filters, onChange, onReset }) {
  function handleField(name) {
    return (e) => onChange({ ...filters, [name]: e.target.value, offset: 0 });
  }

  // Warn if the user picks a Mon-Thu date (seeded availability is Fri/Sat/Sun only)
  const isWeekday = (() => {
    if (!filters.date) return false;
    const [y, m, d] = filters.date.split("-").map(Number);
    const day = new Date(y, m - 1, d).getDay(); // 0=Sun, 5=Fri, 6=Sat
    return day >= 1 && day <= 4;
  })();

  return (
    <section className="filter-bar" aria-label="Vendor filters">
      <div className="filter-grid">
        <label className="field field-wide">
          <span>Search</span>
          <input
            type="text"
            placeholder="Name, style, or city..."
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
          <span>City</span>
          <input
            type="text"
            placeholder="e.g. Provo"
            value={filters.city}
            onChange={handleField("city")}
          />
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
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </label>
      </div>

      <div className="filter-footer">
        {isWeekday ? (
          <p className="hint-warn">
            Heads up: seeded vendor availability is for Fridays, Saturdays, and Sundays only.
          </p>
        ) : (
          <span />
        )}
        <button type="button" className="btn-secondary" onClick={onReset}>
          Reset Filters
        </button>
      </div>
    </section>
  );
}