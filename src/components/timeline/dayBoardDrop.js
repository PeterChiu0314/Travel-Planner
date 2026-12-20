// Shared by saved-place transfers and visit moves. Keep tabs and the map
// outside the drop zone even when they overlap the scrolling panel.
export function dayBoardAt(element) {
  return element?.closest(".itinerary-panel [data-day-index]") || null;
}

export function visitInsertionAt(column, y) {
  const rows = column.querySelectorAll("[data-sortable-visit-id], [data-preview-visit-id]");
  let top = column.querySelector(".timeline-column-header").getBoundingClientRect().bottom + 5;
  let beforeId = null;
  for (const row of rows) {
    const rect = row.getBoundingClientRect();
    if (y < rect.top + rect.height / 2) {
      beforeId = row.dataset.sortableVisitId || row.dataset.previewVisitId;
      top = rect.top - 3;
      break;
    }
    top = rect.bottom + 3;
  }
  return {column, beforeId, target:Number(column.dataset.dayIndex), top:top - column.getBoundingClientRect().top};
}
