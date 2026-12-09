import { useEffect } from "react";
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { Link } from "react-router-dom";
import L from "leaflet";

// Fix default marker icon paths in Vite builds
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

function RecenterMap({ center, radiusMiles }) {
  const map = useMap();

  useEffect(() => {
    if (!center) return;
    const zoom =
      radiusMiles <= 15 ? 11 : radiusMiles <= 30 ? 10 : radiusMiles <= 60 ? 9 : 8;
    map.setView(center, zoom, { animate: true });
  }, [center, radiusMiles, map]);

  return null;
}

export default function VendorMap({ vendors = [], center, radiusMiles = 35 }) {
  const mappableVendors = vendors.filter(
    (v) => v.latitude != null && v.longitude != null
  );

  const fallbackCenter =
    center ||
    (mappableVendors.length > 0
      ? [Number(mappableVendors[0].latitude), Number(mappableVendors[0].longitude)]
      : [40.2338, -111.6585]);

  return (
    <div
      style={{
        height: 400,
        width: "100%",
        borderRadius: 12,
        overflow: "hidden",
        border: "1px solid rgba(255,255,255,0.12)",
        marginBottom: 18,
      }}
    >
      <MapContainer
        center={fallbackCenter}
        zoom={10}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <RecenterMap center={fallbackCenter} radiusMiles={radiusMiles} />

        {center && radiusMiles > 0 && (
          <Circle
            center={center}
            radius={Number(radiusMiles) * 1609.34}
            pathOptions={{
              color: "#3b82f6",
              fillColor: "#3b82f6",
              fillOpacity: 0.1,
              weight: 1.5,
            }}
          />
        )}

        {mappableVendors.map((v) => (
          <Marker
            key={v.id}
            position={[Number(v.latitude), Number(v.longitude)]}
          >
            <Popup>
              <div style={{ minWidth: 160 }}>
                <strong>{v.name}</strong>
                <div style={{ fontSize: "0.85rem", marginTop: 2 }}>
                  {v.category} · {v.city}
                </div>
                {v.distance_miles != null && (
                  <div style={{ fontSize: "0.82rem", marginTop: 2 }}>
                    {Number(v.distance_miles).toFixed(1)} mi away
                  </div>
                )}
                <div style={{ marginTop: 6 }}>
                  <Link to={`/vendors/${v.id}`}>View Vendor →</Link>
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}