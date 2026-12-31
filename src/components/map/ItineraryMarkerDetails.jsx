import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { CategoryLabel } from "../../features/savedPlaces/PlacePreview.jsx";
import { formatTimeDisplay } from "../../lib/displayFormat.js";
import { googleMapsPointUrl, isGoogleMapsUrl } from "../../lib/mapPoint.js";
import usePlacePreviewAnchor from "./usePlacePreviewAnchor.js";

const markerFadeOutMs = 90;

export function useItineraryMarkerDetails(available, panelHidden, focusedMarkerId) {
  const [dismissedId, setDismissedId] = useState(null);
  const [swap, setSwap] = useState(null);
  const previousPane = useRef(null);
  const displayedMode = useRef(null);
  const activeId = available && panelHidden ? focusedMarkerId : null;
  const targetMode = activeId && activeId !== dismissedId ? "details" : "name";
  const currentSwap = available && swap?.markerId === focusedMarkerId && swap?.targetMode === targetMode ? swap : null;
  const detailId = (currentSwap?.mode ?? targetMode) === "details" ? focusedMarkerId : null;
  const resetDismissal = useCallback(() => setDismissedId(null), []);
  const close = useCallback(() => setDismissedId(activeId), [activeId]);

  useLayoutEffect(() => {
    if (dismissedId && dismissedId !== activeId) resetDismissal();
  }, [dismissedId, activeId, resetDismissal]);

  useLayoutEffect(() => {
    const previous = previousPane.current;
    previousPane.current = { panelHidden, markerId: focusedMarkerId, available };
    const from = displayedMode.current;
    const canAnimate = available && focusedMarkerId && previous?.available &&
      previous.markerId === focusedMarkerId && previous.panelHidden !== panelHidden && from !== targetMode &&
      window.matchMedia("(prefers-reduced-motion: no-preference)").matches;

    if (!canAnimate) {
      displayedMode.current = targetMode;
      setSwap(null);
      return;
    }

    // Keep a single overlay mounted at a time, including during the fade.
    setSwap({ markerId: focusedMarkerId, targetMode, mode: from, phase: "out" });
    const timer = window.setTimeout(() => {
      displayedMode.current = targetMode;
      setSwap({ markerId: focusedMarkerId, targetMode, mode: targetMode, phase: "in" });
    }, markerFadeOutMs);
    return () => window.clearTimeout(timer);
  }, [available, panelHidden, focusedMarkerId, targetMode]);

  useEffect(() => {
    if (!detailId) return;
    function onKeyDown(event) {
      if (event.key === "Escape" && !event.defaultPrevented) close();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [detailId, close]);

  return { detailId, resetDismissal, close, motion: currentSwap?.phase };
}

export function MapMarkerName({ name, focused, pixel, topOffset = 42, motion }) {
  return <span className="map-marker-name" aria-hidden="true"
    data-focused={focused || undefined} data-projected={Boolean(pixel) || undefined}
    data-marker-swap={motion}
    style={{ ...(pixel && { left: pixel.x, top: pixel.y, "--map-marker-name-offset": `${topOffset}px` }),
      ...(motion && { "--marker-fade-out": `${markerFadeOutMs}ms` }) }}>
    {name}
  </span>;
}

export function useItineraryMarkerHint(focusedItemId) {
  const [hintedMarkerId, setHintedMarkerId] = useState(null);
  useLayoutEffect(() => {
    if (!focusedItemId) setHintedMarkerId(null);
  }, [focusedItemId]);

  function hintEvents(markerId) {
    const show = () => setHintedMarkerId(markerId);
    const hide = () => setHintedMarkerId(current => current === markerId ? null : current);
    return {
      onMouseEnter: show,
      onMouseLeave: hide,
      onFocus: event => { if (event.currentTarget.matches(":focus-visible")) show(); },
      onBlur: event => { if (!event.currentTarget.matches(":hover")) hide(); },
    };
  }

  return { hintedMarkerId, setHintedMarkerId, hintEvents };
}

export function ItineraryMarkerDetails({ marker, close, anchor, mapPixel, mapSelector, markerHeight = 40, motion }) {
  const dialog = useRef(null);
  usePlacePreviewAnchor(dialog, { anchor, mapPixel, mapSelector, gapAbove: markerHeight + 10, gapBelow: 10 });
  const name = marker.locationName || marker.title;
  const timeRange = marker.startTime && marker.endTime
    ? `${formatTimeDisplay(marker.startTime)}–${formatTimeDisplay(marker.endTime)}`
    : "未排時間";
  const mapUrl = isGoogleMapsUrl(marker.mapUrl)
    ? marker.mapUrl
    : googleMapsPointUrl(marker.latitude, marker.longitude);

  return <div ref={dialog} className="places-preview-dialog saved-preview itinerary-marker-details"
    role="dialog" aria-label="行程詳情" data-marker-swap={motion}
    style={motion ? { "--marker-fade-out": `${markerFadeOutMs}ms` } : undefined}
    onPointerDown={event => event.stopPropagation()}
    onClick={event => event.stopPropagation()}>
    <div className="saved-preview-content">
      <header className="saved-preview-header">
        <div className="itinerary-marker-details-meta">
          <CategoryLabel type={marker.category}/>
          <span>{timeRange}</span>
        </div>
        <div className="saved-preview-tools">
          <button type="button" className="saved-preview-dismiss" aria-label="關閉行程詳情" title="關閉" onClick={close}>
            <X size={16} aria-hidden="true"/>
          </button>
        </div>
        <h3 title={name}>{name}</h3>
      </header>
      {marker.note?.trim() && <p className="saved-preview-note">{marker.note}</p>}
      {mapUrl && <footer className="saved-preview-summary-footer">
        <a className="places-preview-map-link" href={mapUrl} target="_blank" rel="noreferrer">
          Google Maps <ExternalLink size={13} aria-hidden="true"/>
        </a>
      </footer>}
    </div>
  </div>;
}
