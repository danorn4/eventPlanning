import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  addBoardItem,
  addBooking,
  createBoard,
  getBoards,
  getEvent,
  getEvents,
  getVendor,
} from "../api/client";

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

  const [boards, setBoards] = useState([]);
  const [showBoardPanel, setShowBoardPanel] = useState(false);
  const [selectedBoardId, setSelectedBoardId] = useState("");
  const [newBoardName, setNewBoardName] = useState("");
  const [boardNote, setBoardNote] = useState("");
  const [savingBoard, setSavingBoard] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([getEvents(1).catch(() => []), getBoards(1).catch(() => [])]).then(
      ([eventsRes, boardsRes]) => {
        if (cancelled) return;
        setEvents(eventsRes);
        setBoards(boardsRes);
        if (boardsRes.length > 0) {
          setSelectedBoardId(String(boardsRes[0].id));
        }
        if (eventsRes.length > 0) {
          const matched = eventsRes.find((e) => String(e.id) === initialEventId);
          const chosen = matched || eventsRes[0];
          setSelectedEventId(String(chosen.id));
          if (!searchParams.get("guests")) {
            setGuests(String(chosen.guest_count));
          }
        }
      }
    );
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

  async function handleSaveToBoard(e) {
    e.preventDefault();
    setSavingBoard(true);
    setNotice("");
    try {
      let targetBoardId = selectedBoardId ? Number(selectedBoardId) : null;
      let targetBoardName =
        boards.find((b) => String(b.id) === selectedBoardId)?.name || "your board";

      if (!targetBoardId) {
        if (!newBoardName.trim()) {
          setNotice("Enter a board name first.");
          setSavingBoard(false);
          return;
        }
        const created = await createBoard({ client_id: 1, name: newBoardName.trim() });
        setBoards((prev) => [created, ...prev]);
        setSelectedBoardId(String(created.id));
        targetBoardId = created.id;
        targetBoardName = created.name;
        setNewBoardName("");
      }

      await addBoardItem(targetBoardId, {
        vendor_id: Number(id),
        note: boardNote.trim() || null,
      });
      setBoardNote("");
      setShowBoardPanel(false);
      setNotice(`Saved to board "${targetBoardName}"!`);
    } catch (err) {
      setNotice(`Could not save to board: ${err.message}`);
    } finally {
      setSavingBoard(false);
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
          onClick={() => setShowBoardPanel((s) => !s)}
        >
          {showBoardPanel ? "Close" : "+ Save to Board"}
        </button>
      </div>

      {showBoardPanel && (
        <form className="filter-bar" onSubmit={handleSaveToBoard}>
          <div className="filter-grid">
            {boards.length > 0 ? (
              <label className="field">
                <span>Board</span>
                <select
                  value={selectedBoardId}
                  onChange={(e) => setSelectedBoardId(e.target.value)}
                >
                  {boards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                  <option value="">+ Create new board...</option>
                </select>
              </label>
            ) : null}

            {(!selectedBoardId || boards.length === 0) && (
              <label className="field">
                <span>New Board Name</span>
                <input
                  type="text"
                  required
                  placeholder="e.g. Favorite Venues"
                  value={newBoardName}
                  onChange={(e) => setNewBoardName(e.target.value)}
                />
              </label>
            )}

            <label className="field field-wide">
              <span>Note (optional)</span>
              <input
                type="text"
                placeholder="e.g. Love their buffet pricing for 100 guests"
                value={boardNote}
                onChange={(e) => setBoardNote(e.target.value)}
              />
            </label>
          </div>
          <div className="filter-footer">
            <span />
            <button type="submit" className="btn-primary" disabled={savingBoard}>
              {savingBoard ? "Saving..." : "Save Vendor"}
            </button>
          </div>
        </form>
      )}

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
            {notice.startsWith("Saved to board") && (
              <Link to="/boards" className="back-link" style={{ marginLeft: 8 }}>
                View Boards →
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