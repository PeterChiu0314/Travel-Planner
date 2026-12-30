import {useContext,useLayoutEffect,useRef,useState} from "react";
import {Bookmark,Check,ChevronDown,ExternalLink,Layers,MapPin,Pencil,Plus,Route,X} from "lucide-react";
import MenuSelect from "../../components/MenuSelect.jsx";
import {timelineTypeLabels as labels} from "../../lib/timelineTypeStyles.js";
import {categoryIcons} from "./categoryIcons.js";
import {SavedContext,samePoint} from "./useSavedPlaces.js";
import MapPanelHeader from "./MapPanelHeader.jsx";

const mapLayers = [
  {key: "saved", label: "收藏點位", Icon: Bookmark},
  {key: "stops", label: "行程點位", Icon: MapPin},
  {key: "route", label: "行程路線", Icon: Route},
];

export function LayersMenu(){
  const b=useContext(SavedContext);
  const [open,setOpen]=useState(false);
  const trigger = useRef(null);
  const menu = useRef(null);
  useLayoutEffect(() => {
    if (!open) return;
    const panel = menu.current;
    if (!panel.showPopover) return;
    panel.showPopover();
    function align() {
      const bounds = trigger.current.getBoundingClientRect();
      panel.style.position = "fixed";
      panel.style.margin = "0";
      panel.style.inset = "auto";
      const board = trigger.current.closest(".timeline-workbench")?.querySelector(".saved-board");
      const edge = board ? Math.min(bounds.right, board.getBoundingClientRect().left - 10) : bounds.right;
      const limit = Math.min(edge, window.innerWidth - 8);
      panel.style.left = Math.max(8, Math.min(bounds.left, limit - panel.offsetWidth)) + "px";
      const toolbar = trigger.current.closest(".places-search-row, .map-area-tools");
      const toolbarBottom = toolbar?.getBoundingClientRect().bottom ?? bounds.bottom;
      panel.style.top = `calc(${toolbarBottom}px + var(--map-panel-gap))`;
    }
    align();
    window.addEventListener("resize", align);
    window.addEventListener("scroll", align, true);
    return () => {
      panel.hidePopover();
      window.removeEventListener("resize", align);
      window.removeEventListener("scroll", align, true);
    };
  }, [open]);
  if(!b) return null;
  function closeMenu() {
    trigger.current.focus();
    setOpen(false);
  }
  return <div className="saved-layers" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)) setOpen(false);}}
    onKeyDown={e=>{
      if (e.key !== "Escape" || !open) return;
      e.stopPropagation();
      closeMenu();
    }}>
    <button ref={trigger} type="button" className="mini-button" aria-label="地圖圖層" title="地圖圖層" aria-expanded={open} onClick={()=>setOpen(!open)}><Layers size={18}/></button>
    {open && <div ref={menu} className="saved-layers-panel" popover="manual" role="group" aria-label="地圖圖層">
      <MapPanelHeader icon={Layers} title="地圖圖層" onClose={closeMenu}/>
      <div className="saved-layers-options">{mapLayers.map(({key,label,Icon})=>
        <label key={key} onMouseDown={e=>{
          if (e.target.tagName !== "INPUT") e.preventDefault();
        }}>
          <Icon size={16} aria-hidden="true"/>
          <span>{label}</span>
          <input type="checkbox" role="switch" checked={b.layers[key]} onChange={e=>{
            const checked = e.target.checked;
            b.change({
              layers:{...b.layers,[key]:checked},
              ...(key==="saved" && !checked ? {selected:null} : {}),
            });
          }}/>
        </label>)}</div>
    </div>}
  </div>;
}

const categoryOptions = Object.entries(labels).map(([value, label]) => ({value, label}));
const noteMaxLength = 200;

function categoryStyle(type) {
  return {
    "--category-fill": `var(--color-type-${type}-fill)`,
    "--category-text": `var(--color-type-${type}-text)`,
  };
}

function CategoryLabel({type}) {
  const Icon = categoryIcons[type];
  return <span className="saved-preview-category-label" style={categoryStyle(type)}>
    <Icon size={14} aria-hidden="true"/>{labels[type]}
  </span>;
}

export function PlacePreview({point,close,add,anchor,mapPixel}){
  const dialog = useRef(null);
  useLayoutEffect(() => {
    if (!anchor && !mapPixel) return;
    const element = dialog.current;
    const surface = element.parentElement;
    const map = anchor ? surface.querySelector(".kyoto-area") : surface;
    const topInset = 74;
    const bottomInset = 14;
    const gapAbove = 26;
    const gapBelow = 34;
    let side;
    function position() {
      const x = anchor ? map.offsetLeft + map.clientWidth * anchor.x / 800 : mapPixel.x;
      const y = anchor ? map.clientHeight * anchor.y / 800 : mapPixel.y;
      const spaceAbove = y - gapAbove - topInset;
      const spaceBelow = surface.clientHeight - bottomInset - y - gapBelow;
      if (!side) {
        element.style.removeProperty("--preview-max-height");
        side = element.offsetHeight <= spaceAbove || spaceAbove > spaceBelow ? "above" : "below";
      }
      // Keep the initial side when the card grows on entering edit mode.
      const available = side === "above" ? spaceAbove : spaceBelow;
      const alternate = side === "above" ? spaceBelow : spaceAbove;
      if (available < 72 && alternate > available) side = side === "above" ? "below" : "above";
      const maxHeight = side === "above" ? spaceAbove : spaceBelow;
      element.style.setProperty("--preview-max-height", Math.max(0, maxHeight) + "px");
      element.toggleAttribute("data-compact-editor", maxHeight < 215);
      const height = element.offsetHeight;
      const top = side === "above" ? y - height - gapAbove : y + gapBelow;
      element.style.setProperty("--anchor-x", (x - element.offsetWidth / 2) + "px");
      element.style.setProperty("--anchor-y", top + "px");
      element.style.setProperty("--preview-height", height + "px");
      const tip = x - element.offsetLeft;
      element.style.setProperty("--preview-tip", tip + "px");
      if (tip >= 14 && tip <= element.offsetWidth - 14) {
        element.dataset.tip = side === "above" ? "below" : "above";
      } else {
        delete element.dataset.tip;
      }
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(element);
    observer.observe(map);
    return () => observer.disconnect();
  }, [anchor?.x, anchor?.y, mapPixel?.x, mapPixel?.y]);
  const b=useContext(SavedContext);
  const [draft,setDraft]=useState(null);
  const saved=!!point.key;
  const defaultName = point.displayName?.trim() || "地圖選點";
  const custom = !saved && (point.source === "map-point" || point.source === "map-url" || !point.displayName?.trim());
  const duplicate=!saved && b.places.some(p=>samePoint(p,point));
  const editing = b.canEdit && (custom || Boolean(draft));
  const initialValue = {...point, displayName:defaultName, type:labels[point.type] ? point.type : "attraction", note:point.note || ""};
  const value = draft || initialValue;
  function changeField(key, nextValue) {
    setDraft(current => ({...(current || initialValue), [key]:nextValue}));
  }
  const field = key => ({value:value[key], onChange:e=>changeField(key,e.target.value)});
  const noteTooLong = value.note.length > noteMaxLength && value.note !== initialValue.note;
  const valid = Boolean(value.displayName.trim()) && !noteTooLong;
  const stale=saved && draft && draft.original!==JSON.stringify(point);
  async function save(){
    const next={key:point.key||crypto.randomUUID(),id:point.id||"",latitude:point.latitude,longitude:point.longitude,
      mapUrl:point.mapUrl,displayName:value.displayName.trim(),type:value.type,note:value.note};
    if(stale) return;
    if(await b.commit(saved?b.places.map(p=>p.key===point.key?next:p):[...b.places,next])){
      if(saved){setDraft(null);b.focus(next);}
      else close();
    }
  }
  const mapLink = <a className="places-preview-map-link" href={saved?point.mapUrl:point.googleMapsUri||point.mapUrl}
    target="_blank" rel="noreferrer">Google Maps <ExternalLink size={13} aria-hidden="true"/></a>;
  const note = value.note.trim();
  return <div ref={dialog} className="places-preview-dialog saved-preview" role="dialog" aria-label="確認地點" data-editing={editing}
    onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <div className="saved-preview-content">
      <header className="saved-preview-header">
        {editing ? <div className="saved-preview-category-row" style={categoryStyle(value.type)}>
          <MenuSelect label="分類" value={value.type} options={categoryOptions}
            onValueChange={type=>changeField("type",type)}
            className="saved-preview-category-select" popupClassName="saved-preview-category-menu"
            triggerContent={<><CategoryLabel type={value.type}/><ChevronDown size={13} aria-hidden="true"/></>}
            renderOption={option=><><CategoryLabel type={option.value}/>{value.type===option.value && <Check size={14} aria-hidden="true"/>}</>}
          />
        </div> : <CategoryLabel type={value.type}/>}
        <div className="saved-preview-tools">
          {editing && mapLink}
          {b.canEdit && !editing && <button type="button" aria-label={saved?"編輯收藏":"編輯地點"} title={saved?"編輯收藏":"編輯地點"}
            onClick={()=>setDraft(saved ? {...initialValue, original:JSON.stringify(point)} : initialValue)}><Pencil size={15} aria-hidden="true"/></button>}
          <button type="button" aria-label="關閉地點預覽" title="關閉" onClick={close}><X size={16} aria-hidden="true"/></button>
        </div>
        {editing ? <input className="saved-preview-name" aria-label="地點名稱" placeholder="地點名稱"
          maxLength={200} {...field("displayName")}/> : <h3 title={value.displayName}>{value.displayName}</h3>}
      </header>
      {editing ? <label className="saved-preview-note-field">
        <textarea rows={2} aria-label="備註" placeholder="新增備註" maxLength={noteMaxLength} {...field("note")}/>
      </label> : note && <p className="saved-preview-note">{note}</p>}
      {(stale||b.error) && <span role="alert">{stale?"此收藏已變更，請取消後重新編輯":b.error}</span>}
      {editing && noteTooLong && <span role="alert">請將備註縮至 {noteMaxLength} 字以內</span>}
      <footer className={editing ? undefined : "saved-preview-summary-footer"}>
        {!editing && mapLink}
        {b.canEdit && <div className={saved && editing ? "saved-preview-actions saved-preview-edit-actions" : "saved-preview-actions"}>
          {!saved ? <>
            <button type="button" className="ghost-button compact" disabled={duplicate||!valid||b.busy} onClick={save}>
              <Bookmark size={15} aria-hidden="true"/>{duplicate?"已收藏":"收藏"}
            </button>
            <button type="button" className="primary-button compact places-preview-add-button" disabled={!valid}
              onClick={()=>add({...value,displayName:value.displayName.trim()})}><Plus size={15} aria-hidden="true"/>加入行程</button>
          </> : editing ? <>
            <button type="button" className="ghost-button compact" onClick={()=>setDraft(null)}>取消</button>
            <button type="button" className="primary-button compact" disabled={!valid||b.busy||stale} onClick={save}>儲存</button>
          </> : <>
            <button type="button" className="primary-button compact" disabled={b.busy} onClick={()=>b.remove(point,b.day)}><Plus size={15} aria-hidden="true"/>加入 Day {b.day+1}</button>
          </>}
        </div>}
      </footer>
    </div>
  </div>;
}
