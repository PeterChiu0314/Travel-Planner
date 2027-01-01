import { useState } from "react";
import { Undo2 } from "lucide-react";
import { notify } from "../../lib/notifications.js";
import PreparationScene from "./PreparationScene.jsx";

export default function PreparationList({ entries, luggage = false, canEdit, children }) {
  const [pending, setPending] = useState(false);
  const [lastKey, setLastKey] = useState(null);
  const remaining = entries.filter(entry => !entry.done);
  const done = entries.length - remaining.length;
  const progress = entries.length ? done / entries.length : 0;
  const undo = entries.find(entry => entry.key === lastKey && entry.done);
  // Keep one assigned item within reach even when there are many personal items.
  const sharedIndex = remaining.findIndex(entry => entry.shared);
  if (sharedIndex > 1) remaining.splice(1, 0, remaining.splice(sharedIndex, 1)[0]);

  async function toggle(entry) {
    if (!canEdit || pending) return;
    setPending(true);
    try {
      const result = await entry.toggle();
      if (result?.ok !== false) setLastKey(entry.done ? null : entry.key);
    } catch (error) {
      notify.error(error.message || "更新失敗，請再試一次");
    } finally {
      setPending(false);
    }
  }

  return <section className="overview-panel overview-mini" data-complete={progress === 1}>
    {children}
    <div className="prep-summary">
      <strong>{progress === 1 ? 100 : Math.min(99, Math.round(progress * 100))}<span>%</span></strong>
      <span aria-live="polite">{luggage ? "已打包" : "已完成"} {done} / {entries.length} {luggage ? "件" : "項"}</span>
      {canEdit && undo && <button type="button" className="prep-undo" title={`復原：${undo.title}`}
        aria-label={`復原：${undo.title}`} disabled={pending} onClick={() => toggle(undo)}>
        <Undo2 size={14} aria-hidden="true" />復原
      </button>}
    </div>
    <div className="prep-quick" aria-busy={pending}>
      {remaining.slice(0, 4).map(entry => (
        <label className="prep-row" key={entry.key} title={entry.title}>
          <input type="checkbox" checked={false} disabled={!canEdit || pending} onChange={() => toggle(entry)}
            aria-label={`${luggage ? "打包" : "完成待辦"}：${entry.title}`} />
          <span>{entry.title}</span>
          {entry.tag && <small>{entry.tag}</small>}
        </label>
      ))}
      {!remaining.length && <p>{entries.length
        ? (luggage ? "✓ 行李已備妥" : "✓ 待辦全部完成")
        : (luggage ? "尚無行李" : "尚無待辦事項")}</p>}
    </div>
    <PreparationScene luggage={luggage} progress={progress} />
  </section>;
}
