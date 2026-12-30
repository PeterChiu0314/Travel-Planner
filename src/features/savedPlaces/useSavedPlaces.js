import { createContext, useCallback, useEffect, useRef, useState } from "react";
import { timelineTypeLabels } from "../../lib/timelineTypeStyles.js";
import { googleMapsPointUrl } from "../../lib/mapPoint.js";

export const SavedContext = createContext(null);
const empty = { revision: 0, categories: Object.keys(timelineTypeLabels), places: [] };
const defaults = { open: false, selected: null, folded: {}, layers: { saved: true, stops: true, route: true } };

export function samePoint(a,b) {
  return Boolean(a.id && a.id === b.id) || (a.latitude === b.latitude && a.longitude === b.longitude);
}

function demoBoard() {
  return { ...empty, places: [
    ["錦市場","food",35.005,135.764], ["二條城","attraction",35.014,135.748],
    ["平安神宮","attraction",35.016,135.782],
  ].map(([displayName,type,latitude,longitude]) => ({
    key: crypto.randomUUID(), displayName,type,latitude,longitude,id:"",note:"",
    mapUrl: googleMapsPointUrl(latitude,longitude),
  })) };
}

export function useSavedPlaces({ trip, user, client, canEdit, collapsed, day, reload, onVisit, onSidebarCollapsedChange, enabled=true }) {
  const scope = user + "/" + trip?.id;
  const memory = useRef(new Map());
  const [state,setState] = useState({});
  const [ui,setUi] = useState({});
  const current = state.scope === scope ? state.board : null;
  const board = current || empty;
  const view = ui.scope === scope ? ui : defaults;
  const change = useCallback((patch) => {
    setUi(old => ({ ...(old.scope===scope ? old : defaults), scope, ...patch }));
  }, [scope]);
  const runtime = useRef(null);
  useEffect(() => {
    if (!enabled || !trip?.id) return;
    const session = { busy:false };
    runtime.current=session;
    const install = (next,error="") => {
      if (runtime.current!==session) return;
      setState(old => {
        const previous = old.scope===scope ? old.board : null;
        return { scope, error, busy:session.busy,
          board: next && (!previous || previous.revision<=next.revision) ? next : previous };
      });
    };
    session.install=install;
    async function read() {
      const {data,error} = await client.from("trip_saved_places").select("*").eq("trip_id",trip.id).maybeSingle();
      install(error ? null : data || empty,error ? "無法讀取景點收藏" : "");
    }
    session.read=read;
    let channel;
    if (!client) {
      if (!memory.current.has(scope)) memory.current.set(scope,demoBoard());
      install(memory.current.get(scope));
    } else {
      read();
      channel=client.channel("saved-places:"+scope)
        .on("postgres_changes",{event:"*",schema:"public",table:"trip_saved_places",filter:"trip_id=eq."+trip.id},read)
        .subscribe(status=>{ if(status==="SUBSCRIBED") read(); });
      window.addEventListener("focus",read);
    }
    return () => {
      runtime.current=null;
      window.removeEventListener("focus",read);
      if(channel) client.removeChannel(channel);
    };
  },[scope,client,enabled]);
  useEffect(()=>{ if(collapsed) change({selected:null}); },[collapsed]);
  const selected = board.places.find(p=>p.key===view.selected);
  useEffect(()=>{
    if(current && view.selected && !selected) change({selected:null});
  },[current,view.selected,selected]);
  async function commit(places, categories=board.categories, move=null, target=null) {
    const session=runtime.current;
    if(!session || session.busy || !current || !canEdit) return false;
    session.busy=true;
    session.install();
    try {
      let next={places,categories,revision:board.revision+1};
      if(client) {
        const {data,error}=await client.rpc("change_saved_places",{
          p_trip:trip.id,p_revision:board.revision,p_categories:categories,p_places:places,
          p_move:move?.key??null,p_day:target,
        });
        if(error) throw error;
        next=Array.isArray(data)?data[0]:data;
      } else {
        if(move) onVisit(move,target);
        memory.current.set(scope,next);
      }
      if(runtime.current!==session) return false;
      session.busy=false;
      session.install(next);
      if(move && client) void reload(trip.id);
      return true;
    } catch(error) {
      session.busy=false;
      if(client && runtime.current===session) await session.read();
      session.install(null,error.code==="PT409" ? "收藏已更新，請確認後再試" : "無法儲存收藏，請稍後再試");
      return false;
    }
  }
  function focus(point) {
    change({selected:point.key,layers:{...view.layers,saved:true},folded:{...view.folded,[point.type]:false}});
  }
  function setOpen(open) {
    change({open});
    if (collapsed) onSidebarCollapsedChange?.(open);
  }

  return { ...view,...board,selected,change,setOpen,focus,commit,collapsed,day,canEdit,scope,
    busy:!current || state.busy,error:state.scope===scope && state.error,
    remove:(place,target=null)=>commit(board.places.filter(p=>p.key!==place.key),board.categories,target===null?null:place,target),
  };
}
