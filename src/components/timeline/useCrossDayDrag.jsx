import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useDraggable, closestCenter } from "@dnd-kit/core";
import { canMoveBetweenDays, planCrossDayMove } from "../../lib/timelineCrossDay.js";
import { notify } from "../../lib/notifications.js";
import { dayBoardAt, visitInsertionAt } from "./dayBoardDrop.js";
import { TimelineDropGap, TimelineMoveConfirmation, timelineDragSize } from "./TimelineDragPreview.jsx";
import VisitCardSummary from "./VisitCardSummary.jsx";
import { timelineTypeKey } from "../../lib/timelineTypeStyles.js";


export const PreviewDragContext = createContext(null);

export function PreviewVisit({ item, desktop, onClick, ...summary }) {
  const { canDrag } = useContext(PreviewDragContext) || {};
  const disabled = !canDrag?.(item);
  const {setNodeRef, setActivatorNodeRef, listeners, isDragging} = useDraggable({
    id:item.id, disabled, data:{visit:item},
  });
  const cardClass = desktop ? "timeline-item" : "timeline-preview-card";
  return <button type="button" className={`${cardClass}${isDragging ? " timeline-drag-placeholder" : ""}`} ref={setNodeRef}
    data-preview-visit-id={item.id} data-visit-category={timelineTypeKey(item.type)} data-dragging={isDragging || undefined} onClick={onClick}>
    <VisitCardSummary
      {...summary}
      preview
      item={item}
      desktop={desktop}
      leadingProps={{
        ref: setActivatorNodeRef,
        "data-drag-handle": disabled ? undefined : "true",
        onPointerDown: listeners?.onPointerDown,
      }}
    />
  </button>;
}

export function useCrossDayDrag({enabled, tripId, activeDay, userId, blocked, foreignDrags, itemsByDay,
  foreignSameDayDragActive, move, onPublishDragPresence, onClearDragPresence, onClearCardSelection}) {
  const [source, setSource] = useState(null);
  const [overlaySize, setOverlaySize] = useState(null);
  const [drop, setDrop] = useState(null);
  const [prompt, setPrompt] = useState(null);
  const [busy, setBusy] = useState(false);
  const pointer = useRef(null);
  const unavailable = day => foreignDrags?.has(day) || (day === activeDay && foreignSameDayDragActive);
  const ready = useRef(null);
  ready.current = intent => enabled && !blocked && intent.tripId === tripId &&
    !unavailable(intent.source) && !unavailable(intent.target);
  const canDrag = item => Boolean(item) && enabled && !busy && !blocked && !prompt &&
    !unavailable(item.day_index) && canMoveBetweenDays(item,userId);

  function locate() {
    if (!pointer.current) return null;
    const {x,y} = pointer.current;
    const column = dayBoardAt(document.elementFromPoint(x,y));
    if (!column || !source || Number(column.dataset.dayIndex) === source.day_index) return null;
    return visitInsertionAt(column,y);
  }
  function update() {
    const next = locate();
    setDrop(current => next?.column === current?.column && next?.beforeId === current?.beforeId ? current : next);
  }
  useEffect(() => {
    if (!source) return;
    function position(event) {
      pointer.current = {x:event.clientX,y:event.clientY};
      update();
    }
    window.addEventListener("pointermove", position, true);
    window.addEventListener("pointerup", position, true);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("pointermove", position, true);
      window.removeEventListener("pointerup", position, true);
      window.removeEventListener("scroll", update, true);
    };
  }, [source]);

  function reset() {
    if (source && source.day_index !== activeDay) onClearDragPresence?.("preview-end");
    setSource(null);
    setOverlaySize(null);
    setDrop(null);
    pointer.current = null;
  }
  useEffect(() => {
    reset();
    setPrompt(null);
  }, [enabled, tripId, activeDay]);

  async function submit(intent, confirmed) {
    if (busy) return;
    if (!ready.current(intent)) {
      setPrompt(null);
      notify.warning("此日行程正在調整，請稍後再試。");
      return;
    }
    setBusy(true);
    try {
      const plan = await move(intent, confirmed, () => ready.current(intent));
      setPrompt(plan && ready.current(intent) ? {intent, plan} : null);
    } catch {
      setPrompt(null);
      notify.warning("無法確認移動結果，請重新載入後確認。");
    } finally {
      setBusy(false);
    }
  }

  function start(event, item) {
    if (!enabled || !canDrag(item) || event.activatorEvent.type !== "pointerdown") return;
    setSource(item);
    setOverlaySize(timelineDragSize(event));
    pointer.current = {x:event.activatorEvent.clientX,y:event.activatorEvent.clientY};
    if (item.day_index !== activeDay) {
      onClearCardSelection?.();
      onPublishDragPresence?.({resetDrag:true,forceTrack:true,dayIndex:item.day_index,
        itemId:item.id,itemTitle:item.location_name || item.title,overItemId:null,placement:null});
    }
  }
  function finish(event) {
    const destination = locate();
    reset();
    if (source && destination && source.id === event.active.id) {
      const {target,beforeId} = destination;
      void submit({tripId,source:source.day_index,target,beforeId,itemId:source.id});
      return true;
    }
    return Boolean(event.active.data.current?.visit || (source && !event.over));
  }
  function collision(args) {
    if (args.active.data.current?.visit) return [];
    if (enabled && args.pointerCoordinates) {
      const {x,y} = args.pointerCoordinates;
      const column = dayBoardAt(document.elementFromPoint(x,y));
      if (!column || Number(column.dataset.dayIndex) !== activeDay) return [];
    }
    return closestCenter(args);
  }
  const dropPlan = source && drop && !unavailable(drop.target) && itemsByDay
    ? planCrossDayMove({
        itemsByDay, source: source.day_index, target: drop.target,
        itemId: source.id, beforeId: drop.beforeId, userId,
      })
    : null;
  function renderGap(day, beforeId) {
    if (!dropPlan?.ok || drop.target !== day || drop.beforeId !== beforeId) return null;
    return <TimelineDropGap height={overlaySize?.height} />;
  }
  const dialog = prompt && (
    <TimelineMoveConfirmation
      titleId="move-day-title"
      title={`移到 Day ${prompt.intent.target + 1}？`}
      confirmLabel="確認移動"
      busy={busy}
      confirmDisabled={!ready.current(prompt.intent)}
      onCancel={() => setPrompt(null)}
      onConfirm={() => submit(prompt.intent, prompt.plan.effects)}
    >
      {prompt.plan.days.map(day => <p key={day.day}>
        <strong>Day {day.day+1}</strong>　{[
          day.removedTransportIds.length && `移除 ${day.removedTransportIds.length} 張交通卡`,
          day.automaticUntimedItemIds.length && `${day.automaticUntimedItemIds.length} 筆行程改為未排時間`,
        ].filter(Boolean).join("，") || "無交通卡移除或行程改為未排時間"}
        {day.untimedLabels.length > 0 && <span className="cross-day-untimed-names">{day.untimedLabels.join("、")}</span>}
      </p>)}
    </TimelineMoveConfirmation>
  );
  return {source, overlaySize, busy, start, finish, reset, canDrag, collision, renderGap, dialog};
}
