import VendorPortalPage from "./pages/VendorPortalPage";
import { BrowserRouter, Link, NavLink, Route, Routes } from "react-router-dom";
import ChatWidget from "./components/ChatWidget";
import { AuthProvider, useAuth } from "./context/AuthContext";
import AskPage from "./pages/AskPage";
import BoardsPage from "./pages/BoardsPage";
import EventsPage from "./pages/EventsPage";
import LoginPage from "./pages/LoginPage";
import SearchPage from "./pages/SearchPage";
import VendorDetailPage from "./pages/VendorDetailPage";
import "leaflet/dist/leaflet.css";

function AppShell() {
  const { client, session, loading: authLoading, signOut } = useAuth();

  return (
    <div className="app">
      <header className="navbar">
        <div className="navbar-inner">
          <Link to="/" className="brand">
            Utah Event Hub
          </Link>
          <nav className="nav-links">
            <NavLink
              to="/"
              end
              className={({ isActive }) => (isActive ? "nav-item active" : "nav-item")}
            >
              Search
            </NavLink>
            <NavLink
              to="/events"
              className={({ isActive }) => (isActive ? "nav-item active" : "nav-item")}
            >
              Events
            </NavLink>
            <NavLink
              to="/boards"
              className={({ isActive }) => (isActive ? "nav-item active" : "nav-item")}
            >
              Boards
            </NavLink>
            <NavLink
              to="/ask"
              className={({ isActive }) => (isActive ? "nav-item active" : "nav-item")}
            >
              AI Assistant
            </NavLink>
            <NavLink
              to="/vendor"
              className={({ isActive }) => (isActive ? "nav-item active" : "nav-item")}
            >
              Vendor Portal
            </NavLink>

            {!authLoading &&
              (session ? (
                <>
                  <span className="nav-item" style={{ cursor: "default", opacity: 0.85 }}>
                    {client?.first_name || "Account"}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "6px 12px", fontSize: "0.85rem" }}
                    onClick={signOut}
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <NavLink
                  to="/login"
                  className={({ isActive }) => (isActive ? "nav-item active" : "nav-item")}
                >
                  Log In
                </NavLink>
              ))}
          </nav>
        </div>
      </header>

      <Routes>
        <Route path="/" element={<SearchPage />} />
        <Route path="/vendors/:id" element={<VendorDetailPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/boards" element={<BoardsPage />} />
        <Route path="/ask" element={<AskPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/vendor" element={<VendorPortalPage />} />
      </Routes>

      <ChatWidget />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </BrowserRouter>
  );
}