import { useAuth } from "../context/AuthContext";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  cancelBooking,
  confirmBooking,
  createEvent,
  createReview,
  deleteEvent,
  getEvent,
  getEvents,
  updateEvent,
} from "../api/client";

const DEMO_CLIENT_ID = 1;

const INITIAL_FORM = {
  name: "",
  event_type: "wedding",
  event_date: "",
  city: "",
  guest_count: 100,
  budget: "",
  notes: "",
};

function formatMoney(value) {
  if (value == null) return "—";
  return `$${Number(value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function buildFindVendorsUrl(ev) {
  const params = new URLSearchParams();
  params.set("eventId", String(ev.id));
  params.set("eventName", ev.name);
  if (ev.guest_count) params.set("guests", String(ev.guest_count));
  if (ev.event_date) params.set("date", ev.event_date);
  if (ev.budget_remaining != null && Number(ev.budget_remaining) > 0) {
    params.set("max_price", String(Math.floor(Number(ev.budget_remaining))));
  }
  return `/?${params.toString()}`;
}

export default function EventsPage() {
  const { session, loading: authLoading } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlEventId = searchParams.get("eventId");

  const [events, setEvents] = useState([]);
  const [selectedId, setSelectedId] = useState(urlEventId ? Number(urlEventId) : null);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);

  // Inline review form state
  const [reviewingBookingId, setReviewingBookingId] = useState(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function loadEvents(selectAfterLoad = null) {
    try {
      const list = await getEvents();
      setEvents(list);

      const requestedId =
        selectAfterLoad ??
        selectedId ??
        (urlEventId ? Number(urlEventId) : null);
      const exists = list.some((e) => e.id === requestedId);
      const targetId = exists ? requestedId : (list[0]?.id ?? null);

      setSelectedId(targetId);
      if (targetId) {
        const detail = await getEvent(targetId);
        setSelectedDetail(detail);
      } else {
        setSelectedDetail(null);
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
  loadEvents(urlEventId ? Number(urlEventId) : null);
}, [urlEventId, session, authLoading]);

  async function handleSelectEvent(id) {
    setSelectedId(id);
    setReviewingBookingId(null);
    setSearchParams({ eventId: String(id) });
    setError("");
    try {
      const detail = await getEvent(id);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err.message);
    }
  }

  function openNewForm() {
    setEditingId(null);
    setForm(INITIAL_FORM);
    setShowForm((s) => !s);
  }

  function openEditForm(ev) {
    setEditingId(ev.id);
    setForm({
      name: ev.name || "",
      event_type: ev.event_type || "wedding",
      event_date: ev.event_date || "",
      city: ev.city || "",
      guest_count: ev.guest_count || 100,
      budget: ev.budget ?? "",
      notes: ev.notes || "",
    });
    setShowForm(true);
  }

  async function handleSaveEvent(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const payload = {
      name: form.name,
      event_type: form.event_type,
      event_date: form.event_date,
      city: form.city,
      guest_count: Number(form.guest_count),
      budget: form.budget === "" ? null : Number(form.budget),
      notes: form.notes || null,
    };

    try {
      let saved;
      if (editingId) {
        saved = await updateEvent(editingId, payload);
      } else {
        saved = await createEvent({ ...payload, client_id: DEMO_CLIENT_ID });
      }
      setForm(INITIAL_FORM);
      setEditingId(null);
      setShowForm(false);
      setSearchParams({ eventId: String(saved.id) });
      await loadEvents(saved.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEvent(ev) {
    if (!window.confirm(`Delete "${ev.name}" and all its bookings?`)) return;
    setError("");
    try {
      await deleteEvent(ev.id);
      setSearchParams({});
      setSelectedId(null);
      await loadEvents(null);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleConfirmBooking(bookingId) {
    setError("");
    try {
      await confirmBooking(bookingId);
      await loadEvents(selectedId);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCancelBooking(bookingId) {
    setError("");
    try {
      await cancelBooking(bookingId);
      await loadEvents(selectedId);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSubmitReview(e, bookingId) {
    e.preventDefault();
    setSubmittingReview(true);
    setError("");
    try {
      await createReview(bookingId, reviewRating, reviewComment);
      setReviewingBookingId(null);
      setReviewRating(5);
      setReviewComment("");
      await loadEvents(selectedId);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingReview(false);
    }
  }

  if (!authLoading && !session) {
  return (
    <main className="container">
      <div className="status-box">
        Please <Link to="/login" className="back-link">log in or sign up</Link> to manage your events and bookings.
      </div>
    </main>
  );
}
  
  return (
    <main className="container">
      <div className="section-header" style={{ marginBottom: 20 }}>
        <div className="hero">
          <h1>My Events & Budget</h1>
          <p style={{ marginBottom: 0 }}>
            Plan your events, track bookings, and watch your running total against your budget.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={openNewForm}>
          {showForm && !editingId ? "Close Form" : "+ New Event"}
        </button>
      </div>

      {error && <div className="status-box status-error">{error}</div>}

      {showForm && (
        <form className="filter-bar" onSubmit={handleSaveEvent}>
          <h2 style={{ margin: "0 0 14px", fontSize: "1.1rem" }}>
            {editingId ? "Edit Event" : "Create a New Event"}
          </h2>
          <div className="filter-grid">
            <label className="field field-wide">
              <span>Event Name</span>
              <input
                type="text"
                required
                placeholder="e.g. Summer Garden Wedding"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Type</span>
              <select
                value={form.event_type}
                onChange={(e) => setForm({ ...form, event_type: e.target.value })}
              >
                <option value="wedding">Wedding</option>
                <option value="birthday">Birthday</option>
                <option value="corporate">Corporate</option>
                <option value="anniversary">Anniversary</option>
                <option value="graduation">Graduation</option>
                <option value="other">Other</option>
              </select>
            </label>

            <label className="field">
              <span>Event Date</span>
              <input
                type="date"
                required
                value={form.event_date}
                onChange={(e) => setForm({ ...form, event_date: e.target.value })}
              />
            </label>

            <label className="field">
              <span>City</span>
              <input
                type="text"
                required
                placeholder="e.g. Provo"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Guest Count</span>
              <input
                type="number"
                min="1"
                required
                value={form.guest_count}
                onChange={(e) => setForm({ ...form, guest_count: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Budget ($)</span>
              <input
                type="number"
                min="0"
                placeholder="e.g. 10000"
                value={form.budget}
                onChange={(e) => setForm({ ...form, budget: e.target.value })}
              />
            </label>
          </div>

          <div className="filter-footer">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Save Changes" : "Create Event"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="status-box">Loading events...</div>
      ) : events.length === 0 ? (
        <div className="status-box">
          No events yet. Click <strong>+ New Event</strong> to start planning!
        </div>
      ) : (
        <div className="events-layout">
          <section className="events-list">
            {events.map((ev) => {
              const pct =
                ev.budget && ev.budget > 0
                  ? Math.min(100, Math.round((ev.total_cost / ev.budget) * 100))
                  : 0;
              return (
                <button
                  key={ev.id}
                  type="button"
                  className={`event-card ${ev.id === selectedId ? "selected" : ""}`}
                  onClick={() => handleSelectEvent(ev.id)}
                >
                  <div className="card-top">
                    <span className="badge">{ev.event_type}</span>
                    <span className="status-pill">{ev.status}</span>
                  </div>
                  <h3 className="vendor-name">{ev.name}</h3>
                  <p className="vendor-location">
                    {ev.event_date} · {ev.city} · {ev.guest_count} guests
                  </p>
                  <div className="budget-row">
                    <span>Spent: {formatMoney(ev.total_cost)}</span>
                    <span>Budget: {formatMoney(ev.budget)}</span>
                  </div>
                  {ev.budget != null && (
                    <div className="budget-bar">
                      <div
                        className={`budget-fill ${ev.within_budget ? "" : "over"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </button>
              );
            })}
          </section>

          <section className="detail-section">
            {selectedDetail ? (
              <>
                <div className="section-header">
                  <div>
                    <h2>{selectedDetail.event.name}</h2>
                    <p className="vendor-location">
                      {selectedDetail.event.event_date} · {selectedDetail.event.city} ·{" "}
                      {selectedDetail.event.guest_count} guests
                    </p>
                  </div>
                  <div className="service-controls">
                    <Link
                      to={buildFindVendorsUrl(selectedDetail.event)}
                      className="btn-primary"
                    >
                      + Find Vendors
                    </Link>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => openEditForm(selectedDetail.event)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => handleDeleteEvent(selectedDetail.event)}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <div className="budget-summary-grid">
                  <div className="stat-box">
                    <span className="stat-label">Total Cost</span>
                    <span className="stat-value">
                      {formatMoney(selectedDetail.event.total_cost)}
                    </span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-label">Budget</span>
                    <span className="stat-value">
                      {formatMoney(selectedDetail.event.budget)}
                    </span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-label">Remaining</span>
                    <span
                      className={`stat-value ${
                        selectedDetail.event.within_budget ? "text-ok" : "text-over"
                      }`}
                    >
                      {formatMoney(selectedDetail.event.budget_remaining)}
                    </span>
                  </div>
                </div>

                <h3 className="subsection-title" style={{ marginTop: 22 }}>
                  Booked Services ({selectedDetail.bookings.length})
                </h3>

                {selectedDetail.bookings.length === 0 ? (
                  <p className="muted-text">
                    No services added yet. Click <strong>+ Find Vendors</strong> to browse matching
                    vendors.
                  </p>
                ) : (
                  selectedDetail.bookings.map((b) => (
                    <div
                      key={b.id}
                      className={`booking-block ${b.status === "cancelled" ? "booking-cancelled" : ""}`}
                    >
                      <div className="service-row" style={{ borderTop: "none", paddingBottom: 8 }}>
                        <div>
                          <div className="service-title">
                            {b.service_name}{" "}
                            <span className={`status-pill status-${b.status}`}>{b.status}</span>
                          </div>
                          <p className="service-desc">
                            <Link
                              to={`/vendors/${b.vendor_id}?eventId=${selectedDetail.event.id}`}
                              className="back-link"
                            >
                              {b.vendor_name}
                            </Link>{" "}
                            · {b.category}
                            {b.quantity > 1 ? ` · Qty: ${b.quantity}` : ""}
                          </p>
                          {b.confirmation_code && (
                            <div className="service-meta">Confirmation: {b.confirmation_code}</div>
                          )}
                          {b.review_id && (
                            <div className="reviewed-badge">
                              Reviewed: {"★".repeat(b.review_rating)}
                              {b.review_comment ? ` — “${b.review_comment}”` : ""}
                            </div>
                          )}
                        </div>
                        <div className="service-action">
                          <div className="price">{formatMoney(b.agreed_price)}</div>
                          <div className="service-controls">
                            {b.status === "pending" && (
                              <button
                                type="button"
                                className="btn-primary"
                                onClick={() => handleConfirmBooking(b.id)}
                              >
                                Confirm
                              </button>
                            )}
                            {b.status === "confirmed" && !b.review_id && (
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => {
                                  setReviewingBookingId(
                                    reviewingBookingId === b.id ? null : b.id
                                  );
                                  setReviewRating(5);
                                  setReviewComment("");
                                }}
                              >
                                {reviewingBookingId === b.id ? "Close" : "Leave Review"}
                              </button>
                            )}
                            {b.status !== "cancelled" && (
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => handleCancelBooking(b.id)}
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {reviewingBookingId === b.id && (
                        <form
                          className="review-form-inline"
                          onSubmit={(e) => handleSubmitReview(e, b.id)}
                        >
                          <div className="filter-grid">
                            <label className="field">
                              <span>Rating</span>
                              <select
                                value={reviewRating}
                                onChange={(e) => setReviewRating(Number(e.target.value))}
                              >
                                <option value={5}>★★★★★ (5 - Excellent)</option>
                                <option value={4}>★★★★ (4 - Great)</option>
                                <option value={3}>★★★ (3 - Good)</option>
                                <option value={2}>★★ (2 - Fair)</option>
                                <option value={1}>★ (1 - Poor)</option>
                              </select>
                            </label>
                            <label className="field field-wide">
                              <span>Comment (optional)</span>
                              <input
                                type="text"
                                placeholder="How did this vendor do?"
                                value={reviewComment}
                                onChange={(e) => setReviewComment(e.target.value)}
                              />
                            </label>
                          </div>
                          <div className="filter-footer">
                            <span />
                            <button
                              type="submit"
                              className="btn-primary"
                              disabled={submittingReview}
                            >
                              {submittingReview ? "Submitting..." : "Submit Review"}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  ))
                )}
              </>
            ) : (
              <p className="muted-text">Select an event on the left to see its bookings.</p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}