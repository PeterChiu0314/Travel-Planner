import { PreviewDragContext, useCrossDayDrag } from "./useCrossDayDrag.jsx";
import { TimelineMoveConfirmation } from "./TimelineDragPreview.jsx";
import { memberName } from "../../lib/memberName.js";
import { formatMoney, formatTimeDisplay } from "../../lib/displayFormat.js";
import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { timelineCardSelectionColor } from "../../lib/collaboratorColors.js";
import { closestCenter, DndContext, DragOverlay } from "@dnd-kit/core";
import { defaultAnimateLayoutChanges, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS as DndCSS } from "@dnd-kit/utilities";
import {
  Bed,
  ExternalLink,
  Files,
  Lock,
  LockOpen,
  MapPinPlus,
  Navigation,
  Pencil,
  Plus,
  Repeat2,
  Trash2,
  Wallet,
} from "lucide-react";
import { isLockedByAnotherUser } from "../../lib/editLocks.js";
import { buildGoogleMapsDirectionsUrl } from "../../lib/googleMapsNavigation.js";
import { isTransportationCard, transportPairKey } from "../../lib/timelineTransportationRoles.js";
import { buildTransportPairState, transportPairNeedsReview } from "../../lib/timelineTransportPairs.js";
import { timelineTypeKey, timelineTypeLabels as typeLabels } from "../../lib/timelineTypeStyles.js";
import TransportCardHeader, { TransportCardMarker } from "./TransportCardHeader.jsx";
import VisitCardSummary from "./VisitCardSummary.jsx";
import TimelineHeightTransition from "./TimelineHeightTransition.jsx";
import AlternativePageCorner from "./AlternativePageCorner.jsx";
import { TimelinePanelResizeHandle } from "./TimelinePanelResize.jsx";
import { isTimedVisit } from "../../lib/timelineUntimedOrdering.js";
import { BodyPortal } from "../FormControls.jsx";
import { timelineCollaboratorColorKey } from "./timelinePresence.js";
import { typeColors, defaultTransportCategory, sortedVisitItems, isEffectiveFixedVisit } from "./timelineItemRules.js";
import { useTimelineEditor } from "./useTimelineEditor.jsx";
import { useTimelineReorder } from "./useTimelineReorder.js";

const TimelineDragHandleContext = createContext(null);

function timelineAnimateLayoutChanges(args) {
  return args.isSorting ? defaultAnimateLayoutChanges(args) : false;
}

function SortableTimelineEntry({ children, disabled = false, hasFlowAttachments = false, id }) {
  const {
    attributes,
    isDragging,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
  } = useSortable({
    animateLayoutChanges: timelineAnimateLayoutChanges,
    disabled: { draggable: disabled, droppable: false },
    id,
  });
  const style = {
    transform: DndCSS.Transform.toString(transform),
    transition,
  };
  return (
    <div
      className={`timeline-flow-entry timeline-sortable-entry${hasFlowAttachments ? " has-flow-attachments" : ""}${
        isDragging ? " sortable-active-placeholder timeline-drag-placeholder" : ""
      }`}
      data-sortable-visit-id={id}
      ref={setNodeRef}
      style={style}
    >
      <TimelineDragHandleContext.Provider value={disabled ? null : { attributes, listeners, setActivatorNodeRef }}>
        {children}
      </TimelineDragHandleContext.Provider>
    </div>
  );
}

function SortableVisitSummary(props) {
  const dragHandle = useContext(TimelineDragHandleContext);
  return (
    <VisitCardSummary
      {...props}
      leadingProps={{
        ref: dragHandle?.setActivatorNodeRef,
        "data-drag-handle": dragHandle ? "true" : undefined,
        ...dragHandle?.attributes,
        ...dragHandle?.listeners,
      }}
    />
  );
}

function TimelineFlowAttachment({ children }) {
  return (
    <div
      className="timeline-flow-attachment"
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {children}
    </div>
  );
}

function TimelineTransportFlow({ category, children, paired = true, state, warning }) {
  return (
    <TimelineFlowAttachment>
      <div className="timeline-transport-flow" data-unpaired={!paired || undefined}>
        <TransportCardMarker category={category} warning={warning} />
        <TimelineHeightTransition state={state} allowEmptyHeight observeContentResize={state !== "insert"}>
          <div className="timeline-transport-content" data-insert={state === "insert" || undefined}>
            {children}
          </div>
        </TimelineHeightTransition>
      </div>
    </TimelineFlowAttachment>
  );
}

function ExpandedReferenceRow({ icon: Icon, label, children }) {
  return (
    <div className="linked-budget-list">
      <div className="item-expanded-budget-heading">
        <Icon aria-hidden="true" />
        <strong>{label}</strong>
      </div>
      <div className="item-expanded-budget-content">
        <span className="item-expanded-section-divider" aria-hidden="true" />
        <div className="item-expanded-budget-tags">
          {children}
        </div>
      </div>
    </div>
  );
}

function ExpandedBudgetRow({ budgets = [], emptyLabel = "尚未連動預算" }) {
  return (
    <ExpandedReferenceRow icon={Wallet} label={budgets.some(budget => budget.expenseScope) ? "支出" : "預算"}>
      {budgets.length ? budgets.map(budget => (
        <span className="pill timeline-budget-tag" key={budget.id}>
          {budget.title} · {formatMoney(budget.twd_amount ?? budget.amount)}
        </span>
      )) : <span className="pill muted-text">{emptyLabel}</span>}
    </ExpandedReferenceRow>
  );
}

function StayReferenceTag({ stay, onView, summary = false }) {
  return (
    <button type="button" className={`pill timeline-stay-tag${summary ? " timeline-stay-tag-summary" : ""}`}
      title={stay.name} aria-label={summary ? `查看住宿：${stay.name}` : `前往住宿：${stay.name}`}
      onClick={event => { event.stopPropagation(); onView(stay.id); }}>
      {summary && <Bed size={14} aria-hidden="true" />}
      <span>{stay.name}</span>
    </button>
  );
}

import StayLinkControl, { InlineStayPicker } from "./StayLinkControl.jsx";
import { isScheduledStay, linkedStay } from "../../features/stays/stayReferences.js";

export function ItineraryTimeline({
  accommodations = [], stayDate, onSetStay, onViewStay, jumpToCard,
  activeDay = 0,
  activeTrip,
  alternativesByItem,
  budgetsByItem,
  canEdit,
  currentUserId,
  dayItems,
  dayDateLabel,
  dayLabel,
  dayTitle,
  disableDraftAutosave = false,
  focusedItemId,
  canPickMapPoint = false,
  isPickingMapPoint = false,
  isMapSearchReplaceActive = false,
  pickedMapPoint = null,
  foreignCardSelection = null,
  children,
  foreignDrags,
  itemsByDay,
  onMoveBetweenDays,
  foreignDragPresence = null,
  foreignSameDayDragActive = false,
  headingEyebrow = "行程",
  members,
  onApplyAlternative,
  onClearDragPresence,
  onConfirmTransportWarning,
  onDeleteAlternative,
  onDeleteItem,
  onClearCardSelection,
  onFocusItem,
  onCancelMapPointPick,
  onCancelMapSearchReplace,
  onMapPointEditorActiveChange,
  onStartMapAddLocation,
  onStartMapSearchReplace,
  onStartMapPointPick,
  onPublishCardSelection,
  onPublishDragPresence,
  onReorderDestinationPackages,
  onReorderUntimedVisit,
  onSaveAlternative,
  onSaveItem,
  onToggleItemFixed,
  resizeHandle,
  restoreDrafts = true,
  useEditLocks = true,
  useDesktopCardLayout = false,
}) {

  const [expandedId, setExpandedId] = useState(null);
  const [alternativeFaceByItem, setAlternativeFaceByItem] = useState({});
  const [alternativeErrorByItem, setAlternativeErrorByItem] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [fixedNotice, setFixedNotice] = useState("");
  const visitItems = useMemo(() => sortedVisitItems(dayItems), [dayItems]);
  const memberById = new Map((members || []).map((member) => [member.user_id, member]));
  const foreignDragMember = foreignDragPresence?.userId ? memberById.get(foreignDragPresence.userId) : null;
  const foreignDragUserName = foreignDragPresence?.userName || (foreignDragMember ? memberName(foreignDragMember) : "其他成員");
  const foreignDragOverItemId = foreignSameDayDragActive ? foreignDragPresence?.overItemId : null;
  const foreignDragPlacement = foreignSameDayDragActive ? foreignDragPresence?.placement : null;
  const foreignDragSourceItemId = foreignSameDayDragActive ? foreignDragPresence?.itemId : null;
  const foreignDragColor = foreignSameDayDragActive
    ? timelineCardSelectionColor(
        timelineCollaboratorColorKey(
          foreignDragPresence?.userId,
          foreignDragPresence?.sessionId || foreignDragPresence?.dragId,
        ),
      )
    : "";
  const foreignDragStyle = foreignDragColor
    ? {
        "--timeline-remote-drag-color": foreignDragColor,
        "--timeline-remote-drag-color-soft": `${foreignDragColor}22`,
      }
    : undefined;
  const visibleForeignCardSelection =
    !foreignSameDayDragActive &&
    foreignCardSelection &&
    Number(foreignCardSelection.dayIndex) === Number(activeDay)
      ? foreignCardSelection
      : null;
  const canMutateThisDay = canEdit && !foreignSameDayDragActive;
  function getRemoteCardSelection(item, lockedByOther) {
    const selection = visibleForeignCardSelection?.itemId === item.id ? visibleForeignCardSelection : null;
    if (!lockedByOther) return selection;

    // The row lock identifies the editor even if another user's selection arrives later.
    const editorSelection = selection?.userId === item.locked_by ? selection : null;
    const editor = memberById.get(item.locked_by);
    const editorName = editorSelection?.userName || (editor ? memberName(editor) : "其他成員");
    return {
      userName: `${editorName} · 編輯中`,
      colorKey: timelineCollaboratorColorKey(item.locked_by),
    };
  }

  const scheduledStays = accommodations.filter(isScheduledStay);
  const getDraftStay = id => scheduledStays.find(stay => stay.id === id);
  function renderStayControl(itemId, draft, editor) {
    if (!onSetStay) return null;
    if (!itemId) {
      return <InlineStayPicker item={draft} stay={getDraftStay(draft.pending_stay_id)}
        stays={scheduledStays} date={stayDate} disabled={!canMutateThisDay || editor.saving}
        onSave={(_item, _previousStay, stayId) => {
          editor.selectDraftStay(stayId);
          return { ok: true };
        }} />;
    }
    const item = dayItems.find(row => row.id === itemId);
    if (!item) return null;
    const stay = linkedStay(accommodations, itemId);
    async function saveLink(...args) {
      editor.setSaving(true);
      try {
        return await onSetStay(...args);
      } finally {
        editor.setSaving(false);
      }
    }
    return <StayLinkControl key={`${item.id}:${editor.active}`}
      footer={editor.active ? editor.footer : undefined} saving={editor.saving}
      item={{ ...item, updated_at: editor.version || item.updated_at, location_name: draft.location_name, address: draft.address }}
      stay={stay} stays={accommodations} date={stayDate} onSave={saveLink}
      tripStartDate={activeTrip?.start_date} tripEndDate={activeTrip?.end_date}
      disabled={!canMutateThisDay || isEffectiveFixedVisit(item) || isLockedByAnotherUser(item, currentUserId)} />;
  }
  const foreignDragReadOnlyMessage = foreignSameDayDragActive
    ? `${foreignDragUserName} 正在拖曳，暫時鎖定此日編輯。`
    : "";
  const foreignDragSaveBlockedMessage = "此日行程正在被其他成員調整，請稍後再儲存。";
  const {
    isOpen,
    editingId,
    insertionPair,
    timeError,
    isAlternativeDeleteConfirmOpen,
    setIsAlternativeDeleteConfirmOpen,
    autoContinuationPrompt,
    isSavingAutoContinuation,
    form,
    newVisitEditorRef,
    openNewItem,
    openNewTransport,
    openEditItem,
    cancelAutoContinuation,
    saveWithAutoContinuation,
    isTransportEditor,
    alternativeDestination,
    visitDestination,
    resetAlternativeError,
    stageAlternativeDeletion,
    renderTransportEditorForm,
    renderVisitEditorForm,
  } = useTimelineEditor({
    renderStayControl,
    onSetStay,
    getDraftStay,
    getLinkedStay: id => linkedStay(scheduledStays, id),
    onStartMapSearchReplace,
    alternativeErrorByItem,
    canMutateThisDay,
    transportEndpointItems,
    renderTransportNavigationControl,
    activeTrip,
    alternativesByItem,
    currentUserId,
    dayItems,
    onDeleteAlternative,
    onFocusItem,
    onCancelMapPointPick,
    onCancelMapSearchReplace,
    onMapPointEditorActiveChange,
    onStartMapPointPick,
    onSaveAlternative,
    onSaveItem,
    activeDay,
    disableDraftAutosave,
    canPickMapPoint,
    isPickingMapPoint,
    isMapSearchReplaceActive,
    pickedMapPoint,
    foreignSameDayDragActive,
    restoreDrafts,
    useEditLocks,
    setAlternativeErrorByItem,
    setFixedNotice,
    foreignDragReadOnlyMessage,
    foreignDragSaveBlockedMessage,
    visitItems,
  });

  useEffect(() => {
    setExpandedId(null);
  }, [activeDay, activeTrip?.id]);

  useEffect(() => {
    setExpandedId((current) => (current && current !== focusedItemId ? null : current));
  }, [focusedItemId]);
  useEffect(() => { if (jumpToCard?.id) setExpandedId(jumpToCard.id); }, [jumpToCard]);

  const hasBlockingTimelineEditor = isOpen;

  const visitItemIds = useMemo(() => visitItems.map((item) => item.id), [visitItems]);

  const timedVisitItems = useMemo(() => visitItems.filter(isTimedVisit), [visitItems]);
  const { adjacentTransportByPair, invalidTransportItems } = useMemo(
    () => buildTransportPairState(dayItems, visitItems),
    [dayItems, visitItems],
  );

  const {
    reorderPreview,
    setReorderPreview,
    isReorderingDestination,
    isReorderingUntimed,
    untimedDropNotice,
    dndSensors,
    draggedVisitId,
    dragOverlaySize,
    dragTarget,
    activeDayColumnRef,
    activeTimelineListRef,
    restrictTimelineDragToDayColumn,
    canDragVisit,
    handleSortableDragStart,
    handleSortableDragOver,
    handleSortableDragCancel,
    handleSortableDragEnd,
    confirmMoveReorder,
    activeDragItem: activeDayDragItem,
  } = useTimelineReorder({
    activeTrip,
    currentUserId,
    dayItems,
    focusedItemId,
    onClearDragPresence,
    onClearCardSelection,
    onPublishDragPresence,
    onReorderDestinationPackages,
    onReorderUntimedVisit,
    activeDay,
    foreignSameDayDragActive,
    useEditLocks,
    isOpen,
    editingId,
    setFixedNotice,
    autoContinuationPrompt,
    isSavingAutoContinuation,
    canMutateThisDay,
    foreignDragSaveBlockedMessage,
    hasBlockingTimelineEditor,
    newVisitEditorRef,
    isTransportEditor,
    visitItems,
    visitItemIds,
    timedVisitItems,
    visitDestination,
  });

  const multiDay = Boolean(children && onMoveBetweenDays);
  const OverlayHost = multiDay ? BodyPortal : Fragment;
  const cross = useCrossDayDrag({
    enabled: multiDay, tripId:activeTrip?.id, activeDay, userId:currentUserId, foreignDrags, foreignSameDayDragActive, itemsByDay,
    blocked: !canEdit || hasBlockingTimelineEditor || isReorderingDestination || isReorderingUntimed || Boolean(reorderPreview),
    move:onMoveBetweenDays, onPublishDragPresence, onClearDragPresence, onClearCardSelection,
  });
  const activeDragItem = activeDayDragItem || cross.source;
  const overlaySize = dragOverlaySize || cross.overlaySize;

  async function flipAlternativeFace(item, alternative) {
    if (foreignSameDayDragActive) {
      setAlternativeErrorByItem((current) => ({
        ...current,
        [item.id]: foreignDragSaveBlockedMessage,
      }));
      return;
    }
    if (isEffectiveFixedVisit(item)) {
      setFixedNotice("此行程已固定，請先解鎖後再修改。");
      return;
    }
    resetAlternativeError(item.id);
    if (!alternative) return;
    if (typeof onApplyAlternative !== "function") return;
    const result = await onApplyAlternative(item, alternative);
    if (result?.ok === false) {
      setAlternativeErrorByItem((current) => ({
        ...current,
        [item.id]: result.error?.message || "Alternative apply failed. Please try again.",
      }));
      return;
    }
    setAlternativeFaceByItem((current) => ({ ...current, [item.id]: false }));
    return true;
  }

  async function deleteAlternative(itemId, alternativeId) {
    const parentItem = dayItems.find((item) => item.id === itemId);
    if (foreignSameDayDragActive) {
      setAlternativeErrorByItem((current) => ({
        ...current,
        [itemId]: foreignDragSaveBlockedMessage,
      }));
      return;
    }
    if (isEffectiveFixedVisit(parentItem)) {
      setAlternativeErrorByItem((current) => ({
        ...current,
        [itemId]: "此行程已固定，請先解鎖後再修改。",
      }));
      return;
    }
    resetAlternativeError(itemId);
    const result = await onDeleteAlternative(alternativeId);
    if (result?.ok === false) {
      setAlternativeErrorByItem((current) => ({
        ...current,
        [itemId]: result.error?.message || "Alternative delete failed. Please try again.",
      }));
      return;
    }
    setAlternativeFaceByItem((current) => ({ ...current, [itemId]: false }));
  }

  function relatedTransportItemsFor(item) {
    if (!item || isTransportationCard(item)) return [];
    return dayItems.filter(
      (dayItem) => isTransportationCard(dayItem) && (dayItem.from_item_id === item.id || dayItem.to_item_id === item.id),
    );
  }

  function requestDeleteItem(item) {
    if (foreignSameDayDragActive) {
      setFixedNotice(foreignDragReadOnlyMessage);
      return;
    }
    if (isEffectiveFixedVisit(item)) {
      setFixedNotice("此行程已固定，請先解鎖後再修改。");
      return;
    }
    setDeleteTarget(item);
  }

  async function toggleItemFixed(item) {
    if (!item || isTransportationCard(item) || typeof onToggleItemFixed !== "function") return;
    if (foreignSameDayDragActive) {
      setFixedNotice(foreignDragReadOnlyMessage);
      return;
    }
    if (!isTimedVisit(item)) {
      setFixedNotice("未設定完整時間的行程不能固定。");
      return;
    }
    if (!item.is_fixed) {
      if (editingId === item.id || (isOpen && form.item_type !== "transport" && editingId === item.id)) {
        setFixedNotice("此行程正在編輯中，請結束編輯後再鎖定。");
        return;
      }
      if (useEditLocks && item.locked_by) {
        setFixedNotice("此行程目前有人正在編輯，暫時無法鎖定。");
        return;
      }
    }
    setFixedNotice("");
    await onToggleItemFixed(item);
  }

  async function confirmDeleteTarget() {
    if (!deleteTarget) return;
    if (foreignSameDayDragActive) {
      setFixedNotice(foreignDragSaveBlockedMessage);
      setDeleteTarget(null);
      return;
    }
    const target = deleteTarget;
    setDeleteTarget(null);
    const latestItem = dayItems.find(item => item.id === target.id);
    if (useEditLocks && isLockedByAnotherUser(latestItem, currentUserId)) {
      setFixedNotice("其他成員正在編輯這筆行程，暫時無法刪除。");
      return;
    }
    await onDeleteItem(target.id);
  }

  function transportPairLabel(item) {
    const fromItem = dayItems.find((dayItem) => dayItem.id === item.from_item_id);
    const toItem = dayItems.find((dayItem) => dayItem.id === item.to_item_id);
    const fromLabel = fromItem?.location_name || fromItem?.location || fromItem?.title || "已移除景點";
    const toLabel = item.to_item_id
      ? toItem?.location_name || toItem?.location || toItem?.title || "已移除景點"
      : "下一目的地尚未設定";
    return `${fromLabel} → ${toLabel}`;
  }

  function transportEndpointItems(item) {
    return {
      fromItem: dayItems.find((dayItem) => dayItem.id === item.from_item_id) || null,
      toItem: dayItems.find((dayItem) => dayItem.id === item.to_item_id) || null,
    };
  }

  function renderTransportNavigationControl(navigationUrl, className = "mini-button transport-navigation-button") {
    if (navigationUrl) {
      return (
        <a
          aria-label="導航"
          className={className}
          href={navigationUrl}
          target="_blank"
          rel="noreferrer"
          title="導航"
          onClick={(event) => event.stopPropagation()}
        >
          <Navigation aria-hidden="true" />
        </a>
      );
    }
    return (
      <button
        aria-label="導航"
        className={className}
        disabled
        type="button"
        title="請先設定兩端景點地圖位置"
        onClick={(event) => event.stopPropagation()}
      >
        <Navigation aria-hidden="true" />
      </button>
    );
  }

  function isEditingTransport(item) {
    return isOpen && isTransportEditor && editingId === item.id;
  }

  function transportCardState(item) {
    if (isEditingTransport(item)) return "editing";
    return expandedId === item.id ? "expanded" : "collapsed";
  }

  function renderTransportCard(item, lockedByOther, options) {
    if (useDesktopCardLayout) return renderDesktopTransportFlow(item, lockedByOther, options, false);
    return <TimelineHeightTransition state={transportCardState(item)}>
      {renderTransportCardContent(item, lockedByOther, options)}
    </TimelineHeightTransition>;
  }

  function renderDesktopTransportFlow(item, lockedByOther, options, paired = true) {
    const state = transportCardState(item);
    return (
      <TimelineTransportFlow
        category={state === "editing" ? form.transport_category : item.transport_category}
        state={state} paired={paired}
        warning={state !== "editing" && Boolean(options?.warningType)}
      >
        {renderTransportCardContent(item, lockedByOther, options)}
      </TimelineTransportFlow>
    );
  }

  function renderTransportCardContent(item, lockedByOther, options = {}) {
    const { warningType = "" } = options;
    const isInvalidWarning = warningType === "invalid";
    const isGeneralWarning = warningType === "general";
    const hasWarning = Boolean(warningType);
    const warningClass = isInvalidWarning ? "invalid" : isGeneralWarning ? "general" : warningType;
    const expanded = expandedId === item.id;
    if (isEditingTransport(item)) {
      return renderTransportEditorForm(useDesktopCardLayout);
    }
    const warningConfirmation = expanded && isGeneralWarning ? (
          <button
            className="mini-button transport-warning-confirm"
            disabled={!canMutateThisDay || lockedByOther}
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onConfirmTransportWarning?.(item.id);
            }}
          >
            確認
          </button>
    ) : null;
    const budgets = budgetsByItem[item.id] || [];
    const category = item.transport_category || defaultTransportCategory;
    const note = item.transport_note || item.transportation_note || item.description || item.note;
    const { fromItem, toItem } = transportEndpointItems(item);
    const navigationUrl = buildGoogleMapsDirectionsUrl({ fromItem, toItem, transportCategory: category });
    const remoteSelection = getRemoteCardSelection(item, lockedByOther);
    const remoteSelectionColor = remoteSelection ? timelineCardSelectionColor(remoteSelection.colorKey) : "";
    const remoteSelectionStyle = remoteSelection
      ? {
          "--timeline-remote-selection-color": remoteSelectionColor,
          "--timeline-remote-selection-color-soft": `${remoteSelectionColor}18`,
        }
      : undefined;
    return (
      <article
        className={`transport-card${focusedItemId === item.id ? " focused" : ""}${expanded ? " expanded" : ""}${
          hasWarning ? ` warning ${warningClass}-warning` : ""
        }${remoteSelection ? " timeline-item-remote-selected" : ""}`}
        data-remote-selection-label={remoteSelection?.userName || undefined}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget || !["Enter", " "].includes(event.key)) return;
          event.preventDefault();
          focusOrToggleTimelineCard(item);
        }}
        style={remoteSelectionStyle}
        onClick={() => {
          focusOrToggleTimelineCard(item);
        }}
      >
        <TransportCardHeader item={item} warning={hasWarning} useIconWarning={useDesktopCardLayout} showMarker={!useDesktopCardLayout} />
        <div className="transport-card-nav">
          {renderTransportNavigationControl(navigationUrl)}
        </div>
        {expanded ? (
          <>
            {isInvalidWarning ? (
              <p className="transport-warning-detail">
                {transportPairLabel(item)} 的交通資訊已不符合目前行程順序
              </p>
            ) : null}
            {isGeneralWarning ? (
              <div className="transport-warning-detail">
                {`${transportPairLabel(item)} 的行程時間或目的地已變更，請確認交通資訊。`}
                {useDesktopCardLayout && warningConfirmation}
              </div>
            ) : null}
            <div className="transport-card-details">
              <p className="transport-note-detail">{note || "尚未填寫"}</p>
              <ExpandedBudgetRow budgets={budgets} emptyLabel="尚未連結預算" />
            </div>
            <div className="transport-card-actions">
              {!useDesktopCardLayout && warningConfirmation}
              {renderTransportNavigationControl(navigationUrl)}
              <button
                className="mini-button"
                disabled={!canMutateThisDay || lockedByOther}
                type="button"
                title="編輯"
                onClick={(event) => {
                  event.stopPropagation();
                  openEditItem(item);
                }}
              >
                <Pencil aria-hidden="true" />
              </button>
              <button
                className="mini-button"
                disabled={!canMutateThisDay || lockedByOther}
                type="button"
                title="刪除"
                onClick={(event) => {
                  event.stopPropagation();
                  requestDeleteItem(item);
                }}
              >
                <Trash2 aria-hidden="true" />
              </button>
            </div>
          </>
        ) : null}
      </article>
    );
  }

  function focusOrToggleTimelineCard(item) {
    if (isTransportationCard(item) || focusedItemId === item.id) {
      setExpandedId((current) => (current === item.id ? null : item.id));
    } else {
      setExpandedId(null);
    }
    onFocusItem(item.id);
    if (typeof onPublishCardSelection === "function") onPublishCardSelection(item);
  }

  function renderTransportInsert(previousItem, nextItem) {
    if (!canMutateThisDay || isOpen || !nextItem || isTransportationCard(previousItem) || isTransportationCard(nextItem)) return null;
    if (adjacentTransportByPair[transportPairKey(previousItem.id, nextItem.id)]) return null;
    return (
      <button
        className="transport-insert-zone"
        type="button"
        onClick={() => openNewTransport(previousItem, nextItem)}
        onKeyDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <span className="transport-insert-icon" aria-hidden="true">
          <Plus />
        </span>
        <span className="transport-insert-label">新增交通資訊</span>
        <span className="transport-insert-line" aria-hidden="true" />
      </button>
    );
  }

  function renderAlternativeSummary(item, alternative, isAlternativeFace) {
    const alternativeError = alternativeErrorByItem[item.id];
    const relatedHeading = isAlternativeFace ? "原行程" : "備案";
    const relatedType = isAlternativeFace
      ? typeLabels[item.type] || typeLabels.attraction
      : typeLabels[alternative?.type] || typeLabels.attraction;
    const relatedDestination = isAlternativeFace ? visitDestination(item) : alternativeDestination(alternative);
    const alternativeFlipButton = isEffectiveFixedVisit(item) ? null : useDesktopCardLayout ? (
      <AlternativePageCorner
        available={Boolean(alternative)}
        disabled={!alternative || !canMutateThisDay}
        onFlip={() => flipAlternativeFace(item, alternative)}
      />
    ) : (
      <button
        className="alternative-flip-button"
        disabled={!alternative || !canMutateThisDay}
        type="button"
        title={alternative ? "切換原行程與備案" : "尚未建立備案"}
        aria-label={alternative ? "切換原行程與備案" : "尚未建立備案"}
        onClick={(event) => {
          event.stopPropagation();
          flipAlternativeFace(item, alternative);
        }}
      >
        <Repeat2 aria-hidden="true" />
      </button>
    );
    return (
      <>
        {alternativeError ? (
          <div className="notice inline-error" role="alert">
            <span>{alternativeError}</span>
          </div>
        ) : null}
        {alternative ? (
          <div className="item-expanded-alternative">
            <div className="visit-settings-heading item-expanded-alternative-heading">
              <Files aria-hidden="true" />
              <span>{relatedHeading}</span>
            </div>
            <div className="item-expanded-alternative-content">
              <span className="item-expanded-section-divider" aria-hidden="true" />
              <div className="item-expanded-alternative-summary">
                <span>{`${relatedType}・${relatedDestination}`}</span>
              </div>
            </div>
          </div>
        ) : null}
        {alternativeFlipButton}
      </>
    );
  }

  const deleteRelatedTransports = relatedTransportItemsFor(deleteTarget);
  const deleteTargetIsTransport = isTransportationCard(deleteTarget);
  const deleteTitle = deleteTargetIsTransport ? "確認刪除交通資訊？" : "確認刪除行程？";
  const deleteMessage = deleteTargetIsTransport
    ? "此操作無法復原。"
    : deleteRelatedTransports.length
      ? "關聯的交通卡將被一併移除，此操作無法復原。"
      : "此操作無法復原。";
  return (
    <>
    <BodyPortal>
    {cross.dialog}
    {isAlternativeDeleteConfirmOpen ? (
      <div className="modal-backdrop">
        <div className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="alternative-delete-confirm-title">
          <h2 id="alternative-delete-confirm-title">確認刪除備案？</h2>
          <p>刪除狀態會在儲存主行程時一併套用。</p>
          <div className="form-actions">
            <button className="ghost-button" type="button" onClick={() => setIsAlternativeDeleteConfirmOpen(false)}>取消</button>
            <button className="ghost-button danger" type="button" onClick={stageAlternativeDeletion}>刪除備案</button>
          </div>
        </div>
      </div>
    ) : null}
    {deleteTarget ? (
      <div className="modal-backdrop">
        <div className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="delete-confirm-title">
          <h2 id="delete-confirm-title">{deleteTitle}</h2>
          <p>{deleteMessage}</p>
          <div className="form-actions">
            <button className="ghost-button" type="button" onClick={() => setDeleteTarget(null)}>
              取消
            </button>
            <button className="primary-button compact" disabled={!canMutateThisDay} type="button" onClick={confirmDeleteTarget}>
              確認刪除
            </button>
          </div>
        </div>
      </div>
    ) : null}
    {autoContinuationPrompt ? (
      <div className="modal-backdrop">
        <div
          className="dialog-card"
          data-testid="auto-continuation-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auto-continuation-title"
        >
          <h2 id="auto-continuation-title">套用重大排程變更？</h2>
          {autoContinuationPrompt.plan.automaticUntimedItemIds?.length ? (
            <p>部分後續行程無法排入固定行程前或當日 24:00 前，將改為未設定時間。</p>
          ) : null}
          {autoContinuationPrompt.plan.removedTransportIds?.length ? (
            <p>這次變更會移除 {autoContinuationPrompt.plan.removedTransportIds.length} 張失效的交通卡。</p>
          ) : null}
          <p>固定行程與不受影響的前後區段不會移動。</p>
          {timeError ? <p className="notice inline-error">{timeError}</p> : null}
          <div className="form-actions">
            <button
              className="ghost-button"
              disabled={isSavingAutoContinuation}
              type="button"
              onClick={cancelAutoContinuation}
            >
              取消
            </button>
            <button
              className="primary-button compact"
              disabled={!canMutateThisDay || isSavingAutoContinuation || !autoContinuationPrompt.plan.ok}
              type="button"
              onClick={saveWithAutoContinuation}
            >
              確定套用
            </button>
          </div>
        </div>
      </div>
    ) : null}
    {reorderPreview ? (
      <TimelineMoveConfirmation
        titleId="reorder-confirm-title"
        title="確認移動行程？"
        busy={isReorderingDestination || isReorderingUntimed}
        confirmDisabled={!canMutateThisDay}
        onCancel={() => setReorderPreview(null)}
        onConfirm={confirmMoveReorder}
      >
        {reorderPreview.timelineSchedulePlan.automaticUntimedItemIds.length > 0 && (
          <p>{reorderPreview.timelineSchedulePlan.automaticUntimedItemIds.length} 筆行程將改為未設定時間。</p>
        )}
        {reorderPreview.timelineSchedulePlan.removedTransportIds.length > 0 && (
          <p>將移除 {reorderPreview.timelineSchedulePlan.removedTransportIds.length} 張失效的交通卡。</p>
        )}
      </TimelineMoveConfirmation>
    ) : null}
    </BodyPortal>
    <DndContext
      collisionDetection={multiDay ? cross.collision : closestCenter}
      modifiers={multiDay ? undefined : [restrictTimelineDragToDayColumn]}
      autoScroll={multiDay ? {threshold:{x:0.07,y:0.12}} : true}
      onDragCancel={() => { cross.reset(); handleSortableDragCancel(); }}
      onDragEnd={event => {
        if (cross.finish(event)) handleSortableDragCancel();
        else handleSortableDragEnd(event);
      }}
      onDragOver={event => { if (!event.active.data.current?.visit) handleSortableDragOver(event); }}
      onDragStart={event => {
        const preview = event.active.data.current?.visit;
        cross.start(event, preview || dayItems.find(item => item.id === event.active.id));
        if (!preview) handleSortableDragStart(event);
      }}
      sensors={dndSensors}
    >
    <div className="timeline-day-column active" data-day-index={activeDay} ref={activeDayColumnRef} style={{ order: activeDay }}>
      <TimelinePanelResizeHandle handle={resizeHandle} />
      <div className="panel-heading timeline-column-header">
        <div className="timeline-column-title">
          <p className="eyebrow">{dayTitle || headingEyebrow}</p>
          <h3>{dayDateLabel || dayLabel}</h3>
        </div>
        <button
          className="icon-button timeline-add-button"
          disabled={!canMutateThisDay}
          type="button"
          onClick={onStartMapAddLocation || (() => void openNewItem())}
        >
          <MapPinPlus aria-hidden="true" />
          <span>新增行程</span>
        </button>
      </div>

      <div className="timeline-card-scroll">
      {fixedNotice ? (
        <div className="notice inline-error" role="alert">
          <span>{fixedNotice}</span>
          <button type="button" onClick={() => setFixedNotice("")}>
            X
          </button>
        </div>
      ) : null}

      {untimedDropNotice ? (
        <p className="timeline-drag-hint" role="status">
          {untimedDropNotice}
        </p>
      ) : null}

      {foreignSameDayDragActive ? (
        <p className="timeline-remote-drag-hint" role="status">
          {foreignDragReadOnlyMessage}
        </p>
      ) : null}

      {invalidTransportItems.length ? (
        <div className="transport-warning-stack" aria-label="需確認交通資訊">
          {invalidTransportItems.map((item) => (
            <div className="timeline-flow-entry" key={item.id}>
              {renderTransportCard(item, useEditLocks && isLockedByAnotherUser(item, currentUserId), { warningType: "invalid" })}
            </div>
          ))}
          <div className="transport-warning-divider" aria-hidden="true" />
        </div>
      ) : null}

      {isOpen && isTransportEditor && !editingId && !insertionPair ? (
        useDesktopCardLayout ? (
          <TimelineTransportFlow category={form.transport_category} state="editing" paired={false}>
            {renderTransportEditorForm(true)}
          </TimelineTransportFlow>
        ) : renderTransportEditorForm()
      ) : null}

      <SortableContext items={visitItemIds} strategy={verticalListSortingStrategy}>
      <div
        className="timeline"
        data-dnd-preview={draggedVisitId ? "active" : undefined}
        ref={activeTimelineListRef}
        onClick={(event) => {
          if (event.target === event.currentTarget && typeof onClearCardSelection === "function") onClearCardSelection();
        }}
      >
        {visitItems.length ? (
          visitItems.map((item, index) => {
            const lockedByOther = useEditLocks && isLockedByAnotherUser(item, currentUserId);
            const alternative = (alternativesByItem[item.id] || [])[0] || null;
            const isExpanded = expandedId === item.id;
            const stay = onViewStay ? linkedStay(scheduledStays, item.id) : null;
            const isItemFixed = isEffectiveFixedVisit(item);
            const isAlternativeFace = isExpanded && Boolean(alternative) && Boolean(alternativeFaceByItem[item.id]);
            const displayItem =
              isAlternativeFace && alternative
                ? {
                    ...item,
                    ...alternative,
                    item_type: "visit",
                    type: alternative.type || item.type,
                    cost: alternative.cost || 0,
                    start_time: item.start_time || "",
                    end_time: item.end_time || "",
                    location: alternative.location_name || "",
                    note: alternative.description || "",
                    description: alternative.description || "",
                }
                : item;
            const destination = visitDestination(displayItem);
            const visitNote = displayItem.description || displayItem.note || "";
            const nextItem = visitItems[index + 1];
            const isTimedPair = isTimedVisit(item) && isTimedVisit(nextItem);
            const pairKey = isTimedPair ? transportPairKey(item.id, nextItem.id) : "";
            const transportItem = pairKey ? adjacentTransportByPair[pairKey] : null;
            const transportNeedsReview = transportItem && transportPairNeedsReview(transportItem, item, nextItem);
            const transportWarningType = transportNeedsReview ? "general" : "";
            const isAddingTransportHere =
              isTimedPair &&
              isOpen &&
              isTransportEditor &&
              !editingId &&
              insertionPair?.fromId === item.id &&
              insertionPair?.toId === nextItem.id;
            const isEditingVisitHere = isOpen && !isTransportEditor && editingId === item.id;
            const isDragEnabled = !cross.busy && canDragVisit(item);
            const isDisabledDragTarget = dragTarget?.itemId === item.id && dragTarget.disabled;
            const isForeignDragSource = foreignDragSourceItemId === item.id;
            const remoteSelection = getRemoteCardSelection(item, lockedByOther);
            const remoteSelectionColor = remoteSelection ? timelineCardSelectionColor(remoteSelection.colorKey) : "";
            const remoteSelectionStyle = remoteSelection
              ? {
                  "--timeline-remote-selection-color": remoteSelectionColor,
                  "--timeline-remote-selection-color-soft": `${remoteSelectionColor}18`,
                }
              : undefined;
            const hasAttachedTransportFlow =
              Boolean(transportItem) || (useDesktopCardLayout && isAddingTransportHere);
            const transportLockedByOther = transportItem && useEditLocks && isLockedByAnotherUser(transportItem, currentUserId);
            const transportInsert = isTimedPair && !transportItem && !isAddingTransportHere ? renderTransportInsert(item, nextItem) : null;
            return (
            <Fragment key={item.id}>
            {cross.renderGap(activeDay, item.id)}
            <SortableTimelineEntry disabled={!isDragEnabled} hasFlowAttachments={hasAttachedTransportFlow} id={item.id}>
            {foreignDragOverItemId === item.id && foreignDragPlacement === "before" ? (
              <div className="timeline-remote-insertion-line" aria-hidden="true" style={foreignDragStyle} />
            ) : null}
            <TimelineHeightTransition state={isEditingVisitHere ? "editing" : isExpanded ? "expanded" : "collapsed"}>
            {isEditingVisitHere ? (
              renderVisitEditorForm({ desktop: useDesktopCardLayout, sequence: index + 1 })
            ) : (
            <article
              className={`timeline-item${focusedItemId === item.id ? " focused" : ""}${isExpanded ? " expanded" : ""}${
                isItemFixed ? " fixed" : ""
              }${isDragEnabled ? " drag-enabled" : ""}${draggedVisitId === item.id ? " dragging" : ""}${
                isDisabledDragTarget ? " drag-target-disabled" : ""
              }${remoteSelection ? " timeline-item-remote-selected" : ""}${
                isForeignDragSource ? " timeline-item-remote-drag-source" : ""
              }${stay ? " has-linked-stay" : ""}`}
              data-dnd-overlay-source={draggedVisitId === item.id ? "true" : undefined}
              data-remote-selection-label={remoteSelection?.userName || undefined}
              data-timeline-item-id={item.id}
              data-timing={isTimedVisit(item) ? "timed" : "untimed"}
              data-visit-category={timelineTypeKey(displayItem.type)}
              style={isForeignDragSource ? foreignDragStyle : remoteSelectionStyle}
              title={hasBlockingTimelineEditor ? "請先儲存或放棄目前編輯，再重排行程" : undefined}
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget || !["Enter", " "].includes(event.key)) return;
                event.preventDefault();
                event.currentTarget.click();
              }}
              onClick={() => {
                if (isPickingMapPoint) return;
                focusOrToggleTimelineCard(item);
              }}
            >
              <SortableVisitSummary
                item={displayItem}
                sequence={index + 1}
                desktop={useDesktopCardLayout}
                budgets={budgetsByItem[item.id]}
                hasAlternative={Boolean(alternative)}
                stayTag={stay && <StayReferenceTag stay={stay} onView={onViewStay} summary />}
                title={stay ? <button type="button" className="timeline-linked-title" aria-expanded={isExpanded}
                    onClick={event => {
                      event.stopPropagation();
                      if (isPickingMapPoint) return;
                      setExpandedId(isExpanded ? null : item.id);
                      onFocusItem(item.id);
                      onPublishCardSelection?.(item);
                    }}>{destination}</button> : destination}
              />
              <div className="item-actions">
                {isTimedVisit(item) && (!isAlternativeFace || isItemFixed) ? (
                  <button
                    className="mini-button lock-button"
                    disabled={!canMutateThisDay || (!isItemFixed && (lockedByOther || Boolean(item.locked_by)))}
                    type="button"
                    title={isItemFixed ? "解鎖" : "鎖定"}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleItemFixed(item);
                    }}
                  >
                    {isItemFixed ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}
                  </button>
                ) : null}
                {!isAlternativeFace && !isItemFixed ? (
                  <button
                    className="mini-button"
                    disabled={!canMutateThisDay || lockedByOther}
                    type="button"
                    title="編輯"
                    onClick={(event) => {
                      event.stopPropagation();
                      openEditItem(item);
                    }}
                  >
                    <Pencil aria-hidden="true" />
                  </button>
                ) : null}
                {isAlternativeFace && alternative && !isItemFixed ? (
                  <button
                    className="mini-button"
                    disabled={!canMutateThisDay || lockedByOther}
                    type="button"
                    title="編輯備案"
                    onClick={(event) => {
                      event.stopPropagation();
                      openEditItem(item, { openAlternative: true });
                    }}
                  >
                    <Pencil aria-hidden="true" />
                  </button>
                ) : null}
                {!isItemFixed ? (
                  <button
                    className="mini-button"
                    disabled={!canMutateThisDay || lockedByOther}
                    type="button"
                    title="刪除"
                    onClick={(event) => {
                      event.stopPropagation();
                      if (isAlternativeFace && alternative) {
                        deleteAlternative(item.id, alternative.id);
                      } else {
                        requestDeleteItem(item);
                      }
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {isExpanded ? (
                <div className="item-expanded-content">
                  <div className="item-details">
                    {visitNote ? <p className="item-detail-note">{visitNote}</p> : null}
                    <ExpandedBudgetRow budgets={budgetsByItem[item.id] || []} />
                    {stay && <ExpandedReferenceRow icon={Bed} label="住宿">
                      <StayReferenceTag stay={stay} onView={onViewStay} />
                    </ExpandedReferenceRow>}
                  </div>
                  {renderAlternativeSummary(item, alternative, isAlternativeFace)}
                  {displayItem.map_url ? (
                    <a className="ghost-button compact visit-maps-link item-expanded-map-link" href={displayItem.map_url} rel="noreferrer" target="_blank">
                      <span>Google Map</span>
                      <ExternalLink aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              ) : null}
            </article>
            )}
            </TimelineHeightTransition>
            {useDesktopCardLayout ? (
              transportItem && !isAddingTransportHere
                ? renderDesktopTransportFlow(transportItem, transportLockedByOther, { warningType: transportWarningType })
                : (isAddingTransportHere || transportInsert) && (
                  <TimelineTransportFlow category={form.transport_category} state={isAddingTransportHere ? "editing" : "insert"}>
                    {isAddingTransportHere ? renderTransportEditorForm(true) : transportInsert}
                  </TimelineTransportFlow>
                )
            ) : transportInsert}
            {!useDesktopCardLayout && !isAddingTransportHere && transportItem ? (
              <TimelineFlowAttachment>
                {renderTransportCard(transportItem, transportLockedByOther, {
                      warningType: transportWarningType,
                    })}
              </TimelineFlowAttachment>
            ) : null}
            {foreignDragOverItemId === item.id && foreignDragPlacement === "after" ? (
              <div className="timeline-remote-insertion-line" aria-hidden="true" style={foreignDragStyle} />
            ) : null}
            </SortableTimelineEntry>
            {!useDesktopCardLayout && isAddingTransportHere ? renderTransportEditorForm() : null}
            </Fragment>
            );
          })
        ) : (
          cross.renderGap(activeDay, null) || <div className="timeline-empty">這一天還沒有行程</div>
        )}
        {visitItems.length > 0 ? cross.renderGap(activeDay, null) : null}
      </div>
      </SortableContext>
      <OverlayHost><DragOverlay dropAnimation={null} style={{pointerEvents:"none"}}>
        {activeDragItem ? (
          <article
            className="timeline-item timeline-drag-overlay-card"
            data-dnd-drag-overlay="true"
            data-timing={isTimedVisit(activeDragItem) ? "timed" : "untimed"}
            style={
              overlaySize
                ? {
                    "--timeline-drag-overlay-height": `${overlaySize.height}px`,
                    "--timeline-drag-overlay-width": `${overlaySize.width}px`,
                  }
                : undefined
            }
          >
            <div className="time-block">
              <span>{isTimedVisit(activeDragItem) ? formatTimeDisplay(activeDragItem.start_time) : "--:--"}</span>
              <span className="time-connector" aria-hidden="true" />
              <span>{isTimedVisit(activeDragItem) ? formatTimeDisplay(activeDragItem.end_time) : ""}</span>
            </div>
            <div className="item-main">
              <h4>{visitDestination(activeDragItem)}</h4>
              {activeDragItem.description || activeDragItem.note ? (
                <p className="item-summary">
                  {activeDragItem.description || activeDragItem.note}
                </p>
              ) : (
                <p className="item-summary item-summary-placeholder" aria-hidden="true">
                  &nbsp;
                </p>
              )}
              <div className="item-meta">
                <span
                  className="pill"
                  style={{ background: `${typeColors[activeDragItem.type]}22`, color: typeColors[activeDragItem.type] }}
                >
                  {typeLabels[activeDragItem.type]}
                </span>
              </div>
            </div>
          </article>
        ) : null}
      </DragOverlay></OverlayHost>
      {isOpen && !isTransportEditor && !editingId ? (
        <div className="timeline-add-editor-anchor" data-timeline-add-editor="true" ref={newVisitEditorRef}>
          <TimelineHeightTransition state="editing">
            {renderVisitEditorForm({ desktop: useDesktopCardLayout })}
          </TimelineHeightTransition>
        </div>
      ) : null}
      </div>
    </div>
    <PreviewDragContext.Provider value={{ canDrag: cross.canDrag, renderGap: cross.renderGap }}>
      {children}
    </PreviewDragContext.Provider>
    </DndContext>
    </>
  );
}
