import { CircleAlert, MessageCircleWarning } from "lucide-react";
import { transportCardParts } from "../../lib/timelineTransportCategories.js";
import { defaultTransportCategory } from "./timelineItemRules.js";
import TransportCategoryIcon from "./TransportCategoryIcon.jsx";

export default function TransportCardHeader({ item, warning, useIconWarning }) {
  const { name, duration } = transportCardParts(item);
  const showWarningInIcon = warning && useIconWarning;

  return (
    <>
      <span className="transport-card-icon" aria-hidden={!showWarningInIcon || undefined}>
        {showWarningInIcon ? (
          <span className="transport-warning-badge" role="img" aria-label="交通資訊需確認">
            <CircleAlert aria-hidden="true" />
          </span>
        ) : (
          <span className="transport-icon">
            <TransportCategoryIcon category={item.transport_category || defaultTransportCategory} />
          </span>
        )}
      </span>
      <span className="transport-card-main">
        <strong>
          <span className="transport-label" title={name}>{name}</span>
          {duration && (
            <>
              <span className="transport-leader">・</span>
              <span className="transport-duration">{duration}</span>
            </>
          )}
        </strong>
        {warning && !showWarningInIcon && (
          <span className="transport-warning-badge" aria-label="交通資訊需確認">
            <MessageCircleWarning aria-hidden="true" />
          </span>
        )}
      </span>
    </>
  );
}
