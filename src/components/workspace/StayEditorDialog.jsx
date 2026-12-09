import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Plus, X } from "lucide-react";
import ConflictNotice from "../ConflictNotice.jsx";
import MenuSelect from "../MenuSelect.jsx";
import { bookingStatuses, stayDateLabel, stayTypes } from "../../features/stays/stayReferences.js";
import { dateToInputValue } from "../../lib/displayFormat.js";

const builtInAmenities = ["含早餐", "免費停車", "洗衣設備", "行李寄放", "自助入住", "溫泉", "廚房", "Wi-Fi"];
const timeFields = [
  ["入住", "check_in_date", "check_in_time"],
  ["退房", "check_out_date", "check_out_time"],
];

function StayChoices({ label, name, value, options, onChange }) {
  return <fieldset className="stay-choices">
    <legend>{label}</legend>
    <div>{Object.entries(options).map(([key, title]) => (
      <label key={key}>
        <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} />
        <span>{title}</span>
      </label>
    ))}</div>
  </fieldset>;
}

function StayDialog({ title, submitLabel, formRef, initialFocus, saving, className = "", onClose, onSubmit, children }) {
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
          <h2 id={titleId}>{title}</h2>
          <button ref={closeButton} type="button" className="mini-button" aria-label="關閉住宿表單"
            disabled={saving} onClick={onClose}><X size={19} /></button>
        </header>
        <div className="stay-editor-body">{children}</div>
        <footer className="stay-editor-footer">
          <button className="ghost-button compact" type="button" onClick={onClose} disabled={saving}>取消</button>
          <button className="primary-button compact" type="submit" disabled={saving}>{submitLabel}</button>
        </footer>
      </form>
    </div>, document.body,
  );
}

export function StaySwapDialog({ formal, alternate, formalStays, days, saving, onClose, onConfirm }) {
  const [dateChoice, setDateChoice] = useState("alternate");
  const keepFormalDates = dateChoice === "formal";
  const datesDiffer = ["check_in_date", "check_out_date"].some(field => (formal[field] || "") !== (alternate[field] || ""));
  const newFormalDates = keepFormalDates ? formal : alternate;
  const coversNight = (stay, day) => stay.check_in_date && stay.check_out_date &&
    stay.check_in_date <= day && day < stay.check_out_date;
  const remainingStays = formalStays.filter(stay => stay.id !== formal.id);
  const vacantNights = days.slice(0, -1).map(dateToInputValue).filter(day =>
    coversNight(formal, day) && !coversNight(newFormalDates, day) &&
    !remainingStays.some(stay => coversNight(stay, day)));
  const nightLabels = vacantNights.map(day => day.slice(5).replace("-", "/"));

  return <StayDialog className="stay-swap-dialog" title="切換住宿" submitLabel={saving ? "切換中" : "確認切換"} saving={saving} onClose={onClose}
    onSubmit={event => { event.preventDefault(); onConfirm(keepFormalDates); }}>
    <div className="stay-swap-comparison stay-editor-section">
      <div><span>移為備選</span><strong>{formal.name}</strong><p>{stayDateLabel(formal)}</p></div>
      <div><span>改為正式</span><strong>{alternate.name}</strong><p>{stayDateLabel(alternate)}</p></div>
    </div>
    {datesDiffer && <section className="stay-editor-section stay-swap-dates">
      <StayChoices label="切換後的入住／退房日期" name="stay-swap-dates" value={dateChoice}
        options={{ alternate: "使用備選日期", formal: "沿用原正式住宿日期" }} onChange={setDateChoice} />
      {nightLabels.length > 0 && <p>切換後 {nightLabels.join("、")} 晚尚無正式住宿（共 {nightLabels.length} 晚）。</p>}
      {alternate.booking_status === "booked" && <p>備選住宿已預訂，建議使用原訂房日期。</p>}
    </section>}
    <div className="stay-editor-section stay-swap-note">
      <p>兩筆住宿的價格欄位與行程關聯會清空。原有支出保留在預算頁。</p>
    </div>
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

  return <section className="stay-editor-section">
    <h3>住宿設施</h3>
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

export default function StayEditorDialog({
  form, setForm, formRef, editing, enableStayPreview,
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

  return <StayDialog title={editing ? "編輯住宿" : "新增住宿"} submitLabel={saving ? "儲存中" : "儲存住宿"}
    formRef={formRef} initialFocus={nameInput} saving={saving} onClose={onClose} onSubmit={onSubmit}>
    {conflict && <ConflictNotice onKeep={onKeep} onLatest={onLatest} />}
    <section className="stay-editor-section">
      <h3>基本資料</h3>
      <div className="stay-editor-grid">
        <label><span>住宿名稱 <span className="stay-required" aria-hidden="true">*</span></span>{input("name", { ref: nameInput, "aria-label": "住宿名稱", required: true, placeholder: "如：京都車站旅館" })}</label>
        <label>地址 {input("address", { placeholder: "輸入住宿地址（選填）" })}</label>
        {enableStayPreview && <>
          <StayChoices label="住宿類型" name="stay-type" value={form.stay_type} options={stayTypes} onChange={value => update("stay_type", value)} />
          <StayChoices label="訂房狀態" name="booking-status" value={form.booking_status} options={bookingStatuses} onChange={value => update("booking_status", value)} />
        </>}
      </div>
    </section>
    <section className="stay-editor-section">
      <h3>住宿時間 <small>日期與時間皆選填</small></h3>
      <div className="stay-editor-grid stay-editor-time-groups">
        {timeFields.map(([label, dateField, timeField]) => <fieldset key={label}>
          <legend>{label}</legend>
          <div className="stay-editor-time-fields">
            <label>日期 {input(dateField, { type: "date", "aria-label": `${label}日期`, min: dateField === "check_out_date" ? form.check_in_date || undefined : undefined })}</label>
            <label>時間 {input(timeField, { type: "time", "aria-label": `${label}時間` })}</label>
          </div>
        </fieldset>)}
      </div>
    </section>
    <section className="stay-editor-section">
      <h3>訂房與付款</h3>
      <div className="stay-editor-grid">
        <label>預約代碼 {input("booking_code")}</label>
        {enableStayPreview && <label>訂房網址 {input("booking_url", { type: "url", pattern: "https?://.+", placeholder: "https://…" })}</label>}
        <label>Google Maps 連結 {input("map_url", { placeholder: "https://…" })}</label>
        <label>付款狀態
          <select aria-label="付款狀態" value={form.payment_status} onChange={event => update("payment_status", event.target.value)}>
            <option value="unpaid">未付款</option><option value="partial">部分付款</option><option value="paid">已付款</option>
          </select>
        </label>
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
    <section className="stay-editor-section">
      <label><span className="stay-editor-section-label">抵達備註</span>
        <textarea rows="2" aria-label="自訂備註" placeholder="例如：晚到請先聯絡旅館"
          value={form.custom_notes} onChange={event => update("custom_notes", event.target.value)} />
      </label>
    </section>
  </StayDialog>;
}
