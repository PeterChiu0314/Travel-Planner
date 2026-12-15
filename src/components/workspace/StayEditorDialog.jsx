import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Check, CircleHelp, Plus, X } from "lucide-react";
import ConflictNotice from "../ConflictNotice.jsx";
import MenuSelect from "../MenuSelect.jsx";
import { TripCalendarMonth } from "../trip/TripDateRangeSelector.jsx";
import { bookingStatuses, stayDateLabel, stayNightCount, stayTypes } from "../../features/stays/stayReferences.js";
import { dateToInputValue, formatTimeDisplay } from "../../lib/displayFormat.js";
import { minutesToTimeValue } from "../../lib/timelineTime.js";
import { formatHeaderDate, isDateBefore, parseDateOnly, startOfMonth } from "../../lib/tripDateUi.js";
import "./stay-workspace.css";

const builtInAmenities = ["含早餐", "行李寄放", "Wi-Fi", "自助入住", "免費停車", "洗衣設備", "溫泉", "廚房"];
const paymentStatuses = { unpaid: "未付款", partial: "部分付款", paid: "已付款" };
const timeFields = [
  ["入住", "check_in_date", "check_in_time"],
  ["退房", "check_out_date", "check_out_time"],
];
const stayTimeOptions = [
  { value: "", label: "時間待定" },
  ...Array.from({ length: 48 }, (_, index) => {
    const time = minutesToTimeValue(index * 30);
    return { value: time, label: time };
  }),
];

function StayDateField({ label, value, minDate, maxDate, isCheckout, errorId, onChange }) {
  const [month, setMonth] = useState(null);
  const trigger = useRef(null);
  const calendar = useRef(null);
  const calendarId = useId();
  const valueId = `${calendarId}-value`;
  const monthKey = month ? dateToInputValue(month).slice(0, 7) : "";

  useLayoutEffect(() => {
    calendar.current?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  }, [month]);

  function openCalendar() {
    let date = value || minDate || dateToInputValue(new Date());
    if (isDateBefore(date, minDate)) date = minDate;
    if (isDateBefore(maxDate, date)) date = maxDate;
    setMonth(startOfMonth(parseDateOnly(date) ?? new Date()));
  }

  function chooseDate(date) {
    onChange(date);
    setMonth(null);
    trigger.current?.focus({ preventScroll: true });
  }

  return <div className="stay-date-field" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setMonth(null);
  }} onKeyDown={event => {
    if (event.key === "ArrowDown" && event.target === trigger.current && !month) {
      event.preventDefault();
      openCalendar();
    }
    if (event.key === "Escape" && month) {
      event.preventDefault();
      event.stopPropagation();
      setMonth(null);
      trigger.current?.focus({ preventScroll: true });
    }
  }}>
    <button ref={trigger} type="button" className="menu-select-trigger" aria-label={`選擇${label}`}
      aria-expanded={Boolean(month)} aria-controls={month ? calendarId : undefined}
      aria-invalid={errorId ? true : undefined} aria-describedby={errorId ? `${valueId} ${errorId}` : valueId}
      onClick={() => month ? setMonth(null) : openCalendar()}>
      <span id={valueId}>{formatHeaderDate(value) || "日期待定"}</span>
      <CalendarDays size={15} aria-hidden="true" />
    </button>
    {month && <div ref={calendar} id={calendarId} role="group" aria-label={`${label}月曆`} className="stay-date-calendar">
      <TripCalendarMonth monthDate={month} minDateKey={minDate} maxDateKey={maxDate}
        previousDisabled={Boolean(minDate && monthKey <= minDate.slice(0, 7))}
        nextDisabled={Boolean(maxDate && monthKey >= maxDate.slice(0, 7))}
        startDate={isCheckout ? undefined : value} endDate={isCheckout ? value : undefined} onSelectDate={chooseDate}
        onMonthChange={offset => setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1))} />
      {value && <button type="button" className="ghost-button compact stay-date-clear"
        onClick={() => chooseDate("")}>清除日期</button>}
    </div>}
  </div>;
}

function StayChoices({ label, help, name, value, options, onChange }) {
  return <fieldset className="stay-choices" aria-description={help}>
    <legend>
      <span className="stay-choice-caption">{label}
        {help && <span className="stay-choice-help" title={help} aria-hidden="true"><CircleHelp size={15} /></span>}
      </span>
    </legend>
    <div>{Object.entries(options).map(([key, title]) => (
      <label key={key}>
        <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} />
        <span>{title}</span>
      </label>
    ))}</div>
  </fieldset>;
}

export function StayDialog({ title, headerExtra, submitLabel, formRef, initialFocus, saving, submitDisabled = false, className = "", onClose, onSubmit, children }) {
  const titleId = useId();
  const closeButton = useRef(null);
  useEffect(() => {
    const trigger = document.activeElement;
    (initialFocus?.current || closeButton.current)?.focus({ preventScroll: true });
    return () => { if (trigger?.isConnected) trigger.focus({ preventScroll: true }); };
  }, [initialFocus]);

  function handleKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!saving) onClose();
    }
    if (event.key === "Tab") {
      const controls = [...event.currentTarget.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)',
      )].filter(control => control.getClientRects().length && (control.type !== "radio" || control.checked));
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey ? event.target === first : event.target === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  }

  return createPortal(
    <div className="modal-backdrop stay-editor-backdrop">
      <form ref={formRef} className={`accommodation-form stay-editor ${className}`} role="dialog" aria-modal="true"
        aria-labelledby={titleId} autoComplete="off" onSubmit={onSubmit} onKeyDown={handleKey}>
        <header className="stay-editor-header">
          <div className="stay-dialog-title"><h2 id={titleId}>{title}</h2>{headerExtra}</div>
          <button ref={closeButton} type="button" className="mini-button" aria-label="關閉住宿表單"
            disabled={saving} onClick={onClose}><X size={19} /></button>
        </header>
        <div className="stay-editor-body">{children}</div>
        <footer className="stay-editor-footer">
          <button className="ghost-button compact" type="button" onClick={onClose} disabled={saving}>取消</button>
          <button className="primary-button compact" type="submit" disabled={saving || submitDisabled}>{submitLabel}</button>
        </footer>
      </form>
    </div>, document.body,
  );
}

export function StayDeleteDialog({ stay, deleting, onClose, onConfirm }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const titleId = useId();
  const messageId = useId();
  const linkedCount = stay.itinerary_stay_links?.length ?? 0;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    cancelRef.current?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  return createPortal(
    <dialog ref={dialogRef} className="dialog-card stay-delete-dialog" aria-labelledby={titleId}
      aria-describedby={messageId} onCancel={event => { event.preventDefault(); if (!deleting) onClose(); }}>
      <h2 id={titleId}>確認刪除住宿？</h2>
      <p id={messageId}>「{stay.name}」將從住宿清單移除。此操作無法復原。
        {linkedCount > 0 && ` 將解除 ${linkedCount} 筆行程關聯。`}
      </p>
      <div className="form-actions">
        <button ref={cancelRef} className="ghost-button compact" type="button" disabled={deleting} onClick={onClose}>取消</button>
        <button className="ghost-button danger compact" type="button" disabled={deleting} onClick={onConfirm}>
          {deleting ? "刪除中" : "確認刪除"}
        </button>
      </div>
    </dialog>,
    document.body,
  );
}

export function StaySwapDialog({ formal, alternate, alternates, onSelectAlternate, formalStays, days, saving, onClose, onConfirm }) {
  const [dateChoice, setDateChoice] = useState("alternate");
  const [showHelp, setShowHelp] = useState(false);
  const helpId = useId();
  const hasCompleteAlternateStay = timeFields.every(([, dateField, timeField]) =>
    Boolean(alternate?.[dateField] && alternate?.[timeField]));
  const datesDiffer = Boolean(alternate && (formal.check_in_date !== alternate.check_in_date ||
    formal.check_out_date !== alternate.check_out_date));
  const keepFormalDates = !hasCompleteAlternateStay || dateChoice === "formal";
  const newFormalDates = keepFormalDates ? formal : alternate;
  const coversNight = (stay, day) => stay.check_in_date && stay.check_out_date &&
    stay.check_in_date <= day && day < stay.check_out_date;
  const remainingStays = formalStays.filter(stay => stay.id !== formal.id);
  const vacantNights = days.slice(0, -1).map(dateToInputValue).filter(day =>
    coversNight(formal, day) && !coversNight(newFormalDates, day) &&
    !remainingStays.some(stay => coversNight(stay, day)));
  const nightLabels = vacantNights.map(day => day.slice(5).replace("-", "/"));

  return <StayDialog className="stay-swap-dialog" title="切換住宿" headerExtra={<div className="stay-swap-help-wrap" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setShowHelp(false); }} onKeyDown={event => { if (event.key === "Escape" && showHelp) { event.preventDefault(); event.stopPropagation(); setShowHelp(false); event.currentTarget.querySelector("button")?.focus(); } }}>
    <button type="button" className="stay-swap-help" aria-label="切換住宿說明" aria-expanded={showHelp} aria-controls={showHelp ? helpId : undefined} onClick={() => setShowHelp(open => !open)}><CircleHelp size={17} /></button>
    {showHelp && <div id={helpId} className="stay-swap-help-panel" role="dialog" aria-label="切換住宿說明"><header><strong>切換住宿說明</strong><button type="button" aria-label="關閉切換住宿說明" onClick={() => setShowHelp(false)}><X size={16} /></button></header><p>原正式住宿會移為備選。兩筆住宿會解除行程與支出關聯，並清空參考總額。原行程和支出仍會保留。</p></div>}
  </div>} submitLabel={saving ? "切換中" : "確認切換"}
    saving={saving} submitDisabled={!alternate} onClose={onClose}
    onSubmit={event => { event.preventDefault(); if (alternate && !saving) onConfirm(keepFormalDates); }}>
    <div className="stay-swap-current stay-editor-section">
      <div><span>目前的正式住宿</span><strong>{formal.name}</strong></div>
      <span>{stayDateLabel(formal)}</span>
    </div>
    <div className="stay-editor-section">
      <fieldset className="stay-swap-list" disabled={saving}>
        <legend>切換為</legend>
        {alternates.map(stay => <label className="stay-swap-option" key={stay.id}>
          <input type="radio" name="stay-swap-alternate" checked={alternate?.id === stay.id} onChange={() => {
            onSelectAlternate(stay);
            setDateChoice("alternate");
          }} />
          <span><strong>{stay.name}</strong><small>{stayDateLabel(stay)}</small></span>
        </label>)}
      </fieldset>
    </div>
    {alternate && <section className="stay-editor-section stay-swap-dates">
      {hasCompleteAlternateStay && datesDiffer ? (
        <fieldset className="stay-swap-list stay-swap-date-options" disabled={saving}>
          <legend>切換後的日期</legend>
          {[["formal", "沿用原正式住宿日期", formal], ["alternate", "使用備選日期", alternate]].map(([value, label, stay]) =>
            <label className="stay-swap-option" key={value}>
              <input type="radio" name="stay-swap-dates" aria-label={label} aria-describedby={`${helpId}-${value}`}
                checked={dateChoice === value} onChange={() => setDateChoice(value)} />
              <span><strong>{label}</strong><small id={`${helpId}-${value}`}>{stayDateLabel(stay)}</small></span>
            </label>
          )}
        </fieldset>
      ) : <div className="stay-swap-date-summary">
        <strong>{keepFormalDates ? "沿用原正式住宿日期" : "切換後的日期"}</strong>
        <span>{stayDateLabel(newFormalDates)}</span>
      </div>}
      {nightLabels.length > 0 && <p role="status">切換後 {nightLabels.join("、")} 晚尚無正式住宿（共 {nightLabels.length} 晚）。</p>}
      {datesDiffer && hasCompleteAlternateStay && alternate.booking_status === "booked" && <p>備選住宿已預訂，建議使用原訂房日期。</p>}
    </section>}
  </StayDialog>;
}

function StayAmenities({ selected, onChange }) {
  const [customInput, setCustomInput] = useState(null);
  const choices = [...new Set([...builtInAmenities, ...selected])];

  function addCustom() {
    const name = customInput.trim();
    if (!name) return;
    const existing = choices.find(choice => choice.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (!selected.includes(existing || name)) onChange([...selected, existing || name]);
    setCustomInput(null);
  }

  return <section className="stay-editor-section" aria-label="住宿設施">
    <div className="stay-amenity-options">
      {choices.map(amenity => (
        <button type="button" className="stay-amenity" key={amenity} aria-pressed={selected.includes(amenity)}
          onClick={() => onChange(selected.includes(amenity) ? selected.filter(value => value !== amenity) : [...selected, amenity])}>
          {selected.includes(amenity) && <Check size={14} aria-hidden="true" />}{amenity}
        </button>
      ))}
      {customInput === null ? (
        <button type="button" className="stay-amenity-add" onClick={() => setCustomInput("")}><Plus size={15} aria-hidden="true" />自訂標籤</button>
      ) : <div className="stay-custom-amenity">
        <input autoFocus aria-label="自訂設施標籤" value={customInput} onChange={event => setCustomInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter") { event.preventDefault(); addCustom(); }
            if (event.key === "Escape") { event.stopPropagation(); setCustomInput(null); }
          }} />
        <button className="ghost-button compact" type="button" disabled={!customInput.trim()} onClick={addCustom}>加入</button>
        <button className="mini-button" type="button" aria-label="取消自訂標籤" onClick={() => setCustomInput(null)}><X size={16} /></button>
      </div>}
    </div>
  </section>;
}

export function StayDateTimeFields({ form, tripStartDate, tripEndDate, checkInDateError, checkOutDateError, onChange }) {
  const dateErrorId = useId();
  const earliestCheckout = !checkInDateError && form.check_in_date ? form.check_in_date : tripStartDate;
  const nights = stayNightCount(form);
  return <>
    <div className="stay-editor-time-groups">
      {timeFields.map(([label, dateField, timeField]) => {
        const isCheckout = dateField === "check_out_date";
        const error = isCheckout ? checkOutDateError : checkInDateError;
        return <fieldset key={label}>
          <legend>{label}</legend>
          <div className="stay-editor-time-fields">
            <StayDateField label={`${label}日期`} value={form[dateField]} maxDate={tripEndDate}
              minDate={isCheckout ? earliestCheckout : tripStartDate} isCheckout={isCheckout}
              errorId={error ? `${dateErrorId}-${dateField}` : undefined}
              onChange={value => onChange(dateField, value)} />
            <MenuSelect label={`${label}時間`} value={formatTimeDisplay(form[timeField])}
              options={stayTimeOptions} onValueChange={value => onChange(timeField, value)} />
          </div>
        </fieldset>;
      })}
      <output className="stay-editor-nights" aria-label="住宿晚數">{nights === null ? "" : `共 ${nights} 晚`}</output>
    </div>
    {checkInDateError && <p id={`${dateErrorId}-check_in_date`} className="stay-editor-date-error" role="alert">{checkInDateError}</p>}
    {checkOutDateError && <p id={`${dateErrorId}-check_out_date`} className="stay-editor-date-error" role="alert">{checkOutDateError}</p>}
  </>;
}

export default function StayEditorDialog({
  form, setForm, formRef, editing, enableStayPreview, tripStartDate, tripEndDate, checkInDateError, checkOutDateError,
  expensesById, canLinkExpenses, linkedExpenseId,
  conflict, saving, onKeep, onLatest, onClose, onSubmit,
}) {
  const nameInput = useRef(null);
  const isAlternate = enableStayPreview && form.stay_type === "alternate";
  const expenseId = form.expense_id ?? linkedExpenseId;
  const expenses = [...expensesById.values()].sort((a, b) => Number(b.category === "住宿") - Number(a.category === "住宿"));
  const expenseOptions = [
    { value: "", label: canLinkExpenses ? "未關聯" : "支出資料尚未同步" },
    ...expenses.map((expense) => ({
      value: expense.id,
      label: expense.price ? `${expense.title} · ${expense.price.total}` : expense.title,
    })),
  ];
  if (expenseId && !expensesById.has(expenseId)) {
    expenseOptions.push({ value: expenseId, label: "既有關聯支出", disabled: true });
  }

  function update(field, value) {
    setForm(current => ({ ...current, [field]: value }));
  }

  function input(field, options) {
    return <input {...options} value={form[field] ?? ""} onChange={event => update(field, event.target.value)} />;
  }

  return <StayDialog className="stay-editor-form" title={editing ? "編輯住宿" : "新增住宿"} submitLabel={saving ? "儲存中" : "儲存住宿"}
    formRef={formRef} initialFocus={nameInput} saving={saving} onClose={onClose} onSubmit={onSubmit}>
    {conflict && <ConflictNotice onKeep={onKeep} onLatest={onLatest} />}
    <section className="stay-editor-section">
      <div className="stay-editor-identity">
        <label><span>住宿名稱 <span className="stay-required" aria-hidden="true">*</span></span>{input("name", { ref: nameInput, "aria-label": "住宿名稱", required: true, placeholder: "如：京都車站旅館" })}</label>
        {enableStayPreview && <StayChoices label="住宿類型" name="stay-type" value={form.stay_type} options={stayTypes}
          help="正式住宿會顯示在住宿時間軸，備選住宿可用來比較。"
          onChange={value => update("stay_type", value)} />}
      </div>
      <StayDateTimeFields form={form} tripStartDate={tripStartDate} tripEndDate={tripEndDate}
        checkInDateError={checkInDateError} checkOutDateError={checkOutDateError} onChange={update} />
    </section>
    <section className="stay-editor-section">
      <div className="stay-editor-grid">
        <label>地點/地址 {input("address", { placeholder: "輸入住宿地址（選填）" })}</label>
        <label>Google Maps 連結 {input("map_url", { placeholder: "https://…" })}</label>
      </div>
      <label>抵達備註
        <textarea rows="2" placeholder="例如：晚到請先聯絡旅館"
          value={form.custom_notes} onChange={event => update("custom_notes", event.target.value)} />
      </label>
    </section>
    <section className="stay-editor-section">
      <div className="stay-editor-grid">
        {enableStayPreview && <StayChoices label="訂房狀態" name="booking-status" value={form.booking_status}
          options={bookingStatuses} onChange={value => update("booking_status", value)} />}
        <StayChoices label="付款狀態" name="payment-status" value={form.payment_status}
          options={paymentStatuses} onChange={value => update("payment_status", value)} />
      </div>
      {enableStayPreview && <label>訂房網址 {input("booking_url", { type: "url", pattern: "https?://.+", placeholder: "https://…" })}</label>}
      <div className="stay-editor-grid">
        <label>預約代碼 {input("booking_code")}</label>
        {isAlternate ? (
          <label>參考總額（新台幣） {input("alternate_estimate_twd", {
            type: "number", min: 0, step: 1, inputMode: "numeric", placeholder: "選填，僅供住宿比價",
          })}</label>
        ) : <div className="stay-editor-field">
          <span>關聯支出</span>
          <MenuSelect label="關聯支出" value={expenseId} options={expenseOptions} disabled={!canLinkExpenses}
            onValueChange={(value) => {
              setForm((current) => {
                const next = { ...current };
                if (value === linkedExpenseId) delete next.expense_id;
                else next.expense_id = value;
                return next;
              });
            }} />
        </div>}
      </div>
    </section>
    {enableStayPreview && <StayAmenities selected={form.amenities || []} onChange={values => update("amenities", values)} />}
  </StayDialog>;
}
