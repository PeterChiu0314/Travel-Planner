import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Bookmark, CalendarCheck, ChevronsDown, ChevronsUp, List, Plus } from "lucide-react";
import {
  requestActiveEditorDiscard,
  requestActiveEditorGuardResolution,
  requestActiveEditorHandoff,
  useActiveEditorGuard,
} from "../app/activeEditorGuard.jsx";
import StayDetailCard, { AlternateStayCard } from "./workspace/StayDetailCard.jsx";
import StayEditorDialog, { StayDeleteDialog, StaySwapDialog } from "./workspace/StayEditorDialog.jsx";
import StaySchedule from "./workspace/StaySchedule.jsx";
import { WorkspaceSearch } from "./workspace/TravelWorkspace.jsx";
import "./workspace/stay-workspace.css";
import { clearDraft, loadLatestDraftForEntity, useDraftAutosave } from "../lib/draftAutosave.js";
import { acquireEditLock, isLockedByAnotherUser, releaseEditLock } from "../lib/editLocks.js";
import { money, originalMoney } from "../lib/budgetFinance.js";
import { expenseTimelineCosts } from "../lib/expenseSnapshot.js";
import { stayDateLabel } from "../features/stays/stayReferences.js";
import { supabase } from "../lib/supabase.js";
import { notify } from "../lib/notifications.js";
import { isDateBefore } from "../lib/tripDateUi.js";

const emptyAccommodationForm = {
  name: "",
  check_in_date: "",
  check_out_date: "",
  check_in_time: "",
  check_out_time: "",
  address: "",
  map_url: "",
  booking_code: "",
  payment_status: "unpaid",
  custom_notes: "",
};

const newStayFields = { stay_type: "formal", booking_status: "unbooked", booking_url: "", amenities: [] };

const stayFilters = [
  { value: "all", label: "全部", icon: List },
  { value: "formal", label: "已排定", icon: CalendarCheck },
  { value: "alternate", label: "備選", icon: Bookmark },
];

const stayPalette = [
  { fill: "#C9DED3", ink: "#31574A" },
  { fill: "#E5EBD7", ink: "#4D5D34" },
];

function compareStayArrival(a, b) {
  return (a.check_in_date || "9999-12-31").localeCompare(b.check_in_date || "9999-12-31");
}

const stayHighlightId = "stay-card-highlight";

function stopStayHighlight(card) {
  card?.getAnimations().find(animation => animation.id === stayHighlightId)?.cancel();
}

function highlightStayCard(card, reducedMotion) {
  if (!card || reducedMotion) return;
  stopStayHighlight(card);
  const animation = card.animate(
    [{ backgroundColor: "var(--stay-highlight-fill)" }, { backgroundColor: "transparent" }],
    { duration: 600, easing: "ease-out" },
  );
  animation.id = stayHighlightId;
}

export default function AccommodationPanel({
  activeTrip,
  items = [], days = [], stayTarget, onViewCard,
  accommodations,
  attachments,
  expenseGraph,
  expenseGraphEditable = false,
  canEdit,
  currentUserId,
  trip,
  onDelete,
  onDeleteAttachment,
  onOpenAttachment,
  onSave,
  onSwap,
  restoreDrafts = true,
  disableDraftAutosave = false,
  useEditLocks = true,
  enableAttachments = true,
  enableStayPreview = false,
}) {
  const tripId = activeTrip?.id || trip?.id;
  const expensesById = useMemo(() => {
    if (!expenseGraph || expenseGraph.tripId !== tripId) return new Map();
    const costs = new Map(expenseTimelineCosts(expenseGraph).map((cost) => [cost.id, cost]));
    return new Map(expenseGraph.items.map((expense) => {
      const cost = costs.get(expense.id);
      const hasAmount = cost?.twd_amount != null && cost.twd_amount !== "" && Number.isFinite(Number(cost.twd_amount));
      const price = hasAmount ? {
        label: cost.expenseScope === "paid" ? "實付總額" : "預算總額",
        total: `NT$ ${money(cost.twd_amount)}`,
        original: cost.currency && cost.currency !== "TWD" ? `${cost.currency} ${originalMoney(cost.amount)}` : "",
      } : null;
      return [expense.id, { id: expense.id, title: expense.title || "未命名項目", category: expense.category, price }];
    }));
  }, [expenseGraph, tripId]);
  const canLinkExpenses = expenseGraphEditable && expenseGraph?.tripId === tripId;
  const orderedAccommodations = [...accommodations].sort(compareStayArrival);
  const isAlternate = (stay) => enableStayPreview && stay?.stay_type === "alternate";
  const formalStays = orderedAccommodations.filter((stay) => !isAlternate(stay));
  const alternateStays = orderedAccommodations.filter(isAlternate);
  const stayColors = new Map(formalStays.map((stay, index) => [stay.id, stayPalette[index % stayPalette.length]]));
  const [stayFilter, setStayFilter] = useState(null);
  const filter = enableStayPreview && stayFilter?.tripId === tripId ? stayFilter?.value ?? "all" : "all";
  const showFormal = filter !== "alternate";
  const showAlternate = enableStayPreview && filter !== "formal";
  const [staySearch, setStaySearch] = useState(null);
  const search = staySearch?.tripId === tripId ? staySearch?.value ?? "" : "";
  const query = search.trim().toLocaleLowerCase();
  const matchesSearch = (stay) => [stay.name, stay.address, stay.booking_code]
    .filter(Boolean).join(" ").toLocaleLowerCase().includes(query);
  const visibleFormalStays = showFormal ? formalStays.filter(matchesSearch) : [];
  const visibleAlternateStays = showAlternate ? alternateStays.filter(matchesSearch) : [];
  const swapOptions = onSwap ? alternateStays.map(stay => ({
    value: stay.id, label: `${stay.name} · ${stayDateLabel(stay)}`,
  })) : [];
  const [isOpen, setIsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const formRef = useRef(null);
  const [editingId, setEditingId] = useState(null);
  const editedStay = accommodations.find((stay) => stay.id === editingId);
  const linkedExpenseId = isAlternate(editedStay) ? "" : editedStay?.expense_id || "";
  const [disclosure, setDisclosure] = useState(null);
  const [cardJump, setCardJump] = useState(null);
  const [deleteRequest, setDeleteRequest] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const deleteStay = canEdit && deleteRequest?.tripId === tripId &&
    accommodations.find(stay => stay.id === deleteRequest.stayId);
  const [swapRequest, setSwapRequest] = useState(null);
  const [isSwapping, setIsSwapping] = useState(false);
  const swapPending = useRef(false);
  const swapFormal = swapRequest?.tripId === tripId && formalStays.find(stay => stay.id === swapRequest.formalId);
  const swapAlternate = swapRequest?.tripId === tripId && alternateStays.find(stay => stay.id === swapRequest.alternateId);
  const stayCardPrefix = useId();
  const stayCardId = (id) => `${stayCardPrefix}-stay-${id}`;
  const initialExpandedIds = formalStays.slice(0, 1).map((stay) => stay.id);
  const currentDisclosure = disclosure?.tripId === tripId ? disclosure : null;
  const expandedIds = currentDisclosure?.expandedIds ?? initialExpandedIds;
  const hasExpandedStays = formalStays.some((stay) => expandedIds.includes(stay.id));
  const StayDisclosureIcon = hasExpandedStays ? ChevronsUp : ChevronsDown;
  const selectedId = currentDisclosure?.selectedId;
  const jumpStay = cardJump && cardJump.tripId === tripId && accommodations.find((stay) => stay.id === cardJump.id);
  const canJumpToCard = Boolean(jumpStay);
  const jumpOutsideFilter = canJumpToCard && (isAlternate(jumpStay) ? !showAlternate : !showFormal);
  const isAlternateTarget = enableStayPreview && Boolean(stayTarget?.id) &&
    accommodations.some((stay) => stay.id === stayTarget.id && stay.stay_type === "alternate");

  const selectStay = useCallback((id) => {
    setDisclosure({ tripId, expandedIds: [id], selectedId: id });
    setCardJump({ tripId, id });
  }, [tripId]);

  useEffect(() => {
    if (!stayTarget?.id || stayTarget.tripId !== tripId) return;
    if (isAlternateTarget) setCardJump({ tripId, id: stayTarget.id });
    else selectStay(stayTarget.id);
  }, [stayTarget, isAlternateTarget, selectStay, tripId]);

  useEffect(() => {
    if (!cardJump || !canJumpToCard) return;
    const card = document.getElementById(`${stayCardPrefix}-stay-${cardJump.id}`);
    if (!card) {
      if (jumpOutsideFilter) setStayFilter(null);
      else if (query) setStaySearch(null);
      return;
    }
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: "start", behavior: reducedMotion ? "instant" : "smooth" });
    highlightStayCard(card, reducedMotion);
    setCardJump(null);
  }, [canJumpToCard, cardJump, jumpOutsideFilter, query, stayCardPrefix]);

  function toggleAllStays() {
    expandedIds.forEach((id) => stopStayHighlight(document.getElementById(stayCardId(id))));
    setDisclosure({
      tripId,
      expandedIds: hasExpandedStays ? [] : formalStays.map((stay) => stay.id),
      selectedId: null,
    });
  }

  function toggleStay(id) {
    const card = document.getElementById(stayCardId(id));
    if (expandedIds.includes(id)) stopStayHighlight(card);
    else highlightStayCard(card, window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setDisclosure((current) => {
      const scoped = current?.tripId === tripId ? current : null;
      const open = scoped?.expandedIds ?? initialExpandedIds;
      const isExpanded = open.includes(id);
      return {
        tripId,
        expandedIds: isExpanded ? open.filter((item) => item !== id) : [...open, id],
        selectedId: isExpanded ? (scoped?.selectedId === id ? null : scoped?.selectedId) : id,
      };
    });
  }

  const [formSeed, setFormSeed] = useState(emptyAccommodationForm);
  const [baseUpdatedAt, setBaseUpdatedAt] = useState(null);
  const [editorTripId, setEditorTripId] = useState(null);
  const [restoredDraftKey, setRestoredDraftKey] = useState(null);
  const [conflict, setConflict] = useState(false);
  const { draftKey, flushDraft, form, hasUnsavedChanges: autosaveHasUnsavedChanges, replaceForm, resetDraft, setForm } = useDraftAutosave({
    disabled: disableDraftAutosave,
    defaultForm: formSeed,
    editingId,
    entityType: "accommodation",
    forceDirtyOnOpen: Boolean(restoredDraftKey),
    isOpen,
    serverUpdatedAt: baseUpdatedAt,
    tripId: activeTrip?.id || trip?.id,
    userId: currentUserId,
  });
  const hasUnsavedChanges = disableDraftAutosave ? JSON.stringify(form) !== JSON.stringify(formSeed) : autosaveHasUnsavedChanges;
  const tripStartDate = activeTrip?.start_date || trip?.start_date;
  const tripEndDate = activeTrip?.end_date || trip?.end_date;
  const outsideTrip = date => isDateBefore(date, tripStartDate) || isDateBefore(tripEndDate, date);
  const checkInDateError = outsideTrip(form.check_in_date) ? "入住日期須在旅程日期內。" : "";
  const checkOutDateError = outsideTrip(form.check_out_date) ? "退房日期須在旅程日期內。"
    : isDateBefore(form.check_out_date, form.check_in_date) ? "退房日期不得早於入住日期。" : "";
  const activeEditorGuardId = `accommodation:${activeTrip?.id || trip?.id || "no-trip"}`;
  const activeEditorGuard = useMemo(
    () => ({
      discard: () => closeAccommodationForm(true),
      isActive: isOpen,
      isDirty: hasUnsavedChanges,
      needsHandoff: true,
      save: () => saveCurrentAccommodation(),
    }),
    [form, hasUnsavedChanges, isOpen, editingId, baseUpdatedAt, draftKey, canLinkExpenses, expensesById, linkedExpenseId, editedStay, checkInDateError, checkOutDateError],
  );

  useActiveEditorGuard(activeEditorGuardId, { tripId: editorTripId || activeTrip?.id || trip?.id, workspace: "accommodation" }, activeEditorGuard);

  useEffect(() => {
    const currentTripId = activeTrip?.id || trip?.id || null;
    if (!isOpen || !editorTripId || !currentTripId || editorTripId === currentTripId) return;
    if (useEditLocks && editingId) {
      void releaseEditLock({ recordId: editingId, supabase, table: "accommodations", userId: currentUserId });
    }
    replaceForm(emptyAccommodationForm);
    setFormSeed(emptyAccommodationForm);
    setBaseUpdatedAt(null);
    setConflict(false);
    setEditingId(null);
    setEditorTripId(null);
    setRestoredDraftKey(null);
    setIsOpen(false);
  }, [activeTrip?.id, currentUserId, editingId, editorTripId, isOpen, replaceForm, trip?.id]);

  useEffect(() => {
    if (disableDraftAutosave || !restoreDrafts || isOpen || !(activeTrip?.id || trip?.id) || !currentUserId) return;
    const latest = loadLatestDraftForEntity({
      entityType: "accommodation",
      tripId: activeTrip?.id || trip?.id,
      userId: currentUserId,
    });
    if (!latest) return;
    const matchingItem = accommodations.find((item) => item.id === latest.entityId);
    if (latest.entityId !== "new" && !matchingItem) return;
    setFormSeed({
      ...(enableStayPreview && newStayFields),
      ...latest.draft.form,
    });
    const draftVersion = latest.draft.serverUpdatedAt || null;
    setBaseUpdatedAt(draftVersion || matchingItem?.updated_at || null);
    setConflict(Boolean(matchingItem && draftVersion && draftVersion !== matchingItem.updated_at));
    setEditingId(latest.entityId === "new" ? null : latest.entityId);
    setEditorTripId(activeTrip?.id || trip?.id || null);
    setRestoredDraftKey(latest.key);
    setIsOpen(true);
  }, [accommodations, activeTrip?.id, currentUserId, enableStayPreview, isOpen, restoreDrafts, trip?.id]);

  async function openNewAccommodation(stayType = "formal") {
    if (!canEdit) return;
    const canOpenEditor = await requestActiveEditorHandoff({
      workspace: "accommodation",
      excludeId: activeEditorGuardId,
      tripId: activeTrip?.id || trip?.id,
    });
    if (!canOpenEditor) return;
    if (isOpen) {
      const canContinue = hasUnsavedChanges ? await requestActiveEditorGuardResolution({ tripId: editorTripId, onlyId: activeEditorGuardId }) : true;
      if (!canContinue) return;
      if (!hasUnsavedChanges) await closeAccommodationForm(true);
    }
    const nextForm = {
      ...emptyAccommodationForm,
      ...(enableStayPreview && { ...newStayFields, stay_type: stayType }),
    };
    flushDraft();
    replaceForm(nextForm);
    setFormSeed(nextForm);
    setBaseUpdatedAt(null);
    setConflict(false);
    setEditingId(null);
    setEditorTripId(activeTrip?.id || trip?.id || null);
    setRestoredDraftKey(null);
    setIsOpen(true);
  }

  async function openEditAccommodation(item) {
    if (useEditLocks && isLockedByAnotherUser(item, currentUserId)) return;
    const canOpenEditor = await requestActiveEditorHandoff({
      workspace: "accommodation",
      excludeId: activeEditorGuardId,
      tripId: activeTrip?.id || trip?.id,
    });
    if (!canOpenEditor) return;
    if (isOpen && editingId !== item.id) {
      const canContinue = hasUnsavedChanges ? await requestActiveEditorGuardResolution({ tripId: editorTripId, onlyId: activeEditorGuardId }) : true;
      if (!canContinue) return;
      if (!hasUnsavedChanges) await closeAccommodationForm(true);
    }
    const lockResult = useEditLocks
      ? await acquireEditLock({ record: item, supabase, table: "accommodations", userId: currentUserId, matchVersion: true })
      : { data: item };
    if (lockResult.error?.code === "PGRST116") {
      notify.warning("住宿資料已更新，請重新開啟編輯。");
      return;
    }
    if (lockResult.error || lockResult.lockedByAnotherUser) return;
    const lockedItem = lockResult.data || item;
    const nextForm = {
      name: lockedItem.name || "",
      check_in_date: lockedItem.check_in_date || "",
      check_out_date: lockedItem.check_out_date || "",
      check_in_time: lockedItem.check_in_time || "",
      check_out_time: lockedItem.check_out_time || "",
      address: lockedItem.address || "",
      map_url: lockedItem.map_url || "",
      booking_code: lockedItem.booking_code || "",
      payment_status: lockedItem.payment_status || "unpaid",
      custom_notes: lockedItem.custom_notes || "",
      ...(enableStayPreview && {
        stay_type: lockedItem.stay_type || "formal",
        booking_status: lockedItem.booking_status || "unbooked",
        booking_url: lockedItem.booking_url || "",
        amenities: lockedItem.amenities || [],
        alternate_estimate_twd: lockedItem.alternate_estimate_twd ?? "",
      }),
    };
    flushDraft();
    replaceForm(nextForm);
    setFormSeed(nextForm);
    setBaseUpdatedAt(lockedItem.updated_at || item.updated_at || null);
    setConflict(false);
    setEditingId(item.id);
    setEditorTripId(activeTrip?.id || trip?.id || null);
    setRestoredDraftKey(null);
    setIsOpen(true);
  }

  async function saveCurrentAccommodation() {
    if (!canEdit || savingRef.current || !formRef.current?.reportValidity()) return false;
    if (!form.name.trim()) { notify.warning("請輸入住宿名稱"); return false; }
    if (checkInDateError || checkOutDateError) return false;
    const { expense_id: expenseId, alternate_estimate_twd: estimate, ...stayFields } = form;
    const savingAlternate = isAlternate(form);
    const linkChanged = !savingAlternate && expenseId !== undefined && (expenseId || "") !== linkedExpenseId;
    if (linkChanged && expenseId && (!canLinkExpenses || !expensesById.has(expenseId))) {
      notify.warning("無法確認關聯支出，請待預算同步後重新選取。");
      return false;
    }
    if (savingAlternate) {
      stayFields.alternate_estimate_twd = estimate === "" || estimate == null ? null : Number(estimate);
      stayFields.expense_id = null;
    } else if (linkChanged) {
      stayFields.expense_id = expenseId;
    } else if (isAlternate(editedStay) && editedStay.expense_id) {
      stayFields.expense_id = null;
    }
    if (enableStayPreview && !savingAlternate) stayFields.alternate_estimate_twd = null;
    savingRef.current = true;
    setSaving(true);
    let result;
    try {
      result = await onSave(stayFields, editingId, { baseUpdatedAt, tripId: editorTripId });
    } catch (error) {
      notify.error(error);
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    if (!result?.ok) {
      if (result?.conflict) setConflict(true);
      return false;
    }
    if (result.id && (!editingId || form.stay_type !== formSeed.stay_type)) {
      if (enableStayPreview && form.stay_type === "alternate") setCardJump({ tripId, id: result.id });
      else selectStay(result.id);
    }
    if (!disableDraftAutosave) clearDraft(draftKey);
    resetDraft(emptyAccommodationForm);
    setFormSeed(emptyAccommodationForm);
    setBaseUpdatedAt(null);
    setConflict(false);
    setIsOpen(false);
    setEditingId(null);
    setEditorTripId(null);
    setRestoredDraftKey(null);
    return true;
  }

  async function submit(event) {
    event.preventDefault();
    await saveCurrentAccommodation();
  }

  async function closeAccommodationForm(force = false) {
    if (savingRef.current) return false;
    if (!force && hasUnsavedChanges) {
      await requestActiveEditorDiscard({ tripId: editorTripId, onlyId: activeEditorGuardId });
      return;
    }
    if (useEditLocks && editingId) await releaseEditLock({ recordId: editingId, supabase, table: "accommodations", userId: currentUserId });
    if (!disableDraftAutosave) clearDraft(draftKey);
    resetDraft(emptyAccommodationForm);
    setFormSeed(emptyAccommodationForm);
    setBaseUpdatedAt(null);
    setConflict(false);
    setIsOpen(false);
    setEditingId(null);
    setEditorTripId(null);
    setRestoredDraftKey(null);
  }

  async function openStaySwap(formalId, alternateId) {
    if (!canEdit || !onSwap || swapPending.current ||
      !await requestActiveEditorHandoff({ tripId, workspace: "accommodation" })) return;
    const formal = formalStays.find(stay => stay.id === formalId);
    const alternate = alternateStays.find(stay => stay.id === alternateId);
    if (!formal || !alternate) return;
    setSwapRequest({ tripId, formalId, alternateId,
      formalVersion: formal.updated_at ?? null, alternateVersion: alternate.updated_at ?? null });
  }

  async function confirmStaySwap(keepFormalDates) {
    if (!canEdit || !swapFormal || !swapAlternate || swapPending.current) return;
    swapPending.current = true;
    setIsSwapping(true);
    try {
      const result = await onSwap({ ...swapRequest, keepFormalDates });
      if (result?.ok) selectStay(result.id || swapAlternate.id);
      else if (result?.error && result.error.code !== "PT409") notify.error(result.error.message);
      else if (!result?.crossTrip) notify.warning("住宿資料已更新，請重新選擇要切換的備選住宿。");
    } catch (error) {
      notify.error(error);
    } finally {
      setSwapRequest(current => current === swapRequest ? null : current);
      swapPending.current = false;
      setIsSwapping(false);
    }
  }

  async function confirmStayDelete() {
    if (!deleteStay || isDeleting) return;
    setIsDeleting(true);
    try {
      const result = await onDelete(deleteStay.id);
      if (result?.ok !== false) setDeleteRequest(current => current === deleteRequest ? null : current);
    } catch (error) {
      notify.error(error);
    } finally {
      setIsDeleting(false);
    }
  }

  const cardProps = { items, days, onViewCard, canEdit, onEdit: openEditAccommodation,
    onDelete: stayId => setDeleteRequest({ tripId, stayId }) };
  const detailProps = {
    ...cardProps,
    attachments, enableAttachments, onDeleteAttachment, onOpenAttachment, enableStayPreview,
    onToggle: toggleStay, swapOptions, onSwap: openStaySwap,
  };

  function renderStayCard(stay) {
    return <StayDetailCard key={stay.id} id={stayCardId(stay.id)} stay={stay}
      linkedExpense={expensesById.get(stay.expense_id)} colors={stayColors.get(stay.id)}
      expanded={expandedIds.includes(stay.id)} selected={selectedId === stay.id} {...detailProps} />;
  }

  return (
    <section className="accommodation-panel travel-workspace">
      {isOpen && <StayEditorDialog form={form} setForm={setForm} formRef={formRef} editing={Boolean(editingId)}
        tripStartDate={tripStartDate} tripEndDate={tripEndDate} checkInDateError={checkInDateError} checkOutDateError={checkOutDateError}
        expensesById={expensesById} canLinkExpenses={canLinkExpenses} linkedExpenseId={linkedExpenseId}
        enableStayPreview={enableStayPreview} saving={saving} conflict={conflict}
        onKeep={() => setConflict(false)} onLatest={() => closeAccommodationForm(true)}
        onClose={() => closeAccommodationForm()} onSubmit={submit} />}
      {swapFormal && swapAlternate && <StaySwapDialog key={swapAlternate.id} formal={swapFormal} alternate={swapAlternate}
        formalStays={formalStays} days={days} saving={isSwapping}
        onClose={() => setSwapRequest(null)} onConfirm={confirmStaySwap} />}
      {deleteStay && <StayDeleteDialog stay={deleteStay} deleting={isDeleting}
        onClose={() => setDeleteRequest(null)} onConfirm={confirmStayDelete} />}

      <div className="accommodation-layout">
        <div className="stay-overview">
          <div className="stay-toolbar">
            <div className="stay-toolbar-controls">
              <WorkspaceSearch label="搜尋住宿" value={search} onChange={(value) => setStaySearch({ tripId, value })} />
              {enableStayPreview && <div className="stay-filter-buttons" role="group" aria-label="篩選住宿">
                {stayFilters.map(({ value, label, icon: Icon }) => (
                  <button key={value} type="button" aria-pressed={filter === value}
                    onClick={() => setStayFilter({ tripId, value })}>
                    <Icon size={14} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>}
            </div>
            {(showFormal || canEdit) && <div className="stay-toolbar-actions">
              {showFormal && <button className="stay-toggle-all" type="button"
                disabled={formalStays.length === 0} onClick={toggleAllStays}>
                <StayDisclosureIcon size={15} aria-hidden="true" />
                {hasExpandedStays ? "全部收合" : "全部展開"}
              </button>}
              {canEdit && <button className="primary-button compact" type="button"
                aria-haspopup="dialog" onClick={() => openNewAccommodation(showFormal ? "formal" : "alternate")}>
                <Plus size={15} aria-hidden="true" />
                {showFormal ? "新增住宿" : "新增備選住宿"}
              </button>}
            </div>}
          </div>
          {showFormal && <StaySchedule days={days} stayColors={stayColors} visibleStays={visibleFormalStays} selectedId={selectedId}
            stayCardId={stayCardId} onSelect={selectStay} enableStayPreview={enableStayPreview}
            emptyMessage={query ? "沒有符合條件的正式住宿" : "沒有正式住宿"} />}
        </div>
        {visibleFormalStays.length > 0 && <div className="stay-detail-stack">
          {visibleFormalStays.map(renderStayCard)}
        </div>}
        {showAlternate && (canEdit || visibleAlternateStays.length > 0) && <section className="stay-alternates"
          aria-label="備選住宿" data-separated={showFormal || undefined}>
          <div className="stay-toolbar">
            <h3>備選住宿</h3>
            {showFormal && canEdit && <button className="primary-button compact" type="button"
              aria-haspopup="dialog" onClick={() => openNewAccommodation("alternate")}>
              <Plus size={15} aria-hidden="true" />
              新增備選住宿
            </button>}
          </div>
          {visibleAlternateStays.length > 0 && <div className="stay-detail-stack stay-alternate-grid">
            {visibleAlternateStays.map((stay) => (
              <AlternateStayCard key={stay.id} id={stayCardId(stay.id)} stay={stay} {...cardProps} />
            ))}
          </div>}
        </section>}
      </div>
    </section>
  );
}
