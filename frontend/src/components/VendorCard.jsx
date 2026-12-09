import { Link } from "react-router-dom";
import { getVendorPhoto } from "../utils/vendorPhotos";

function formatPrice(vendor, guests) {
  if (vendor.starting_price == null) return "Contact for pricing";

  const amount = Number(vendor.starting_price).toLocaleString("en-US", {
    maximumFractionDigits: 0,
  });
  const unit = vendor.starting_price_unit;

  if (unit === "per_person") {
    return guests ? `$${amount} est. (${guests} guests)` : `$${amount} / person`;
  }
  if (unit === "per_hour") return `$${amount} / hr`;
  if (unit === "per_item") return `$${amount} / item`;
  return `From $${amount}`;
}

export default function VendorCard({ vendor, guests, eventId }) {
  const ratingText =
    vendor.avg_rating != null
      ? `★ ${Number(vendor.avg_rating).toFixed(1)} (${vendor.review_count})`
      : "No reviews yet";

  const params = new URLSearchParams();
  if (guests) params.set("guests", String(guests));
  if (eventId) params.set("eventId", String(eventId));
  const qs = params.toString();
  const detailUrl = `/vendors/${vendor.id}${qs ? `?${qs}` : ""}`;
  const photoUrl = getVendorPhoto(vendor.category, vendor.id);

  return (
    <Link to={detailUrl} className="vendor-card-link">
      <article className="vendor-card vendor-card-with-photo">
        <div className="vendor-card-photo">
          <img
            src={photoUrl}
            alt={`${vendor.name} — ${vendor.category}`}
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        </div>

        <div className="vendor-card-body">
          <div className="card-top">
            <span className="badge">{vendor.category}</span>
            <span className="rating">{ratingText}</span>
          </div>

          <h3 className="vendor-name">{vendor.name}</h3>
          <p className="vendor-location">
            {vendor.city}, {vendor.county} County
            {vendor.distance_miles != null && (
              <span> · {Number(vendor.distance_miles).toFixed(1)} mi away</span>
            )}
          </p>
          {vendor.category?.toLowerCase() !== "venue" && vendor.service_radius_miles && (
            <p className="service-label" style={{ marginTop: -4, marginBottom: 8 }}>
              Travels up to {vendor.service_radius_miles} mi from {vendor.city}
            </p>
          )}
          <p className="vendor-desc">{vendor.description}</p>

          <div className="card-bottom">
            <div>
              <div className="price">{formatPrice(vendor, guests)}</div>
              {vendor.starting_service_name && (
                <div className="service-label">{vendor.starting_service_name}</div>
              )}
            </div>
            <span className="card-cta">View details →</span>
          </div>
        </div>
      </article>
    </Link>
  );
}