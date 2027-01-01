import AccommodationPanel from "../components/AccommodationPanel.jsx";
import TodoGuidePanel from "../components/TodoGuidePanel.jsx";
import SettlementPanel from "../components/SettlementPanel.jsx";
import TodayMode from "../components/TodayMode.jsx";
import TripOverview from "../components/overview/TripOverview.jsx";
import { dateToInputValue, formatDate } from "../lib/displayFormat.js";
import { getMapProviderConfig } from "../lib/mapProviderConfig.js";
import { useMemo, useState } from "react";
import { LuggagePanel } from "../components/luggage/LuggagePanel.jsx";
import { Map as MapIcon, PanelRightClose } from "lucide-react";
import RoutePanel from "../components/map/RoutePanel.jsx";
import DayTabs from "../components/timeline/DayTabs.jsx";
import useTimelineMapPointPicker from "../components/timeline/useTimelineMapPointPicker.js";
import MultiDayTimelineColumns from "../components/timeline/MultiDayTimelineColumns.jsx";
import { SavedContext, useSavedPlaces } from "../features/savedPlaces/useSavedPlaces.js";
import { SavedBoard, SavedToggle } from "../features/savedPlaces/SavedBoard.jsx";
import { supabase } from "../lib/supabase.js";
import { sortScheduleItems } from "../lib/timelineUntimedOrdering.js";
import { useDayBoardNavigation, useTimelineItemFocus, useTimelineMapTransition } from "../components/timeline/timelineNavigation.js";
import { TimelinePanelResizeHandle, useTimelinePanelResize } from "../components/timeline/TimelinePanelResize.jsx";
import { ItineraryTimeline } from "../components/timeline/ItineraryTimeline.jsx";
import { BudgetPanel } from "../components/budget/BudgetPanel.jsx";

export function TripWorkspace(props) {
  const {
    activeTrip,
    showOverview,
    activeDay,
    activeSection,
    actualExpenses,
    actualParticipants,
    accommodations,
    alternatives,
    attachments,
    budgetItems,
    budgetParticipants,
    budgetSnapshot,
    budgetsByItem,
    onRefreshBudget,
    canEditBudget,
    canEdit,
    dayItems,
    days,
    isOwner,
    items,
    guideItems,
    currentUserId,
    foreignCardSelection,
    foreignDragPresence,
    foreignSameDayDragActive,
    luggageItems,
    luggageTab,
    members,
    packItems,
    routeOverridePointsBySegment = {},
    routeOverrideSaveError = "",
    routeEditCollaboration = {},
    sharedLuggageItems,
    todayDayIndex,
    todayItems,
    todoItems,
    timelineDayTabPresenceByDay,
    onActiveDay,
    packCommands,
    timelineCommands,
    memberCommands,
    stayActions,
    attachmentCommands,
    todoGuideActions,
    luggageCommands,
    onClearCardSelection,
    onClearDragPresence,
    onPublishDragPresence,
    onPublishCardSelection,
    onSaveRouteOverride,
    onRouteEditCollaborationEvent,
    onRouteEditPresenceChange,
    onLuggageTabChange,
    onSectionChange,
  } = props;
  const isTodayMode = activeSection === "today";
  const isBudgetMode = activeSection === "budget";
  const isAccommodationMode = activeSection === "accommodation";
  const isTodoMode = activeSection === "todo";
  const isLuggageMode = activeSection === "luggage";
  const isSettlementMode = activeSection === "settlement";
  const [stayTarget, setStayTarget] = useState(null);
  const [jumpToCard, setJumpToCard] = useState(null);
  async function viewStay(id) {
    if (await onSectionChange("accommodation")) setStayTarget({ id, tripId: activeTrip.id });
  }
  async function viewLinkedCard(item) {
    if (await onSectionChange("timeline")) {
      selectTimelineDay(item.day_index);
      setFocusedItemId(item.id);
      setJumpToCard({ id: item.id });
    }
  }
  const { focusedItemId, setFocusedItemId, focusItem, clearOnBlankBoardClick } = useTimelineItemFocus(
    activeSection === "timeline", onClearCardSelection,
  );
  const { sidePanelsRef, isMapOpening, isRouteCollapsed, isRouteLayoutCollapsed, openRouteMap, toggleRouteMap } = useTimelineMapTransition();
  const alternativesByItem = useMemo(() => {
    const next = {};
    alternatives.forEach((alternative) => {
      next[alternative.itinerary_item_id] = [...(next[alternative.itinerary_item_id] || []), alternative];
    });
    return next;
  }, [alternatives]);
  const itemsByDay = useMemo(
    () => days.map((_, index) => sortScheduleItems(items.filter((item) => item.day_index === index))),
    [days, items],
  );
  const dayBoardNavigation = useDayBoardNavigation(activeDay, isRouteLayoutCollapsed);
  const panelResize = useTimelinePanelResize(isRouteLayoutCollapsed, activeTrip?.id);
  const saved = useSavedPlaces({
    collapsed:isRouteLayoutCollapsed, day:activeDay,
    trip:activeTrip,user:currentUserId,client:supabase,canEdit,reload:props.reloadTimeline,
    onSidebarCollapsedChange:props.onSidebarCollapsedChange,
    enabled:activeSection==="timeline",
  });

  const { mapPointPicker, toggleRouteMapWithAddLocationCleanup } = useTimelineMapPointPicker({
    activeDay,
    activeTripId: activeTrip?.id,
    activeSection,
    canEdit,
    canAddLocationOnMap: getMapProviderConfig({
      providerId: import.meta.env.VITE_MAP_PROVIDER,
      apiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
      enableRealMap: true,
    }).canLoadRealMap,
    isMapOpening,
    isRouteCollapsed,
    isRouteLayoutCollapsed,
    openRouteMap,
    revealMapPanel: panelResize.revealMapPanel,
    sidePanelsRef,
    toggleRouteMap,
  });

  function selectTimelineDay(dayIndex) {
    if (Number(dayIndex) !== Number(activeDay)) setFocusedItemId(null);
    onActiveDay(dayIndex);
    if (isRouteLayoutCollapsed) dayBoardNavigation.scrollToDay(dayIndex);
  }

  return (
    <section className="trip-editor">

      {showOverview ? (
        <TripOverview
          trip={activeTrip}
          days={days}
          itemsByDay={itemsByDay}
          expenseGraph={budgetSnapshot?.expenseGraph}
          accommodations={accommodations}
          todoItems={todoItems}
          luggageItems={luggageItems}
          sharedLuggageItems={sharedLuggageItems}
          currentUserId={currentUserId}
          onSectionChange={onSectionChange}
          canEditTodos={canEdit}
          canEditLuggage={members.some(member => member.user_id === currentUserId && member.status === "approved")}
          onToggleTodo={todoGuideActions.toggleTodo}
          onTogglePersonal={luggageCommands.toggleLuggageItem}
          onUpdateShared={luggageCommands.updateSharedLuggageItem}
          onStay={viewStay}
          onDay={async day => {
            if (await onSectionChange("timeline")) selectTimelineDay(day);
          }}
        />
      ) : isTodayMode ? (
        <TodayMode
          canEdit={canEdit}
          dayIndex={todayDayIndex}
          days={days}
          items={todayItems}
          packItems={packItems}
          trip={activeTrip}
          onGoBudget={() => onSectionChange("budget")}
          onGoTimeline={async () => {
            if (await onSectionChange("timeline")) selectTimelineDay(todayDayIndex);
          }}
        />
      ) : null}

      {isTodayMode || isBudgetMode || isAccommodationMode || isTodoMode || isLuggageMode || isSettlementMode ? null : (
        <div className={`timeline-top-row${isRouteLayoutCollapsed ? " route-collapsed" : ""}`} style={panelResize.style} data-panel-hidden={panelResize.panelHidden || undefined}>
          <DayTabs
            activeDay={activeDay}
            boardRef={isRouteLayoutCollapsed ? dayBoardNavigation.boardRef : undefined}
            days={days}
            layoutMode={isRouteLayoutCollapsed ? "collapsed" : "expanded"}
            onActiveDay={selectTimelineDay}
            dayTabPresenceByDay={timelineDayTabPresenceByDay}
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
      )}

      <div className={isBudgetMode ? "" : "hidden-section"}>
        <BudgetPanel
          workspaceActive={isBudgetMode}
          activeTrip={activeTrip}
          metadataSnapshot={budgetSnapshot}
          onRefreshBudget={onRefreshBudget}
          canEdit={canEditBudget ?? canEdit}
          members={members}
          currentUserId={currentUserId}
        />
      </div>

      <div className={isAccommodationMode ? "" : "hidden-section"}>
        <AccommodationPanel
          stayTarget={stayTarget} items={items} days={days} onViewCard={viewLinkedCard}
          activeTrip={activeTrip}
          accommodations={accommodations}
          attachments={attachments}
          expenseGraph={budgetSnapshot?.expenseGraph}
          expenseGraphEditable={budgetSnapshot?.expenseVerified === true}
          canEdit={canEdit}
          currentUserId={currentUserId}
          trip={activeTrip}
          onDeleteAttachment={attachmentCommands.deleteAttachment}
          onDelete={stayActions.deleteAccommodation}
          onOpenAttachment={attachmentCommands.openAttachment}
          onSave={stayActions.saveAccommodation}
          onSwap={stayActions.swapAccommodations}
          enableStayPreview
          restoreDrafts={isAccommodationMode}
        />
      </div>

      <div className={isTodoMode ? "" : "hidden-section"}>
        <TodoGuidePanel
          activeTrip={activeTrip}
          canEdit={canEdit}
          currentUserId={currentUserId}
          guideItems={guideItems}
          members={members}
          todoItems={todoItems}
          onDeleteGuide={todoGuideActions.deleteGuide}
          onDeleteTodo={todoGuideActions.deleteTodo}
          onSaveGuide={todoGuideActions.saveGuide}
          onSaveTodo={todoGuideActions.saveTodo}
          onToggleTodo={todoGuideActions.toggleTodo}
          restoreDrafts={isTodoMode}
        />
      </div>

      <div className={isLuggageMode ? "" : "hidden-section"}>
        <LuggagePanel key={`${activeTrip.id}:${currentUserId}`}
          activeTrip={activeTrip}
          activeTab={luggageTab}
          canEdit={members.some(member => member.user_id === currentUserId && member.status === "approved")}
          currentUserId={currentUserId}
          isOwner={activeTrip.owner_id === currentUserId}
          luggageItems={luggageItems}
          members={members}
          restoreDrafts={isLuggageMode}
          sharedLuggageItems={sharedLuggageItems}
          onDeletePersonal={luggageCommands.deleteLuggageItem}
          onDeleteShared={luggageCommands.deleteSharedLuggageItem}
          onSavePersonal={luggageCommands.saveLuggageItem}
          onSaveShared={luggageCommands.saveSharedLuggageItem}
          onAssign={luggageCommands.assignTripLuggage}
          onPrivatize={luggageCommands.privatizeTripLuggage}
          onReorder={luggageCommands.reorderTripLuggage}
          onTabChange={onLuggageTabChange}
          onTogglePersonal={luggageCommands.toggleLuggageItem}
          onUpdateShared={luggageCommands.updateSharedLuggageItem}
        />
      </div>

      <div className={isSettlementMode ? "" : "hidden-section"}>
        <SettlementPanel
          activeTrip={activeTrip}
          expenseGraph={budgetSnapshot?.expenseGraph}
          actualExpenses={actualExpenses}
          actualParticipants={actualParticipants}
          budgetItems={budgetItems}
          members={members}
        />
      </div>

      <SavedContext.Provider value={saved}>
      <div
        className={`content-grid timeline-workbench${isRouteLayoutCollapsed ? " route-collapsed" : ""}${
          isTodayMode || isBudgetMode || isAccommodationMode || isTodoMode || isLuggageMode || isSettlementMode
            ? " hidden-section"
            : ""
        }`} style={panelResize.style}
      >
        {!isRouteLayoutCollapsed && <TimelinePanelResizeHandle handle={panelResize.handle} map />}

        <section id="formal-itinerary-board" className="panel itinerary-panel" ref={dayBoardNavigation.boardRef}
          onClick={clearOnBlankBoardClick}>
          <ItineraryTimeline
                  useDesktopCardLayout={Boolean(panelResize.style)}
                  resizeHandle={isRouteLayoutCollapsed ? panelResize.handle : null}
                  accommodations={accommodations} onViewStay={viewStay} onSetStay={stayActions.setItineraryStay}
                  stayDate={days[activeDay] && dateToInputValue(days[activeDay])} jumpToCard={jumpToCard}
                activeTrip={activeTrip}
                activeDay={activeDay}
                alternativesByItem={alternativesByItem}
                budgetsByItem={budgetsByItem}
                canEdit={canEdit}
                currentUserId={currentUserId}
                foreignCardSelection={foreignCardSelection}
                foreignDrags={props.foreignDrags}
                onMoveBetweenDays={activeSection === "timeline" ? timelineCommands.moveBetweenDays : null}
                itemsByDay={itemsByDay}
                foreignDragPresence={foreignDragPresence}
                foreignSameDayDragActive={foreignSameDayDragActive}
                members={members}
                dayItems={dayItems}
                dayDateLabel={days[activeDay] ? formatDate(days[activeDay]) : ""}
                dayLabel={days[activeDay] ? `Day ${activeDay + 1} · ${formatDate(days[activeDay])}` : ""}
                dayTitle={`DAY ${activeDay + 1}`}
                focusedItemId={focusedItemId}
                {...mapPointPicker}
                onApplyAlternative={timelineCommands.applyAlternative}
                onClearDragPresence={onClearDragPresence}
                onConfirmTransportWarning={timelineCommands.confirmTransportWarning}
                onDeleteAlternative={timelineCommands.deleteAlternative}
                onDeleteItem={timelineCommands.deleteItem}
                onClearCardSelection={onClearCardSelection}
                onFocusItem={setFocusedItemId}
                onPublishCardSelection={onPublishCardSelection}
                onPublishDragPresence={onPublishDragPresence}
                onReorderDestinationPackages={timelineCommands.reorderDestinationPackages}
                onReorderUntimedVisit={timelineCommands.reorderUntimedVisit}
                onSaveAlternative={timelineCommands.saveAlternative}
                onSaveItem={timelineCommands.saveItem}
                onToggleItemFixed={timelineCommands.toggleItemFixed}
                restoreDrafts={activeSection === "timeline"}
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
                  dayBoardPresenceByDay={timelineDayTabPresenceByDay}
                  onActiveDay={selectTimelineDay}
                  onFocusItem={setFocusedItemId}
                />
              ) : null}
          </ItineraryTimeline>
            </section>

            {isRouteCollapsed ? null : (
              <aside className="side-panels" ref={sidePanelsRef}>
                <RoutePanel key={saved.scope}
                  dayItems={dayItems}
                  focusedItemId={focusedItemId}
                  {...mapPointPicker}
                  itineraryPanelHidden={panelResize.panelHidden}
                  fullMapAdd={canEdit && !foreignSameDayDragActive && mapPointPicker.onStartMapAddLocation
                    ? { enabled: panelResize.panelHidden, onClick: mapPointPicker.onStartMapAddLocation }
                    : undefined}
                  mode="formal"
                  routeOverridePointsBySegment={routeOverridePointsBySegment}
                  routeOverrideSaveError={routeOverrideSaveError}
                  routeEditCollaboration={routeEditCollaboration}
                  viewportKey={`formal-day:${activeDay}`}
                  onFocusItem={focusItem}
                  onRouteOverrideChange={onSaveRouteOverride}
                  onRouteEditCollaborationEvent={onRouteEditCollaborationEvent}
                  onRouteEditPresenceChange={onRouteEditPresenceChange}
                />
              </aside>
            )}
        <SavedBoard key={saved.scope}/>
      </div>
      </SavedContext.Provider>
    </section>
  );
}
