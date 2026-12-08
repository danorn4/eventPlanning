import { getVendorPhoto } from "../utils/vendorPhotos";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  createBoard,
  deleteBoard,
  deleteBoardItem,
  getBoard,
  getBoards,
} from "../api/client";

const DEMO_CLIENT_ID = 1;

export default function BoardsPage() {
  const [boards, setBoards] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [isShared, setIsShared] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function loadBoards(selectAfterLoad = null) {
    try {
      const list = await getBoards(DEMO_CLIENT_ID);
      setBoards(list);

      const requestedId = selectAfterLoad ?? selectedId;
      const exists = list.some((b) => b.id === requestedId);
      const targetId = exists ? requestedId : (list[0]?.id ?? null);

      setSelectedId(targetId);
      if (targetId) {
        const detail = await getBoard(targetId);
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
    loadBoards();
  }, []);

  async function handleSelectBoard(id) {
    setSelectedId(id);
    setError("");
    try {
      const detail = await getBoard(id);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateBoard(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      const created = await createBoard({
        client_id: DEMO_CLIENT_ID,
        name: name.trim(),
        is_shared: isShared,
      });
      setName("");
      setIsShared(false);
      setShowForm(false);
      await loadBoards(created.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteBoard(board) {
    if (!window.confirm(`Delete board "${board.name}" and all saved items?`)) return;
    setError("");
    try {
      await deleteBoard(board.id);
      setSelectedId(null);
      await loadBoards(null);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRemoveItem(itemId) {
    setError("");
    try {
      await deleteBoardItem(itemId);
      await loadBoards(selectedId);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="container">
      <div className="section-header" style={{ marginBottom: 20 }}>
        <div className="hero">
          <h1>My Boards</h1>
          <p style={{ marginBottom: 0 }}>
            Save favorite vendors, jot down ideas, and compare options before booking.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => setShowForm((s) => !s)}
        >
          {showForm ? "Close Form" : "+ New Board"}
        </button>
      </div>

      {error && <div className="status-box status-error">{error}</div>}

      {showForm && (
        <form className="filter-bar" onSubmit={handleCreateBoard}>
          <h2 style={{ margin: "0 0 14px", fontSize: "1.1rem" }}>Create a New Board</h2>
          <div className="filter-grid">
            <label className="field field-wide">
              <span>Board Name</span>
              <input
                type="text"
                required
                placeholder="e.g. Reception Venues, Favorite DJs..."
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="field" style={{ justifyContent: "flex-end" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8, paddingBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={isShared}
                  onChange={(e) => setIsShared(e.target.checked)}
                />
                Shareable board
              </span>
            </label>
          </div>
          <div className="filter-footer">
            <span />
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Creating..." : "Create Board"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="status-box">Loading boards...</div>
      ) : boards.length === 0 ? (
        <div className="status-box">
          No boards yet. Click <strong>+ New Board</strong> to create your first shortlist!
        </div>
      ) : (
        <div className="events-layout">
          <section className="events-list">
            {boards.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`event-card ${b.id === selectedId ? "selected" : ""}`}
                onClick={() => handleSelectBoard(b.id)}
              >
                <div className="card-top">
                  <span className="badge">{b.item_count} saved</span>
                  {b.is_shared && <span className="status-pill">Shared</span>}
                </div>
                <h3 className="vendor-name">{b.name}</h3>
              </button>
            ))}
          </section>

          <section className="detail-section">
            {selectedDetail ? (
              <>
                <div className="section-header">
                  <div>
                    <h2>{selectedDetail.board.name}</h2>
                    <p className="vendor-location">
                      {selectedDetail.items.length} saved{" "}
                      {selectedDetail.items.length === 1 ? "vendor" : "vendors"}
                    </p>
                  </div>
                  <div className="service-controls">
                    <Link to="/" className="btn-secondary">
                      + Browse Vendors
                    </Link>
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => handleDeleteBoard(selectedDetail.board)}
                    >
                      Delete Board
                    </button>
                  </div>
                </div>

                {selectedDetail.items.length === 0 ? (
                  <p className="muted-text">
                    Nothing saved to this board yet. Open any vendor and click{" "}
                    <strong>+ Save to Board</strong>.
                  </p>
                ) : (
                  <div className="board-items-grid">
                    {selectedDetail.items.map((item) => (
                      <article key={item.id} className="vendor-card vendor-card-with-photo">
                        <div className="vendor-card-photo">
                          <img
                            src={item.image_url || getVendorPhoto(item.category, item.vendor_id)}
                            alt={`${item.vendor_name} — ${item.category}`}
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                        </div>

                        <div className="vendor-card-body">
                          <div className="card-top">
                            <span className="badge">{item.category}</span>
                            <span className="rating">
                              {item.avg_rating != null
                                ? `★ ${Number(item.avg_rating).toFixed(1)} (${item.review_count})`
                                : "No reviews"}
                            </span>
                          </div>

                          <h3 className="vendor-name">
                            <Link to={`/vendors/${item.vendor_id}`} className="back-link">
                              {item.vendor_name}
                            </Link>
                          </h3>
                          <p className="vendor-location">
                            {item.city}, {item.county} County
                          </p>

                          {item.note && <p className="board-note">“{item.note}”</p>}

                          <div className="card-bottom">
                            <Link to={`/vendors/${item.vendor_id}`} className="card-cta">
                              View vendor →
                            </Link>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => handleRemoveItem(item.id)}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <p className="muted-text">Select a board on the left to view saved vendors.</p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}