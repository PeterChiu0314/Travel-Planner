import { Files } from "lucide-react";
import { formatMoney, formatTimeDisplay } from "../../lib/displayFormat.js";
import { timelineTypeColors, timelineTypeLabels } from "../../lib/timelineTypeStyles.js";
import { isTimedVisit } from "../../lib/timelineUntimedOrdering.js";
import TimelineVisitIcon from "./TimelineVisitIcon.jsx";

export default function VisitCardSummary({
  item, sequence, title, desktop, budgets = [], hasAlternative, stayTag,
  preview = false, leadingProps,
}) {
  const note = item.description || item.note || "";
  const timed = isTimedVisit(item);
  const cost = budgets.length
    ? budgets.reduce((sum, budget) => sum + Number(budget.twd_amount ?? budget.amount ?? 0), 0)
    : Number(item.cost || 0);
  const compact = preview && !desktop;
  const separateMeta = !desktop && !preview && Boolean(stayTag);
  const showNoteAndMeta = desktop && note && (cost > 0 || hasAlternative || stayTag);
  const Block = preview ? "span" : "div";
  const Title = preview ? "strong" : "h4";
  const Note = preview ? "span" : "p";
  const meta = (
    <Block className={compact ? "timeline-preview-meta" : "item-meta"}>
      <span className="pill visit-category-label"
        style={{ background: `${timelineTypeColors[item.type]}22`, color: timelineTypeColors[item.type] }}>
        {timelineTypeLabels[item.type]}
      </span>
      {cost > 0 && <span className="pill visit-meta-cost">{formatMoney(cost)}</span>}
      {hasAlternative && <span className="pill visit-meta-alternative"><Files size={13} aria-hidden="true" />備案</span>}
      {stayTag}
    </Block>
  );

  return (
    <>
      <Block className={compact ? "timeline-preview-leading" : "timeline-card-leading"} {...leadingProps}>
        {!compact && (
          <span className="destination-sequence-badge">
            <span className="destination-sequence-desktop">{String(sequence).padStart(2, "0")}</span>
            {!preview && <span className="destination-sequence-mobile">{sequence}</span>}
          </span>
        )}
        <TimelineVisitIcon type={item.type} />
      </Block>
      <Block className="time-block">
        <span>{timed ? formatTimeDisplay(item.start_time) : "--:--"}</span>
        {!compact && (
          <>
            <span className="time-connector" aria-hidden="true" />
            <span>{timed ? formatTimeDisplay(item.end_time) : ""}</span>
          </>
        )}
      </Block>
      {compact ? (
        <span className="timeline-preview-content">
          <strong>{title}</strong>
          {note && <em>{note}</em>}
          {meta}
        </span>
      ) : (
        <Block className={showNoteAndMeta ? "item-main item-main-with-note-and-meta" : "item-main"}>
          <Block className="item-summary-group">
            <Title className={preview ? "preview-title" : undefined}>{title}</Title>
            {note ? (
              <Note className="item-summary">{note}</Note>
            ) : (
              <Note className="item-summary item-summary-placeholder" aria-hidden="true">&nbsp;</Note>
            )}
          </Block>
          {!separateMeta && meta}
        </Block>
      )}
      {separateMeta && meta}
    </>
  );
}
