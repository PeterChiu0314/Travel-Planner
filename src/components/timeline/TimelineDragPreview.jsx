export function timelineDragSize(event) {
  // dnd-kit can publish onDragStart before active.rect has been measured.
  const entry = event.activatorEvent.target?.closest?.("[data-sortable-visit-id], [data-preview-visit-id]");
  const rect = event.active.rect.current.initial || entry?.getBoundingClientRect();
  return rect?.height && rect?.width ? { height: rect.height, width: rect.width } : null;
}

export function TimelineDropGap({ height }) {
  return (
    <div
      aria-hidden="true"
      className="timeline-drag-placeholder timeline-cross-insertion"
      style={{ height }}
    />
  );
}

export function TimelineMoveConfirmation({
  titleId, title, children, confirmLabel = "確定", busy, confirmDisabled, onCancel, onConfirm,
}) {
  return (
    <div className="modal-backdrop">
      <div className="dialog-card" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{title}</h2>
        {children}
        <div className="form-actions">
          <button className="ghost-button" type="button" disabled={busy} onClick={onCancel}>取消</button>
          <button className="primary-button compact" type="button" disabled={busy || confirmDisabled} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
