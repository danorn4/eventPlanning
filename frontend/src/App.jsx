import { BrowserRouter, Link, NavLink, Route, Routes } from "react-router-dom";
import ChatWidget from "./components/ChatWidget";
import AskPage from "./pages/AskPage";
import EventsPage from "./pages/EventsPage";
import SearchPage from "./pages/SearchPage";
import VendorDetailPage from "./pages/VendorDetailPage";

export default function App() {
  return (
    <BrowserRouter>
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
              <span className="nav-item muted">Boards (soon)</span>
              <NavLink
                to="/ask"
                className={({ isActive }) => (isActive ? "nav-item active" : "nav-item")}
              >
                AI Assistant
              </NavLink>
            </nav>
          </div>
        </header>

        <Routes>
          <Route path="/" element={<SearchPage />} />
          <Route path="/vendors/:id" element={<VendorDetailPage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/ask" element={<AskPage />} />
        </Routes>

        <ChatWidget />
      </div>
    </BrowserRouter>
  );
}