import { useLayoutEffect, useRef, useState } from "react";

export function useDayBoardTabRange(boardRef, navRef, days, onActiveDay) {
  const [range, setRange] = useState(null);
  const gesture = useRef(null);
  const suppressClick = useRef(false);
  const dayCount = days.length;
  const firstDayKey = days[0]?.getTime();
  const lastDayKey = days.at(-1)?.getTime();

  useLayoutEffect(() => {
    const board = boardRef?.current;
    const nav = navRef.current;
    if (!board || !nav) {
      setRange(null);
      return;
    }

    const tabs = nav.querySelectorAll(".day-tab");
    const firstTab = tabs[0];
    const lastTab = tabs[tabs.length - 1];
    let previousScrollLeft = board.scrollLeft;

    function update(followRange = false) {
      const overflow = board.scrollWidth - board.clientWidth;
      if (overflow <= 1 || board.clientWidth <= 0 || nav.clientWidth <= 0 || !firstTab || !lastTab) {
        setRange(null);
        return;
      }
      const first = firstTab.getBoundingClientRect();
      const last = lastTab.getBoundingClientRect();
      const left = first.left - nav.getBoundingClientRect().left + nav.scrollLeft;
      const width = last.right - first.left;
      if (!Number.isFinite(width) || width <= 0) {
        setRange(null);
        return;
      }
      const visibleRatio = board.clientWidth / board.scrollWidth;
      const progress = Math.max(0, Math.min(1, board.scrollLeft / overflow));
      if (followRange && nav.scrollWidth > nav.clientWidth) {
        const rangeStart = left + width * (1 - visibleRatio) * progress;
        const rangeEnd = rangeStart + width * visibleRatio;
        const inset = 20;
        if (rangeStart < nav.scrollLeft + inset) {
          nav.scrollLeft = rangeStart - inset;
        } else if (rangeEnd > nav.scrollLeft + nav.clientWidth - inset) {
          nav.scrollLeft = rangeEnd - nav.clientWidth + inset;
        }
      }
      setRange(previous =>
        previous?.left === left && previous.width === width &&
        previous.visibleRatio === visibleRatio && previous.progress === progress
          ? previous
          : { left, width, visibleRatio, progress });
    }

    function onBoardScroll() {
      if (board.scrollLeft === previousScrollLeft) return;
      previousScrollLeft = board.scrollLeft;
      update(true);
    }
    const observer = new ResizeObserver(() => update());
    observer.observe(nav);
    observer.observe(board);
    const activeColumn = board.querySelector(".timeline-day-column.active");
    if (activeColumn) observer.observe(activeColumn);
    if (firstTab) observer.observe(firstTab);
    if (lastTab && lastTab !== firstTab) observer.observe(lastTab);
    board.addEventListener("scroll", onBoardScroll, { passive: true });
    update();

    return () => {
      observer.disconnect();
      board.removeEventListener("scroll", onBoardScroll);
      if (gesture.current?.edgeFrame != null) cancelAnimationFrame(gesture.current.edgeFrame);
      gesture.current = null;
      suppressClick.current = false;
    };
  }, [boardRef, navRef, dayCount, firstDayKey, lastDayKey]);

  function pointerDown(event) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    const board = boardRef?.current;
    if (!board || !range || range.width <= 0) return;
    const scrollScale = board.scrollWidth / range.width;
    if (!Number.isFinite(scrollScale) || scrollScale <= 0) return;
    gesture.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      tab: event.target.closest(".day-tab"),
      lastX: event.clientX,
      lastY: event.clientY,
      scrollScale,
      dragging: false,
      edgeFrame: null,
    };
  }

  function pointerMove(event) {
    const drag = gesture.current;
    if (drag?.id !== event.pointerId) return;
    const distance = event.clientX - drag.startX;
    if (!drag.dragging) {
      if (Math.abs(distance) <= 6 || Math.abs(distance) <= Math.abs(event.clientY - drag.startY)) return;
      drag.dragging = true;
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    boardRef.current.scrollLeft += (event.clientX - drag.lastX) * drag.scrollScale;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    startEdgeScroll(drag);
  }

  function startEdgeScroll(drag) {
    if (drag.edgeFrame !== null) return;
    let lastTime = performance.now();

    function tick(now) {
      drag.edgeFrame = null;
      if (gesture.current !== drag) return;
      const board = boardRef.current;
      const nav = navRef.current.getBoundingClientRect();
      const edgeWidth = Math.min(40, nav.width / 4);
      const left = Math.max(0, 1 - (drag.lastX - nav.left) / edgeWidth);
      const right = Math.max(0, 1 - (nav.right - drag.lastX) / edgeWidth);
      const direction = right - left;
      if (!direction || drag.lastY < nav.top - 16 || drag.lastY > nav.bottom + 16) return;
      const maxScroll = board.scrollWidth - board.clientWidth;
      if (direction < 0 ? board.scrollLeft <= 0 : board.scrollLeft >= maxScroll) return;

      const speed = 1400 * Math.min(1, Math.max(0.15, Math.abs(direction))) * Math.sign(direction);
      board.scrollLeft += speed * Math.min(now - lastTime, 34) / 1000;
      lastTime = now;
      drag.edgeFrame = requestAnimationFrame(tick);
    }

    drag.edgeFrame = requestAnimationFrame(tick);
  }

  function endPointer(event) {
    const drag = gesture.current;
    if (drag?.id !== event.pointerId) return;
    if (drag.edgeFrame !== null) cancelAnimationFrame(drag.edgeFrame);
    gesture.current = null;
  }

  function pointerUp(event) {
    const drag = gesture.current;
    if (drag?.id !== event.pointerId) return;
    endPointer(event);
    if (!drag.tab || drag.dragging ||
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    if (hit?.closest(".day-tab") !== drag.tab) return;
    suppressClick.current = true;
    onActiveDay(Number(drag.tab.dataset.dayIndex));
  }

  function clickCapture(event) {
    if (event.detail === 0 || !suppressClick.current) return;
    suppressClick.current = false;
    event.stopPropagation();
  }

  function scrollWithKeyboard(event) {
    const board = boardRef?.current;
    if (!board) return;
    const step = board.querySelector(".timeline-day-column.active")?.offsetWidth || board.clientWidth / 4;
    const targets = {
      ArrowLeft: board.scrollLeft - step,
      ArrowRight: board.scrollLeft + step,
      PageUp: board.scrollLeft - board.clientWidth,
      PageDown: board.scrollLeft + board.clientWidth,
      Home: 0,
      End: board.scrollWidth,
    };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    board.scrollLeft = targets[event.key];
  }

  return { range, pointerDown, pointerMove, pointerUp, endPointer, clickCapture, scrollWithKeyboard };
}
