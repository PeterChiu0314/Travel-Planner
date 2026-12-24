import { useEffect, useRef, useState } from "react";

const storageKey = "travel-planner.timeline-widths";
const desktopMin = 961;
const compactDesktopMax = 1100;
const panelMin = 320;
const panelMax = 440;
const mapSpace = 480;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function readWidth() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey));
    // Prefer the previous map width when migrating settings saved by mode.
    const width = Object.hasOwn(saved ?? {}, "width") ? saved.width : saved?.map ?? saved?.days;
    return Number.isFinite(width) ? clamp(width, panelMin, panelMax) : null;
  } catch {
    return null;
  }
}

function desktopLayout(viewport) {
  const compact = viewport <= compactDesktopMax;
  const workspaceWidth = viewport - (compact ? 174 : 260);
  const defaultWidth = compact
    ? Math.min(350, workspaceWidth * .37) - 12
    : clamp(workspaceWidth * .3 + 6, 380, 400);
  const widthLimit = Math.max(0, Math.min(panelMax, workspaceWidth - mapSpace));

  return { defaultWidth: Math.round(defaultWidth), widthLimit };
}

export function useTimelinePanelResize(multiDay) {
  const [viewport, setViewport] = useState(() => window.innerWidth);
  const [saved, setSaved] = useState(readWidth);
  const [draft, setDraft] = useState(null);
  const drag = useRef(null);
  const { defaultWidth, widthLimit } = desktopLayout(viewport);
  const max = Math.round(widthLimit);
  const width = Math.min(max, draft ?? saved ?? defaultWidth);
  const min = Math.min(panelMin, width);

  useEffect(() => {
    function updateViewport() {
      setViewport(window.innerWidth);
    }
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  function save(nextWidth) {
    setSaved(nextWidth);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ width: nextWidth }));
    } catch {
      // Keep the in-memory preference when storage is unavailable.
    }
  }

  function endDrag(event, commit) {
    const gesture = drag.current;
    if (gesture?.pointerId !== event.pointerId) return;
    drag.current = null;
    setDraft(null);
    if (commit && gesture.width !== gesture.startWidth) save(gesture.width);
  }

  const style = viewport < desktopMin ? undefined : {
    "--timeline-shared-panel-width": `${width}px`,
  };
  const handle = viewport >= desktopMin && max > min ? {
    label: multiDay ? "調整多日行程欄寬" : "調整地圖旁行程欄寬",
    width,
    min: Math.min(min, width),
    max,
    onPointerDown(event) {
      if (event.button !== 0 || drag.current) return;
      event.stopPropagation();
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: width, width };
      setDraft(width);
    },
    onPointerMove(event) {
      const gesture = drag.current;
      if (gesture?.pointerId !== event.pointerId || (event.clientX === gesture.startX && gesture.width === gesture.startWidth)) return;
      const next = clamp(Math.round(gesture.startWidth + event.clientX - gesture.startX), min, max);
      const snapPoints = [panelMin, 400, panelMax];
      const snap = snapPoints.find(point => point >= min && point <= max && Math.abs(point - next) <= 5);
      gesture.width = snap ?? next;
      setDraft(gesture.width);
    },
    onPointerUp(event) { endDrag(event, true); },
    onPointerCancel(event) { endDrag(event, false); },
    onLostPointerCapture(event) { endDrag(event, false); },
    onDoubleClick(event) {
      event.stopPropagation();
      save(null);
    },
    onKeyDown(event) {
      event.stopPropagation();
      const step = event.shiftKey ? 1 : 10;
      const values = { ArrowLeft: width - step, ArrowRight: width + step, Home: min, End: max };
      if (!Object.hasOwn(values, event.key)) return;
      event.preventDefault();
      save(clamp(values[event.key], min, max));
    },
  } : null;

  return { handle, style };
}

export function TimelinePanelResizeHandle({ handle, map = false }) {
  const [isDragging, setIsDragging] = useState(false);
  const [muteHover, setMuteHover] = useState(false);

  if (!handle) return null;
  const { label, width, min, max, onPointerDown, onPointerUp, onPointerCancel, onLostPointerCapture, ...events } = handle;
  function finishDrag() {
    setIsDragging(false);
    setMuteHover(true);
  }
  return (
    <div
      {...events}
      className={`timeline-panel-resize${map ? " map-panel-resize" : ""}`}
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={`${width} px`}
      tabIndex={0}
      data-dragging={isDragging || undefined}
      data-mute-hover={muteHover || undefined}
      onPointerDown={event => {
        onPointerDown(event);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          setIsDragging(true);
          setMuteHover(false);
        }
      }}
      onPointerUp={event => {
        onPointerUp(event);
        finishDrag();
      }}
      onPointerCancel={event => {
        onPointerCancel(event);
        finishDrag();
      }}
      onLostPointerCapture={event => {
        onLostPointerCapture(event);
        finishDrag();
      }}
      onPointerLeave={() => setMuteHover(false)}
      onClick={event => event.stopPropagation()}
    >
      <span className="timeline-panel-resize-value" aria-hidden="true">{width} px</span>
    </div>
  );
}
