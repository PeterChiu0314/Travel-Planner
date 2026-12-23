import { categoryIcons } from "../../features/savedPlaces/categoryIcons.js";
import {
  timelineTypeKey,
  timelineTypeLabels,
  timelineTypeMarkerTextColor,
} from "../../lib/timelineTypeStyles.js";

export default function TimelineVisitIcon({ type }) {
  const key = timelineTypeKey(type);
  const Icon = categoryIcons[key];
  return (
    <span
      className="timeline-visit-icon"
      style={{ color: timelineTypeMarkerTextColor(type) }}
      role="img"
      aria-label={timelineTypeLabels[key]}
    >
      <Icon aria-hidden="true" size={18} strokeWidth={1.75} />
    </span>
  );
}
