import { useEffect, useRef } from "react";
import L from "leaflet";

// Fix default marker icon paths in Vite builds
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function VendorMap({ vendors = [], center, radiusMiles = 35 }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current).setView([40.2338, -111.6585], 10);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Update center, radius circle, and vendor markers when props change
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const mappableVendors = vendors.filter(
      (v) => v.latitude != null && v.longitude != null
    );

    const targetCenter =
      center ||
      (mappableVendors.length > 0
        ? [Number(mappableVendors[0].latitude), Number(mappableVendors[0].longitude)]
        : [40.2338, -111.6585]);

    const zoom =
      !radiusMiles || radiusMiles <= 0
        ? 10
        : radiusMiles <= 15
        ? 11
        : radiusMiles <= 30
        ? 10
        : radiusMiles <= 60
        ? 9
        : 8;

    map.setView(targetCenter, zoom, { animate: true });

    if (center && radiusMiles > 0) {
      L.circle(center, {
        radius: Number(radiusMiles) * 1609.34,
        color: "#3b82f6",
        fillColor: "#3b82f6",
        fillOpacity: 0.1,
        weight: 1.5,
      }).addTo(layer);
    }

    mappableVendors.forEach((v) => {
      const distanceHtml =
        v.distance_miles != null
          ? `<div style="font-size:0.82rem;margin-top:2px;">${Number(
              v.distance_miles
            ).toFixed(1)} mi away</div>`
          : "";

      const isVenue = (v.category || "").toLowerCase() === "venue";
      const radiusHtml =
        !isVenue && v.service_radius_miles
          ? `<div style="font-size:0.8rem;opacity:0.8;margin-top:2px;">Travels up to ${escapeHtml(
              v.service_radius_miles
            )} mi</div>`
          : "";

      const popupHtml = `
        <div style="min-width:160px;">
          <strong>${escapeHtml(v.name)}</strong>
          <div style="font-size:0.85rem;margin-top:2px;">
            ${escapeHtml(v.category)} · ${escapeHtml(v.city)}
          </div>
          ${distanceHtml}
          ${radiusHtml}
          <div style="margin-top:6px;">
            <a href="/vendors/${v.id}">View Vendor →</a>
          </div>
        </div>
      `;

      L.marker([Number(v.latitude), Number(v.longitude)])
        .bindPopup(popupHtml)
        .addTo(layer);
    });
  }, [vendors, center, radiusMiles]);

  return (
    <div
      ref={containerRef}
      style={{
        height: 400,
        width: "100%",
        borderRadius: 12,
        overflow: "hidden",
        border: "1px solid rgba(255,255,255,0.12)",
        marginBottom: 18,
      }}
    />
  );
}