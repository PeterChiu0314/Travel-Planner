// Shared by saved-place transfers and visit moves. Keep tabs and the map
// outside the drop zone even when they overlap the scrolling panel.
export function dayBoardAt(element) {
  return element?.closest(".itinerary-panel [data-day-index]") || null;
}

export function visitInsertionAt(column, y) {
  const rows = column.querySelectorAll("[data-sortable-visit-id], [data-preview-visit-id]");
  for (const row of rows) {
    const rect = row.getBoundingClientRect();
    if (y < rect.top + rect.height / 2) {
      return { column, beforeId: row.dataset.sortableVisitId || row.dataset.previewVisitId,
        target: Number(column.dataset.dayIndex) };
    }
  }
  return { column, beforeId: null, target: Number(column.dataset.dayIndex) };
}
