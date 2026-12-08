import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  bulkOpenAvailability,
  createVendorProfile,
  createVendorService,
  deleteVendorService,
  getCategories,
  getMyVendor,
  toggleVendorAvailability,
  updateVendorProfile,
  updateVendorService,
} from "../api/client";
import { useAuth } from "../context/AuthContext";

const WEEKDAYS = [
  { label: "Mon", value: 0 },
  { label: "Tue", value: 1 },
  { label: "Wed", value: 2 },
  { label: "Thu", value: 3 },
  { label: "Fri", value: 4 },
  { label: "Sat", value: 5 },
  { label: "Sun", value: 6 },
];

const INITIAL_PROFILE = {
  name: "",
  category_id: "",
  city: "",
  county: "Utah",
  email: "",
  phone: "",
  description: "",
};

const INITIAL_SERVICE = {
  name: "",
  description: "",
  price_unit: "flat",
  base_price: "",
  is_custom_quote: false,
  min_hours: "",
  min_guests: "",
  max_guests: "",
  is_add_on: false,
  parent_service_id: "",
};

function formatServicePrice(svc) {
  if (svc.base_price == null) return "Custom Quote";
  const amount = `$${Number(svc.base_price).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  const unitMap = {
    flat: "flat",
    per_hour: "/ hr",
    per_person: "/ person",
    per_item: "/ item",
  };
  return `${amount} ${unitMap[svc.price_unit] || ""}`.trim();
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function VendorPortalPage() {
  const { session, loading: authLoading } = useAuth();

  const [categories, setCategories] = useState([]);
  const [vendor, setVendor] = useState(null);
  const [services, setServices] = useState([]);
  const [availability, setAvailability] = useState([]);
  const [activeTab, setActiveTab] = useState("services"); // "services" | "availability" | "profile"

  const [profileForm, setProfileForm] = useState(INITIAL_PROFILE);
  const [serviceForm, setServiceForm] = useState(INITIAL_SERVICE);
  const [editingServiceId, setEditingServiceId] = useState(null);
  const [showServiceForm, setShowServiceForm] = useState(false);

  // Availability controls
  const [bulkStart, setBulkStart] = useState(todayISO());
  const [bulkEnd, setBulkEnd] = useState(addDaysISO(60));
  const [bulkWeekdays, setBulkWeekdays] = useState([4, 5, 6]); // Fri, Sat, Sun
  const [singleDate, setSingleDate] = useState(todayISO());

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadPortal() {
    try {
      const [cats, data] = await Promise.all([getCategories(), getMyVendor()]);
      setCategories(cats);
      setVendor(data.vendor);
      setServices(data.services || []);
      setAvailability(data.availability || []);

      if (data.vendor) {
        setProfileForm({
          name: data.vendor.name || "",
          category_id: String(data.vendor.category_id || ""),
          city: data.vendor.city || "",
          county: data.vendor.county || "Utah",
          email: data.vendor.email || "",
          phone: data.vendor.phone || "",
          description: data.vendor.description || "",
        });
      } else if (cats.length > 0) {
        setProfileForm((f) => ({ ...f, category_id: String(cats[0].id) }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (authLoading) return;
    if (!session) {
      setLoading(false);
      return;
    }
    loadPortal();
  }, [session, authLoading]);

  async function handleSaveProfile(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      name: profileForm.name,
      category_id: Number(profileForm.category_id),
      city: profileForm.city,
      county: profileForm.county,
      email: profileForm.email || null,
      phone: profileForm.phone || null,
      description: profileForm.description || null,
    };
    try {
      if (vendor) {
        await updateVendorProfile(payload);
        setNotice("Business profile updated.");
      } else {
        await createVendorProfile(payload);
        setNotice("Business listed! Now add your services and availability.");
        setActiveTab("services");
      }
      await loadPortal();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function openNewServiceForm() {
    setEditingServiceId(null);
    setServiceForm(INITIAL_SERVICE);
    setShowServiceForm((s) => !s);
  }

  function openEditServiceForm(svc) {
    setEditingServiceId(svc.id);
    setServiceForm({
      name: svc.name || "",
      description: svc.description || "",
      price_unit: svc.price_unit || "flat",
      base_price: svc.base_price ?? "",
      is_custom_quote: svc.base_price == null,
      min_hours: svc.min_hours ?? "",
      min_guests: svc.min_guests ?? "",
      max_guests: svc.max_guests ?? "",
      is_add_on: Boolean(svc.is_add_on),
      parent_service_id: svc.parent_service_id ? String(svc.parent_service_id) : "",
    });
    setShowServiceForm(true);
  }

  async function handleSaveService(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");

    const payload = {
      name: serviceForm.name,
      description: serviceForm.description || null,
      price_unit: serviceForm.price_unit,
      base_price:
        serviceForm.is_custom_quote || serviceForm.base_price === ""
          ? null
          : Number(serviceForm.base_price),
      min_hours:
        serviceForm.price_unit === "per_hour" && serviceForm.min_hours !== ""
          ? Number(serviceForm.min_hours)
          : null,
      min_guests: serviceForm.min_guests !== "" ? Number(serviceForm.min_guests) : null,
      max_guests: serviceForm.max_guests !== "" ? Number(serviceForm.max_guests) : null,
      is_add_on: serviceForm.is_add_on,
      parent_service_id:
        serviceForm.is_add_on && serviceForm.parent_service_id !== ""
          ? Number(serviceForm.parent_service_id)
          : null,
    };

    try {
      if (editingServiceId) {
        await updateVendorService(editingServiceId, payload);
        setNotice("Service updated.");
      } else {
        await createVendorService(payload);
        setNotice("Service added.");
      }
      setShowServiceForm(false);
      setEditingServiceId(null);
      setServiceForm(INITIAL_SERVICE);
      await loadPortal();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteService(svc) {
    if (!window.confirm(`Delete "${svc.name}"?`)) return;
    setError("");
    setNotice("");
    try {
      await deleteVendorService(svc.id);
      setNotice("Service removed.");
      await loadPortal();
    } catch (err) {
      setError(err.message);
    }
  }

  function toggleWeekday(dayVal) {
    setBulkWeekdays((prev) =>
      prev.includes(dayVal) ? prev.filter((d) => d !== dayVal) : [...prev, dayVal]
    );
  }

  async function handleBulkOpen(e) {
    e.preventDefault();
    if (bulkWeekdays.length === 0) {
      setError("Select at least one day of the week.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await bulkOpenAvailability(bulkStart, bulkEnd, bulkWeekdays);
      setNotice(`Added ${res.added} new open dates (${res.total_matched} matched in range).`);
      await loadPortal();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleDate(dateStr, nextBooked) {
    setError("");
    setNotice("");
    try {
      await toggleVendorAvailability(dateStr, nextBooked);
      await loadPortal();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!authLoading && !session) {
    return (
      <main className="container">
        <div className="status-box">
          Please <Link to="/login" className="back-link">log in or sign up</Link> to access the Vendor Portal.
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="container">
        <div className="status-box">Loading Vendor Portal...</div>
      </main>
    );
  }

  const coreServices = services.filter((s) => !s.is_add_on);
  const addOnServices = services.filter((s) => s.is_add_on);

  return (
    <main className="container">
      <div className="section-header" style={{ marginBottom: 20 }}>
        <div className="hero">
          <h1>{vendor ? vendor.name : "List Your Business"}</h1>
          <p style={{ marginBottom: 0 }}>
            {vendor
              ? `${vendor.category} · ${vendor.city}, ${vendor.county} County`
              : "Set up your vendor profile to publish services, pricing, and availability."}
          </p>
        </div>
        {vendor && (
          <Link to={`/vendors/${vendor.id}`} className="btn-secondary">
            View Public Listing →
          </Link>
        )}
      </div>

      {error && <div className="status-box status-error">{error}</div>}
      {notice && <div className="notice-box">{notice}</div>}

      {!vendor ? (
        <form className="filter-bar" onSubmit={handleSaveProfile}>
          <h2 style={{ margin: "0 0 14px", fontSize: "1.15rem" }}>Business Details</h2>
          <div className="filter-grid">
            <label className="field field-wide">
              <span>Business Name</span>
              <input
                type="text"
                required
                placeholder="e.g. Wasatch Sound & Lighting"
                value={profileForm.name}
                onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Category</span>
              <select
                required
                value={profileForm.category_id}
                onChange={(e) => setProfileForm({ ...profileForm, category_id: e.target.value })}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>City</span>
              <input
                type="text"
                required
                placeholder="e.g. Provo"
                value={profileForm.city}
                onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
              />
            </label>

            <label className="field">
              <span>County</span>
              <input
                type="text"
                required
                placeholder="e.g. Utah"
                value={profileForm.county}
                onChange={(e) => setProfileForm({ ...profileForm, county: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Contact Email</span>
              <input
                type="email"
                placeholder="bookings@yourbusiness.com"
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Phone</span>
              <input
                type="text"
                placeholder="(801) 555-0199"
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
              />
            </label>

            <label className="field field-wide">
              <span>Description</span>
              <input
                type="text"
                placeholder="Tell clients what makes your business stand out..."
                value={profileForm.description}
                onChange={(e) => setProfileForm({ ...profileForm, description: e.target.value })}
              />
            </label>
          </div>

          <div className="filter-footer">
            <span />
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Creating..." : "Create Vendor Profile"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="service-controls" style={{ marginBottom: 18 }}>
            <button
              type="button"
              className={activeTab === "services" ? "btn-primary" : "btn-secondary"}
              onClick={() => setActiveTab("services")}
            >
              Services & Pricing ({services.length})
            </button>
            <button
              type="button"
              className={activeTab === "availability" ? "btn-primary" : "btn-secondary"}
              onClick={() => setActiveTab("availability")}
            >
              Availability ({availability.filter((a) => !a.is_booked).length} open)
            </button>
            <button
              type="button"
              className={activeTab === "profile" ? "btn-primary" : "btn-secondary"}
              onClick={() => setActiveTab("profile")}
            >
              Business Profile
            </button>
          </div>

          {activeTab === "services" && (
            <section className="detail-section">
              <div className="section-header" style={{ marginBottom: 14 }}>
                <div>
                  <h2>Services & Pricing Menu</h2>
                  <p className="muted-text" style={{ margin: 0 }}>
                    Offer flat packages, hourly rates, per-person catering, per-item rentals, or custom quotes.
                  </p>
                </div>
                <button type="button" className="btn-primary" onClick={openNewServiceForm}>
                  {showServiceForm && !editingServiceId ? "Close Form" : "+ Add Service"}
                </button>
              </div>

              {showServiceForm && (
                <form className="filter-bar" onSubmit={handleSaveService} style={{ marginBottom: 20 }}>
                  <h3 style={{ margin: "0 0 12px", fontSize: "1.05rem" }}>
                    {editingServiceId ? "Edit Service" : "New Service or Add-On"}
                  </h3>
                  <div className="filter-grid">
                    <label className="field field-wide">
                      <span>Service Name</span>
                      <input
                        type="text"
                        required
                        placeholder="e.g. 6-Hour Wedding Reception Package"
                        value={serviceForm.name}
                        onChange={(e) => setServiceForm({ ...serviceForm, name: e.target.value })}
                      />
                    </label>

                    <label className="field">
                      <span>Pricing Model</span>
                      <select
                        value={serviceForm.price_unit}
                        onChange={(e) =>
                          setServiceForm({ ...serviceForm, price_unit: e.target.value })
                        }
                      >
                        <option value="flat">Flat / Contract</option>
                        <option value="per_hour">By Time (Per Hour)</option>
                        <option value="per_person">Per Person</option>
                        <option value="per_item">Per Item</option>
                      </select>
                    </label>

                    <label className="field">
                      <span>
                      {serviceForm.price_unit === "per_hour"
                          ? "Hourly Rate ($ / hr)"
                          : serviceForm.price_unit === "per_person"
                          ? "Price per Person ($)"
                          : serviceForm.price_unit === "per_item"
                          ? "Price per Item ($)"
                          : "Flat Package Price ($)"}
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={serviceForm.is_custom_quote}
                        required={!serviceForm.is_custom_quote}
                        placeholder={serviceForm.is_custom_quote ? "Custom Quote" : "e.g. 1500"}
                        value={serviceForm.is_custom_quote ? "" : serviceForm.base_price}
                        onChange={(e) =>
                          setServiceForm({ ...serviceForm, base_price: e.target.value })
                        }
                      />
                    </label>

                    {serviceForm.price_unit === "per_hour" && (
                      <label className="field">
                        <span>Minimum Hours</span>
                        <input
                          type="number"
                          min="1"
                          placeholder="e.g. 3"
                          value={serviceForm.min_hours}
                          onChange={(e) =>
                            setServiceForm({ ...serviceForm, min_hours: e.target.value })
                          }
                        />
                      </label>
                    )}

                    <label className="field">
                      <span>Min Guests (optional)</span>
                      <input
                        type="number"
                        min="1"
                        placeholder="e.g. 25"
                        value={serviceForm.min_guests}
                        onChange={(e) =>
                          setServiceForm({ ...serviceForm, min_guests: e.target.value })
                        }
                      />
                    </label>

                    <label className="field">
                      <span>Max Guests (optional)</span>
                      <input
                        type="number"
                        min="1"
                        placeholder="e.g. 250"
                        value={serviceForm.max_guests}
                        onChange={(e) =>
                          setServiceForm({ ...serviceForm, max_guests: e.target.value })
                        }
                      />
                    </label>

                    <label className="field field-wide">
                      <span>Description</span>
                      <input
                        type="text"
                        placeholder="What's included in this service?"
                        value={serviceForm.description}
                        onChange={(e) =>
                          setServiceForm({ ...serviceForm, description: e.target.value })
                        }
                      />
                    </label>
                  </div>
                    {!serviceForm.is_custom_quote && serviceForm.base_price !== "" && (
                    <div className="service-meta" style={{ marginTop: 8 }}>
                        <strong>Client preview:</strong>{" "}
                        {serviceForm.price_unit === "per_hour" && Number(serviceForm.min_hours) > 1
                        ? `$${(Number(serviceForm.base_price) * Number(serviceForm.min_hours)).toLocaleString()} minimum ($${Number(serviceForm.base_price).toLocaleString()}/hr × ${serviceForm.min_hours} hrs)`
                        : serviceForm.price_unit === "per_hour"
                        ? `$${Number(serviceForm.base_price).toLocaleString()} / hr`
                        : serviceForm.price_unit === "per_person"
                        ? `$${Number(serviceForm.base_price).toLocaleString()} / person`
                        : serviceForm.price_unit === "per_item"
                        ? `$${Number(serviceForm.base_price).toLocaleString()} / item`
                        : `$${Number(serviceForm.base_price).toLocaleString()} flat`}
                    </div>
                    )}
                  <div
                    style={{
                      display: "flex",
                      gap: 20,
                      flexWrap: "wrap",
                      marginTop: 12,
                      fontSize: "0.9rem",
                    }}
                  >
                    <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={serviceForm.is_custom_quote}
                        onChange={(e) =>
                          setServiceForm({ ...serviceForm, is_custom_quote: e.target.checked })
                        }
                      />
                      Custom quote (hide fixed price)
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={serviceForm.is_add_on}
                        onChange={(e) =>
                          setServiceForm({ ...serviceForm, is_add_on: e.target.checked })
                        }
                      />
                      Optional Add-On
                    </label>
                  </div>

                  {serviceForm.is_add_on && (
                    <div className="filter-grid" style={{ marginTop: 12 }}>
                      <label className="field field-wide">
                        <span>Requires Base Service (optional)</span>
                        <select
                          value={serviceForm.parent_service_id}
                          onChange={(e) =>
                            setServiceForm({
                              ...serviceForm,
                              parent_service_id: e.target.value,
                            })
                          }
                        >
                          <option value="">Any core service (general add-on)</option>
                          {coreServices.map((core) => (
                            <option key={core.id} value={core.id}>
                              {core.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}

                  <div className="filter-footer">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setShowServiceForm(false);
                        setEditingServiceId(null);
                      }}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="btn-primary" disabled={saving}>
                      {saving ? "Saving..." : editingServiceId ? "Save Service" : "Add Service"}
                    </button>
                  </div>
                </form>
              )}

              {services.length === 0 ? (
                <p className="muted-text">
                  No services yet. Click <strong>+ Add Service</strong> to publish your first package.
                </p>
              ) : (
                <>
                  <h3 className="subsection-title">Core Packages ({coreServices.length})</h3>
                  {coreServices.map((svc) => (
                    <div key={svc.id} className="service-row">
                      <div>
                        <div className="service-title">{svc.name}</div>
                        {svc.description && <p className="service-desc">{svc.description}</p>}
                        <div className="service-meta">
                          {svc.min_hours ? `${svc.min_hours}-hr minimum · ` : ""}
                          {svc.min_guests || svc.max_guests
                            ? `Guests: ${svc.min_guests || 1}–${svc.max_guests || "∞"}`
                            : "Any guest count"}
                        </div>
                      </div>
                      <div className="service-action">
                        <div className="price">{formatServicePrice(svc)}</div>
                        <div className="service-controls">
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => openEditServiceForm(svc)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-danger"
                            onClick={() => handleDeleteService(svc)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}

                  {addOnServices.length > 0 && (
                    <>
                      <h3 className="subsection-title" style={{ marginTop: 22 }}>
                        Optional Add-Ons ({addOnServices.length})
                      </h3>
                      {addOnServices.map((svc) => (
                        <div key={svc.id} className="service-row">
                          <div>
                            <div className="service-title">
                              {svc.name} <span className="badge">Add-on</span>
                            </div>
                            {svc.description && <p className="service-desc">{svc.description}</p>}
                            {svc.parent_service_id && (
                              <div className="service-meta">
                                Requires:{" "}
                                {coreServices.find((c) => c.id === svc.parent_service_id)?.name ||
                                  "Base package"}
                              </div>
                            )}
                          </div>
                          <div className="service-action">
                            <div className="price">{formatServicePrice(svc)}</div>
                            <div className="service-controls">
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => openEditServiceForm(svc)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn-danger"
                                onClick={() => handleDeleteService(svc)}
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </>
              )}
            </section>
          )}

          {activeTab === "availability" && (
            <section className="detail-section">
              <h2>Manage Availability</h2>
              <p className="muted-text">
                Bulk-open your regular operating days, then click any date below to block or reopen it.
              </p>

              <form className="filter-bar" onSubmit={handleBulkOpen} style={{ marginBottom: 18 }}>
                <h3 style={{ margin: "0 0 12px", fontSize: "1rem" }}>Bulk Open Weekly Schedule</h3>
                <div className="filter-grid">
                  <label className="field">
                    <span>From</span>
                    <input
                      type="date"
                      required
                      value={bulkStart}
                      onChange={(e) => setBulkStart(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>To</span>
                    <input
                      type="date"
                      required
                      value={bulkEnd}
                      onChange={(e) => setBulkEnd(e.target.value)}
                    />
                  </label>
                  <div className="field field-wide">
                    <span>Operating Days</span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                      {WEEKDAYS.map((d) => (
                        <button
                          key={d.value}
                          type="button"
                          className={
                            bulkWeekdays.includes(d.value) ? "btn-primary" : "btn-secondary"
                          }
                          style={{ padding: "6px 10px", fontSize: "0.85rem" }}
                          onClick={() => toggleWeekday(d.value)}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="filter-footer">
                  <span />
                  <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? "Opening..." : "Open Matching Dates"}
                  </button>
                </div>
              </form>

              <div
                style={{
                  display: "flex",
                  gap: 10,
                  alignItems: "center",
                  flexWrap: "wrap",
                  marginBottom: 18,
                }}
              >
                <input
                  type="date"
                  value={singleDate}
                  onChange={(e) => setSingleDate(e.target.value)}
                  style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d1d5db" }}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleToggleDate(singleDate, false)}
                >
                  Mark Open
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleToggleDate(singleDate, true)}
                >
                  Block Date
                </button>
              </div>

              <h3 className="subsection-title">
                Upcoming Dates ({availability.length}) — click any date to toggle
              </h3>
              {availability.length === 0 ? (
                <p className="muted-text">
                  No upcoming dates yet. Use <strong>Bulk Open Weekly Schedule</strong> above to add your open days.
                </p>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                  {availability.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => handleToggleDate(a.date, !a.is_booked)}
                      className={a.is_booked ? "btn-secondary" : "btn-primary"}
                      style={{
                        padding: "6px 12px",
                        fontSize: "0.85rem",
                        opacity: a.is_booked ? 0.65 : 1,
                        textDecoration: a.is_booked ? "line-through" : "none",
                      }}
                      title={a.is_booked ? "Click to mark open" : "Click to block date"}
                    >
                      {a.date} · {a.is_booked ? "Blocked" : "Open"}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === "profile" && (
            <form className="filter-bar" onSubmit={handleSaveProfile}>
              <h2 style={{ margin: "0 0 14px", fontSize: "1.15rem" }}>Edit Business Profile</h2>
              <div className="filter-grid">
                <label className="field field-wide">
                  <span>Business Name</span>
                  <input
                    type="text"
                    required
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span>Category</span>
                  <select
                    required
                    value={profileForm.category_id}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, category_id: e.target.value })
                    }
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>City</span>
                  <input
                    type="text"
                    required
                    value={profileForm.city}
                    onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span>County</span>
                  <input
                    type="text"
                    required
                    value={profileForm.county}
                    onChange={(e) => setProfileForm({ ...profileForm, county: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span>Contact Email</span>
                  <input
                    type="email"
                    value={profileForm.email}
                    onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span>Phone</span>
                  <input
                    type="text"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  />
                </label>

                <label className="field field-wide">
                  <span>Description</span>
                  <input
                    type="text"
                    value={profileForm.description}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, description: e.target.value })
                    }
                  />
                </label>
              </div>

              <div className="filter-footer">
                <span />
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </main>
  );
}