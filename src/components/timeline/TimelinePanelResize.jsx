import { useEffect, useRef, useState } from "react";

const storageKey = "travel-planner.timeline-widths";
const dayWidthsStorageKey = "travel-planner.timeline-day-widths";
const defaultDayWidth = 360;
const desktopMin = 961;
const compactDesktopMax = 1100;
const panelMin = 320;
const panelMax = 440;
const mapSpace = 480;
const collapseDistance = 56;
const mapRevealDuration = 320;
const openDragDistance = 6;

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

function readDayWidths() {
  try {
    return JSON.parse(window.localStorage.getItem(dayWidthsStorageKey)) || {};
  } catch {
    return {};
  }
}

function legacyDayWidth(widths, tripId) {
  const prefix = tripId + ":";
  const firstDay = Object.keys(widths)
    .filter(key => key.startsWith(prefix) && Number.isFinite(widths[key]))
    .sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length)))[0];
  return widths[firstDay];
}

export function useTimelinePanelResize(multiDay, tripId) {
  const [viewport, setViewport] = useState(() => window.innerWidth);
  const [saved, setSaved] = useState(readWidth);
  const [dayWidths, setDayWidths] = useState(readDayWidths);
  const [resizeDraft, setResizeDraft] = useState(null);
  const [mapCollapsed, setMapCollapsed] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [closing, setClosing] = useState(null);
  const [collapsePending, setCollapsePending] = useState(false);
  const [collapsePull, setCollapsePull] = useState(0);
  const drag = useRef(null);
  const { defaultWidth, widthLimit } = desktopLayout(viewport);
  const boardKey = multiDay ? tripId ?? null : null;
  const draft = resizeDraft?.boardKey === boardKey ? resizeDraft.width : null;
  const max = multiDay ? panelMax : Math.round(widthLimit);
  const min = multiDay ? panelMin : Math.min(panelMin, max, saved ?? defaultWidth);
  const width = Math.min(max, draft ?? (multiDay ? getBoardWidth() : saved ?? defaultWidth));

  function getBoardWidth() {
    const value = Object.hasOwn(dayWidths, tripId)
      ? dayWidths[tripId]
      : legacyDayWidth(dayWidths, tripId);
    return Number.isFinite(value) ? clamp(value, panelMin, panelMax) : defaultDayWidth;
  }

  function setDraft(nextWidth, key = boardKey) {
    setResizeDraft(nextWidth === null ? null : { boardKey: key, width: nextWidth });
  }
  const collapsed = !multiDay && mapCollapsed && viewport >= desktopMin;
  const panelHidden = collapsed && draft === null && !closing;

  useEffect(() => {
    function updateViewport() {
      setViewport(window.innerWidth);
    }
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  useEffect(() => {
    if (!revealing && !closing) return;
    const timer = window.setTimeout(() => {
      setRevealing(false);
      setClosing(null);
    }, mapRevealDuration + 32);
    return () => window.clearTimeout(timer);
  }, [revealing, closing]);

  function closeMapPanel(fromWidth, pull = 0) {
    setRevealing(false);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setClosing({ width: fromWidth, pull });
    }
    setMapCollapsed(true);
  }

  function save(nextWidth, key = boardKey) {
    if (key !== null) {
      const next = { ...dayWidths, [key]: nextWidth };
      setDayWidths(next);
      try {
        window.localStorage.setItem(dayWidthsStorageKey, JSON.stringify(next));
      } catch {
        // Keep the in-memory preference when storage is unavailable.
      }
      return;
    }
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
    setCollapsePending(false);
    setCollapsePull(0);
    if (!commit) return;
    const tappedGrip = gesture.onGrip && !gesture.moved &&
      Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < openDragDistance;
    if (gesture.startedCollapsed) {
      if (gesture.width === null && !tappedGrip) return;
      if (gesture.width !== null) save(Math.max(min, gesture.width));
      setRevealing(tappedGrip);
      setMapCollapsed(false);
    } else if (gesture.collapsePending || tappedGrip) {
      closeMapPanel(gesture.width, gesture.collapsePull);
    } else if (gesture.width !== gesture.startWidth) {
      save(gesture.width, gesture.boardKey);
    }
  }

  const pull = multiDay ? 0 : closing?.pull ?? collapsePull;
  const baseWidth = !multiDay && closing ? closing.width : width;
  const visibleWidth = Math.max(0, baseWidth - pull);
  const openingByDrag = collapsed && draft !== null;
  const fadeWidth = Math.max(1, (openingByDrag ? min : baseWidth) - collapseDistance);
  const sliding = !multiDay && (closing || revealing);
  const style = viewport < desktopMin ? undefined : {
    "--timeline-shared-panel-width": `${visibleWidth}px`,
    ...(sliding && {
      "--timeline-map-reveal": `${closing ? "timeline-map-panel-close" : "timeline-map-panel-open"} ${mapRevealDuration}ms cubic-bezier(.22, .82, .28, 1) both`,
    }),
    ...((sliding || pull > 0) && { "--timeline-collapse-content-width": `${baseWidth}px` }),
    ...((pull > 0 || openingByDrag) && {
      "--timeline-collapse-opacity": clamp(visibleWidth / fadeWidth, 0, 1),
    }),
  };
  const handle = viewport >= desktopMin && (multiDay ? max > min : max > 0) ? {
    multiDay,
    panelHidden,
    collapsePending: !multiDay && collapsePending,
    label: multiDay ? "調整多日行程欄寬" : panelHidden ? "展開行程面板" : "調整地圖旁行程欄寬",
    width: panelHidden ? 0 : width,
    min: collapsed ? 0 : min,
    max,
    onPointerDown(event) {
      if (event.button !== 0 || drag.current || (!multiDay && closing)) return;
      event.stopPropagation();
      event.preventDefault();
      setRevealing(false);
      event.currentTarget.setPointerCapture(event.pointerId);
      const board = !multiDay && event.currentTarget.parentElement.getBoundingClientRect();
      drag.current = {
        pointerId: event.pointerId, boardKey, startX: event.clientX, startY: event.clientY,
        startWidth: width, startedCollapsed: panelHidden,
        width: panelHidden ? null : width, moved: false, collapsePending: false, collapsePull: 0,
        onGrip: board && Math.abs(event.clientY - (board.y + board.height / 2)) <= 57.5,
      };
      if (!panelHidden) setDraft(width);
    },
    onPointerMove(event) {
      const gesture = drag.current;
      if (gesture?.pointerId !== event.pointerId) return;
      const dx = event.clientX - gesture.startX;
      gesture.moved ||= Math.hypot(dx, event.clientY - gesture.startY) >= openDragDistance;
      if (gesture.startedCollapsed && dx < openDragDistance) {
        gesture.width = null;
        setDraft(null);
        return;
      }
      if (!gesture.moved && dx === 0) return;
      const requested = gesture.startedCollapsed ? dx : gesture.startWidth + dx;
      const pull = !multiDay && !gesture.startedCollapsed ? Math.max(0, min - requested) : 0;
      gesture.collapsePull = pull;
      gesture.collapsePending = pull >= collapseDistance;
      setCollapsePull(pull);
      setCollapsePending(gesture.collapsePending);
      const next = clamp(Math.round(requested), gesture.startedCollapsed ? 0 : min, max);
      const snapPoints = [panelMin, 380, panelMax];
      const snap = snapPoints.find(point => point >= min && point <= max && Math.abs(point - next) <= 10);
      gesture.width = snap ?? next;
      setDraft(gesture.width, gesture.boardKey);
    },
    onPointerUp(event) { endDrag(event, true); },
    onPointerCancel(event) { endDrag(event, false); },
    onLostPointerCapture(event) { endDrag(event, false); },
    onDoubleClick(event) {
      event.stopPropagation();
      if (multiDay) save(null);
    },
    onKeyDown(event) {
      event.stopPropagation();
      if (!multiDay && closing) return;
      if (!multiDay && (event.key === "Enter" || (panelHidden && event.key === "ArrowRight"))) {
        event.preventDefault();
        if (panelHidden) {
          setRevealing(true);
          setMapCollapsed(false);
        } else {
          closeMapPanel(width);
        }
        return;
      }
      if (panelHidden) return;
      const step = event.shiftKey ? 1 : 10;
      const values = { ArrowLeft: width - step, ArrowRight: width + step, Home: min, End: max };
      if (!Object.hasOwn(values, event.key)) return;
      event.preventDefault();
      save(clamp(values[event.key], min, max));
    },
  } : null;

  function revealMapPanel() {
    setClosing(null);
    setMapCollapsed(false);
  }

  return { handle, style, panelHidden, revealMapPanel };
}

export function TimelinePanelResizeHandle({ handle, map = false }) {
  const [isDragging, setIsDragging] = useState(false);
  const [muteHover, setMuteHover] = useState(false);
  const separator = useRef(null);
  const { label, width, min, max, multiDay, panelHidden, collapsePending,
    onPointerDown, onPointerUp, onPointerCancel, onLostPointerCapture, ...events } = handle ?? {};
  const showDrop = Boolean(handle);

  useEffect(() => {
    if (!showDrop) return;
    const grip = separator.current;
    const workbench = grip.closest(".timeline-workbench");
    const panel = grip.closest(".itinerary-panel");
    const cards = grip.parentElement.querySelector(".timeline-card-scroll");
    // Keep the drop on the day surface even when the other days are taller.
    function centerGrip() {
      const gripTop = grip.getBoundingClientRect().top;
      const viewportCenter = panel.getBoundingClientRect().top + panel.clientHeight / 2;
      const cardsBottom = cards.getBoundingClientRect().bottom;
      const center = Math.min(viewportCenter, cardsBottom - 58);
      grip.style.setProperty("--grip-center", `${center - gripTop}px`);
    }
    const observer = panel && new ResizeObserver(centerGrip);
    if (panel) {
      observer.observe(panel);
      observer.observe(cards);
      panel.addEventListener("scroll", centerGrip, { passive: true });
    }
    // Observe the surrounding area without covering the map or scrollbar.
    function approach(event) {
      if (event.pointerType === "touch" || event.buttons) return;
      const bounds = workbench.getBoundingClientRect();
      const center = panel
        ? grip.getBoundingClientRect().top + parseFloat(grip.style.getPropertyValue("--grip-center"))
        : bounds.y + bounds.height / 2;
      const dy = event.clientY - center;
      const near = Math.abs(dy) < 46 &&
        Math.hypot(event.clientX - grip.getBoundingClientRect().x - 6, dy) < 46;
      grip.toggleAttribute("data-near", near);
    }
    function clear() {
      grip.removeAttribute("data-near");
    }
    workbench.addEventListener("pointermove", approach, true);
    workbench.addEventListener("pointerleave", clear);
    workbench.addEventListener("pointerdown", clear, true);
    return () => {
      clear();
      observer?.disconnect();
      panel?.removeEventListener("scroll", centerGrip);
      workbench.removeEventListener("pointermove", approach, true);
      workbench.removeEventListener("pointerleave", clear);
      workbench.removeEventListener("pointerdown", clear, true);
    };
  }, [showDrop, map]);

  if (!handle) return null;
  function finishDrag() {
    setIsDragging(false);
    setMuteHover(true);
  }
  return (
    <div
      {...events}
      ref={separator}
      className={`timeline-panel-resize${map ? " map-panel-resize" : " day-panel-resize"}`}
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={panelHidden ? "已收合，按 Enter 展開" : `${width} px`}
      aria-keyshortcuts={map ? "Enter" : undefined}
      tabIndex={0}
      data-dragging={isDragging || undefined}
      data-mute-hover={muteHover || undefined}
      data-panel-hidden={panelHidden || undefined}
      data-collapse-pending={collapsePending || undefined}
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
      {(collapsePending || !isDragging) && (
        <span className="timeline-panel-resize-tooltip" aria-hidden="true">
          {panelHidden ? "點擊或向右拖曳以展開" : collapsePending ? "放開收合"
            : map ? "點擊收合，拖曳調整寬度" : "拖曳調整寬度"}
        </span>
      )}
    </div>
  );
}
