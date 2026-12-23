import { Camera, Car, Hotel, Landmark, ParkingCircle, Plane, Trees, Utensils } from "lucide-react";

const destinationIcons = [
  [/停車/, ParkingCircle, "#4672a3", "#e9f1fb"],
  [/機場/, Plane, "#3d6f9f", "#e9f1fb"],
  [/酒店|villa/i, Hotel, "#785d9d", "#f2edfa"],
  [/租車|orix/i, Car, "#4475a1", "#e9f1fb"],
  [/神社|大社|寺/, Landmark, "#ae5d42", "#fbece6"],
  [/公園/, Trees, "#277360", "#e1f3e9"],
];

const typeIcons = {
  hotel: [Hotel, "#785d9d", "#f2edfa"],
  food: [Utensils, "#a3522c", "#fff0e4"],
  transport: [Car, "#4475a1", "#e9f1fb"],
};

export default function TimelineVisitIcon({ destination, type }) {
  const destinationMatch = destinationIcons.find(([pattern]) => pattern.test(destination));
  const [Icon, color, tint] = destinationMatch?.slice(1) ??
    typeIcons[type] ?? [Camera, "#287760", "#e2f3eb"];
  return (
    <span className="timeline-visit-icon" style={{ "--tone": color, "--soft": tint }} aria-hidden="true">
      <Icon />
    </span>
  );
}
