import { useMemo, useRef, useState } from "react";
import { ArrowRight, Bed, ClipboardCheck, Luggage, Route } from "lucide-react";
import { desktopNavIcons } from "../../app/navigation.js";
import { money } from "../../lib/budgetFinance.js";
import { isBudgetComplete } from "../../lib/budgetLifecycleValues.js";
import { expenseModels } from "../../lib/expenseSnapshot.js";
import { dateToInputValue } from "../../lib/displayFormat.js";
import { bookingStatuses, isScheduledStay, stayNightCount } from "../../features/stays/stayReferences.js";
import { expenseDisplayRows } from "../budget/ExpensePresentation.jsx";
import { categoryColor } from "../budget/ExpenseWorkspaceParts.jsx";
import PreparationList from "./PreparationList.jsx";
import OverviewRouteMap from "./OverviewRouteMap.jsx";
import "./trip-overview.css";

export function hasKyotoDestination(trip) {
  return /京都|kyoto/i.test([trip?.destination_city, trip?.destination].filter(Boolean).join(" "));
}

function PanelHeading({ icon: Icon, title, onOpen, action = "查看", detail }) {
  return <header className="overview-panel-heading">
    <h2><Icon size={17} aria-hidden="true" />{title}</h2>
    {detail && <span className="overview-panel-detail">{detail}</span>}
    <button className="overview-open" type="button" aria-label={action === "查看" ? `查看${title}` : action} onClick={onOpen}>
      {action}<ArrowRight size={13} aria-hidden="true" />
    </button>
  </header>;
}

function BudgetAmount({ label, value }) {
  return <div className="overview-budget-value">
    <span>{label}</span>
    <strong title={value == null ? undefined : `NT$ ${money(value)}`}>
      {value == null ? "—" : <><small>NT$</small>{" "}{money(value)}</>}
    </strong>
  </div>;
}

function BudgetOverview({ graph, currentUserId, onOpen }) {
  const [scope, setScope] = useState("個人");
  const [highlight, setHighlight] = useState(null);
  const personal = scope === "個人";
  const rows = useMemo(() => graph
    ? expenseDisplayRows(expenseModels(graph), "budget").filter(isBudgetComplete)
    : null, [graph]);
  const budget = useMemo(() => {
    if (!rows) return null;
    const totals = new Map();
    let total = 0;
    for (const row of rows) {
      if (personal && !row.allocations) {
        if (!row.participantIds.length || row.participantIds.includes(currentUserId)) return null;
        continue;
      }
      const amount = personal ? (row.allocations[currentUserId] ?? 0) : Number(row.twd_amount || 0);
      total += amount;
      if (amount > 0) totals.set(row.category, (totals.get(row.category) || 0) + amount);
    }
    let cursor = 0;
    const categories = [...totals].sort((a, b) => b[1] - a[1]).map(([name, amount]) => {
      const start = cursor / total * 100;
      cursor += amount;
      const share = amount / total * 100;
      // The SVG circles rotate a quarter turn to put the first slice at noon.
      const angle = (start + share / 2) * Math.PI / 50;
      return { name, color: categoryColor(name), amount, percent: Math.round(share), start, share,
        shift: `translate(${Math.cos(angle) * 5}px, ${Math.sin(angle) * 5}px)` };
    });
    return { total, categories };
  }, [rows, currentUserId, personal]);
  const largest = budget?.categories[0];
  const active = budget?.categories.find(category => category.name === highlight);
  const emptyLabel = !rows ? "預算資料尚未載入" : budget ? "尚無分類金額" : "分攤資料尚未齊全";
  function categoryEvents(name) {
    return {
      onMouseEnter: () => setHighlight(name),
      onMouseLeave: () => setHighlight(null),
      "data-muted": active && active.name !== name ? true : undefined,
    };
  }
  return <section className="overview-panel overview-budget">
    <PanelHeading icon={desktopNavIcons.budget} title="預算概覽" onOpen={onOpen} detail={
      <span className="overview-budget-scope" role="group" aria-label="預算範圍">
        {["個人", "全旅程"].map(option => (
          <button type="button" key={option} aria-pressed={scope === option} onClick={() => {
            setHighlight(null);
            setScope(option);
          }}>
            {option}
          </button>
        ))}
      </span>
    } />
    <div className="overview-budget-body">
      <div className="overview-donut">
        {largest && <svg viewBox="0 0 188 188" aria-hidden="true">
          {budget.categories.map(({ name, color, start, share, shift }) => {
            const gap = budget.categories.length === 1 ? 0 : Math.min(.37, share / 3);
            return <g key={name} {...categoryEvents(name)}>
              <circle cx="94" cy="94" r="83.5" pathLength="100" stroke={color}
                strokeDasharray={`${share - gap} 100`} strokeDashoffset={-start - gap / 2}
                style={{ transform: active?.name === name ? shift : undefined }} />
              <circle cx="94" cy="94" r="83.5" pathLength="100" stroke="transparent"
                strokeDasharray={`${share} 100`} strokeDashoffset={-start} />
            </g>;
          })}
        </svg>}
        <div className="overview-budget-value">
          {active ? <>
            <span>{active.name}・{active.percent}%</span>
            <strong className="overview-donut-amount">NT$ {money(active.amount)}</strong>
          </> : <>
            <span>最高支出類別</span>
            <strong>{largest ? `${largest.name} ${largest.percent}%` : "—"}</strong>
          </>}
        </div>
      </div>
      <div className="overview-budget-data">
        <BudgetAmount label={personal ? "個人預估支出" : "全旅程預估總額"} value={budget?.total} />
        {budget?.categories.length ? <ul className="overview-legend" aria-label="預算分類占比與金額（新台幣）">
          {budget.categories.map(({ name, color, amount, percent }) => (
            <li className="overview-legend-row" key={name} tabIndex={0} {...categoryEvents(name)}
              onFocus={() => setHighlight(name)} onBlur={() => setHighlight(null)}>
              <span className="overview-legend-category"><i style={{ backgroundColor: color }} aria-hidden="true" />{name}</span>
              <b className="overview-legend-percent">{percent}%</b>
              <span className="overview-legend-dot" aria-hidden="true" />
              <span className="overview-legend-amount">{money(amount)}</span>
            </li>
          ))}
        </ul> : <span className="overview-legend-empty">{emptyLabel}</span>}
      </div>
    </div>
  </section>;
}

function StayStrip({ children }) {
  const drag = useRef(null);
  function start(event) {
    drag.current = null;
    const strip = event.currentTarget;
    if (event.pointerType !== "mouse" || event.button !== 0 || strip.scrollWidth <= strip.clientWidth) return;
    // Keep ordinary clicks targeted at the original stay, even with pointer capture.
    event.target.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, left: strip.scrollLeft };
  }
  function move(event) {
    const state = drag.current;
    if (state?.id !== event.pointerId || !(event.buttons & 1)) return;
    const delta = event.clientX - state.x;
    if (!state.moved && Math.abs(delta) < 5) return;
    state.moved = true;
    event.currentTarget.dataset.dragging = "true";
    event.currentTarget.scrollLeft = state.left - delta;
  }
  function finish(event) {
    if (drag.current?.id !== event.pointerId) return;
    delete event.currentTarget.dataset.dragging;
    drag.current.id = null;
  }
  function preventDragClick(event) {
    if (event.detail && drag.current?.moved) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  return <div className="overview-stay-scroll" tabIndex={0} role="region" aria-label="住宿日期帶"
    onPointerDown={start} onPointerMove={move} onLostPointerCapture={finish} onClickCapture={preventDragClick}>
    {children}
  </div>;
}

function StayLabel({ stay, start, end, count }) {
  const format = date => date.slice(5, 10).replace("-", "/");
  return <span className="overview-stay-label">
    <b>{stay ? stay.name : "尚未安排"}</b>
    <span>{format(start)} – {format(end)}<i />{count} 晚
      {stay && <><i />{bookingStatuses[stay.booking_status] || bookingStatuses.unbooked}</>}
    </span>
  </span>;
}

function StayOverview({ dates, accommodations, onOpen, onStay }) {
  const stays = accommodations.filter(isScheduledStay);
  const lastNight = dates.length - 1;
  const nights = dates.slice(0, -1);
  const rows = [];
  const coverage = new Set();
  for (const stay of [...stays].sort((a, b) => (a.check_in_date || "").localeCompare(b.check_in_date || ""))) {
    const start = nights.findIndex(date => date >= stay.check_in_date && date < stay.check_out_date);
    if (start < 0 || !stay.check_in_date || !stay.check_out_date) continue;
    const end = nights.findIndex(date => date >= stay.check_out_date);
    const to = end < 0 ? lastNight : end;
    let lane = rows.findIndex(row => row.at(-1).to <= start);
    if (lane < 0) lane = rows.push([]) - 1;
    rows[lane].push({ stay, from: start, to });
    for (let index = start; index < to; index++) coverage.add(index);
  }
  const gaps = [];
  for (let from = 0; from < lastNight;) {
    if (coverage.has(from)) {
      from++;
      continue;
    }
    let to = from + 1;
    while (to < lastNight && !coverage.has(to)) to++;
    gaps.push({ from, to });
    from = to;
  }
  return <section className="overview-panel overview-stays">
    <PanelHeading icon={Bed} title="住宿安排" onOpen={onOpen}
      detail={dates.length > 1 ? `${stays.length} 間住宿 · ${coverage.size}/${lastNight} 晚` : undefined} />
    {dates.length ? <StayStrip key={dates[0]}>
      <div className="overview-stay-grid" style={{ "--overview-day-count": dates.length }}>
        {dates.map((date, index) => <div className="overview-stay-day" key={date} style={{ gridColumn: index + 1 }}>
          D{index + 1}<b>{date.slice(5).replace("-", "/")}</b>
        </div>)}
        {rows.flatMap((row, lane) => row.map(({ stay, from, to }) => (
          <button className="overview-stay-block" data-booking={stay.booking_status || "unbooked"} key={stay.id}
            data-single={to - from === 1 || undefined}
            style={{ gridArea: `${lane + 2} / ${from + 1} / auto / ${to + 1}` }} type="button"
            onClick={() => onStay(stay.id)} title={stay.name}>
            <StayLabel stay={stay} start={stay.check_in_date} end={stay.check_out_date} count={stayNightCount(stay)} />
          </button>
        )))}
        {gaps.map(({ from, to }) => (
          <span className="overview-stay-block overview-stay-empty" key={dates[from]} style={{ gridArea: `2 / ${from + 1} / auto / ${to + 1}` }}>
            <StayLabel start={dates[from]} end={dates[to]} count={to - from} />
          </span>
        ))}
        <span className="overview-stay-block overview-stay-empty" style={{ gridArea: `2 / ${dates.length}` }}>旅程最後一天</span>
      </div>
    </StayStrip> : <p className="overview-empty">設定旅程日期後顯示住宿安排</p>}
  </section>;
}

export default function TripOverview({
  trip, days, itemsByDay, expenseGraph, accommodations, todoItems, luggageItems, sharedLuggageItems,
  currentUserId, onSectionChange, onDay, onStay, demo = false,
  canEditTodos, canEditLuggage, onToggleTodo, onTogglePersonal, onUpdateShared,
}) {
  const todos = todoItems.map(item => ({
    key: item.id, title: item.title, done: item.completed,
    tag: item.due_date?.slice(5, 10).replace("-", "/"),
    toggle: () => onToggleTodo(item),
  }));
  const bags = [
    ...luggageItems.filter(item => item.trip_id === trip.id && item.owner_id === currentUserId
      && !item.shared_item_id && !item.is_shared_assigned_item).map(item => ({
      key: `personal-${item.id}`, title: item.title, done: item.packed, tag: "個人",
      toggle: () => onTogglePersonal(item),
    })),
    ...sharedLuggageItems.filter(item => item.trip_id === trip.id && item.assigned_to === currentUserId).map(item => ({
      key: `shared-${item.id}`, title: item.title, done: item.packed_by_assignee, tag: "公物", shared: true,
      toggle: () => onUpdateShared(item.id, { packed_by_assignee: !item.packed_by_assignee }, item),
    })),
  ];
  return <section className="trip-overview" aria-label="行前總覽">
    <div className="overview-content">
      <section className="overview-panel overview-map">
        <PanelHeading icon={Route} title="行程概覽" action="查看完整行程" onOpen={() => onSectionChange("timeline")} />
        <div className="overview-map-scene">
          <OverviewRouteMap itemsByDay={itemsByDay} onDay={onDay} demo={demo} kyoto={hasKyotoDestination(trip)} />
        </div>
      </section>
      <div className="overview-side">
        <BudgetOverview key={trip.id} graph={expenseGraph} currentUserId={currentUserId} onOpen={() => onSectionChange("budget")} />
        <div className="overview-secondary">
          <PreparationList key={`todo-${trip.id}`} entries={todos} canEdit={canEditTodos}>
            <PanelHeading icon={ClipboardCheck} title="待辦事項" onOpen={() => onSectionChange("todo")} />
          </PreparationList>
          <PreparationList key={`bags-${trip.id}-${currentUserId}`} entries={bags} luggage canEdit={canEditLuggage}>
            <PanelHeading icon={Luggage} title="行李準備" onOpen={() => onSectionChange("luggage")} />
          </PreparationList>
        </div>
      </div>
    </div>
    <StayOverview dates={days.map(dateToInputValue)} accommodations={accommodations} onStay={onStay}
      onOpen={() => onSectionChange("accommodation")} />
  </section>;
}
