import { buildTimelineVisitDisplayOrder, isTimedVisit, isUntimedSlotMaintenance } from "./timelineUntimedOrdering.js";
import { isTransportationCard } from "./timelineTransportationRoles.js";
import {
  applyTimelineSchedulePlanToItems, attachTimelineScheduleSortOrders, invalidTransportIds, planTimelineSchedule,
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

function planDay(items, day, moved, index, inserting, userId) {
  const original = buildTimelineVisitDisplayOrder(items);
  const visits = original.slice();
  if (inserting) visits.splice(index, 0, moved);
  else visits.splice(index, 1);
  const transports = items.filter(isTransportationCard);
  const removed = new Set([
    ...invalidTransportIds(transports, original),
    ...invalidTransportIds(transports, visits),
  ]);
  const nextItems = [...visits, ...transports.filter(t => !removed.has(t.id))];
  const operation = {
    type: timelineScheduleOperationTypes.moveDay, index, timed: isTimedVisit(moved),
    firstStart: original.find(isTimedVisit)?.start_time,
  };
  const locked = new Set(items.filter(row => isLockedByAnotherUser(row, userId)).map(row => row.id));
  const plan = attachTimelineScheduleSortOrders({
    crossDay: { movedId: moved.id, locked },
    items: nextItems, plan: planTimelineSchedule({ items: nextItems, operation }),
  });
  if (!plan.ok) return plan;
  const finalItems = applyTimelineSchedulePlanToItems({items: nextItems, plan});
  const finalVisits = buildTimelineVisitDisplayOrder(finalItems);
  if (finalVisits.some((row, i) => row.id !== visits[i].id)) return {ok:false, validationError:"invalid_manifest"};
  const originalById = new Map(original.map(item => [item.id, item]));
  const touched = new Set([moved.id, ...plan.updatedItems
    .filter(patch => !locked.has(patch.id) || !isUntimedSlotMaintenance(originalById.get(patch.id), patch))
    .map(patch => patch.id)]);
  for (const id of plan.removedTransportIds) removed.add(id);
  for (const t of transports) {
    if (removed.has(t.id)) touched.add(t.id).add(t.from_item_id).add(t.to_item_id);
  }
  if ([...locked].some(id => touched.has(id))) {
    return {ok:false, validationError:"item_locked"};
  }
  const removedTransportIds = [...removed].sort();
  return {
    ...plan, day, removedTransportIds, affectedItemIds: [...touched],
    untimedLabels: plan.automaticUntimedItemIds.map(id => {
      const item = visits.find(row => row.id === id);
      return item.location_name || item.location || item.title || "未命名行程";
    }),
    requiresConfirmation: plan.requiresConfirmation || removed.size > 0,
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
