import { buildTimelineVisitDisplayOrder, isTimedVisit } from "./timelineUntimedOrdering.js";
import { isTransportationCard } from "./timelineTransportationRoles.js";
import {
  applyTimelineSchedulePlanToItems, attachTimelineScheduleSortOrders, planTimelineSchedule,
  timelineScheduleOperationTypes, timelineTimeToMinutes,
} from "./timelineSchedulePlanner.js";
import { isLockedByAnotherUser } from "./editLocks.js";

export function canMoveBetweenDays(item, userId) {
  if (!item || item.is_fixed || isTransportationCard(item) || isLockedByAnotherUser(item, userId)) return false;
  if (!item.start_time && !item.end_time) return true;
  const start = timelineTimeToMinutes(item.start_time);
  const end = timelineTimeToMinutes(item.end_time, { allowDayBoundary: true });
  return start !== null && end !== null && start < end;
}

function activePair(visits, transport) {
  const index = visits.findIndex(item => item.id === transport.from_item_id);
  return index >= 0 && visits[index + 1]?.id === transport.to_item_id &&
    isTimedVisit(visits[index]) && isTimedVisit(visits[index + 1]);
}

function planDay(items, day, moved, index, inserting, userId) {
  const original = buildTimelineVisitDisplayOrder(items);
  const visits = original.slice();
  if (inserting) visits.splice(index, 0, moved);
  else visits.splice(index, 1);
  const transports = items.filter(isTransportationCard);
  // A suspended pair can survive a gap, but cannot lose an endpoint.
  const removed = transports.filter(t => !inserting
    ? t.from_item_id === moved.id || t.to_item_id === moved.id
    : activePair(original, t) && !activePair(visits, t));
  const nextItems = [...visits, ...transports.filter(t => !removed.includes(t))];
  const operation = {
    type: timelineScheduleOperationTypes.moveDay, index, timed: isTimedVisit(moved),
    firstStart: original.find(isTimedVisit)?.start_time,
  };
  const plan = attachTimelineScheduleSortOrders({
    items: nextItems, plan: planTimelineSchedule({ items: nextItems, operation }),
  });
  if (!plan.ok) return plan;
  // A rank rewrite alone is not a semantic change. Leave a peer's Untimed
  // row untouched if its existing rank still produces the requested order.
  const locked = new Set(items.filter(row => isLockedByAnotherUser(row,userId)).map(row => row.id));
  plan.updatedItems = plan.updatedItems.filter(patch =>
    !(locked.has(patch.id) && "sort_order" in patch && !("start_time" in patch)));
  const finalItems = applyTimelineSchedulePlanToItems({items: nextItems, plan});
  const finalVisits = buildTimelineVisitDisplayOrder(finalItems);
  if (finalVisits.some((row, i) => row.id !== visits[i].id)) return {ok:false, validationError:"invalid_manifest"};
  const touched = new Set([moved.id, ...plan.updatedItems.map(row => row.id)]);
  for (const t of transports) {
    if (removed.includes(t) || activePair(original, t) !== activePair(finalVisits, t)) {
      touched.add(t.id).add(t.from_item_id).add(t.to_item_id);
      if (!removed.includes(t) && activePair(finalVisits, t)) {
        const from = finalVisits.find(item => item.id === t.from_item_id);
        const to = finalVisits.find(item => item.id === t.to_item_id);
        if (timelineTimeToMinutes(from.end_time, {allowDayBoundary:true}) + Number(t.transport_duration_minutes) >
          timelineTimeToMinutes(to.start_time)) return {ok:false, validationError:"fixed_boundary_conflict"};
      }
    }
  }
  if ([...locked].some(id => touched.has(id))) {
    return {ok:false, validationError:"item_locked"};
  }
  const removedTransportIds = removed.map(t => t.id).sort();
  return {
    ...plan, day, removedTransportIds,
    untimedLabels: plan.automaticUntimedItemIds.map(id => {
      const item = visits.find(row => row.id === id);
      return item.location_name || item.location || item.title || "未命名行程";
    }),
    requiresConfirmation: plan.requiresConfirmation || removed.length > 0,
    expectedIds: original.map(row => row.id),
    effects: {removedTransportIds, automaticUntimedItemIds:[...plan.automaticUntimedItemIds].sort()},
  };
}

export function planCrossDayMove({itemsByDay, source, target, itemId, beforeId, userId}) {
  const from = itemsByDay[source], to = itemsByDay[target];
  if (!from || !to || source === target) return {ok:false, validationError:"invalid_day"};
  const moved = from.find(row => row.id === itemId);
  const dest = buildTimelineVisitDisplayOrder(to);
  const index = beforeId == null ? dest.length : dest.findIndex(row => row.id === beforeId);
  if (index < 0 || !canMoveBetweenDays(moved, userId)) return {ok:false, validationError:"invalid_target"};
  const sourceIndex = buildTimelineVisitDisplayOrder(from).findIndex(row => row.id === itemId);
  const days = [planDay(from, source, moved, sourceIndex, false, userId), planDay(to, target, moved, index, true, userId)];
  const failure = days.find(plan => !plan.ok);
  if (failure) return failure;
  return {
    ok:true, source, target, itemId, beforeId, days,
    baselines: Object.fromEntries([...from, ...to].map(row => [row.id, row.updated_at])),
    requiresConfirmation: days.some(day => day.requiresConfirmation),
    effects: days.map(day => day.effects),
  };
}

export function applyCrossDayMove(items, move, date) {
  return move.days.reduce((rows, plan) => applyTimelineSchedulePlanToItems({items:rows, plan}),
    items.map(row => row.id === move.itemId ? {...row, day_index:move.target, date} : row));
}
