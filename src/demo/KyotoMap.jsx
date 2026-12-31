import { useContext, useEffect, useRef, useState } from "react";
import { Car, Landmark, Route, Search, X } from "lucide-react";
import FullMapAddButton from "../components/map/FullMapAddButton.jsx";
import { ItineraryMarkerDetails, MapMarkerName, useItineraryMarkerDetails, useItineraryMarkerHint } from "../components/map/ItineraryMarkerDetails.jsx";
import { buildDestinationMarkerSvg } from "../lib/mapMarkerVisuals.js";
import { savedPinSvg } from "../features/savedPlaces/savedPinVisuals.js";
import { SavedContext, samePoint } from "../features/savedPlaces/useSavedPlaces.js";
import { LayersMenu, PlacePreview } from "../features/savedPlaces/PlacePreview.jsx";
import { googleMapsPointUrl, isGoogleMapsUrl, parseMapUrlToPoint } from "../lib/mapPoint.js";
import "./kyotoMap.css";

// Local schematic. The map and both marker layers use the same coordinate space.
const landmarks = [
  ["京都御苑", 35.024, 135.762],
  ["京都站", 34.9858, 135.7588],
  ["清水寺", 34.9949, 135.785],
  ["伏見稻荷大社", 34.9671, 135.7727],
].map(([displayName, latitude, longitude]) => ({
  displayName, latitude, longitude, mapUrl: googleMapsPointUrl(latitude, longitude),
  type: displayName === "京都站" ? "transport" : "attraction",
}));

function project({ latitude, longitude }) {
  const x = (longitude - 135.73) * 8000;
  const y = (35.05 - latitude) * 8000;
  const left = Math.min(742, Math.max(58, x));
  const top = Math.min(704, Math.max(96, y));
  return {
    style: { left: left / 8 + "%", top: top / 8 + "%" },
    outside: x !== left || y !== top, x: left, y: top,
  };
}

function CityPlan({ route }) {
  return <svg className="kyoto-plan" viewBox="0 0 800 800" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <pattern id="city-block" width="57" height="76" patternUnits="userSpaceOnUse">
        <rect width="57" height="76" fill="#efede6"/>
        <path d="M0 0H57V76H0Z M19 0V76 M39 0V76 M0 26H57 M0 51H57" fill="none" stroke="#fffefa" strokeWidth="2.5"/>
        <path d="M0 38H19 M39 14H57 M30 51V76" stroke="#fffefa" strokeWidth="1.6"/>
      </pattern>
      <pattern id="lanes" width="64" height="45" patternTransform="rotate(-25)" patternUnits="userSpaceOnUse">
        <rect width="64" height="45" fill="#f0eee7"/>
        <path d="M0 0H64V45H0Z M16 0V45 M32 0V45 M48 0V45 M0 22H64" fill="none" stroke="white" strokeWidth="2"/>
      </pattern>
    </defs>
    {/* Continue the map beneath the board in the same coordinate space. */}
    <rect x="-1600" width="2400" height="800" fill="url(#city-block)"/>
    <path fill="#dce9d5" d="M-360 68H-252L-210 119H-344Z M-189 367H-115L-92 449H-212Z M-441 557H-316L-286 633H-391Z"/>
    <path fill="#dce9d5" d="M420 0H800V800H360L406 725L387 649L425 590L407 553L460 509L418 458L452 424L405 385L429 350L400 324L431 280L411 221L450 177L420 115Z"/>
    <path fill="#cde2cb" d="M485 0H800V228L746 262L671 231L609 291L563 263L506 277L468 198L497 151L461 96Z M465 800L497 698L457 654L481 591L515 560L581 620L558 708L594 800Z"/>
    <path fill="url(#lanes)" d="M559 359L638 320L665 359L800 320V800H615L626 631L582 587L608 493Z"/>
    <g fill="#cde3c9" stroke="#fafdF7" strokeWidth="5">
      <rect x="213" y="131" width="76" height="117" rx="6"/>
      <rect x="106" y="264" width="74" height="52" rx="5"/>
      <rect x="384" y="224" width="46" height="58" rx="5"/>
      <rect x="104" y="480" width="70" height="32" rx="4"/>
      <path d="M0 15H83L61 79L29 106H0Z M318 0H389L371 79L313 55Z"/>
    </g>
    <path fill="none" stroke="#add7e4" strokeWidth="13" d="M301 -10Q301 96 340 154L331 264L330 370Q319 435 304 478L290 598Q255 688 138 810 M340 154L396 44L413 -5"/>
    <path fill="none" stroke="#b4dce6" strokeWidth="6" d="M-10 195Q64 310 30 455T68 699L55 809 M425 227L390 320L349 343L332 340"/>
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path id="main-streets" d="M-1600 119H420 M-1600 252H439 M-1600 325H362L400 308L454 327L519 388L624 373L800 440 M-1600 367H405 M-1600 430H413L470 485L607 479L800 446 M-1600 563H384 M-1600 625H339 M84 0V505L60 800 M183 0V800 M209 0V522 M293 0V391L269 566V800 M382 0L373 155L374 365L348 495L319 628L278 800" stroke="#e2dfd4" strokeWidth="9"/>
      <use href="#main-streets" stroke="#fffdf8" strokeWidth="6"/>
      <path id="railway" d="M-10 531L106 515H252Q305 509 327 486L412 421L572 400L687 407L802 361 M225 515L237 800" stroke="#c7c6bf" strokeWidth="5"/>
      <use href="#railway" stroke="white" strokeDasharray="6 5" strokeWidth="2"/>
      {route.length>1 && <g>
        <polyline points={route.join(" ")} stroke="var(--color-accent)" strokeWidth="3" opacity=".7" vectorEffect="non-scaling-stroke"/>
      </g>}
    </g>
  </svg>;
}

export default function KyotoMap({
  markers, focusedMapState, onFocusItem, missingMapPointCount, className,
  isMapAddLocationActive = false, mapAddLocationRequestId = 0, onCancelMapAddLocation, onSelectPlaceDetails,
  fullMapAdd, itineraryPanelHidden, isPickingMapPoint, isMapSearchReplaceActive,
}) {
  const board = useContext(SavedContext);
  const { change } = board;
  const searchInputRef = useRef(null);
  const [query, setQuery] = useState("");
  const [showResults, setShowResults] = useState(false);
  const [searchMessage, setSearchMessage] = useState("");
  const searchText = query.trim().toLocaleLowerCase();
  const matches = searchText && !isGoogleMapsUrl(query)
    ? [...board.places, ...landmarks.filter(place => !board.places.some(saved => samePoint(saved, place)))]
      .filter(place => place.displayName.toLocaleLowerCase().includes(searchText))
    : [];
  const [candidate, setCandidate] = useState(null);
  useEffect(() => {
    if (board.selected) setCandidate(null);
  }, [board.selected]);
  useEffect(() => {
    if (!mapAddLocationRequestId) return;
    setCandidate(null);
    setQuery("");
    setShowResults(false);
    setSearchMessage("");
    change({ selected: null });
    if (isMapAddLocationActive) searchInputRef.current?.focus({ preventScroll: true });
  }, [change, isMapAddLocationActive, mapAddLocationRequestId]);
  const point = board.selected || candidate;
  const markerInteractions = !isPickingMapPoint && !isMapAddLocationActive && !isMapSearchReplaceActive;
  const details = useItineraryMarkerDetails(
    board.layers.stops && markerInteractions && !point, itineraryPanelHidden, focusedMapState.focusedMarkerId,
  );
  const { hintedMarkerId, hintEvents } = useItineraryMarkerHint(focusedMapState.focusedItemId);
  const stops = markers.filter(marker => marker.hasCoordinates);
  const detailMarker = stops.find(marker => marker.id === details.detailId);
  const showMarkerNames = !detailMarker && !point;
  const missing = markers.filter(marker => !marker.hasCoordinates);
  const route = stops.map(marker => {
    const { x, y } = project(marker);
    return x + "," + y;
  });
  function close() {
    setCandidate(null);
    board.change({ selected: null });
  }
  function choose(place) {
    const saved = board.places.find(entry => samePoint(place, entry));
    setCandidate(saved ? null : place);
    if (saved) board.focus(saved);
    else board.change({ selected: null });
  }
  function chooseCoordinates({latitude, longitude}) {
    choose({latitude, longitude, displayName: "地圖選點", type: "attraction", source: "map-point",
      mapUrl: googleMapsPointUrl(latitude, longitude)});
  }
  function submitSearch(event) {
    event.preventDefault();
    if (!searchText) return;
    if (isGoogleMapsUrl(query)) {
      const coordinates = parseMapUrlToPoint(query);
      if (coordinates) {
        chooseCoordinates(coordinates);
        setShowResults(false);
        setSearchMessage("");
      } else {
        setSearchMessage("請貼上含座標的 Google Maps 連結。");
      }
      return;
    }
    setShowResults(true);
  }
  function resetTools() {
    setQuery("");
    setShowResults(false);
    setSearchMessage("");
  }
  return <div className={`${className} kyoto-map${isMapAddLocationActive ? " is-map-add-location" : ""}`} onClick={event => {
    if (!event.target.closest("button, .places-search-overlay, .saved-preview")) {
      setShowResults(false);
      close();
      if (markerInteractions && event.target.closest(".kyoto-area")) onFocusItem?.(null);
    }
  }} onKeyDown={event => {
    if (event.key === "Escape") {
      resetTools();
      close();
      if (isMapAddLocationActive) onCancelMapAddLocation?.();
    }
  }}>
    <div className={"kyoto-area" + (isMapAddLocationActive ? " is-picking" : "")} onClick={event => {
      if (!isMapAddLocationActive || event.target.closest("button")) return;
      event.stopPropagation();
      if (point) {
        close();
        return;
      }
      const bounds = event.currentTarget.getBoundingClientRect();
      chooseCoordinates({
        latitude: 35.05 - (event.clientY - bounds.top) / bounds.height / 10,
        longitude: 135.73 + (event.clientX - bounds.left) / bounds.width / 10,
      });
    }}>
      <CityPlan route={board.layers.route ? route : []}/>
      <span className="kyoto-district">京都市</span>
      <span className="kyoto-river">鴨川</span>
      <span className="kyoto-east">東山區</span>
      {landmarks.map(place => {
        if (board.places.some(p=>samePoint(p,place)) || stops.some(p=>samePoint(p,place))) return null;
        const Icon = place.type === "transport" ? Car : Landmark;
        return <button key={place.displayName} className="kyoto-landmark" style={project(place).style}
          type="button" onClick={()=>choose(place)}><Icon size={15}/>{place.displayName}</button>;
      })}
      {board.layers.saved && board.places.map(place => {
        if (board.layers.stops && stops.some(marker => samePoint(place,marker))) return null;
        const selected = board.selected?.key === place.key;
        return <button type="button" key={place.key} className="saved-pin" aria-label={"收藏點位 "+place.displayName}
          aria-pressed={selected} style={project(place).style} onClick={()=>choose(place)}>
          <img alt="" width="36" height="36" src={`data:image/svg+xml;charset=UTF-8,${encodeURIComponent(savedPinSvg(place.type, selected))}`}/>
          {showMarkerNames && <MapMarkerName name={place.displayName}/>}
        </button>;
      })}
      {board.layers.stops && stops.map(marker => {
        const position = project(marker);
        const focused = focusedMapState.focusedMarkerId === marker.id;
        return <button key={marker.id} type="button" onClick={() => {
          if (!markerInteractions) return;
          close();
          details.resetDismissal();
          onFocusItem?.(marker.itemId);
        }} className={`static-map-marker${focused ? " focused" : ""}`} {...hintEvents(marker.id)}
          aria-label={marker.locationName || marker.title} style={position.style}>
          <img alt="" width="32" height="40" src={`data:image/svg+xml;charset=UTF-8,${encodeURIComponent(buildDestinationMarkerSvg({
            order: marker.sequenceNumber || markers.indexOf(marker)+1, color: marker.markerColor,
            fillColor: marker.markerFillColor, textColor: marker.markerTextColor,
            focused,
          }))}`}/>
          {markerInteractions && showMarkerNames && (focused || hintedMarkerId === marker.id) &&
            <MapMarkerName name={marker.locationName || marker.title} focused={focused} motion={focused ? details.motion : undefined}/>}
        </button>;
      })}
    </div>
    <form className="places-search-overlay" role="search" onSubmit={submitSearch}>
      <div className="places-search-row">
        <div className="places-search-control">
          <input ref={searchInputRef} className="places-search-input" aria-label="搜尋地點或貼上 Google Maps 連結"
            autoComplete="off" placeholder="搜尋地點或貼上 Google Maps 連結" value={query}
            onChange={event => {
              setQuery(event.target.value);
              setSearchMessage("");
              setShowResults(!isGoogleMapsUrl(event.target.value));
            }}/>
          {searchText && (
            <button className="places-search-button places-search-clear" type="button" aria-label="清除搜尋"
              onClick={() => { resetTools(); close(); searchInputRef.current?.focus({ preventScroll: true }); }}>
              <X aria-hidden="true" size={16}/>
            </button>
          )}
          <button className="places-search-button" type="submit" aria-label="搜尋地點">
            <Search aria-hidden="true" size={16} strokeWidth={2.2}/>
          </button>
        </div>
        <div className="map-area-tools in-search-row">
          <LayersMenu/>
          {isMapAddLocationActive ? (
            <button type="button" className="mini-button map-add-location-cancel-button active"
              title="取消新增地點" aria-label="取消新增地點" onClick={onCancelMapAddLocation}>
              <X aria-hidden="true"/>
            </button>
          ) : (
            <button type="button" className="mini-button map-route-edit-button" aria-label="編輯地圖路線"
              title="路線編輯可在正式地圖使用" disabled>
              <Route aria-hidden="true"/>
            </button>
          )}
          <FullMapAddButton action={fullMapAdd}/>
        </div>
      </div>
      {(searchMessage || (showResults && searchText && !matches.length)) &&
        <div className="places-search-message" role="status">
          {searchMessage || "示意圖找不到符合的地點"}
        </div>}
      {showResults && matches.length > 0 && <div className="places-prediction-list">
        {matches.map(place => <button type="button" className="places-prediction-option"
          key={place.key || place.displayName} onClick={() => {
            choose(place);
            setQuery(place.displayName);
            setShowResults(false);
          }}>
          <span>{place.displayName}</span>
        </button>)}
      </div>}
    </form>
    {isMapAddLocationActive && !point && (
      <div className="map-point-picker-hint">搜尋地點，或點擊地圖選點</div>
    )}
    <div className="kyoto-caption">
      京都示意圖
      {missing.length && board.layers.stops ? <details>
        <summary>{missingMapPointCount} 個行程缺少座標</summary>
        <div>{missing.map(marker =>
          <button type="button" key={marker.id} onClick={event=>{
            onFocusItem(marker.itemId);
            event.currentTarget.closest("details").open = false;
          }}>{markers.indexOf(marker)+1} · {marker.locationName}</button>
        )}</div>
      </details> : null}
    </div>
    {point && <PlacePreview key={point.key || point.mapUrl} point={point} close={close}
      anchor={project(point)}
      add={value=>{
        onSelectPlaceDetails?.({ ...value, googleMapsUri: value.mapUrl });
        close();
      }}/>}
    {detailMarker && <ItineraryMarkerDetails key={detailMarker.id} marker={detailMarker}
      close={details.close} anchor={project(detailMarker)} motion={details.motion}/>}
  </div>;
}
