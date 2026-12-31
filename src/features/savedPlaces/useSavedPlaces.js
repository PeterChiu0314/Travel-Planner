import { createContext, useCallback, useEffect, useRef, useState } from "react";
import { timelineTypeLabels } from "../../lib/timelineTypeStyles.js";
import { googleMapsPointUrl } from "../../lib/mapPoint.js";

export const SavedContext = createContext(null);
const empty = { revision: 0, categories: Object.keys(timelineTypeLabels), places: [] };
const defaults = { open: false, selected: null, folded: {}, layers: { saved: true, stops: true, route: true } };
const readTimeoutMs = 10_000;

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
    const session = { busy: false, request: null };
    runtime.current = session;
    const install = ({ board: next, ...patch } = {}) => {
      if (runtime.current !== session) return;
      setState(old => {
        const previous = old.scope === scope ? old : {};
        const board = previous.board;
        return { ...previous, ...patch, scope, busy: session.busy,
          board: next && (!board || board.revision <= next.revision) ? next : board };
      });
    };
    session.install = install;

    async function read({ replace = false, retrying = false } = {}) {
      if (runtime.current !== session || (session.request && !replace)) return;
      session.request?.controller.abort();
      const controller = new AbortController();
      const request = { controller, refreshAfter: false };
      session.request = request;
      install({ readError: "", retrying });

      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, readTimeoutMs);
      // Bound the whole operation, including auth before fetch can use the abort signal.
      const cancelled = new Promise(resolve => {
        controller.signal.addEventListener("abort", () => resolve({ error: true }), { once: true });
      });
      let result;
      try {
        result = await Promise.race([
          cancelled,
          client.from("trip_saved_places").select("*").eq("trip_id", trip.id)
            .abortSignal(controller.signal).maybeSingle(),
        ]);
      } catch (error) {
        result = { error };
      } finally {
        clearTimeout(timer);
      }

      if (runtime.current !== session || session.request !== request) return;
      session.request = null;
      if (timedOut && !retrying) return read({ retrying: true });
      if (timedOut || result.error) {
        install({ readError: timedOut ? "景點收藏讀取逾時" : "無法讀取景點收藏", retrying: false });
        return;
      }
      install({ board: result.data || empty, error: "", retrying: false });
      if (request.refreshAfter) void read();
    }

    // A change received during a read may be newer than its snapshot.
    function refresh() {
      if (runtime.current !== session) return;
      if (session.request) session.request.refreshAfter = true;
      else void read();
    }
    const retryRead = () => read();
    session.retryRead = retryRead;
    session.refreshAfterSaveFailure = () => read({ replace: true });
    let channel;
    if (!client) {
      if (!memory.current.has(scope)) memory.current.set(scope,demoBoard());
      install({ board: memory.current.get(scope) });
    } else {
      void read();
      channel=client.channel("saved-places:"+scope)
        .on("postgres_changes",{event:"*",schema:"public",table:"trip_saved_places",filter:"trip_id=eq."+trip.id},refresh)
        .subscribe(status=>{ if(status==="SUBSCRIBED") refresh(); });
      window.addEventListener("focus", retryRead);
    }
    return () => {
      runtime.current = null;
      session.request?.controller.abort();
      window.removeEventListener("focus", retryRead);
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
    session.install({ error: "" });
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
      session.install({ board: next, readError: "", error: "" });
      if(move && client) void reload(trip.id);
      return true;
    } catch(error) {
      if(client && runtime.current===session) await session.refreshAfterSaveFailure();
      session.busy=false;
      session.install({ error: error.code==="PT409" ? "收藏已更新，請確認後再試" : "無法儲存收藏，請稍後再試" });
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

  const readError = state.scope === scope ? state.readError : "";
  return { ...view,...board,selected,change,setOpen,focus,commit,collapsed,day,canEdit,scope,
    busy: !current || state.busy,
    loading: !current && !readError,
    retrying: state.scope === scope && state.retrying,
    error: readError || (state.scope === scope && state.error),
    retryRead: readError ? () => runtime.current?.retryRead() : null,
    remove:(place,target=null)=>commit(board.places.filter(p=>p.key!==place.key),board.categories,target===null?null:place,target),
  };
}
