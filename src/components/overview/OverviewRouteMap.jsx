import { useEffect, useMemo, useRef, useState } from "react";
import KyotoOverviewPlan from "./KyotoOverviewPlan.jsx";
import { getMapProviderConfig } from "../../lib/mapProviderConfig.js";
import { hasValidMapPoint, parseMapUrlToPoint } from "../../lib/mapPoint.js";
import { timeToMinutes } from "../../lib/timelineTime.js";
import { isTransportationCard } from "../../lib/timelineTransportationRoles.js";
import { buildTripPreviewRoute } from "../../lib/tripImportPreview.js";
import { GoogleTripPreviewMap } from "../trip-import/TripImportPreviewBoard.jsx";

const categories = new Set(["attraction", "food", "note"]);

function tripRoute(itemsByDay) {
  const days = itemsByDay.map((items) => ({
    visits: items.flatMap(item => {
      if (isTransportationCard(item) || !categories.has(item.type)) return [];
      const location = hasValidMapPoint(item) ? {
        latitude: Number(item.latitude),
        longitude: Number(item.longitude),
      } : parseMapUrlToPoint(item.map_url);
      if (!location) return [];
      const start = timeToMinutes(item.start_time);
      const end = timeToMinutes(item.end_time);
      const duration = start !== null && end !== null ? Math.max(0, end - start) : 0;
      return [{ title: item.title, location, duration }];
    }),
    transports: items.filter(isTransportationCard).map(item => ({
      category: item.transport_category,
      name: item.transport_name || item.title,
    })),
  }));
  return buildTripPreviewRoute(days, {
    selectVisit: ({ visits }) => visits.reduce(
      (best, item) => !best || item.duration > best.duration ? item : best, null,
    ),
  });
}

function fittingFrame(points, width, height, kyotoMap) {
  const project = ({ longitude, latitude }) => kyotoMap ? {
    x: (longitude - 135.73) * 8000, y: (35.05 - latitude) * 8000,
  } : { x: longitude * 8000 * Math.cos(points[0].latitude * Math.PI / 180), y: -latitude * 8000 };
  const positions = points.map(project);
  const xs = positions.map(point => point.x);
  const ys = positions.map(point => point.y);
  const aspect = width / height;
  const span = Math.max(...ys) - Math.min(...ys);
  const frameHeight = Math.max(kyotoMap ? 1420 : 0, span + Math.max(185, span * .22),
    (Math.max(...xs) - Math.min(...xs) + 300) / aspect);
  const frameWidth = frameHeight * aspect;
  const left = (Math.min(...xs) + Math.max(...xs) - frameWidth) / 2;
  const top = (Math.min(...ys) + Math.max(...ys) - frameHeight) / 2;
  return {
    positions,
    viewBox: [left, top, frameWidth, frameHeight].join(" "),
    toPixels: ({ x, y }) => [(x - left) * width / frameWidth, (y - top) * height / frameHeight],
  };
}

function mapLabelPositions(points, width, height) {
  const placed = [];
  const labelWidth = Math.min(width - 12, 154);
  return points.map(([x, y]) => {
    const box = (left, top) => ({
      left: Math.max(6, Math.min(width - labelWidth - 6, left)),
      top: Math.max(6, Math.min(height - 29, top)),
    });
    const initial = x < width / 2 ? x - labelWidth - 14 : x + 14;
    const candidates = [box(initial, y - 12), box(x + (x < width / 2 ? 14 : -labelWidth - 14), y - 12)];
    for (let offset = 27; offset < height; offset += 27) {
      candidates.push(box(initial, y - 12 - offset), box(initial, y - 12 + offset));
    }
    const available = candidates.filter(candidate => !placed.some(other =>
      Math.abs(other.left - candidate.left) < labelWidth && Math.abs(other.top - candidate.top) < 26,
    ));
    const selected = available.find(({ left, top }) => !points.some(([px, py]) =>
      px > left - 8 && px < left + labelWidth + 8 && py > top - 8 && py < top + 32,
    )) ?? available[0];
    if (selected) placed.push(selected);
    if (!selected) return null;
    const { left, top } = selected;
    return left + labelWidth <= x
      ? { style: { top, right: width - left - labelWidth }, anchor: left + labelWidth - 8 }
      : { style: selected, anchor: left + 8 };
  });
}

function StaticOverviewMap({ route, onDay, kyotoMap }) {
  const ref = useRef(null);
  const [size, setSize] = useState(null);
  useEffect(() => {
    const node = ref.current;
    const measure = () => {
      if (node.clientWidth > 12 && node.clientHeight > 29) {
        setSize({ width: node.clientWidth, height: node.clientHeight });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const frame = size && fittingFrame(route.points, size.width, size.height, kyotoMap);
  const regional = kyotoMap && route.points.some(p => p.latitude > 35.1 || p.longitude > 136);
  const places = regional
    ? [[-140, -105, "京都市"], [2560, -1930, "琵琶湖"], [1500, 950, "大津市"], [1580, -2580, "高島市"], [4770, -2580, "長濱市"], [3640, 140, "東近江市"]]
    : [[85, 265, "京都市"], [1320, 185, "琵琶湖"], [1080, 479, "大津市"], [160, 925, "伏見區"], [585, 590, "山科區"], [733, 1390, "宇治市"]];
  const pixels = frame && frame.positions.map(frame.toPixels);
  const positions = frame && mapLabelPositions(pixels, size.width, size.height);
  return <div ref={ref} className="overview-map-static" aria-label="每日代表點路線圖">
    {frame && <>
      {kyotoMap && <KyotoOverviewPlan regional={regional} viewBox={frame.viewBox} />}
      <svg viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
        {kyotoMap && <g className="overview-place-labels">
          {places.map(([x, y, name]) => {
            const [left, top] = frame.toPixels({ x, y });
            if (left < 30 || left > size.width - 30 || top < 12 || top > size.height - 12) return null;
            return <text key={name} x={left} y={top}>{name}</text>;
          })}
        </g>}
        {route.segments.filter(segment => segment.type !== "broken").map(({ from, to, type }) => {
          const [x1, y1] = pixels[route.points.indexOf(from)];
          const [x2, y2] = pixels[route.points.indexOf(to)];
          return <g key={to.dayIndex} strokeLinecap="round">
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="white" strokeWidth="6" />
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#38765c" strokeWidth="3"
              strokeDasharray={type === "flight" ? "6 5" : undefined} />
          </g>;
        })}
        {pixels.map(([x, y], index) => {
          const label = positions[index];
          return <g key={route.points[index].dayIndex}>
            {label && <path d={`M${x} ${y}L${label.anchor} ${label.style.top + 12}`} stroke="#8caa96" />}
            <circle cx={x} cy={y} r="5.5" fill="#295d48" stroke="white" strokeWidth="2" />
          </g>;
        })}
      </svg>
      {route.points.map((point, index) => positions[index] && (
        <button className="overview-map-pin" key={point.dayIndex} type="button" style={positions[index].style}
          title={point.name} onClick={() => onDay(point.dayIndex)}>
          <span>{point.dayLabel}</span><strong>{point.name}</strong>
        </button>
      ))}
    </>}
    <small>{regional ? "京都・琵琶湖示意圖" : kyotoMap ? "京都示意底圖" : "路線示意圖"}</small>
  </div>;
}

export default function OverviewRouteMap({ itemsByDay, onDay, demo, kyoto }) {
  const route = useMemo(() => tripRoute(itemsByDay), [itemsByDay]);
  const onDayRef = useRef(onDay);
  onDayRef.current = onDay;
  const openDay = useMemo(() => day => onDayRef.current(day), []);
  if (!route.points.length) return <div className="overview-map-empty">加入有地圖位置的行程後顯示路線</div>;

  const kyotoMap = kyoto && route.points.every(({ latitude, longitude }) =>
    latitude > 34.86 && latitude < 35.55 && longitude > 135.6 && longitude < 136.36,
  );
  const fallback = <StaticOverviewMap route={route} onDay={openDay} kyotoMap={kyotoMap} />;
  const config = getMapProviderConfig({
    mode: demo ? "demo" : "formal",
    enableRealMap: true,
    providerId: import.meta.env.VITE_MAP_PROVIDER,
    apiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
  });
  return config.canLoadRealMap
    ? <GoogleTripPreviewMap route={route} onDay={openDay} fallback={fallback} apiKey={config.apiKey} />
    : fallback;
}
