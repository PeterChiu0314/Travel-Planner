import {useContext} from "react";
import {SavedContext,samePoint} from "../../../features/savedPlaces/useSavedPlaces.js";
import {LayersMenu,PlacePreview} from "../../../features/savedPlaces/PlacePreview.jsx";
import {Star} from 'lucide-react';
function buildBounds(markers) {
  return markers.reduce(
    (bounds, marker) => ({
      minLat: Math.min(bounds.minLat, marker.latitude),
      maxLat: Math.max(bounds.maxLat, marker.latitude),
      minLng: Math.min(bounds.minLng, marker.longitude),
      maxLng: Math.max(bounds.maxLng, marker.longitude),
    }),
    { minLat: Infinity, maxLat: -Infinity, minLng: Infinity, maxLng: -Infinity },
  );
}

function markerPosition(marker, bounds) {
  const horizontalRange = bounds.maxLng - bounds.minLng;
  const verticalRange = bounds.maxLat - bounds.minLat;
  const left = horizontalRange ? 14 + ((marker.longitude - bounds.minLng) / horizontalRange) * 72 : 50;
  const top = verticalRange ? 14 + ((bounds.maxLat - marker.latitude) / verticalRange) * 72 : 50;

  return { left: `${left}%`, top: `${top}%` };
}

export default function StaticMapProvider({
  markers = [],
  focusedMapState = {},
  missingMapPointCount = 0,
  onFocusItem,
  fullMapAdd,
  isMapAddLocationActive,
  mapAddLocationRequestId,
  onCancelMapAddLocation,
  onSelectPlaceDetails,
  className = "route-map",
}) {
  const endpointIds = focusedMapState.transportEndpointMarkerIds || {};
  const coordinateMarkers = markers.filter((marker) => marker.hasCoordinates);
  const fallbackMarkers = coordinateMarkers.length ? markers.filter((marker) => !marker.hasCoordinates) : markers;
  const b=useContext(SavedContext);
  if (b?.DemoMap) {
    return <b.DemoMap markers={markers} focusedMapState={focusedMapState}
      onFocusItem={onFocusItem} missingMapPointCount={missingMapPointCount} className={className}
      fullMapAdd={fullMapAdd}
      isMapAddLocationActive={isMapAddLocationActive}
      mapAddLocationRequestId={mapAddLocationRequestId}
      onCancelMapAddLocation={onCancelMapAddLocation}
      onSelectPlaceDetails={onSelectPlaceDetails}/>;
  }
  const bounds = buildBounds(coordinateMarkers);
  const stops=b?.layers.stops??true;

  function markerStateClass(marker) {
    const isFocusedStop = focusedMapState.focusedMarkerId === marker.id;
    const isTransportFrom = endpointIds.fromMarkerId === marker.id;
    const isTransportTo = endpointIds.toMarkerId === marker.id;
    const endpointClass = isTransportFrom
      ? " route-stop-transport-endpoint route-stop-transport-from"
      : isTransportTo
        ? " route-stop-transport-endpoint route-stop-transport-to"
        : "";

    return `${isFocusedStop ? " focused" : ""}${endpointClass}`;
  }

  function markerLabel(marker) {
    const index = markers.findIndex((item) => item.id === marker.id);
    return index >= 0 ? index + 1 : "";
  }

  return (
    <div className={className} onClick={e=>{if(b?.selected && !e.target.closest("button,.saved-layers")) b.change({selected:null});}}>
      {b && <div className="saved-static">
        <LayersMenu/>
        {b.layers.saved && b.places.map((p,i)=>stops && coordinateMarkers.some(m=>samePoint({...m,id:""},p))?null:
          <button className="saved-pin" type="button" key={p.key} aria-label={"收藏點位 "+p.displayName}
            style={{left:(18+i*29)+"%",top:(64+i%2*14)+"%"}} onClick={()=>b.focus(p)}><Star size={22} fill="currentColor"/></button>)}
        {b.selected && <PlacePreview key={b.selected.key} point={b.selected} close={()=>b.change({selected:null})}/>}
      </div>}
      {stops && coordinateMarkers.length ? (
        <div className="static-map-marker-layer" aria-label="Static map markers">
          {coordinateMarkers.map((marker) => (
            <button
              className={`static-map-marker${markerStateClass(marker)}`}
              key={marker.id}
              style={{
                ...markerPosition(marker, bounds),
                "--route-marker-color": marker.markerColor || undefined,
                "--route-marker-fill-color": marker.markerFillColor || undefined,
                "--route-marker-text-color": marker.markerTextColor || undefined,
              }}
              type="button"
              onClick={() => onFocusItem?.(marker.itemId)}
            >
              <span className="route-dot">{markerLabel(marker)}</span>
              <span className="static-map-marker-label">{marker.locationName}</span>
            </button>
          ))}
        </div>
      ) : null}
      {fallbackMarkers.length && (b?.layers.route??true) ? <div className="route-line" /> : null}
      {stops && fallbackMarkers.length ? (
        <div className={coordinateMarkers.length ? "static-map-fallback-stops" : undefined}>
          {fallbackMarkers.map((marker) => (
            <button
              className={`route-stop${markerStateClass(marker)}`}
              key={marker.id}
              style={{
                "--route-marker-color": marker.markerColor || undefined,
                "--route-marker-fill-color": marker.markerFillColor || undefined,
                "--route-marker-text-color": marker.markerTextColor || undefined,
              }}
              type="button"
              onClick={() => onFocusItem?.(marker.itemId)}
            >
              <span className="route-dot">{markerLabel(marker)}</span>
              <span className="route-name">{marker.locationName}</span>
            </button>
          ))}
        </div>
      ) : coordinateMarkers.length ? null : (
        <div className="timeline-empty">No route stops to display</div>
      )}
      {missingMapPointCount > 0 ? (
        <div className="map-point-warning">尚有 {missingMapPointCount} 個目的地缺少可用座標</div>
      ) : null}
    </div>
  );
}
