import { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeftRight, ArrowRight, BedSingle, CalendarDays, ChevronDown, ChevronRight, ChevronUp, Copy, Ellipsis, ExternalLink, MapPin } from "lucide-react";
import { bookingStatuses, stayNightCount } from "../../features/stays/stayReferences.js";
import { money } from "../../lib/budgetFinance.js";
import { dateToInputValue, formatTimeDisplay } from "../../lib/displayFormat.js";
import { notify } from "../../lib/notifications.js";
import MenuSelect from "../MenuSelect.jsx";
import { useSiteDialog } from "../SiteDialog.jsx";
import { WorkspaceActions } from "./TravelWorkspace.jsx";

function stayDisplayDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return `${value.slice(5).replace("-", "/")}（${"日一二三四五六"[date.getDay()]}）`;
}

function stayDisplayRange({ check_in_date: arrival, check_out_date: departure }, compact = false) {
  if (!arrival && !departure) return "日期待定";
  if (compact && arrival && departure) return `${stayDisplayDate(arrival)} – ${stayDisplayDate(departure)}`;
  return `入住 ${arrival ? stayDisplayDate(arrival) : "待定"} → 退房 ${departure ? stayDisplayDate(departure) : "待定"}`;
}

function StayReferences({ stay, items, days, onViewCard, showEmpty = false, limit = Infinity }) {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const linkedIds = new Set(stay.itinerary_stay_links?.map(link => link.itinerary_item_id));
  const linkedItems = items.filter(item => linkedIds.has(item.id)).sort((a, b) =>
    a.day_index - b.day_index || (a.start_time || "24").localeCompare(b.start_time || "24"));
  if (!linkedItems.length && !showEmpty) return null;

  const hasOverflow = linkedItems.length > limit;
  const visibleItems = hasOverflow && !expanded ? linkedItems.slice(0, limit) : linkedItems;
  const toggleLabel = expanded ? "收合關聯行程" : `展開其餘 ${linkedItems.length - limit} 筆關聯行程`;
  return (
    <section className="stay-detail-section stay-references">
      <h4>關聯行程</h4>
      <div id={listId}>
        {visibleItems.map(item => <button type="button" className="stay-reference"
          key={item.id} onClick={() => onViewCard(item)}>
          <span>{days[item.day_index] && dateToInputValue(days[item.day_index]).slice(5).replace("-", "/")}</span>
          <span>{item.start_time
            ? [item.start_time, item.end_time].filter(Boolean).map(formatTimeDisplay).join("–") : "時間待定"}</span>
          <strong title={item.title || item.location_name}>{item.title || item.location_name}</strong>
          <ChevronRight size={15} aria-hidden="true" />
        </button>)}
      </div>
      {hasOverflow && <button type="button" className="stay-reference-overflow" aria-label={toggleLabel}
        title={toggleLabel} aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(value => !value)}>
        {expanded ? <ChevronUp size={17} aria-hidden="true" /> : <Ellipsis size={17} aria-hidden="true" />}
      </button>}
      {linkedItems.length === 0 && <p>尚無關聯行程</p>}
    </section>
  );
}

function StayNotes({ note }) {
  const previewRef = useRef(null);
  const [moreAt, setMoreAt] = useState(null);
  const { ask, dialog } = useSiteDialog();

  useLayoutEffect(() => {
    const preview = previewRef.current;
    function measure() {
      if (preview.scrollHeight <= preview.clientHeight) {
        setMoreAt(null);
        return;
      }
      const bounds = preview.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(preview);
      const lastVisible = [...range.getClientRects()].filter(rect => rect.bottom <= bounds.bottom + 1).at(-1);
      setMoreAt(lastVisible ? lastVisible.right - bounds.left : bounds.width);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(preview);
    measure();
    return () => observer.disconnect();
  }, [note]);

  return <section className="stay-detail-section">
    <h4>抵達備註</h4>
    <div className="stay-note-preview">
      <p ref={previewRef}>{note}</p>
      {moreAt !== null && <button type="button" className="stay-note-more" aria-label="查看完整抵達備註"
        aria-haspopup="dialog" style={{ "--stay-note-end": `${moreAt}px` }}
        onClick={() => void ask({ title: "抵達備註", message: note, notice: true, confirmLabel: "關閉" })}>
        <Ellipsis size={17} aria-hidden="true" />
      </button>}
    </div>
    {dialog}
  </section>;
}

function stayBookingUrl(stay) {
  return /^https?:\/\//i.test(stay.booking_url || "") ? stay.booking_url : null;
}

function StayExpenseAmount({ expense }) {
  const price = expense?.price;
  return (
    <span className="stay-expense-amount">
      <span>{price?.label || "住宿價格"}</span>
      <strong>{price?.total || (expense ? "尚未填寫" : "資料未同步")}</strong>
    </span>
  );
}

export function AlternateStayCard({ id, stay, canEdit, onEdit, onDelete, items, days, onViewCard }) {
  const titleId = `${id}-title`;
  const bookingUrl = stayBookingUrl(stay);
  const bookingStatus = bookingStatuses[stay.booking_status] || bookingStatuses.unbooked;
  return (
    <article className="accommodation-detail" id={id} tabIndex={-1} aria-labelledby={titleId}>
      <header className="stay-detail-header">
        <h3 id={titleId} className="stay-card-title">{stay.name}</h3>
        <WorkspaceActions name={stay.name} disabled={!canEdit}
          onEdit={() => onEdit(stay)} onDelete={() => onDelete(stay.id)} />
      </header>
      <div className="stay-alternate-summary">
        {stay.address && <p className="stay-alternate-location"><MapPin size={15} aria-hidden="true" />{stay.address}</p>}
        <p className="stay-alternate-dates"><CalendarDays size={15} aria-hidden="true" />{stayDisplayRange(stay, true)}</p>
        {stay.amenities?.length > 0 && <ul className="stay-amenity-list">
          {stay.amenities.map(amenity => <li key={amenity}>{amenity}</li>)}
        </ul>}
        {stay.alternate_estimate_twd != null && <span className="stay-expense-amount">
          <span>參考總額</span>
          <strong>NT$ {money(stay.alternate_estimate_twd)}</strong>
        </span>}
      </div>
      <footer className="stay-alternate-footer">
        <span data-booked={stay.booking_status === "booked"}>{bookingStatus}</span>
        {bookingUrl && <a href={bookingUrl} target="_blank" rel="noreferrer">
          開啟訂房網址<ExternalLink size={14} aria-hidden="true" />
        </a>}
      </footer>
      <StayReferences stay={stay} items={items} days={days} onViewCard={onViewCard} />
    </article>
  );
}

function AttachmentList({ attachments, canEdit, onDelete, onOpen }) {
  return (
    <div className="attachment-list">
      <div className="attachment-heading">
        <strong>附件</strong>
      </div>
      {attachments.length ? (
        attachments.map((attachment) => (
          <div className="attachment-row" key={attachment.id}>
            <button type="button" onClick={() => onOpen(attachment)}>
              {attachment.file_name}
            </button>
            <span>{attachment.file_size ? `${Math.round(attachment.file_size / 1024)} KB` : ""}</span>
            <button className="mini-button" disabled={!canEdit} type="button" onClick={() => onDelete(attachment)}>
              X
            </button>
          </div>
        ))
      ) : (
        <span className="muted-text">目前沒有附件</span>
      )}
    </div>
  );
}

export default function StayDetailCard({
  id, stay, linkedExpense, colors, expanded, selected, onToggle, onEdit, onDelete, canEdit, enableStayPreview, swapOptions, onSwap,
  ...detailProps
}) {
  const titleId = `${id}-title`;
  const detailsId = `${id}-details`;
  const nights = stayNightCount(stay);
  const bookingStatus = bookingStatuses[stay.booking_status] ||
    (enableStayPreview ? bookingStatuses.unbooked : "訂房狀態未設定");
  const canSwap = canEdit && swapOptions.length > 0;

  return (
    <article className="accommodation-detail" id={id} tabIndex={-1} aria-labelledby={titleId}
      data-expanded={expanded} data-selected={selected}
      style={{ "--stay-color": colors.fill, "--stay-accent-ink": colors.ink }}>
      <header className="stay-detail-header" data-swap-available={canSwap || undefined}>
        <h3>
          <button type="button" className="stay-disclosure" aria-expanded={expanded}
            aria-controls={detailsId} onClick={() => onToggle(stay.id)}>
            <span className="stay-summary-icon" aria-hidden="true">
              <BedSingle size={17} />
            </span>
            <span id={titleId} className="stay-card-title" title={expanded ? undefined : stay.name}>{stay.name}</span>
            {!expanded && <>
              <span className="stay-summary-dates">
                {stay.check_in_date || stay.check_out_date ? <>
                  <span className="stay-summary-date"><small>入住</small>{" "}
                    <strong>{stay.check_in_date ? stayDisplayDate(stay.check_in_date) : "待定"}</strong>
                  </span>
                  <ArrowRight size={14} aria-hidden="true" />
                  <span className="stay-summary-date"><small>退房</small>{" "}
                    <strong>{stay.check_out_date ? stayDisplayDate(stay.check_out_date) : "待定"}</strong>
                  </span>
                </> : "日期待定"}
                <span className="stay-summary-nights">{nights === null ? "晚數待定" : `${nights} 晚`}</span>
              </span>
              {stay.expense_id && <span className="stay-summary-price"><StayExpenseAmount expense={linkedExpense} /></span>}
              <span className="stay-summary-booking stay-status-label" data-status={stay.booking_status}>{bookingStatus}</span>
            </>}
            <ChevronDown className="stay-disclosure-chevron" size={16} aria-hidden="true" />
          </button>
        </h3>
        {expanded && <div className="stay-formal-actions">
          {canSwap && <MenuSelect className="stay-swap-trigger" label="切換住宿" value="" options={swapOptions}
            popupAlign="end" popupWidth={320} onValueChange={alternateId => onSwap(stay.id, alternateId)}
            triggerTitle="切換住宿" triggerContent={<ArrowLeftRight size={15} aria-hidden="true" />} />}
          <WorkspaceActions name={stay.name} disabled={!canEdit}
            onEdit={() => onEdit(stay)} onDelete={() => onDelete(stay.id)} />
        </div>}
      </header>
      <div id={detailsId} hidden={!expanded}>
        {expanded && <StayDetailBody stay={stay} nights={nights} canEdit={canEdit}
          linkedExpense={linkedExpense} enableStayPreview={enableStayPreview} {...detailProps} />}
      </div>
    </article>
  );
}

function StayDetailBody({
  stay, nights, linkedExpense, items, days, onViewCard, canEdit,
  attachments, enableAttachments, onDeleteAttachment, onOpenAttachment, enableStayPreview,
}) {
  const bookingUrl = enableStayPreview && stayBookingUrl(stay);
  const stayAttachments = enableAttachments
    ? attachments.filter(attachment => attachment.target_type === "accommodation" && attachment.target_id === stay.id)
    : [];

  return (
    <div className="stay-detail-body">
      <div className="stay-detail-columns">
        <div className="stay-detail-column">
          <div className="stay-detail-times">
            <span className="stay-check-in-label">入住</span>
            <strong className="stay-check-in-value">{stay.check_in_date ? stayDisplayDate(stay.check_in_date) : "日期待定"}{stay.check_in_time ? ` ${formatTimeDisplay(stay.check_in_time)}` : ""}</strong>
            <ArrowRight className="stay-date-arrow" size={17} aria-hidden="true" />
            <span className="stay-check-out-label">退房</span>
            <strong className="stay-check-out-value">{stay.check_out_date ? stayDisplayDate(stay.check_out_date) : "日期待定"}{stay.check_out_time ? ` ${formatTimeDisplay(stay.check_out_time)}` : ""}</strong>
            <div className="stay-detail-nights">{nights === null ? "晚數待定" : `${nights} 晚`}</div>
          </div>
          <section className="stay-detail-section">
            <h4>住宿地點</h4>
            <p>{stay.address || "地址待填"}</p>
            {(stay.map_url || stay.address) && <div className="stay-location-actions">
              {stay.address && <button className="ghost-button compact" type="button" onClick={async () => {
                try { await navigator.clipboard.writeText(stay.address); notify.success("已複製地址"); }
                catch { notify.warning("請選取地址並複製"); }
              }}><Copy size={16} aria-hidden="true" />複製地址</button>}
              <a className="ghost-button compact" href={stay.map_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stay.address)}`} rel="noreferrer" target="_blank">
                <ExternalLink size={16} aria-hidden="true" />開啟 Google Maps
              </a>
            </div>}
          </section>
          {enableStayPreview && stay.amenities?.length > 0 && <section className="stay-detail-section">
            <h4>住宿設施</h4>
            <ul className="stay-amenity-list">{stay.amenities.map(amenity => <li key={amenity}>{amenity}</li>)}</ul>
          </section>}
          {stay.custom_notes && <StayNotes note={stay.custom_notes} />}
        </div>
        <div className="stay-detail-column">
          <section className="stay-detail-section">
            <h4>訂房與付款</h4>
            <dl className="stay-booking-details">
              {enableStayPreview && <div><dt>訂房狀態</dt><dd>
                <span className="stay-status-label" data-status={stay.booking_status}>
                  {bookingStatuses[stay.booking_status] || bookingStatuses.unbooked}
                </span>
              </dd></div>}
              <div><dt>付款狀態</dt><dd>
                <span className="stay-status-label" data-status={stay.payment_status}>
                  {stay.payment_status === "paid" ? "已付款" : stay.payment_status === "partial" ? "部分付款" : "未付款"}
                </span>
              </dd></div>
              {stay.booking_code && <div><dt>預約代碼</dt><dd>{stay.booking_code}</dd></div>}
              {bookingUrl && <div><dt>訂房網址</dt><dd>
                <a href={bookingUrl} target="_blank" rel="noreferrer"><ExternalLink size={15} aria-hidden="true" />開啟訂房網址</a>
              </dd></div>}
              {stay.expense_id && <>
                <div><dt>關聯支出</dt><dd>{linkedExpense?.title || "資料未同步"}</dd></div>
                <div className="stay-booking-price"><dt>{linkedExpense?.price?.label || "住宿價格"}</dt>
                  <dd><strong>{linkedExpense?.price?.total || (linkedExpense ? "尚未填寫" : "資料未同步")}</strong>
                    {linkedExpense?.price?.original && <small>{linkedExpense.price.original}</small>}
                  </dd>
                </div>
              </>}
            </dl>
          </section>
          <StayReferences stay={stay} items={items} days={days} onViewCard={onViewCard} showEmpty={!enableStayPreview} limit={3} />
          {stayAttachments.length > 0 &&
            <AttachmentList
              attachments={stayAttachments}
              canEdit={canEdit} onDelete={onDeleteAttachment} onOpen={onOpenAttachment}
            />}
        </div>
      </div>
    </div>
  );
}
