import { useState } from "react";
import { dateToInputValue } from "../../lib/displayFormat.js";
import { bookingStatuses, stayDateLabel, stayNightCount } from "../../features/stays/stayReferences.js";

const weekday = ["日", "一", "二", "三", "四", "五", "六"];

export default function StaySchedule({
  days, stayColors, visibleStays, selectedId, onSelect, enableStayPreview, stayCardId, emptyMessage,
}) {
  const [hasScrolled, setHasScrolled] = useState(false);
  const dates = days.map(dateToInputValue);
  const coversNight = (stay, date) => stay.check_in_date && stay.check_out_date &&
    stay.check_in_date <= date && date < stay.check_out_date;
  const tripNights = dates.slice(0, -1);
  return (
    <div className="accommodation-list">
      <div className="stay-schedule-scroll" tabIndex={0} aria-label="住宿日期表"
        data-scrolled={hasScrolled || undefined}
        onScroll={(event) => setHasScrolled(event.currentTarget.scrollLeft !== 0)}>
        <div className="stay-schedule-grid" style={{ "--stay-day-count": dates.length }}>
          <div className="stay-schedule-row stay-schedule-head">
            <strong className="stay-row-name">住宿</strong>
            {days.map((day, i) => <div className="stay-date-cell" key={dates[i]}>
              <strong>{dates[i].slice(5).replace("-", "/")}</strong><span>{weekday[day.getDay()]}</span>
            </div>)}
          </div>
          {visibleStays.map(stay => {
            const arrival = stay.check_in_date;
            const departure = stay.check_out_date;
            const positions = tripNights.flatMap((date, i) => coversNight(stay, date) ? [i] : []);
            const endpoint = dates.indexOf(arrival || departure);
            const start = positions[0] ?? endpoint;
            const end = positions.at(-1) ?? endpoint;
            const nights = stayNightCount(stay);
            const bandLabel = positions.length || nights === 0 ? `${nights} 晚` : arrival ? "入住" : "退房";
            const active = stay.id === selectedId;
            const cardId = stayCardId(stay.id);
            return <div className="stay-schedule-row" key={stay.id} data-selected={active}>
              <button type="button" className="stay-row-name" aria-pressed={active} aria-controls={cardId} onClick={() => onSelect(stay.id)}>
                <span className="stay-row-title"><strong>{stay.name}</strong></span>
                <span>{enableStayPreview ? bookingStatuses[stay.booking_status] || bookingStatuses.unbooked : stay.address || stayDateLabel(stay)}</span>
              </button>
              {dates.map((date, i) => <div className="stay-date-cell" style={{ gridColumn: i + 2 }} key={date} aria-hidden="true" />)}
              {start >= 0 && <button type="button" className="stay-band" aria-label={`${stay.name} · ${stayDateLabel(stay)}`}
                aria-pressed={active} aria-controls={cardId}
                style={{ gridColumn: `${start + 2} / ${end + 3}`, "--stay-color": stayColors.get(stay.id).fill }}
                onClick={() => onSelect(stay.id)}>{bandLabel}</button>}
            </div>;
          })}
        </div>
        {visibleStays.length === 0 && <p className="stay-schedule-empty">{emptyMessage}</p>}
      </div>
    </div>
  );
}
