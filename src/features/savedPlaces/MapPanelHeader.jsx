import { X } from "lucide-react";

export default function MapPanelHeader({ icon: Icon, title, count, filled, onClose }) {
  return (
    <header className="map-panel-header">
      <Icon size={18} fill={filled ? "currentColor" : "none"} aria-hidden="true" />
      <span>{title}</span>
      {count != null && <small>{count}</small>}
      <button type="button" aria-label={`關閉${title}`} onClick={onClose}>
        <X size={17} aria-hidden="true" />
      </button>
    </header>
  );
}
