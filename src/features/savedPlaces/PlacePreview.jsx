import {useContext,useState} from "react";
import {Layers,Pencil,X} from "lucide-react";
import {timelineTypeLabels as labels} from "../../lib/timelineTypeStyles.js";
import {SavedContext,samePoint} from "./useSavedPlaces.js";

export function LayersMenu(){
  const b=useContext(SavedContext);
  const [open,setOpen]=useState(false);
  if(!b) return null;
  return <div className="saved-layers" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)) setOpen(false);}}
    onKeyDown={e=>{if(e.key==="Escape") setOpen(false);}}>
    <button type="button" className="mini-button" aria-label="地圖圖層" aria-expanded={open} onClick={()=>setOpen(!open)}><Layers size={18}/></button>
    {open && <div onMouseDown={e=>e.preventDefault()}>
      {Object.entries({saved:"收藏點位",stops:"行程點位",route:"行程路線"}).map(([key,label])=>
        <label key={key}><input type="checkbox" checked={b.layers[key]} onChange={e=>b.change({
          layers:{...b.layers,[key]:e.target.checked},...(key==="saved"&&!e.target.checked?{selected:null}:{})
        })}/>{label}</label>)}
    </div>}
  </div>;
}

export function PlacePreview({point,close,add,style}){
  const b=useContext(SavedContext);
  const [draft,setDraft]=useState(null);
  const saved=!!point.key;
  const duplicate=!saved && b.places.some(p=>samePoint(p,point));
  const editing=!saved || draft;
  const value=draft || {type:"attraction",note:"",...point};
  const field=key=>({value:value[key],onChange:e=>setDraft({...value,[key]:e.target.value})});
  const valid=!!value.displayName.trim();
  async function save(){
    const next={key:point.key||crypto.randomUUID(),id:point.id||"",latitude:point.latitude,longitude:point.longitude,
      mapUrl:point.mapUrl,displayName:value.displayName.trim(),type:value.type,note:value.note};
    if(stale) return;
    if(await b.commit(saved?b.places.map(p=>p.key===point.key?next:p):[...b.places,next])){
      if(saved){setDraft(null);b.focus(next);}
      else close();
    }
  }
  const stale=saved && draft && draft.original!==JSON.stringify(point);
  return <div className="places-preview-dialog saved-preview" role="dialog" aria-label="確認地點" style={style}
    onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <button type="button" className="places-preview-close" aria-label="關閉地點預覽" onClick={close}><X size={16}/></button>
    {editing ? <input aria-label="地點名稱" placeholder="地點名稱" maxLength={200} {...field("displayName")}/> : <strong>{point.displayName}</strong>}
    <a className="places-preview-map-link" href={saved?point.mapUrl:point.googleMapsUri||point.mapUrl} target="_blank" rel="noreferrer">在 Google Maps 中檢視 ↗</a>
    {editing ? <>
      <label>分類<select {...field("type")}>{Object.entries(labels).map(([key,text])=><option key={key} value={key}>{text}</option>)}</select></label>
      <textarea rows="2" aria-label="備註" placeholder="備註（選填）" maxLength={2000} {...field("note")}/>
    </> : <><span>{labels[point.type]}</span>{point.note && <div className="saved-note">{point.note}</div>}</>}
    {(stale||b.error) && <span role="alert">{stale?"此收藏已變更，請取消後重新編輯":b.error}</span>}
    {b.canEdit && <footer>
      {!saved ? <>
        <button type="button" className="ghost-button compact" disabled={duplicate||!valid||b.busy} onClick={save}>{duplicate?"已收藏":"加入收藏"}</button>
        <button type="button" className="primary-button compact places-preview-add-button" onClick={()=>add({...value,displayName:value.displayName.trim()})}>加入行程</button>
      </> : editing ? <>
        <button type="button" className="ghost-button compact" onClick={()=>setDraft(null)}>取消</button>
        <button type="button" className="primary-button compact" disabled={!valid||b.busy||stale} onClick={save}>儲存</button>
      </> : <>
        <button type="button" className="ghost-button compact" aria-label="編輯收藏" onClick={()=>setDraft({...point,original:JSON.stringify(point)})}><Pencil size={16}/></button>
        <button type="button" className="primary-button compact" disabled={b.busy} onClick={()=>b.remove(point,b.day)}>加入 Day {b.day+1}</button>
      </>}
    </footer>}
  </div>;
}
