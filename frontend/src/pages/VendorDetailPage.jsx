import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { addBooking, getEvent, getEvents, getVendor } from "../api/client";

function formatMoney(value) {
  return `$${Number(value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function formatDateLabel(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatServicePrice(service, guestsNum) {
  const base = formatMoney(service.base_price);
  if (service.price_unit === "per_person") {
    if (guestsNum > 0) {
      const total = formatMoney(Number(service.base_price) * guestsNum);
      return `${total} (${base}/person × ${guestsNum})`;
    }
    return `${base} / person`;
  }
  if (service.price_unit === "per_hour") return `${base} / hour`;
  if (service.price_unit === "per_item") return `${base} / item`;
  return `${base} flat`;
}

function guestFitWarning(service, guestsNum) {
  if (!guestsNum) return null;
  if (service.min_guests && guestsNum < service.min_guests) {
    return `Requires at least ${service.min_guests} guests`;
  }
  if (service.max_guests && guestsNum > service.max_guests) {
    return `Supports up to ${service.max_guests} guests`;
  }
  return null;
}

export default function VendorDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const initialEventId = searchParams.get("eventId") || "";
  const [guests, setGuests] = useState(searchParams.get("guests") || "");
  const [data, setData] = useState(null);
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(initialEventId);
  const [bookedServiceIds, setBookedServiceIds] = useState(new Set());
  const [bookingIdInFlight, setBookingIdInFlight] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    getEvents(1)
      .then((eventsRes) => {
        if (cancelled) return;
        setEvents(eventsRes);
        if (eventsRes.length > 0) {
          const matched = eventsRes.find((e) => String(e.id) === initialEventId);
          const chosen = matched || eventsRes[0];
          setSelectedEventId(String(chosen.id));
          if (!searchParams.get("guests")) {
            setGuests(String(chosen.guest_count));
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialEventId, searchParams]);

  const selectedEvent = events.find((e) => String(e.id) === selectedEventId) || null;
  const selectedEventDate = selectedEvent?.event_date || "";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");

    getVendor(id, selectedEventDate)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, selectedEventDate]);

  useEffect(() => {
    if (!selectedEventId) {
      setBookedServiceIds(new Set());
      return;
    }
    let cancelled = false;
    getEvent(selectedEventId)
      .then((res) => {
        if (cancelled) return;
        const activeIds = new Set(
          res.bookings
            .filter((b) => b.status !== "cancelled")
            .map((b) => b.service_id)
        );
        setBookedServiceIds(activeIds);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedEventId]);

  async function handleBook(service) {
    if (!selectedEventId) {
      setNotice("Create an event on the Events tab first so we know where to add this service.");
      return;
    }
    setBookingIdInFlight(service.id);
    setNotice("");
    try {
      const booking = await addBooking(Number(selectedEventId), service.id, 1);
      setBookedServiceIds((prev) => new Set(prev).add(service.id));
      setNotice(
        `Added "${service.name}" (${formatMoney(booking.agreed_price)}) to ${
          selectedEvent ? selectedEvent.name : "your event"
        }!`
      );
    } catch (err) {
      setNotice(`Could not add booking: ${err.message}`);
    } finally {
      setBookingIdInFlight(null);
    }
  }

  if (loading && !data) {
    return (
      <main className="container">
        <div className="status-box">Loading vendor details...</div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="container">
        <Link to="/" className="back-link">← Back to Search</Link>
        <div className="status-box status-error">
          {error || "Vendor not found."}
        </div>
      </main>
    );
  }

  const { vendor, services, reviews, next_free_dates, checked_date_status } = data;
  const guestsNum = Number(guests) > 0 ? Number(guests) : 0;
  const mainServices = services.filter((s) => !s.is_add_on);
  const addOnServices = services.filter((s) => s.is_add_on);

  return (
    <main className="container">
      <div className="detail-top-bar">
        <Link to="/" className="back-link">← Back to Search</Link>
        <button
          type="button"
          className="btn-secondary"
          onClick={() =>
            setNotice("Boards are coming next — you'll be able to save this vendor to any board.")
          }
        >
          + Save to Board
        </button>
      </div>

      {notice && (
        <div className="notice-box">
          <span>
            {notice}{" "}
            {notice.startsWith("Added") && (
              <Link
                to={`/events?eventId=${selectedEventId}`}
                className="back-link"
                style={{ marginLeft: 8 }}
              >
                View in Events →
              </Link>
            )}
          </span>
          <button type="button" className="notice-close" onClick={() => setNotice("")}>
            ×
          </button>
        </div>
      )}

      <section className="detail-header">
        <div className="card-top">
          <span className="badge">{vendor.category}</span>
          <span className="rating">
            {vendor.avg_rating != null
              ? `★ ${Number(vendor.avg_rating).toFixed(1)} (${vendor.review_count} reviews)`
              : "No reviews yet"}
          </span>
        </div>
        <h1>{vendor.name}</h1>
        <p className="vendor-location">
          {vendor.city}, {vendor.county} County
        </p>
        <p className="detail-desc">{vendor.description}</p>
        <div className="contact-row">
          {vendor.email && <span>Email: {vendor.email}</span>}
          {vendor.phone && <span>Phone: {vendor.phone}</span>}
        </div>
      </section>

      <div className="detail-layout">
        <div className="detail-main">
          <section className="detail-section">
            <div className="section-header">
              <h2>Services & Pricing</h2>
              <div className="service-controls">
                {events.length > 0 && (
                  <label className="inline-guests">
                    <span>Event:</span>
                    <select
                      value={selectedEventId}
                      onChange={(e) => {
                        setSelectedEventId(e.target.value);
                        const ev = events.find((x) => String(x.id) === e.target.value);
                        if (ev) setGuests(String(ev.guest_count));
                      }}
                    >
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name} ({ev.guest_count} guests)
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="inline-guests">
                  <span>Guests:</span>
                  <input
                    type="number"
                    min="1"
                    placeholder="100"
                    value={guests}
                    onChange={(e) => setGuests(e.target.value)}
                  />
                </label>
              </div>
            </div>

            {mainServices.map((s) => {
              const warning = guestFitWarning(s, guestsNum);
              const alreadyBooked = bookedServiceIds.has(s.id);
              return (
                <div key={s.id} className="service-row">
                  <div>
                    <div className="service-title">{s.name}</div>
                    {s.description && <p className="service-desc">{s.description}</p>}
                    {(s.min_guests || s.max_guests) && (
                      <div className="service-meta">
                        Guests: {s.min_guests ?? "Any"} – {s.max_guests ?? "Any"}
                      </div>
                    )}
                    {warning && <div className="hint-warn">{warning}</div>}
                  </div>
                  <div className="service-action">
                    <div className="price">{formatServicePrice(s, guestsNum)}</div>
                    <button
                      type="button"
                      className={alreadyBooked ? "btn-secondary" : "btn-primary"}
                      disabled={alreadyBooked || bookingIdInFlight === s.id}
                      onClick={() => handleBook(s)}
                    >
                      {alreadyBooked
                        ? "✓ Added"
                        : bookingIdInFlight === s.id
                        ? "Adding..."
                        : "Book Service"}
                    </button>
                  </div>
                </div>
              );
            })}

            {addOnServices.length > 0 && (
              <>
                <h3 className="subsection-title">Optional Add-ons</h3>
                {addOnServices.map((s) => {
                  const alreadyBooked = bookedServiceIds.has(s.id);
                  return (
                    <div key={s.id} className="service-row service-addon">
                      <div>
                        <div className="service-title">
                          {s.name} <span className="addon-tag">Add-on</span>
                        </div>
                        {s.description && <p className="service-desc">{s.description}</p>}
                      </div>
                      <div className="service-action">
                        <div className="price">{formatServicePrice(s, guestsNum)}</div>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={alreadyBooked || bookingIdInFlight === s.id}
                          onClick={() => handleBook(s)}
                        >
                          {alreadyBooked
                            ? "✓ Added"
                            : bookingIdInFlight === s.id
                            ? "Adding..."
                            : "Add to Event"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </section>

          <section className="detail-section">
            <h2>Recent Reviews ({reviews.length})</h2>
            {reviews.length === 0 ? (
              <p className="muted-text">No reviews yet for this vendor.</p>
            ) : (
              <div className="reviews-list">
                {reviews.map((r) => (
                  <article key={r.id} className="review-card">
                    <div className="review-top">
                      <strong>{r.reviewer}</strong>
                      <span className="rating">{"★".repeat(r.rating)}</span>
                    </div>
                    {r.comment && <p className="review-comment">{r.comment}</p>}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="detail-sidebar">
          <section className="detail-section">
            <h2>Availability</h2>

            {selectedEvent && checked_date_status && (
              <div
                className={`avail-card ${
                  checked_date_status === "available" ? "avail-ok" : "avail-no"
                }`}
              >
                <div className="avail-title">
                  {checked_date_status === "available"
                    ? "✓ Available for your event"
                    : checked_date_status === "booked"
                    ? "✕ Already booked on this date"
                    : "Not listed for this date"}
                </div>
                <div className="avail-sub">
                  {selectedEvent.name} · {formatDateLabel(selectedEvent.event_date)}
                </div>
              </div>
            )}

            <h3 className="subsection-title">
              {selectedEvent ? "Other Upcoming Open Dates" : "Next Open Dates"}
            </h3>
            {next_free_dates.length === 0 ? (
              <p className="muted-text">No open dates listed.</p>
            ) : (
              <ul className="date-list">
                {next_free_dates.map((d) => (
                  <li key={d} className="date-pill">
                    {formatDateLabel(d)}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}