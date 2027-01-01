import { applyCrossDayMove, planCrossDayMove } from "../lib/timelineCrossDay.js";
import { notify } from "../lib/notifications.js";
import { linkedStay } from "../features/stays/stayReferences.js";
import AccommodationPanel from "../components/AccommodationPanel.jsx";
import TodoGuidePanel from "../components/TodoGuidePanel.jsx";
import { ActiveEditorGuardDialog, requestActiveEditorHandoff } from "../app/activeEditorGuard.jsx";
import SettlementPanel from "../components/SettlementPanel.jsx";
import { dateToInputValue, formatDate } from "../lib/displayFormat.js";
import ExpenseWorkspace from "../components/budget/ExpenseWorkspace.jsx";
import { expenseFinancialSnapshot, expenseTimelineCosts } from "../lib/expenseSnapshot.js";
import { createDemoExpenseService } from "./expenseService.js";
import { useSiteDialog } from "../components/SiteDialog.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { createDemoGuides, createDemoStays, createDemoTodos } from "../components/workspace/demoWorkspaceData.js";
import MenuSelect from "../components/MenuSelect.jsx";
import { LuggagePanel } from "../components/luggage/LuggagePanel.jsx";
import { createDemoLuggageItems, createDemoSharedLuggageItems } from "./luggageFixtures.js";
import { budgetStage } from "../lib/budgetFinance.js";
import {
  LogIn,
  Map as MapIcon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
} from "lucide-react";
import { tripDays } from "../lib/timelineTime.js";
import RoutePanel from "../components/map/RoutePanel.jsx";
import MembersInviteDialog from "../components/members/MembersInviteDialog.jsx";
import SidebarTripSection from "../components/sidebar/SidebarTripSection.jsx";
import DayTabs from "../components/timeline/DayTabs.jsx";
import MultiDayTimelineColumns from "../components/timeline/MultiDayTimelineColumns.jsx";
import useTimelineMapPointPicker from "../components/timeline/useTimelineMapPointPicker.js";
import { SavedContext, useSavedPlaces } from "../features/savedPlaces/useSavedPlaces.js";
import { SavedBoard, SavedToggle } from "../features/savedPlaces/SavedBoard.jsx";
import KyotoMap from "./KyotoMap.jsx";
import { nextUntimedAppendOrder, sortScheduleItems } from "../lib/timelineUntimedOrdering.js";
import { desktopNavItems, desktopNavIcons } from "../app/navigation.js";
import { deriveTripStage, tripTodayIndex } from "../components/trip/tripDetails.js";
import { useDayBoardNavigation, useTimelineItemFocus, useTimelineMapTransition } from "../components/timeline/timelineNavigation.js";
import { TimelinePanelResizeHandle, useTimelinePanelResize } from "../components/timeline/TimelinePanelResize.jsx";
import { buildTripDateChangePreview, syncTimelineItemDatesForTripStart, timelineItemIdsRemovedByShortening } from "../components/trip/tripDateChange.js";
import {
  demoId,
  demoSectionLabel,
  demoTrips,
  demoMembers,
  createDemoTimelineItems,
} from "./timelineFixtures.js";
import { Shell } from "../app/WorkspaceShell.jsx";
import { TripHeader } from "../components/trip/TripHeader.jsx";
import TodayMode from "../components/TodayMode.jsx";
import TripOverview, { hasKyotoDestination } from "../components/overview/TripOverview.jsx";
import { ItineraryTimeline } from "../components/timeline/ItineraryTimeline.jsx";
import { budgetEditorServices } from "../components/budget/BudgetPanel.jsx";
import { createDemoTimelineCommands } from "./timelineCommands.js";
import { useDemoLuggage } from "./useDemoLuggage.js";

export function DemoApp({ initialSection }) {
  const [showDayBoardExamples] = useState(() => new URLSearchParams(window.location.search).has("dayBoardPreview"));
  const { ask: askDemo, dialog: demoDialog } = useSiteDialog();
  const [activeSection, setActiveSection] = useState(initialSection || "timeline");
  const [activeDay, setActiveDay] = useState(0);
  const [isDemoMembersDialogOpen, setIsDemoMembersDialogOpen] = useState(false);
  const [demoActiveTrip, setDemoActiveTrip] = useState(() => demoTrips[0]);
  const [isDemoSidebarCollapsed, setIsDemoSidebarCollapsed] = useState(false);
  const [isDemoSidebarTripMenuOpen, setIsDemoSidebarTripMenuOpen] = useState(false);
  const [timelineItems, setTimelineItems] = useState(() => createDemoTimelineItems());
  const [timelineAlternatives, setTimelineAlternatives] = useState(() => showDayBoardExamples ? [{
    id: "demo-yasaka-alternative",
    itinerary_item_id: "b8a9924a-1337-4b3f-8089-1d9b035f363f",
    title: "祇園花見小路",
    location_name: "祇園花見小路",
    description: "沿花見小路散步，晚餐在祇園附近。",
    type: "attraction",
  }] : []);
  const demoExpenseItems = useRef(timelineItems); demoExpenseItems.current = timelineItems;
  const demoStayRecords = useRef({});
  const hasStayLink = (tripId, expenseId) => demoStayRecords.current[tripId]?.accommodations.some(stay =>
    stay.stay_type !== "alternate" && stay.expense_id === expenseId);
  const [demoExpenseServices, setDemoExpenseServices] = useState(() => Object.fromEntries(demoTrips.map(trip => [trip.id,
    createDemoExpenseService({trip,members:demoMembers,getItems:()=>demoExpenseItems.current.filter(item=>item.trip_id===trip.id),
      hasStayLink: expenseId => hasStayLink(trip.id, expenseId)})])));
  const [demoExpenseSnapshots, setDemoExpenseSnapshots] = useState(() => Object.fromEntries(Object.entries(demoExpenseServices).map(([id,service])=>[id,service.snapshot()])));
  const [demoScenario, setDemoScenario] = useState("live");
  const [demoClock, setDemoClock] = useState(Date.now);
  const demoStage = demoScenario === "live" ? budgetStage(demoActiveTrip, new Date(demoClock)) : demoScenario;
  const finance = expenseFinancialSnapshot(demoExpenseSnapshots[demoActiveTrip.id]);
  const { budgetItems, budgetParticipants, actualExpenses, actualParticipants, itineraryBudgetLinks } = finance;
  useEffect(() => {
    const timer = window.setInterval(() => setDemoClock(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const [demoSupportByTrip, setDemoSupportByTrip] = useState(() => Object.fromEntries(demoTrips.map((trip, index) => [trip.id, {
    accommodations: index === 0 ? createDemoStays(trip) : [],
    todoItems: index === 0 ? createDemoTodos(trip) : [],
    guideItems: index === 0 ? createDemoGuides() : [],
    luggageItems: index === 0 ? createDemoLuggageItems(trip.id) : [],
    sharedLuggageItems: index === 0 ? createDemoSharedLuggageItems(trip.id) : [],
  }])));
  const support = demoSupportByTrip[demoActiveTrip.id];
  demoStayRecords.current = demoSupportByTrip;
  const { accommodations, todoItems, guideItems, luggageItems, sharedLuggageItems } = support;
  function setSupportField(key, update) {
    const tripId = demoActiveTrip.id;
    setDemoSupportByTrip((current) => ({ ...current, [tripId]: { ...current[tripId],
      [key]: typeof update === "function" ? update(current[tripId][key]) : update } }));
  }
  const setAccommodations = (update) => setSupportField("accommodations", update);
  function swapDemoStays({ tripId, formalId, alternateId, keepFormalDates }) {
    if (tripId !== demoActiveTrip.id) return { ok: false };
    function findPair(stays) {
      const formal = stays.find(stay => stay.id === formalId && stay.stay_type !== "alternate");
      const alternate = stays.find(stay => stay.id === alternateId && stay.stay_type === "alternate");
      return formal && alternate ? { formal, alternate } : null;
    }
    if (!findPair(accommodations)) return { ok: false };
    const updated_at = new Date().toISOString();
    const cleared = { expense_id: null, alternate_estimate_twd: null, itinerary_stay_links: [], updated_at };
    setAccommodations(current => {
      const pair = findPair(current);
      if (!pair) return current;
      const { formal, alternate } = pair;
      const dateFields = keepFormalDates ? {
        check_in_date: formal.check_in_date,
        check_out_date: formal.check_out_date,
      } : {};
      return current.map(stay => {
        if (stay === formal) return { ...stay, ...cleared, stay_type: "alternate" };
        if (stay === alternate) return { ...stay, ...cleared, ...dateFields, stay_type: "formal" };
        return stay;
      });
    });
    return { ok: true };
  }

  function setDemoStayLink(item, expectedStay, stayId, draft) {
    if (item.trip_id !== demoActiveTrip.id || (linkedStay(accommodations, item.id)?.id || null) !== expectedStay) return { ok: false };
    const created = draft && {
      id: demoId("stay"), name: draft.name.trim(), address: draft.address?.trim() || null,
      check_in_date: draft.check_in_date || null, check_in_time: draft.check_in_time || null,
      check_out_date: draft.check_out_date || null, check_out_time: draft.check_out_time || null,
      payment_status: "unpaid",
    };
    const target = created?.id || stayId;
    setAccommodations(current => (created ? [...current, created] : current).map(stay => {
      const links = (stay.itinerary_stay_links || []).filter(link => link.itinerary_item_id !== item.id);
      if (stay.id === target) links.push({ itinerary_item_id: item.id });
      return { ...stay, itinerary_stay_links: links };
    }));
    return { ok: true };
  }
  function moveDemoReferences(mapping, removedIds = []) {
    if (!mapping.size && !removedIds.length) return;
    mapping = new Map(mapping);
    for (const id of removedIds) mapping.set(id, null);
    setAccommodations(current => current.map(stay => ({
      ...stay, itinerary_stay_links: (stay.itinerary_stay_links || []).flatMap(link => {
        const id = link.itinerary_item_id;
        if (!mapping.has(id)) return [link];
        return mapping.get(id) ? [{ itinerary_item_id: mapping.get(id) }] : [];
      }),
    })));
    const service = demoExpenseServices[demoActiveTrip.id];
    service.moveItineraryLinks(mapping);
    setDemoExpenseSnapshots(current => ({ ...current, [demoActiveTrip.id]: service.snapshot() }));
  }
  const setTodoItems = (update) => setSupportField("todoItems", update);
  const setGuideItems = (update) => setSupportField("guideItems", update);
  const setLuggageItems = (update) => setSupportField("luggageItems", update);
  const setSharedLuggageItems = (update) => setSupportField("sharedLuggageItems", update);
  const [luggageTab, setLuggageTab] = useState("personal");
  const [stayTarget, setStayTarget] = useState(null);
  const [jumpToCard, setJumpToCard] = useState(null);
  async function viewStay(id) {
    if (await changeSection("accommodation")) setStayTarget({ id, tripId: demoActiveTrip.id });
  }
  async function viewLinkedCard(item) {
    if (await changeSection("timeline")) {
      selectTimelineDay(item.day_index);
      setFocusedItemId(item.id);
      setJumpToCard({ id: item.id });
    }
  }
  const { focusedItemId, setFocusedItemId, focusItem, clearOnBlankBoardClick } = useTimelineItemFocus(activeSection === "timeline");
  const { sidePanelsRef, isMapOpening, isRouteCollapsed, isRouteLayoutCollapsed, openRouteMap, toggleRouteMap } = useTimelineMapTransition(showDayBoardExamples);
  const panelResize = useTimelinePanelResize(isRouteLayoutCollapsed, demoActiveTrip.id);
  const { mapPointPicker, toggleRouteMapWithAddLocationCleanup } = useTimelineMapPointPicker({
    activeDay,
    activeTripId: demoActiveTrip.id,
    activeSection,
    canEdit: true,
    canAddLocationOnMap: true,
    isMapOpening,
    isRouteCollapsed,
    isRouteLayoutCollapsed,
    openRouteMap,
    revealMapPanel: panelResize.revealMapPanel,
    sidePanelsRef,
    toggleRouteMap,
  });
  const days = useMemo(() => tripDays(demoActiveTrip), [demoActiveTrip]);
  const showOverview = activeSection === "today" && deriveTripStage(demoActiveTrip.start_date, demoActiveTrip.end_date) === "planning";
  useEffect(() => {
    setIsDemoSidebarTripMenuOpen(false);
  }, [activeSection, demoActiveTrip.id, isDemoSidebarCollapsed]);
  const dayItems = useMemo(
    () => sortScheduleItems(timelineItems.filter((item) => item.day_index === activeDay)),
    [activeDay, timelineItems],
  );
  const itemsByDay = useMemo(
    () => days.map((_, index) => sortScheduleItems(timelineItems.filter((item) => item.trip_id === demoActiveTrip.id && item.day_index === index))),
    [days, demoActiveTrip.id, timelineItems],
  );
  function moveBetweenDays(intent, confirmed) {
    const move = planCrossDayMove({...intent, itemsByDay, userId:"demo-peter"});
    if (!move.ok) {
      notify.warning("行程已變更或時間衝突，請重新確認放置位置。");
      return;
    }
    if (move.requiresConfirmation && JSON.stringify(confirmed) !== JSON.stringify(move.effects)) return move;
    moveDemoReferences(new Map(), move.days.flatMap(day => day.removedTransportIds));
    setTimelineItems(rows => applyCrossDayMove(rows, move, dateToInputValue(days[move.target])));
  }
  const dayBoardNavigation = useDayBoardNavigation(activeDay, isRouteLayoutCollapsed);
  const saved = useSavedPlaces({
    collapsed:isRouteLayoutCollapsed, day:activeDay,
    trip:demoActiveTrip, user:"demo", canEdit:true,
    onSidebarCollapsedChange:setIsDemoSidebarCollapsed,
    onVisit(point,day) {
      const order = nextUntimedAppendOrder(itemsByDay[day]);
      const id=crypto.randomUUID();
      setTimelineItems(rows=>[...rows,{
        id,trip_id:demoActiveTrip.id,day_index:day,date:dateToInputValue(days[day]),item_type:"visit",
        sort_order:order,
        title:point.displayName,location:point.displayName,location_name:point.displayName,type:point.type,
        latitude:point.latitude,longitude:point.longitude,map_url:point.mapUrl,note:point.note,
        description:point.note,start_time:null,end_time:null,is_fixed:false,
      }]);
    },
  });
  const budgetsByItem = useMemo(() => {
    const byId = new Map(expenseTimelineCosts(finance.expenseGraph).map(item=>[item.id,item]));
    const next = {};
    itineraryBudgetLinks.forEach((link) => {
      const budget = byId.get(link.budget_item_id);
      if (!budget) return;
      next[link.itinerary_item_id] = [...(next[link.itinerary_item_id] || []), budget];
    });
    return next;
  }, [budgetItems, itineraryBudgetLinks]);
  const alternativesByItem = useMemo(() => {
    const next = {};
    timelineAlternatives.forEach((alternative) => {
      next[alternative.itinerary_item_id] = [...(next[alternative.itinerary_item_id] || []), alternative];
    });
    return next;
  }, [timelineAlternatives]);
  const tripDateChangePreviewData = useMemo(
    () => ({
      accommodations: [],
      alternatives: timelineAlternatives,
      itineraryBudgetLinks,
      items: timelineItems,
      todoItems: [],
    }),
    [itineraryBudgetLinks, timelineAlternatives, timelineItems],
  );

  async function changeSection(section) {
    if (section === activeSection) return true;
    if (!(await requestActiveEditorHandoff({ tripId: demoActiveTrip.id }))) return;
    if (activeSection === "accommodation") setStayTarget(null);
    setActiveSection(section);
    window.history.pushState({}, "", `/demo/${section === "today" ? "overview" : section}`);
    return true;
  }

  async function changeDemoTrip(tripId) {
    const nextTrip = demoTrips.find((trip) => trip.id === tripId);
    if (!nextTrip || tripId === demoActiveTrip.id || !(await requestActiveEditorHandoff({ tripId: demoActiveTrip.id }))) return;
    setStayTarget(null);
    setActiveDay(tripTodayIndex(nextTrip));
    setFocusedItemId(null);
    setDemoScenario("live");
    setDemoActiveTrip(nextTrip);
  }

  async function changeDemoScenario(scenario) {
    if (!(await requestActiveEditorHandoff({ tripId: demoActiveTrip.id, workspace: "budget" }))) return;
    setDemoScenario(scenario);
  }

  async function resetDemoBudget() {
    if (!(await requestActiveEditorHandoff({ tripId: demoActiveTrip.id, workspace: "budget" }))) return;
    if (!await askDemo({ title: "重設 Demo 預算？", message: "將重設這個旅程的 Demo 預算、實付與附件。", confirmLabel: "重設", danger: true })) return;
    const service=createDemoExpenseService({trip:demoActiveTrip,members:demoMembers,getItems:()=>demoExpenseItems.current.filter(item=>item.trip_id===demoActiveTrip.id),
      hasStayLink: expenseId => hasStayLink(demoActiveTrip.id, expenseId)});
    const snapshot = service.snapshot();
    const expenseIds = new Set(snapshot.items.map(item => item.id));
    setAccommodations(current => current.map(stay => stay.expense_id && !expenseIds.has(stay.expense_id)
      ? { ...stay, expense_id: null } : stay));
    setDemoExpenseServices(current=>({...current,[demoActiveTrip.id]:service}));
    setDemoExpenseSnapshots(current=>({...current,[demoActiveTrip.id]:snapshot}));
    setDemoScenario("live");
  }

  async function returnToLogin() {
    if (!(await requestActiveEditorHandoff({ tripId: demoActiveTrip.id }))) return;
    window.location.assign("/");
  }

  function selectTimelineDay(dayIndex) {
    if (Number(dayIndex) !== Number(activeDay)) setFocusedItemId(null);
    setActiveDay(dayIndex);
    if (isRouteLayoutCollapsed) dayBoardNavigation.scrollToDay(dayIndex);
  }

  function updateDemoTripDateRange({ confirmTimelineRemoval = false, startDate, endDate }) {
    if (!startDate || !endDate || endDate < startDate) return { ok: false };
    const preview = buildTripDateChangePreview({
      ...tripDateChangePreviewData,
      newEndDate: endDate,
      newStartDate: startDate,
      trip: demoActiveTrip,
    });
    if (preview.hasTimelineRemoval && !confirmTimelineRemoval) return { ok: false, unsafeShortening: true };
    const removedIds = confirmTimelineRemoval
      ? timelineItemIdsRemovedByShortening(timelineItems, preview.newDayCount)
      : new Set();
    setDemoActiveTrip((current) => ({ ...current, start_date: startDate, end_date: endDate }));
    setTimelineItems((current) =>
      syncTimelineItemDatesForTripStart(
        current.filter((item) => !removedIds.has(item.id)),
        startDate,
      ),
    );
    if (removedIds.size) {
      setTimelineAlternatives((current) =>
        current.filter((alternative) => !removedIds.has(alternative.itinerary_item_id)),
      );
      moveDemoReferences(new Map([...removedIds].map(id => [id, null])));
    }
    setActiveDay((current) => Math.min(current, Math.max((preview.newDayCount || 1) - 1, 0)));
    return { ok: true };
  }

  const {
    mutateDemoLuggage,
    savePersonalLuggage,
    saveSharedLuggage,
    assignDemoLuggage,
    privatizeDemoLuggage,
    reorderDemoLuggage,
  } = useDemoLuggage({ demoActiveTrip, setDemoSupportByTrip, support, setSupportField });
  const toggleDemoTodo = (item) => setTodoItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, completed: !entry.completed } : entry));
  const toggleDemoPersonal = (item) => mutateDemoLuggage("personal", "patch", { packed: !item.packed }, item.id, { tripId: item.trip_id, baseUpdatedAt: item.updated_at });
  const updateDemoShared = (id, patch, item) => mutateDemoLuggage("shared", "patch", patch, id, { tripId: item.trip_id, baseUpdatedAt: item.updated_at });

  const {
    saveTimelineItem,
    reorderTimelineDestinationPackages,
    reorderTimelineUntimedVisit,
    confirmTimelineTransportWarning,
    saveTimelineAlternative,
    deleteTimelineAlternative,
    deleteTimelineItem,
    toggleTimelineItemFixed,
    applyTimelineAlternative,
  } = createDemoTimelineCommands({
    moveDemoReferences,
    activeDay,
    demoActiveTrip,
    timelineItems,
    setTimelineItems,
    timelineAlternatives,
    setTimelineAlternatives,
    itineraryBudgetLinks,
  });

  function saveDemoRecord(key, form, editingId, meta = {}) {
    if (!(form.title || form.name || "").trim() || (meta.tripId && meta.tripId !== demoActiveTrip.id)) return { ok: false };
    if (editingId && !support[key].some((item) => item.id === editingId)) return { ok: false };
    const id = editingId || demoId(`demo-${key}`);
    const record = { ...form, updated_at: new Date().toISOString() };
    setSupportField(key, (current) => editingId
      ? current.map((item) => item.id === editingId ? { ...item, ...record } : item)
      : [...current, { ...record, id, completed: false }]);
    return { ok: true, id };
  }

  return (
    <Shell appLayout collapsed={isDemoSidebarCollapsed}>
      <aside className={`sidebar demo-sidebar${isDemoSidebarCollapsed ? " collapsed" : ""}`}>
        <div className="brand">
          <button
            className="brand-mark"
            type="button"
            title={isDemoSidebarCollapsed ? "展開 Demo 側欄" : "回到登入介面"}
            aria-label={isDemoSidebarCollapsed ? "展開 Demo 側欄" : "回到登入介面"}
            onClick={() => {
              if (isDemoSidebarCollapsed) {
                setIsDemoSidebarCollapsed(false);
                return;
              }
              returnToLogin();
            }}
          >
            <span className="brand-logo-text">TP</span>
            {isDemoSidebarCollapsed ? (
              <PanelLeftOpen className="brand-logo-action" size={22} strokeWidth={2.2} aria-hidden="true" />
            ) : null}
          </button>
          <div className="brand-copy">
            <h1>旅程工房</h1>
            <p>Travel Studio</p>
          </div>
          <button
            className="mini-button sidebar-toggle"
            type="button"
            title={isDemoSidebarCollapsed ? "展開側欄" : "收合側欄"}
            aria-label={isDemoSidebarCollapsed ? "展開側欄" : "收合側欄"}
            aria-expanded={!isDemoSidebarCollapsed}
            onClick={() => setIsDemoSidebarCollapsed((value) => !value)}
          >
            <PanelLeftClose size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
        <nav className="section-nav" aria-label="Demo 導覽">
          {desktopNavItems.map((navItem) => {
            const section = navItem.id;
            const Icon = navItem ? desktopNavIcons[navItem.id] : null;
            return (
              <button
                className={`section-nav-button${activeSection === section ? " active" : ""}`}
                key={section}
                type="button"
                title={navItem.label}
                aria-label={navItem.label}
                aria-current={activeSection === section ? "page" : undefined}
                onClick={() => changeSection(section)}
              >
                <span className="section-nav-icon" aria-hidden="true">
                  {Icon ? <Icon size={15} strokeWidth={2.2} /> : navItem?.shortLabel}
                </span>
                <span className="nav-label">{navItem.label}</span>
              </button>
            );
          })}
        </nav>
        <SidebarTripSection
          activeTripId={demoActiveTrip.id}
          collapsed={isDemoSidebarCollapsed}
          createDisabled
          createTitle="Demo 模式不支援新增旅程"
          flyoutId="demo-sidebar-trips-flyout"
          headingId="demo-sidebar-trips-title"
          isFlyoutOpen={isDemoSidebarTripMenuOpen}
          onCloseFlyout={() => setIsDemoSidebarTripMenuOpen(false)}
          onCreate={() => {}}
          onSelect={changeDemoTrip}
          onToggleFlyout={() => setIsDemoSidebarTripMenuOpen((value) => !value)}
          trips={demoTrips.map((trip) => ({
            ...trip,
            membership: { role: "owner", status: "approved" },
          }))}
        />
        <div className="user-box demo-login-return">
          <button
            className="user-box-card"
            type="button"
            title="回到登入介面"
            aria-label="Return to login"
            onClick={returnToLogin}
          >
            <span className="user-avatar" aria-hidden="true">
              <LogIn size={17} strokeWidth={2.1} />
            </span>
            <span className="user-account">
              <strong className="nav-label">回到登入</strong>
              <span className="user-email nav-label">{showOverview ? "Demo 資料不會永久保存" : "Click to return to login"}</span>
            </span>
          </button>
        </div>
      </aside>
      <main className={`workspace demo-workspace${showOverview ? " overview-workspace" : ""}`}>
        <TripHeader
          activeSection={activeSection}
          overview={showOverview}
          overviewCover={showOverview && hasKyotoDestination(demoActiveTrip)}
          trip={demoActiveTrip}
          members={demoMembers}
          days={days}
          dateChangePreviewData={tripDateChangePreviewData}
          demoNotice="Demo Mode 資料不會永久保存。"
          demoStage={activeSection === "budget" || activeSection === "settlement" ? demoStage : undefined}
          canShare={false}
          canEditTrip
          canOpenMembers
          onDelete={() => {}}
          onExport={() => {}}
          onInvite={() => setIsDemoMembersDialogOpen(true)}
          onOpenMembers={() => setIsDemoMembersDialogOpen(true)}
          onShare={() => {}}
          onUpdateTrip={(patch) => {
            setDemoActiveTrip((current) => ({ ...current, ...patch }));
            return { ok: true };
          }}
          onUpdateTripDateRange={updateDemoTripDateRange}
        />
        {activeSection === "today" && (showOverview ? (
          <TripOverview trip={demoActiveTrip} days={days} itemsByDay={itemsByDay} expenseGraph={finance.expenseGraph}
            accommodations={accommodations} todoItems={todoItems} luggageItems={luggageItems}
            sharedLuggageItems={sharedLuggageItems} currentUserId="demo-peter" onSectionChange={changeSection}
            canEditTodos canEditLuggage onToggleTodo={toggleDemoTodo}
            onTogglePersonal={toggleDemoPersonal} onUpdateShared={updateDemoShared}
            onStay={viewStay} onDay={async day => {
              if (await changeSection("timeline")) selectTimelineDay(day);
            }} demo />
        ) : (
          <TodayMode canEdit dayIndex={tripTodayIndex(demoActiveTrip)} days={days} trip={demoActiveTrip}
            items={itemsByDay[tripTodayIndex(demoActiveTrip)] || []} packItems={[]}
            onGoBudget={() => changeSection("budget")} onGoTimeline={() => changeSection("timeline")} />
        ))}
        {new URLSearchParams(window.location.search).get("budgetTools") === "1" && (activeSection === "budget" || activeSection === "settlement") ? <div className="demo-budget-controls">
          <div className="demo-budget-scenario"><span>Demo 情境</span><MenuSelect label="Demo 情境" value={demoScenario} onValueChange={(value)=>void changeDemoScenario(value)} options={[{value:"live",label:"依目前日期"},{value:"planning",label:"行前規劃"},{value:"traveling",label:"行程中"},{value:"settled",label:"旅程結算"}]} /></div>
          <span>{demoMembers.length} 位成員 · {budgetItems.length} 筆預算</span>
          <button className="ghost-button compact" type="button" onClick={() => void resetDemoBudget()}>重設預算案例</button>
        </div> : null}
        {activeSection === "timeline" ? (
          <>
            <div className={`timeline-top-row${isRouteLayoutCollapsed ? " route-collapsed" : ""}`} style={panelResize.style} data-panel-hidden={panelResize.panelHidden || undefined}>
              <DayTabs
                activeDay={activeDay}
                boardRef={isRouteLayoutCollapsed ? dayBoardNavigation.boardRef : undefined}
                dayPrefix="第"
                daySuffix="天"
                days={days}
                layoutMode={isRouteLayoutCollapsed ? "collapsed" : "expanded"}
                onActiveDay={selectTimelineDay}
              />
              <SavedToggle board={saved}/>
              <button
                className="ghost-button compact timeline-map-toggle"
                type="button"
                title={isRouteCollapsed ? "顯示地圖" : "隱藏地圖"}
                aria-label={isRouteCollapsed ? "顯示地圖" : "隱藏地圖"}
                onClick={toggleRouteMapWithAddLocationCleanup}
              >
                {isRouteCollapsed ? (
                  <MapIcon size={18} strokeWidth={2.2} aria-hidden="true" />
                ) : (
                  <PanelRightClose size={18} strokeWidth={2.2} aria-hidden="true" />
                )}
              </button>
            </div>
            <SavedContext.Provider value={{
              ...saved,
              DemoMap: KyotoMap,
            }}>
            <div className={`content-grid timeline-workbench${isRouteLayoutCollapsed ? " route-collapsed" : ""}`} style={panelResize.style}>
              {!isRouteLayoutCollapsed && <TimelinePanelResizeHandle handle={panelResize.handle} map />}

              <section id="demo-itinerary-board" className="panel itinerary-panel" ref={dayBoardNavigation.boardRef}
                onClick={clearOnBlankBoardClick}>
                <ItineraryTimeline
                  useDesktopCardLayout={Boolean(panelResize.style)}
                  resizeHandle={isRouteLayoutCollapsed ? panelResize.handle : null}
                  accommodations={accommodations} onViewStay={viewStay} onSetStay={setDemoStayLink}
                  stayDate={days[activeDay] && dateToInputValue(days[activeDay])} jumpToCard={jumpToCard}
                  activeDay={activeDay}
                  onMoveBetweenDays={moveBetweenDays}
                  itemsByDay={itemsByDay}
                  activeTrip={demoActiveTrip}
                  alternativesByItem={alternativesByItem}
                  budgetsByItem={budgetsByItem}
                  canEdit
                  currentUserId="demo-peter"
                  dayItems={dayItems}
                  dayDateLabel={days[activeDay] ? formatDate(days[activeDay]) : ""}
                  dayLabel={days[activeDay] ? `第 ${activeDay + 1} 天 / ${formatDate(days[activeDay])}` : ""}
                  dayTitle={`DAY ${activeDay + 1}`}
                  disableDraftAutosave
                  focusedItemId={focusedItemId}
                  {...mapPointPicker}
                  canPickMapPoint={false}
                  headingEyebrow="行程"
                  members={demoMembers}
                  onApplyAlternative={applyTimelineAlternative}
                  onConfirmTransportWarning={confirmTimelineTransportWarning}
                  onDeleteAlternative={deleteTimelineAlternative}
                  onDeleteItem={deleteTimelineItem}
                  onFocusItem={setFocusedItemId}
                  onReorderDestinationPackages={reorderTimelineDestinationPackages}
                  onReorderUntimedVisit={reorderTimelineUntimedVisit}
                  onSaveAlternative={saveTimelineAlternative}
                  onSaveItem={saveTimelineItem}
                  onToggleItemFixed={toggleTimelineItemFixed}
                  restoreDrafts={false}
                  useEditLocks={false}
                >
                {isRouteLayoutCollapsed ? (
                  <MultiDayTimelineColumns
                    desktop={Boolean(panelResize.style)}
                    accommodations={accommodations}
                    activeDay={activeDay}
                    alternativesByItem={alternativesByItem}
                    budgetsByItem={budgetsByItem}
                    days={days}
                    itemsByDay={itemsByDay}
                    onActiveDay={selectTimelineDay}
                    onFocusItem={setFocusedItemId}
                  />
              ) : null}
                </ItineraryTimeline>
              </section>
              {isRouteCollapsed ? null : (
                <aside className="side-panels" ref={sidePanelsRef}>
                  <RoutePanel
                    dayItems={dayItems}
                    focusedItemId={focusedItemId}
                    {...mapPointPicker}
                    itineraryPanelHidden={panelResize.panelHidden}
                    fullMapAdd={{ enabled: panelResize.panelHidden, onClick: mapPointPicker.onStartMapAddLocation }}
                    headingEyebrow="路線"
                    mode="demo"
                    viewportKey={`demo-day:${activeDay}`}
                    onFocusItem={focusItem}
                  />
                </aside>
              )}
              <SavedBoard key={saved.scope}/>
            </div>
            </SavedContext.Provider>
          </>
        ) : null}
        {activeSection === "budget" ? (
          <ExpenseWorkspace key={demoExpenseServices[demoActiveTrip.id].instanceId} demo activeTrip={demoActiveTrip} demoStage={demoStage}
            metadataSnapshot={finance} expenseService={demoExpenseServices[demoActiveTrip.id]}
            onExpenseSnapshot={data=>setDemoExpenseSnapshots(current=>({...current,[data.tripId]:data}))}
            canEdit currentUserId="demo-peter" services={budgetEditorServices}/>

        ) : null}
        {activeSection === "accommodation" ? <AccommodationPanel
          stayTarget={stayTarget} items={timelineItems.filter(item => item.trip_id === demoActiveTrip.id)} days={days} onViewCard={viewLinkedCard}
          activeTrip={demoActiveTrip} trip={demoActiveTrip} accommodations={accommodations} attachments={[]}
          expenseGraph={finance.expenseGraph} expenseGraphEditable
          canEdit currentUserId="demo-peter" disableDraftAutosave useEditLocks={false} restoreDrafts={false} enableAttachments={false} enableStayPreview
          onSave={(form, id, meta) => saveDemoRecord("accommodations", form, id, meta)}
          onSwap={swapDemoStays}
          onDelete={(id) => setAccommodations((current) => current.filter((item) => item.id !== id))}
        /> : null}
        {activeSection === "todo" ? <TodoGuidePanel
          activeTrip={demoActiveTrip} canEdit currentUserId="demo-peter" members={demoMembers} todoItems={todoItems} guideItems={guideItems}
          disableDraftAutosave useEditLocks={false} restoreDrafts={false}
          onSaveTodo={(form, id, meta) => saveDemoRecord("todoItems", form, id, meta)}
          onSaveGuide={(form, id, meta) => saveDemoRecord("guideItems", form, id, meta)}
          onDeleteTodo={(id) => setTodoItems((current) => current.filter((item) => item.id !== id))}
          onDeleteGuide={(id) => { setGuideItems((current) => current.filter((item) => item.id !== id)); setTodoItems((current) => current.map((item) => item.guide_id === id ? { ...item, guide_id: "" } : item)); }}
          onToggleTodo={toggleDemoTodo}
        /> : null}
        {activeSection === "settlement" ? <SettlementPanel expenseGraph={finance.expenseGraph}
          actualExpenses={actualExpenses} actualParticipants={actualParticipants} budgetItems={budgetItems} members={demoMembers} /> : null}
        {activeSection === "luggage" ? (
          <LuggagePanel key={`${demoActiveTrip.id}:demo-peter`}
            activeTrip={demoActiveTrip} activeTab={luggageTab} onTabChange={setLuggageTab}
            canEdit isOwner disableDraftAutosave useEditLocks={false} restoreDrafts={false}
            currentUserId="demo-peter"
            luggageItems={luggageItems}
            members={demoMembers}
            sharedLuggageItems={sharedLuggageItems}
            onDeletePersonal={(id, item) => mutateDemoLuggage("personal", "delete", {}, id, { tripId: item.trip_id, baseUpdatedAt: item.updated_at })}
            onDeleteShared={(id, item) => mutateDemoLuggage("shared", "delete", {}, id, { tripId: item.trip_id, baseUpdatedAt: item.updated_at })}
            onSavePersonal={savePersonalLuggage}
            onSaveShared={saveSharedLuggage}
            onAssign={assignDemoLuggage}
            onPrivatize={privatizeDemoLuggage}
            onReorder={reorderDemoLuggage}
            onTogglePersonal={toggleDemoPersonal}
            onUpdateShared={updateDemoShared}
          />
        ) : null}
      </main>
      <nav className="bottom-nav" aria-label="Demo 手機導覽">
        {["timeline", "budget", "luggage", "settlement"].map((section) => (
          <button
            className={`bottom-nav-button${activeSection === section ? " active" : ""}`}
            key={section}
            type="button"
            onClick={() => changeSection(section)}
          >
            {demoSectionLabel(section)}
          </button>
        ))}
      </nav>
      <ActiveEditorGuardDialog />
      {demoDialog}
      {isDemoMembersDialogOpen ? (
        <MembersInviteDialog
          canManageMembers={false}
          currentRole="owner"
          currentUserId="demo-peter"
          isTripDateLocked={false}
          members={demoMembers}
          onApprove={() => {}}
          onClose={() => setIsDemoMembersDialogOpen(false)}
          onCreateInvite={() => ({ ok: false, message: "Demo 不會產生正式邀請連結。" })}
          onReject={() => {}}
          onRemoveMember={() => {}}
          onUpdateRole={() => {}}
        />
      ) : null}
    </Shell>
  );
}
