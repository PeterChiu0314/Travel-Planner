import {Fragment,useContext,useLayoutEffect,useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {BedDouble,Bookmark,BusFront,ChevronDown,ChevronRight,GripVertical,Landmark,MapPinPlus,Star,StickyNote,Trash2,Utensils,X} from "lucide-react";
import {DndContext,DragOverlay,PointerSensor,useSensor,useSensors,useDraggable} from "@dnd-kit/core";
import {timelineTypeLabels as labels} from "../../lib/timelineTypeStyles.js";
import {SavedContext} from "./useSavedPlaces.js";
import "./saved.css";

const categoryIcons = {
  attraction: Landmark,
  food: Utensils,
  hotel: BedDouble,
  note: StickyNote,
  transport: BusFront,
};

export function SavedToggle({board}) {
  return <button type="button" className="ghost-button compact timeline-map-toggle saved-toggle"
    aria-label="景點收藏" title="景點收藏" aria-expanded={board.open} onClick={()=>board.change({open:!board.open})}>
    <Bookmark size={18} fill={board.open?"currentColor":"none"}/>
  </button>;
}

function CategoryRow({type, count}) {
  const b = useContext(SavedContext);
  const CategoryIcon = categoryIcons[type];
  const folded = Boolean(b.folded[type]);
  return <div data-saved-id={type} data-type={type}
    className="saved-row group">
    <button type="button" aria-expanded={!folded}
      onClick={() => b.change({folded: {...b.folded, [type]: !folded}})}>
      {b.collapsed && CategoryIcon
        ? <CategoryIcon className="saved-category-icon" size={17} aria-hidden="true"/>
        : <span className="saved-category-dot"/>}
      {labels[type]}<small>{count}</small>
      {folded ? <ChevronRight size={16}/> : <ChevronDown size={16}/>}
    </button>
  </div>;
}

function PlaceRow({place, concealed}) {
  const b=useContext(SavedContext);
  const {key:id, displayName:name, type}=place;
  const active=b.selected===place;
  const {setNodeRef,setActivatorNodeRef,listeners,attributes,isDragging}=useDraggable({id,disabled:!b.canEdit||b.busy});
  const row = useRef(null);
  useEffect(()=>{if(active) row.current?.scrollIntoView({block:"nearest"});},[active]);
  return <div ref={node => {row.current = node; setNodeRef(node);}} data-saved-id={id} data-type={type}
    className={"saved-row"+(active?" selected":"")+(concealed?" saved-row-concealed":"")+(isDragging?" dragging":"")}>
    {b.canEdit && <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={"拖曳"+name} className="saved-grip">
      <GripVertical size={15}/>
      {b.collapsed && <span className="saved-name" title={name}>{name}</span>}
    </button>}
      {b.collapsed ? (!b.canEdit && <span className="saved-name" title={name}>{name}</span>) :
        <button type="button" title={name} disabled={b.blocked} className="saved-name" onClick={()=>b.focus(place)}>{name}</button>}
      {b.canEdit && <button type="button" className="saved-delete" aria-label={"刪除"+name} disabled={b.busy} onClick={()=>b.remove(place)}><Trash2 size={15}/></button>}
  </div>;
}

function PlacePreview({place}) {
  return <span className="saved-place-preview" aria-hidden="true">
    <GripVertical size={15}/>
    <span>{place.displayName}</span>
  </span>;
}

export function SavedBoard({onDock}) {
  const b=useContext(SavedContext);
  const [drag,setDrag]=useState(null);
  const [target,setTarget]=useState(null);
  const [dropDay, setDropDay] = useState(null);
  const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}));
  const place=b.places.find(p=>p.key===drag);
  const dragRevision=useRef(null);
  const [previewSize, setPreviewSize] = useState(null);
  const listRef = useRef(null);
  const rowPositions = useRef(new Map());
  const layoutAnimations = useRef(new Map());
  useLayoutEffect(() => {
    const list = listRef.current;
    const previous = rowPositions.current;
    const animations = layoutAnimations.current;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const positions = new Map();

    for (const row of list?.querySelectorAll(".saved-row:not(.saved-row-concealed)") ?? []) {
      const id = row.dataset.savedId;
      const y = row.offsetTop;
      positions.set(id, y);
      if (!drag || reducedMotion || !previous.has(id) || previous.get(id) === y) continue;
      const running = animations.get(id);
      const progress = running?.animation.effect.getComputedTiming().progress ?? 1;
      const delta = previous.get(id) - y + (running?.delta ?? 0) * (1 - progress);
      running?.animation.cancel();
      const animation = row.animate(
        [{transform:`translateY(${delta}px)`}, {transform:"translateY(0)"}],
        {duration:200, easing:"cubic-bezier(.22,.68,0,1)"},
      );
      animations.set(id, {animation, delta});
      animation.onfinish = () => animations.delete(id);
    }
    rowPositions.current = positions;
  });
  useLayoutEffect(() => () => {
    for (const {animation} of layoutAnimations.current.values()) animation.cancel();
    layoutAnimations.current.clear();
  }, []);
  const {open, collapsed, change} = b;
  useLayoutEffect(() => {
    if (!collapsed || !open || !onDock) return;
    onDock(() => () => change({open:false}));
    return () => onDock(null);
  }, [collapsed, open, change, onDock]);
  function hit({activatorEvent,delta}){
    const x = activatorEvent.clientX + delta.x;
    const y = activatorEvent.clientY + delta.y;
    const element = document.elementFromPoint(x,y);
    const day = collapsed && element?.closest(".itinerary-panel [data-day-index]");
    let slot = null;
    if (listRef.current?.contains(element)) {
      const insertion = element.closest(".saved-insertion");
      const row = element.closest("[data-saved-id]");
      if (insertion) {
        slot = target;
      } else if (row && row.dataset.savedId !== drag) {
        const {savedId:id, type} = row.dataset;
        const {top,height} = row.getBoundingClientRect();
        const edge = id === type ? "end" : y > top + height / 2 ? "after" : "before";
        slot = {id, type, edge};
      }
    }
    return {slot,day,x,y};
  }
  function stop(){
    setDropDay(null);
    setDrag(null);
    setTarget(null);
  }
  function finish(){
    const slot = target;
    const day = dropDay;
    stop();
    if (!place || dragRevision.current !== b.revision) return;
    if (day) return b.remove(place,Number(day.dataset.dayIndex));
    if (!slot) return;
    const next = b.places.filter(p=>p.key!==drag);
    const index = next.findIndex(p=>p.key===slot.id);
    next.splice(index<0 ? next.length : index+Number(slot.edge==="after"),0,{...place,type:slot.type});
    b.commit(next);
  }
  function insertPreview(id,edge){
    if (!place || target?.id!==id || target.edge!==edge) return null;
    return <div className="saved-insertion" style={{height:previewSize?.height}} aria-hidden="true">
      <PlacePreview place={place}/>
    </div>;
  }
  if (!open && !collapsed) return null;
  const groups = b.categories.map(type => ({
    type, entries: b.places.filter(item => item.type === type),
  }));
  // Keep existing targets in place when empty categories become available.
  if (place) groups.sort((a, c) => Number(!a.entries.length) - Number(!c.entries.length));
  return <aside className="saved-board" data-open={open} inert={!open} aria-hidden={!open} aria-label="景點收藏">
    <header>{b.collapsed ? <Bookmark size={18} fill="currentColor"/> : <Star size={17} fill="currentColor"/>}
      景點收藏<small>{b.places.length}</small>
      <button type="button" aria-label="關閉景點收藏" onClick={()=>b.change({open:false})}><X size={17}/></button></header>
    {b.error && <p role="alert">{b.error}</p>}
    <DndContext sensors={sensors} onDragStart={e=>{
      dragRevision.current=b.revision;
      const row = e.activatorEvent.target.closest("[data-saved-id]");
      const rect = row?.getBoundingClientRect();
      setPreviewSize(rect ? {width:rect.width,height:rect.height} : null);
      setDrag(e.active.id);
    }} onDragCancel={stop} onDragEnd={finish}
      onDragMove={e=>{
        const destination = hit(e);
        const {day,slot,y}=destination;
        setDropDay(day || null);
        setTarget(current => current?.id===slot?.id && current?.edge===slot?.edge ? current : slot);
        const list = listRef.current;
        if (list && list.scrollHeight > list.clientHeight) {
          const rect=list.getBoundingClientRect();
          if (destination.x >= rect.left && destination.x <= rect.right && y >= rect.top && y <= rect.bottom) {
            list.scrollTop += y < rect.top + 16 ? -12 : y > rect.bottom - 16 ? 12 : 0;
          }
        }
      }}>
      <div className="saved-list" ref={listRef}>
        {!b.places.length && !b.error && <p>{b.busy?"讀取中…":"尚無收藏。從地圖選取地點即可加入收藏。"}</p>}
        {groups.map(({type, entries})=>{
          if(!entries.length && !place) return null;
          return <Fragment key={type}>
            <CategoryRow type={type} count={entries.length}/>
            {!b.folded[type] && entries.map(p => <Fragment key={p.key}>
              {insertPreview(p.key,"before")}
              <PlaceRow place={p} concealed={Boolean(target) && p.key===drag}/>
              {insertPreview(p.key,"after")}
            </Fragment>)}
            {insertPreview(type,"end")}
          </Fragment>;
        })}
      </div>
      {b.collapsed && b.canEdit && b.places.length > 0 && <footer className="saved-instruction"><GripVertical size={15}/>拖到右側日期加入行程</footer>}
      {b.collapsed && place && dropDay && createPortal(
        <div className="saved-drop-indicator" aria-hidden="true">
          <div className="saved-drop-hint">
            <MapPinPlus size={18}/>
            <span>放到 Day {Number(dropDay.dataset.dayIndex) + 1} · 未排時間</span>
            <PlacePreview place={place}/>
          </div>
        </div>, dropDay,
      )}
      {createPortal(<DragOverlay style={{pointerEvents:"none"}} dropAnimation={null}>
        {place && <div className="saved-drag-preview" style={previewSize ?? undefined}>
          <PlacePreview place={place}/>
        </div>}
      </DragOverlay>,document.body)}
    </DndContext>
  </aside>;
}
