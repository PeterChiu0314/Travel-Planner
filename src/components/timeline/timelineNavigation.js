import { flushSync } from "react-dom";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const blankTimelineSurfaces = ".itinerary-panel, .timeline-day-column.active, .timeline-column-header, .timeline-card-scroll, .timeline, .timeline-empty";
const escapeOwners = 'input, textarea, select, [contenteditable], [role="combobox"], [role="listbox"], [role="menu"], [role="dialog"]:not(.itinerary-marker-details)';

export function useTimelineItemFocus(active, onClearCardSelection) {
  const [focusedItemId, setFocusedItemId] = useState(null);
  const focusItem = useCallback(itemId => {
    setFocusedItemId(itemId);
    if (itemId === null) onClearCardSelection?.();
  }, [onClearCardSelection]);

  useEffect(() => {
    if (!active || !focusedItemId) return;
    function onKeyDown(event) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (event.target?.closest?.(escapeOwners)) return;
      focusItem(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, focusedItemId, focusItem]);

  function clearOnBlankBoardClick(event) {
    if (!event.defaultPrevented && event.target.matches?.(blankTimelineSurfaces)) focusItem(null);
  }

  return { focusedItemId, setFocusedItemId, focusItem, clearOnBlankBoardClick };
}

function positionDay(board, dayIndex, behavior) {
  const column = board?.querySelector(`[data-day-index="${dayIndex}"]`);
  if (!board || !column) return;
  if (window.matchMedia("(min-width: 961px)").matches) {
    const visibleLeft = board.getBoundingClientRect().left + board.clientLeft;
    const visibleRight = visibleLeft + board.clientWidth;
    const bounds = column.getBoundingClientRect();
    if (bounds.left >= visibleLeft - 1 && bounds.right <= visibleRight + 1) return;
  }
  board.scrollTo({
    left: Math.max(0, column.offsetLeft - board.offsetLeft - 340),
    behavior,
  });
}

export function useDayBoardNavigation(activeDay, isEnabled) {
  const boardRef = useRef(null);
  const previousSelection = useRef(null);

  useLayoutEffect(() => {
    const board = boardRef.current;
    const previous = previousSelection.current;
    previousSelection.current = isEnabled && board ? { board, activeDay } : null;
    if (!isEnabled || !board) return;
    if (previous?.board !== board) {
      // Settle the destination before the map transition captures the card list.
      if (window.matchMedia("(min-width: 961px)").matches) positionDay(board, activeDay, "instant");
      return;
    }
    if (previous.activeDay === activeDay) return;
    if (!window.matchMedia("(min-width: 961px) and (prefers-reduced-motion: no-preference)").matches) return;
    if (board.querySelector(".dragging, [data-dragging=true], .timeline-cross-insertion")) return;

    // React reuses the active column and mounts a preview for the previous day.
    const incoming = board.querySelector(".timeline-day-column.active");
    const outgoing = board.querySelector('[data-day-index="' + previous.activeDay + '"]');
    if (!incoming || !outgoing) return;
    incoming.dataset.dayMotion = "enter";
    outgoing.dataset.dayMotion = "exit";

    function finish(event) {
      if (event?.type === "animationend" && event.animationName !== "day-board-lift") return;
      delete incoming.dataset.dayMotion;
      delete outgoing.dataset.dayMotion;
      board.removeEventListener("pointerdown", finish, true);
      incoming.removeEventListener("animationend", finish);
      window.clearTimeout(timer);
    }
    const timer = window.setTimeout(finish, 500);
    incoming.addEventListener("animationend", finish);
    board.addEventListener("pointerdown", finish, true);
    return finish;
  }, [activeDay, isEnabled]);

  const [scrollState, setScrollState] = useState({ left: false, right: false });
  const updateScrollState = useCallback(() => {
    const board = boardRef.current;
    if (!board || !isEnabled) {
      setScrollState({ left: false, right: false });
      return;
    }
    const hasVerticalScrollbar = board.scrollHeight > board.clientHeight + 1;
    const measuredScrollbarWidth = Math.max(0, board.offsetWidth - board.clientWidth);
    const scrollbarWidth = hasVerticalScrollbar ? Math.max(12, measuredScrollbarWidth) : 0;
    board.closest(".timeline-workbench")?.style.setProperty("--board-scrollbar-width", `${scrollbarWidth}px`);
    setScrollState({
      left: board.scrollLeft > 4,
      right: board.scrollLeft + board.clientWidth < board.scrollWidth - 4,
    });
  }, [isEnabled]);

  const scrollToDay = useCallback(
    (dayIndex) => {
      if (!isEnabled) return;
      requestAnimationFrame(() => {
        const board = boardRef.current;
        positionDay(board, dayIndex, "smooth");
        requestAnimationFrame(updateScrollState);
      });
    },
    [isEnabled, updateScrollState],
  );

  const scrollByDirection = useCallback(
    (direction) => {
      const board = boardRef.current;
      if (!board || !isEnabled) return;
      const column = board.querySelector(".timeline-day-column, .timeline-day-preview");
      const gap = parseFloat(getComputedStyle(board).columnGap) || 0;
      const distance = column ? column.getBoundingClientRect().width + gap : 360;
      board.scrollBy({ left: direction * distance, behavior: "smooth" });
      requestAnimationFrame(updateScrollState);
    },
    [isEnabled, updateScrollState],
  );

  useEffect(() => {
    if (!isEnabled) return;
    scrollToDay(activeDay);
    updateScrollState();
  }, [activeDay, isEnabled, scrollToDay, updateScrollState]);

  useEffect(() => {
    const board = boardRef.current;
    if (!board || !isEnabled) return;
    board.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);
    const resizeObserver = new ResizeObserver(updateScrollState);
    resizeObserver.observe(board);
    updateScrollState();
    return () => {
      board.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
      resizeObserver.disconnect();
    };
  }, [isEnabled, updateScrollState]);

  return { boardRef, scrollByDirection, scrollState, scrollToDay };
}

export function useTimelineMapTransition(initiallyCollapsed = false) {
  const [isRouteCollapsed, setIsRouteCollapsed] = useState(initiallyCollapsed);
  const [isMapOpening, setIsMapOpening] = useState(false);
  const sidePanelsRef = useRef(null);
  const transitionRef = useRef(null);

  useLayoutEffect(() => () => transitionRef.current?.skipTransition(), []);

  const showBoard = useCallback(collapsed => {
    const workbench = document.querySelector(".timeline-workbench:not(.hidden-section)");
    const canSlide = workbench && document.startViewTransition &&
      window.matchMedia("(min-width: 961px) and (prefers-reduced-motion: no-preference)").matches;
    if (!canSlide) {
      setIsRouteCollapsed(collapsed);
      return;
    }

    const root = document.documentElement;
    const bounds = workbench.getBoundingClientRect();
    const lift = parseFloat(getComputedStyle(workbench).getPropertyValue("--timeline-map-lift"));
    const header = workbench.closest(".workspace")?.querySelector(".trip-header");
    const headerBottom = header?.getBoundingClientRect().bottom ?? 0;
    root.style.setProperty("--map-slide-left", bounds.left + "px");
    root.style.setProperty("--map-slide-top", Math.ceil(Math.max(0, headerBottom, bounds.top - lift)) + "px");
    root.dataset.mapSlide = collapsed ? "out" : "in";

    function measureSidebar() {
      const width = workbench.querySelector(".itinerary-panel")?.offsetWidth ?? 0;
      // A hidden pane reveals the board from its left edge with no initial inset.
      root.style.setProperty("--map-sidebar-offset", -(width + 20) + "px");
    }

    if (collapsed) measureSidebar();
    const transition = document.startViewTransition(() => {
      if (transitionRef.current !== transition) return;
      flushSync(() => {
        setIsMapOpening(!collapsed);
        setIsRouteCollapsed(collapsed);
      });
      if (!collapsed) measureSidebar();
    });
    transitionRef.current = transition;
    function finish() {
      if (transitionRef.current !== transition) return;
      transitionRef.current = null;
      delete root.dataset.mapSlide;
      root.style.removeProperty("--map-slide-left");
      root.style.removeProperty("--map-slide-top");
      root.style.removeProperty("--map-sidebar-offset");
      setIsMapOpening(false);
    }
    transition.finished.then(finish, finish);
  }, []);
  const openRouteMap = useCallback(() => showBoard(false), [showBoard]);
  const toggleRouteMap = useCallback(() => showBoard(!isRouteCollapsed), [showBoard, isRouteCollapsed]);

  return {
    isMapOpening,
    isRouteCollapsed,
    isRouteLayoutCollapsed: isRouteCollapsed,
    sidePanelsRef,
    openRouteMap,
    toggleRouteMap,
  };
}
