import {useContext,useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Bookmark,ChevronDown,ChevronRight,GripVertical,Star,Trash2,X} from "lucide-react";
import {DndContext,DragOverlay,PointerSensor,useSensor,useSensors,useDraggable} from "@dnd-kit/core";
import {arrayMove} from "@dnd-kit/sortable";
import {timelineTypeLabels as labels} from "../../lib/timelineTypeStyles.js";
import {SavedContext} from "./useSavedPlaces.js";
import "./saved.css";

export function SavedToggle({board}) {
  return <button type="button" className="ghost-button compact timeline-map-toggle saved-toggle"
    aria-label="景點收藏" title="景點收藏" aria-expanded={board.open} onClick={()=>board.change({open:!board.open})}>
    <Bookmark size={18} fill={board.open?"currentColor":"none"}/>
  </button>;
}

function Row({type,place,target}) {
  const b=useContext(SavedContext);
  const id=place?.key||type;
  const name=place?.displayName||labels[type];
  const active=place && b.selected===place;
  const {setNodeRef,listeners,attributes,isDragging}=useDraggable({id,disabled:!b.canEdit||b.busy});
  const row=useRef();
  useEffect(()=>{if(active) row.current?.scrollIntoView({block:"nearest"});},[active]);
  return <div ref={row} data-saved-id={id} data-type={type}
    className={"saved-row"+(place?"":" group")+(active?" selected":"")+(target?.id===id?" insert "+target.edge:"")+(isDragging?" dragging":"")}>
    {b.canEdit && <button type="button" ref={setNodeRef} {...attributes} {...listeners} aria-label={"拖曳"+name} className="saved-grip"><GripVertical size={15}/></button>}
    {place ? <>
      <button type="button" title={name} disabled={b.collapsed||b.blocked} className="saved-name" onClick={()=>b.focus(place)}>{name}</button>
      {b.canEdit && <button type="button" className="saved-delete" aria-label={"刪除"+name} disabled={b.busy} onClick={()=>b.remove(place)}><Trash2 size={15}/></button>}
    </> : <button type="button" aria-expanded={!b.folded[type]} onClick={()=>b.change({folded:{...b.folded,[type]:!b.folded[type]}})}>
      <span className="saved-category-dot"/>{name}<small>{b.places.filter(p=>p.type===type).length}</small>
      {b.folded[type]?<ChevronRight size={16}/>:<ChevronDown size={16}/>}
    </button>}
  </div>;
}

export function SavedBoard() {
  const b=useContext(SavedContext);
  const [drag,setDrag]=useState(null);
  const [target,setTarget]=useState(null);
  const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}));
  const place=b.places.find(p=>p.key===drag);
  const highlighted=useRef(null);
  const dragRevision=useRef(null);
  function clear(){
    highlighted.current?.classList.remove("saved-drop");
    highlighted.current=null;
  }
  useEffect(()=>clear,[]);
  function hit({activatorEvent,delta}){
    const x=activatorEvent.clientX+delta.x,y=activatorEvent.clientY+delta.y;
    const el=document.elementFromPoint(x,y);
    const row=el?.closest("[data-saved-id]");
    const day=b.collapsed && place && el?.closest(".itinerary-panel [data-day-index]");
    return {row,day,y};
  }
  function stop(){
    clear();setDrag(null);setTarget(null);
  }
  function finish(event){
    const {row,day,y}=hit(event);
    stop();
    if(dragRevision.current!==b.revision) return;
    if(day) return b.remove(place,Number(day.dataset.dayIndex));
    if(!row) return;
    const {savedId:id,type}=row.dataset;
    if(!place) {
      if(type!==drag) b.commit(b.places,arrayMove(b.categories,b.categories.indexOf(drag),b.categories.indexOf(type)));
    } else if(id!==drag) {
      const next=b.places.filter(p=>p.key!==drag);
      const rect=row.getBoundingClientRect();
      const index=next.findIndex(p=>p.key===id);
      next.splice(index<0?next.length:index+Number(y>rect.top+rect.height/2),0,{...place,type});
      b.commit(next);
    }
  }
  if(!b.open) return null;
  return <aside className="saved-board" aria-label="景點收藏">
    <header><Star size={17} fill="currentColor"/>景點收藏<small>{b.places.length}</small>
      <button type="button" aria-label="關閉景點收藏" onClick={()=>b.change({open:false})}><X size={17}/></button></header>
    {b.error && <p role="alert">{b.error}</p>}
    <DndContext sensors={sensors} onDragStart={e=>{
      dragRevision.current=b.revision;
      setDrag(e.active.id);
    }} onDragCancel={stop} onDragEnd={finish}
      onDragMove={e=>{
        clear();
        const {day,row,y}=hit(e);
        if(day){
          highlighted.current=day;
          day.classList.add("saved-drop");
        }
        const rect = row?.getBoundingClientRect();
        const after = place && row && !row.classList.contains("group") && y > rect.top + rect.height / 2;
        setTarget(row ? {
          id: place ? row.dataset.savedId : row.dataset.type,
          edge: after ? "after" : "before",
        } : null);
        const list=row?.parentElement;
        if(list){
          const rect=list.getBoundingClientRect();
          list.scrollTop+=y<rect.top+24?-12:y>rect.bottom-24?12:0;
        }
      }}>
      <div className="saved-list">
        {!b.places.length && !b.error && <p>{b.busy?"讀取中…":"尚無收藏。從地圖選取地點即可加入收藏。"}</p>}
        {b.categories.map(type=>{
          const entries=b.places.filter(p=>p.type===type);
          if(!entries.length && !place) return null;
          return [<Row key={type} type={type} target={target}/>,!b.folded[type] && entries.map(p=>
            <Row key={p.key} type={type} place={p} target={target}/>)];
        })}
      </div>
      {createPortal(<DragOverlay style={{pointerEvents:"none"}} dropAnimation={null}>
        {drag && <div className="saved-ghost">{place?.displayName||labels[drag]}</div>}
      </DragOverlay>,document.body)}
    </DndContext>
  </aside>;
}
