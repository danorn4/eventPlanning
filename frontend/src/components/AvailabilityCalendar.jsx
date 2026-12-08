import { useMemo, useState } from "react";

const DAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toISO(year, monthIndex, day) {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

function getTodayISO() {
  const now = new Date();
  return toISO(now.getFullYear(), now.getMonth(), now.getDate());
}

export default function AvailabilityCalendar({ availability = [], onToggleDate }) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [busyDate, setBusyDate] = useState(null);

  const todayISO = getTodayISO();

  // Map "YYYY-MM-DD" -> boolean (is_booked)
  const statusByDate = useMemo(() => {
    const map = new Map();
    for (const item of availability) {
      map.set(item.date, Boolean(item.is_booked));
    }
    return map;
  }, [availability]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < firstDayOfWeek; i++) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ day, iso: toISO(viewYear, viewMonth, day) });
  }

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToToday() {
    const t = new Date();
    setViewYear(t.getFullYear());
    setViewMonth(t.getMonth());
  }

async function handleCellClick(iso) {
    if (iso < todayISO || busyDate) return;
    const exists = statusByDate.has(iso);
    const isBooked = statusByDate.get(iso);

    // Not scheduled -> Open (false) -> Blocked (true) -> Not scheduled (null)
    let nextBooked;
    if (!exists) {
      nextBooked = false;
    } else if (!isBooked) {
      nextBooked = true;
    } else {
      nextBooked = null;
    }

    setBusyDate(iso);
    try {
      await onToggleDate(iso, nextBooked);
    } finally {
      setBusyDate(null);
    }
  }

  return (
    <div
      style={{
        border: "1px solid rgba(255,255,255,0.12)",
        borderRadius: 12,
        padding: 16,
        background: "rgba(255,255,255,0.02)",
      }}
    >
      {/* Header & Navigation */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
          marginBottom: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button type="button" className="btn-secondary" onClick={prevMonth}>
            ← Prev
          </button>
          <strong style={{ minWidth: 150, textAlign: "center", fontSize: "1.05rem" }}>
            {monthLabel}
          </strong>
          <button type="button" className="btn-secondary" onClick={nextMonth}>
            Next →
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ fontSize: "0.82rem", padding: "6px 10px" }}
            onClick={goToToday}
          >
            Today
          </button>
        </div>

        {/* Color Key */}
        <div style={{ display: "flex", gap: 14, fontSize: "0.82rem", alignItems: "center" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: "#22c55e",
                display: "inline-block",
              }}
            />
            Open
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: "#ef4444",
                display: "inline-block",
              }}
            />
            Blocked / Booked
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: "rgba(255,255,255,0.2)",
                display: "inline-block",
              }}
            />
            Not scheduled
          </span>
        </div>
      </div>

      {/* Day-of-week headers */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          gap: 6,
          marginBottom: 6,
          textAlign: "center",
          fontSize: "0.8rem",
          opacity: 0.7,
          fontWeight: 600,
        }}
      >
        {DAY_HEADERS.map((d) => (
          <div key={d} style={{ padding: "4px 0" }}>
            {d}
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          gap: 6,
        }}
      >
        {cells.map((cell, idx) => {
          if (!cell) {
            return <div key={`empty-${idx}`} />;
          }

          const isPast = cell.iso < todayISO;
          const isToday = cell.iso === todayISO;
          const hasEntry = statusByDate.has(cell.iso);
          const isBooked = statusByDate.get(cell.iso);
          const isOpen = hasEntry && !isBooked;
          const isBlocked = hasEntry && isBooked;

          let bg = "rgba(255,255,255,0.04)";
          let border = "1px solid rgba(255,255,255,0.08)";
          let label = "";

          if (isOpen) {
            bg = "rgba(34, 197, 94, 0.18)";
            border = "1px solid rgba(34, 197, 94, 0.55)";
            label = "Open";
          } else if (isBlocked) {
            bg = "rgba(239, 68, 68, 0.18)";
            border = "1px solid rgba(239, 68, 68, 0.55)";
            label = "Blocked";
          }

          if (isToday) {
            border = "1px solid #3b82f6";
          }

          return (
            <button
              key={cell.iso}
              type="button"
              disabled={isPast || busyDate === cell.iso}
              onClick={() => handleCellClick(cell.iso)}
              title={
                isPast
                  ? "Past date"
                  : isOpen
                  ? "Open — click to block"
                  : isBlocked
                  ? "Blocked — click to mark open"
                  : "Not scheduled — click to mark open"
              }
              style={{
                minHeight: 62,
                padding: "8px 6px",
                borderRadius: 8,
                background: bg,
                border,
                color: "inherit",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
                cursor: isPast ? "not-allowed" : "pointer",
                opacity: isPast ? 0.35 : busyDate === cell.iso ? 0.6 : 1,
                transition: "transform 0.08s ease",
              }}
            >
              <span style={{ fontWeight: 600, fontSize: "0.95rem" }}>{cell.day}</span>
              <span
                style={{
                  fontSize: "0.7rem",
                  opacity: label ? 0.95 : 0.45,
                  color: isOpen ? "#4ade80" : isBlocked ? "#f87171" : "inherit",
                }}
              >
                {busyDate === cell.iso ? "..." : label || "—"}
              </span>
            </button>
          );
        })}
      </div>

      <p className="muted-text" style={{ marginTop: 12, marginBottom: 0, fontSize: "0.82rem" }}>
        Tip: Click any date to cycle through Open → Blocked → Not scheduled.
        <strong>Open</strong> date to <strong>Block</strong> it (and click again to reopen).
      </p>
    </div>
  );
}