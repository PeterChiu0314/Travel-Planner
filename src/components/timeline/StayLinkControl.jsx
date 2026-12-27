import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Plus } from "lucide-react";
import { defaultStayTimes, isScheduledStay, rankedStays, stayDateErrors, stayDateLabel } from "../../features/stays/stayReferences.js";
import { StayDateTimeFields, StayDialog } from "../workspace/StayEditorDialog.jsx";
import "./stay-link.css";

function newStayDraft(item) {
  return { name: item.location_name || item.title || "", address: item.address || "", ...defaultStayTimes };
}

function CreateStayDialog({ item, stay, tripStartDate, tripEndDate, onSave, close, disabled }) {
  const nameInput = useRef(null);
  const [baseline] = useState(() => ({ item, stayId: stay?.id || null }));
  const [draft, setDraft] = useState(() => newStayDraft(item));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dateErrors = stayDateErrors(draft, tripStartDate, tripEndDate);

  function update(field, value) {
    setDraft(current => ({ ...current, [field]: value }));
  }

  async function save(event) {
    event.preventDefault();
    event.stopPropagation();
    if (disabled || busy || dateErrors.checkInDateError || dateErrors.checkOutDateError) return;
    setBusy(true);
    setError("");
    try {
      const result = await onSave(baseline.item, baseline.stayId, null, draft);
      if (result?.ok) close();
      else setError(result?.error?.message || "儲存失敗，請重新選擇。");
    } catch (err) {
      setError(err.message || "儲存失敗");
    } finally {
      setBusy(false);
    }
  }

  return <StayDialog className="stay-editor-form stay-quick-create" title="新增住宿並關聯"
    initialFocus={nameInput} saving={busy} submitDisabled={disabled || !draft.name.trim()}
    submitLabel={busy ? "儲存中" : "儲存並關聯"} onClose={close} onSubmit={save}>
    <section className="stay-editor-section">
      <label>住宿名稱 <span className="stay-required" aria-hidden="true">*</span>
        <input ref={nameInput} aria-label="住宿名稱" required value={draft.name}
          onChange={event => update("name", event.target.value)} />
      </label>
      <label>地址（選填）
        <input value={draft.address} onChange={event => update("address", event.target.value)} />
      </label>
      <StayDateTimeFields form={draft} tripStartDate={tripStartDate} tripEndDate={tripEndDate}
        {...dateErrors} onChange={update} />
      <p className="stay-quick-create-note">其他資訊可到住宿頁編輯。</p>
      {error && <p className="inline-error" role="alert">{error}</p>}
    </section>
  </StayDialog>;
}

export function InlineStayPicker({ item, stay, stays, date, disabled, onSave }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const choices = rankedStays(stays.filter(isScheduledStay), item, date, "");

  async function toggle(optionId) {
    if (disabled || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const currentId = stay?.id || null;
    try {
      const result = await onSave(item, currentId, currentId === optionId ? null : optionId, null);
      if (!result?.ok) setError(result?.error?.message || "關聯更新失敗，請再試一次。");
    } catch (err) {
      setError(err.message || "關聯更新失敗，請再試一次。");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <div className="stay-picker-inline">
    <div className="stay-choice-scroll" role="group" aria-label="選擇住宿" aria-busy={busy}
      style={{ "--stay-visible-choices": Math.max(1, Math.min(choices.length, 4)) }}>
      {!choices.length && <p>尚無預定住宿</p>}
      {choices.map(option => {
        const selected = stay?.id === option.id;
        return <button className="stay-choice-row" key={option.id} type="button" aria-pressed={selected}
          disabled={disabled} aria-disabled={busy || undefined} onClick={() => void toggle(option.id)}>
          <span className="stay-choice-check" aria-hidden="true">{selected && <Check size={11} />}</span>
          <span className="stay-choice-detail"><span title={option.name}>{option.name}</span><small>{stayDateLabel(option)}</small></span>
        </button>;
      })}
    </div>
    {error && <p className="inline-error" role="alert">{error}</p>}
  </div>;
}

export default function StayLinkControl({ item, stay, stays, date, tripStartDate, tripEndDate, onSave, disabled, footer, saving }) {
  const [creating, setCreating] = useState(false);
  return <>
    <InlineStayPicker {...{ item, stay, stays, date, onSave, disabled }} />
    {footer && createPortal(<button className="visit-settings-add-stay" type="button" disabled={disabled || saving}
      onClick={() => setCreating(true)}><Plus size={15} aria-hidden="true" />新增住宿</button>, footer)}
    {creating && <CreateStayDialog {...{ item, stay, tripStartDate, tripEndDate, onSave, disabled }} close={() => setCreating(false)} />}
  </>;
}
