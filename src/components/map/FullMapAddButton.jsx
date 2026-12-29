import { MapPinPlus } from "lucide-react";

export default function FullMapAddButton({ action, disabled = false }) {
  if (!action) return null;

  return (
    <button
      type="button"
      className="mini-button map-add-itinerary-button"
      aria-label="新增行程"
      title="新增行程"
      aria-hidden={!action.enabled || undefined}
      tabIndex={action.enabled ? undefined : -1}
      disabled={disabled}
      onClick={action.enabled ? action.onClick : undefined}
    >
      <MapPinPlus aria-hidden="true" />
    </button>
  );
}
