import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { timelineTypeColor, timelineTypeKey } from "../../lib/timelineTypeStyles.js";
import { categoryIcons } from "./categoryIcons.js";

export function savedPinSvg(type, selected = false) {
  const key = timelineTypeKey(type);
  const color = timelineTypeColor(key);
  const icon = renderToStaticMarkup(createElement(categoryIcons[key], {
    x: 10, y: 10, width: 16, height: 16, color: "white", strokeWidth: 2.2,
  }));
  const ring = selected ? `<circle cx="18" cy="18" r="16" fill="none" stroke="${color}" stroke-opacity=".4" stroke-width="2"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><defs><filter id="shadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.5" flood-opacity=".25"/></filter></defs>${ring}<circle cx="18" cy="18" r="13" fill="${color}" filter="url(#shadow)"/>${icon}</svg>`;
}
