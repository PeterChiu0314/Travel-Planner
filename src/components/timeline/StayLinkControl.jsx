import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bed, ChevronRight, Ellipsis, Plus, X } from "lucide-react";
import { rankedStays, stayDateLabel, stayMatchScore } from "../../features/stays/stayReferences.js";
import { WorkspaceSearch } from "../workspace/TravelWorkspace.jsx";
import "./stay-link.css";

const fields = [
  ["name", "住宿名稱", "text"], ["address", "地址", "text"],
  ["check_in_date", "入住日期", "date"], ["check_out_date", "退房日期", "date"],
  ["check_in_time", "入住時間", "time"], ["check_out_time", "退房時間", "time"],
];

function StayPicker({ item, stay, stays, date, tripStartDate, tripEndDate, onSave, close, disabled, unlink }) {
  const dialog = useRef(null);
  const [baseline] = useState(() => ({ item, stayId: stay?.id || null, stayName: stay?.name }));
  const [selection, setSelection] = useState(() => stay?.id || rankedStays(stays, item, date, "")[0]?.id || null);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { const el = dialog.current; el.showModal(); return () => el.close(); }, []);

  async function save(stayId, newStay = null) {
    if (disabled || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await onSave(baseline.item, baseline.stayId, stayId, newStay);
      if (result?.ok) close();
      else setError(result?.error?.message || "儲存失敗，請重新選擇。");
    } catch (err) {
      setError(err.message || "儲存失敗");
    } finally {
      setBusy(false);
    }
  }

  const choices = rankedStays(stays, item, date, search);
  const title = unlink ? "解除住宿關聯？" : draft ? "新增住宿並關聯" : "關聯住宿";
  const cancel = <button className="ghost-button compact" type="button" disabled={busy} onClick={close}>取消</button>;
  return createPortal(
    <dialog className="stay-picker" ref={dialog} aria-label={title}
      onClick={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <header><h3>{title}</h3><button className="mini-button" type="button" disabled={busy} aria-label="關閉" onClick={close}><X size={18} /></button></header>
      {unlink ? <>
        <p>這張行程卡與「{baseline.stayName}」的關聯將解除。</p>
        <footer>{cancel}<button className="primary-button compact" type="button" disabled={disabled || busy} onClick={() => save(null)}>解除關聯</button></footer>
      </> : draft ? <form onSubmit={event => { event.preventDefault(); event.stopPropagation(); void save(null, draft); }}>
        <div className="stay-picker-fields">{fields.map(([key, label, type]) => (
          <label key={key}>
            <span>{label}{key === "name" ? <span className="stay-required" aria-hidden="true"> *</span> : <small>（選填）</small>}</span>
            <input type={type} required={key === "name"} value={draft[key] || ""}
              min={key === "check_out_date" ? draft.check_in_date || tripStartDate || undefined
                : key === "check_in_date" ? tripStartDate || undefined : undefined}
              max={type === "date" ? tripEndDate || undefined : undefined}
              onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
          </label>
        ))}</div>
        <p className="stay-picker-note">其他資訊可到住宿頁編輯。</p>
        <footer>{cancel}<button className="primary-button compact" disabled={disabled || busy || !draft.name.trim()}>儲存並關聯</button></footer>
      </form> : <>
        <WorkspaceSearch label="搜尋住宿" placeholder="搜尋住宿名稱或地址" value={search} onChange={setSearch} />
        <div className="stay-picker-list" role="radiogroup" aria-label="選擇住宿">
          {!choices.length && <p>{search ? "沒有符合條件的住宿" : "尚無住宿"}</p>}
          {choices.map(option => <label key={option.id}>
            <input type="radio" name="stay-choice" checked={selection === option.id} disabled={disabled || busy}
              onChange={() => setSelection(option.id)} />
            <span><strong>{option.name}</strong>
              <small>{stayDateLabel(option)}{option.address && ` · ${option.address}`}</small>
              {stayMatchScore(option, item, date) === 2 && <small className="stay-match">日期與地點相符</small>}
            </span>
          </label>)}
        </div>
        <footer>
          <button className="stay-add" type="button" disabled={disabled || busy} onClick={() => {
            setError("");
            setDraft({ name: item.location_name || item.title || "", address: item.address || "" });
          }}><Plus size={17} aria-hidden="true" />新增住宿並關聯</button>
          {cancel}
          <button className="primary-button compact" type="button" disabled={disabled || busy || !choices.some(option => option.id === selection)}
            onClick={() => save(selection)}>確認關聯</button>
        </footer>
      </>}
      {error && <p className="inline-error" role="alert">{error}</p>}
    </dialog>, document.body,
  );
}

export default function StayLinkControl({ item, stay, stays, date, tripStartDate, tripEndDate, onSave, onView, disabled, placement }) {
  const [dialog, setDialog] = useState(null);
  const menu = useRef(null);

  function openPicker(mode) {
    menu.current?.removeAttribute("open");
    setDialog(mode);
  }

  return <div className="stay-link-control" data-placement={placement} onClick={event => event.stopPropagation()}>
    <span className="stay-link-label"><Bed size={17} aria-hidden="true" />關聯住宿</span>
    {stay ? <>
      <strong className="stay-link-name">{stay.name}</strong>
      <button type="button" className="stay-link-action" onClick={() => onView(stay.id)}>查看住宿 <ChevronRight size={15} aria-hidden="true" /></button>
      {!disabled && placement !== "collapsed" && <details className="stay-link-menu" ref={menu}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
        onKeyDown={event => { if (event.key === "Escape") { menu.current.open = false; menu.current.querySelector("summary").focus(); } }}>
        <summary className="mini-button" aria-label="住宿關聯選項"><Ellipsis size={17} aria-hidden="true" /></summary>
        <div>
          <button type="button" onClick={() => openPicker("select")}>變更關聯</button>
          <button type="button" onClick={() => openPicker("unlink")}>解除關聯</button>
        </div>
      </details>}
    </> : <button className="stay-link-action" type="button" disabled={disabled} onClick={() => openPicker("select")}>
      選擇住宿 <ChevronRight size={15} aria-hidden="true" />
    </button>}
    {dialog && <StayPicker {...{ item, stay, stays, date, tripStartDate, tripEndDate, onSave, disabled }}
      unlink={dialog === "unlink"} close={() => setDialog(null)} />}
  </div>;
}
