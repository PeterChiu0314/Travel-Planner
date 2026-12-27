import { Bed } from "lucide-react";
import { PreviewDragContext, PreviewVisit } from "./useCrossDayDrag.jsx";
import { Fragment, useContext } from "react";
import { timelineCardSelectionColor } from "../../lib/collaboratorColors.js";
import { formatDate } from "../../lib/displayFormat.js";
import { transportCardTitle } from "../../lib/timelineTransportCategories.js";
import { buildTransportPairState, transportPairNeedsReview } from "../../lib/timelineTransportPairs.js";
import { transportPairKey } from "../../lib/timelineTransportationRoles.js";
import { buildTimelineVisitDisplayOrder } from "../../lib/timelineUntimedOrdering.js";
import TransportCardHeader from "./TransportCardHeader.jsx";
import TransportCategoryIcon from "./TransportCategoryIcon.jsx";
import { isScheduledStay, linkedStay } from "../../features/stays/stayReferences.js";

export default function MultiDayTimelineColumns({
  activeDay,
  alternativesByItem = {},
  budgetsByItem = {},
  days,
  dayBoardPresenceByDay = new Map(),
  itemsByDay,
  onActiveDay,
  onFocusItem,
  desktop = false,
  getDayWidth,
  accommodations = [],
}) {
  const { renderGap } = useContext(PreviewDragContext) || {};
  const scheduledStays = accommodations.filter(isScheduledStay);
  const otherDays = days
    .map((date, index) => ({ date, index, items: itemsByDay[index] || [] }))
    .filter((day) => day.index !== activeDay);
  if (!otherDays.length) return null;

  return (
    <>
      {otherDays.map((day) => {
        const visits = buildTimelineVisitDisplayOrder(day.items);
        const { adjacentTransportByPair } = buildTransportPairState(day.items, visits);
        const dayBoardPresences = (dayBoardPresenceByDay.get(day.index) || []).slice(0, 3);
        return (
        <section
          className="timeline-day-preview"
          data-day-index={day.index}
          key={day.date.toISOString()}
          role="button"
          tabIndex={0}
          style={{ order: day.index, "--timeline-multi-day-width": getDayWidth ? `${getDayWidth(day.index)}px` : undefined }}
          onClick={() => onActiveDay(day.index)}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onActiveDay(day.index);
            }
          }}
        >
          <div className="timeline-day-preview-heading timeline-column-header">
            <div className="timeline-column-title">
              <p className="eyebrow">Day {day.index + 1}</p>
              <h4>{formatDate(day.date)}</h4>
            </div>
            {dayBoardPresences.length ? (
              <div className="timeline-day-presence-dots" aria-label="Remote members on this day">
                {dayBoardPresences.map((presence) => (
                  <span
                    className="timeline-day-presence-dot"
                    key={presence.sessionId || `${presence.userId}-${presence.colorKey}`}
                    style={{ "--trip-presence-color": timelineCardSelectionColor(presence.colorKey) }}
                    title={presence.userName || "Remote member"}
                  />
                ))}
              </div>
            ) : null}
          </div>
          <div className="timeline-preview-list">
            {visits.length ? (
              visits.map((item, index) => {
                const destination = item.location_name || item.location || item.title || "未命名行程";
                const stay = desktop && linkedStay(scheduledStays, item.id);
                const hasAlternative = Boolean((alternativesByItem[item.id] || []).length);
                const nextItem = visits[index + 1];
                const pairKey = nextItem ? transportPairKey(item.id, nextItem.id) : "";
                const transportItem = pairKey ? adjacentTransportByPair[pairKey] : null;
                const transportWarning = desktop && transportItem && transportPairNeedsReview(transportItem, item, nextItem);
                return (
                  <Fragment key={item.id}>
                  {renderGap?.(day.index, item.id)}
                  <PreviewVisit
                    item={item}
                    desktop={desktop}
                    sequence={index + 1}
                    title={destination}
                    budgets={budgetsByItem[item.id]}
                    hasAlternative={hasAlternative}
                    stayTag={stay && (
                      <span className="pill timeline-stay-tag timeline-stay-tag-summary">
                        <Bed size={14} aria-hidden="true" /><span>{stay.name}</span>
                      </span>
                    )}
                    onClick={() => {
                      onActiveDay(day.index);
                      onFocusItem(item.id);
                    }}
                  />
                  {transportItem ? (
                    <button
                      className={desktop ? `transport-card transport-preview-card${transportWarning ? " warning general-warning" : ""}` : "timeline-preview-card transport-preview-card"}
                      type="button"
                      onClick={() => {
                        onActiveDay(day.index);
                        onFocusItem(transportItem.id);
                      }}
                    >
                      {desktop ? (
                        <TransportCardHeader item={transportItem} warning={transportWarning} useIconWarning />
                      ) : (
                        <>
                          <span className="transport-icon" aria-hidden="true">
                            <TransportCategoryIcon category={transportItem.transport_category} />
                          </span>
                          <span><strong>{transportCardTitle(transportItem)}</strong></span>
                        </>
                      )}
                    </button>
                  ) : null}
                  </Fragment>
                );
              })
            ) : (
              renderGap?.(day.index, null) || <div className="timeline-empty compact">這一天還沒有行程</div>
            )}
            {visits.length > 0 ? renderGap?.(day.index, null) : null}
          </div>
        </section>
        );
      })}
    </>
  );
}
