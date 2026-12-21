import { isEstablishedTransportPair, isTransportationCard, normalizeTransportSnapshotTime, transportPairKey } from "./timelineTransportationRoles.js";
import { isTimedVisit } from "./timelineUntimedOrdering.js";

export function visitSnapshotDestination(item) {
  return item?.location_name || item?.location || item?.title || "";
}

export function buildTransportPairSnapshot(fromItem, toItem) {
  return {
    from_snapshot_start_time: normalizeTransportSnapshotTime(fromItem?.start_time),
    from_snapshot_end_time: normalizeTransportSnapshotTime(fromItem?.end_time),
    from_snapshot_destination: visitSnapshotDestination(fromItem) || null,
    to_snapshot_start_time: normalizeTransportSnapshotTime(toItem?.start_time),
    to_snapshot_end_time: normalizeTransportSnapshotTime(toItem?.end_time),
    to_snapshot_destination: visitSnapshotDestination(toItem) || null,
  };
}

function transportSnapshotMatchesVisit(transportItem, prefix, visitItem) {
  return (
    normalizeTransportSnapshotTime(transportItem?.[`${prefix}_snapshot_start_time`]) ===
      normalizeTransportSnapshotTime(visitItem?.start_time) &&
    normalizeTransportSnapshotTime(transportItem?.[`${prefix}_snapshot_end_time`]) ===
      normalizeTransportSnapshotTime(visitItem?.end_time) &&
    (transportItem?.[`${prefix}_snapshot_destination`] || null) === (visitSnapshotDestination(visitItem) || null)
  );
}

export function buildTransportPairState(items, visits) {
  const adjacentKeys = new Set();
  visits.forEach((item, index) => {
    const next = visits[index + 1];
    if (isTimedVisit(item) && isTimedVisit(next) && item.day_index === next.day_index) {
      adjacentKeys.add(transportPairKey(item.id, next.id));
    }
  });
  const adjacentTransportByPair = {};
  const invalidTransportItems = [];
  for (const item of items.filter(isTransportationCard)) {
    const key = transportPairKey(item.from_item_id, item.to_item_id);
    if (isEstablishedTransportPair(item) && adjacentKeys.has(key)) {
      adjacentTransportByPair[key] ??= item;
    } else {
      invalidTransportItems.push(item);
    }
  }
  return { adjacentTransportByPair, invalidTransportItems };
}

export function transportPairNeedsReview(transportItem, fromItem, toItem) {
  return !transportSnapshotMatchesVisit(transportItem, "from", fromItem) || !transportSnapshotMatchesVisit(transportItem, "to", toItem);
}
