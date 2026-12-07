import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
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
              <Link to="/" className="nav-item active">
                Search
              </Link>
              <span className="nav-item muted">Events (soon)</span>
              <span className="nav-item muted">Boards (soon)</span>
              <span className="nav-item muted">AI Assistant (soon)</span>
            </nav>
          </div>
        </header>

        <Routes>
          <Route path="/" element={<SearchPage />} />
          <Route path="/vendors/:id" element={<VendorDetailPage />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}