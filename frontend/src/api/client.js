const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API error ${res.status}: ${text || res.statusText}`);
  }
  return res.json();
}

export function getCategories() {
  return request("/categories");
}

export function getVendors(filters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== "" && value !== null && value !== undefined) {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return request(`/vendors${qs ? `?${qs}` : ""}`);
}

export function getVendor(id, eventDate = "") {
  const qs = eventDate ? `?date=${encodeURIComponent(eventDate)}` : "";
  return request(`/vendors/${id}${qs}`);
}

export function askAI(question, strategy = "single_domain", useNotes = true) {
  return request("/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      strategy,
      use_notes: useNotes,
    }),
  });
}

export function getEvents(clientId = 1) {
  return request(`/events?client_id=${clientId}`);
}

export function createEvent(payload) {
  return request("/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function updateEvent(eventId, payload) {
  return request(`/events/${eventId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function deleteEvent(eventId) {
  return request(`/events/${eventId}`, {
    method: "DELETE",
  });
}

export function getEvent(eventId) {
  return request(`/events/${eventId}`);
}

export function addBooking(eventId, serviceId, quantity = 1) {
  return request(`/events/${eventId}/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ service_id: serviceId, quantity }),
  });
}

export function confirmBooking(bookingId) {
  return request(`/bookings/${bookingId}/confirm`, {
    method: "PATCH",
  });
}

export function cancelBooking(bookingId) {
  return request(`/bookings/${bookingId}/cancel`, {
    method: "PATCH",
  });
}

export function getBoards(clientId = 1) {
  return request(`/boards?client_id=${clientId}`);
}

export function createBoard(payload) {
  return request("/boards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function deleteBoard(boardId) {
  return request(`/boards/${boardId}`, {
    method: "DELETE",
  });
}

export function getBoard(boardId) {
  return request(`/boards/${boardId}`);
}

export function addBoardItem(boardId, payload) {
  return request(`/boards/${boardId}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function deleteBoardItem(itemId) {
  return request(`/board-items/${itemId}`, {
    method: "DELETE",
  });
}

export function createReview(bookingId, rating, comment = "") {
  return request(`/bookings/${bookingId}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      rating: Number(rating),
      comment: comment.trim() || null,
    }),
  });
}