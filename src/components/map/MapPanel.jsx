import { Component, useEffect, useState } from "react";
import StaticMapProvider from "./providers/StaticMapProvider.jsx";
import { buildMapProviderAdapterInput } from "../../lib/mapProviderAdapter.js";
import { DEFAULT_MAP_PROVIDER_ID, getMapProviderConfig } from "../../lib/mapProviderConfig.js";
import {
  buildMapProviderDiagnostics,
  shouldLogMapProviderDiagnostics,
} from "../../lib/mapProviderDiagnostics.js";

export function loadGoogleMapProviderModule() {
  return import("./providers/GoogleMapProvider.lazy.jsx");
}

class GoogleMapBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <StaticMapProvider {...this.props.providerProps} /> : this.props.children;
  }
}

export default function MapPanel({
  markers = [],
  focusedMapState,
  onFocusItem,
  providerId,
  enableRealMap = true,
  mode = "formal",
  enableDayBoardPreviewMap = false,
  viewportKey = "default",
  missingMapPointCount = 0,
  canPickMapPoint = false,
  hasActiveMapPointEditor = false,
  isPickingMapPoint = false,
  isMapAddLocationActive = false,
  isMapSearchReplaceActive = false,
  mapAddLocationRequestId = 0,
  mapPickingMode = null,
  mapPointPickFeedback = "",
  onCancelMapPointPick,
  onCancelMapAddLocation,
  onCancelMapSearchReplace,
  onPickMapPoint,
  onRouteOverrideChange,
  onRouteEditCollaborationEvent,
  onRouteEditPresenceChange,
  onSelectPlaceDetails,
  onStartMapSearchReplace,
  onStartMapPointPick,
  routeOverridePointsBySegment = {},
  routeOverrideSaveError = "",
  routeEditCollaboration = {},
  className = "route-map",
}) {
  const envProviderId = import.meta.env?.VITE_MAP_PROVIDER || DEFAULT_MAP_PROVIDER_ID;
  const apiKey = import.meta.env?.VITE_GOOGLE_MAPS_API_KEY || "";
  const placesEnabled = import.meta.env?.VITE_GOOGLE_MAPS_PLACES_ENABLED || "";
  const previewApiKey = mode === "demo" && enableDayBoardPreviewMap
    ? import.meta.env?.VITE_DAY_BOARD_PREVIEW_GOOGLE_MAPS_KEY?.trim()
    : "";
  const providerConfig = getMapProviderConfig({
    providerId: previewApiKey ? "google" : providerId || envProviderId,
    enableRealMap,
    mode,
    apiKey: previewApiKey || apiKey,
    placesEnabled,
    enableDemoPreviewMap: Boolean(previewApiKey),
  });
  const adapterInput = buildMapProviderAdapterInput({ markers, focusedMapState, onFocusItem });
  const [GoogleProvider, setGoogleProvider] = useState(null);
  const [googleProviderLoadFailed, setGoogleProviderLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    if (!providerConfig.canLoadRealMap || providerConfig.providerId !== "google") {
      setGoogleProvider(null);
      setGoogleProviderLoadFailed(false);
      return () => {
        cancelled = true;
      };
    }

    setGoogleProviderLoadFailed(false);
    loadGoogleMapProviderModule()
      .then((module) => {
        if (!cancelled) setGoogleProvider(() => module.default);
      })
      .catch(() => {
        if (!cancelled) {
          setGoogleProvider(null);
          setGoogleProviderLoadFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [providerConfig.canLoadRealMap, providerConfig.providerId]);

  useEffect(() => {
    const search = typeof window === "undefined" ? "" : window.location.search;
    if (!shouldLogMapProviderDiagnostics(search)) return;

    console.info(
      "[MapPanel] provider diagnostics",
      buildMapProviderDiagnostics(providerConfig, { loaderFailed: googleProviderLoadFailed }),
    );
  }, [
    googleProviderLoadFailed,
    providerConfig.apiKeyAvailable,
    providerConfig.canLoadRealMap,
    providerConfig.fallbackProviderId,
    providerConfig.fallbackReason,
    providerConfig.mode,
    providerConfig.placesEnabled,
    providerConfig.placesLibraries,
    providerConfig.providerId,
    providerConfig.requestedProviderId,
  ]);

  const providerProps = {
    markers: adapterInput.markers,
    focusedMapState: {
      focusedItemId: adapterInput.focusedItemId,
      focusedItemType: adapterInput.focusedItemType,
      focusedMarkerId: adapterInput.focusedMarkerId,
      transportEndpointMarkerIds: adapterInput.transportEndpointMarkerIds,
    },
    onFocusItem: adapterInput.onMarkerFocus,
    className,
    providerConfig,
    viewportKey,
    missingMapPointCount,
    canPickMapPoint,
    hasActiveMapPointEditor,
    isPickingMapPoint,
    isMapAddLocationActive,
    isMapSearchReplaceActive,
    mapAddLocationRequestId,
    mapPickingMode,
    mapPointPickFeedback,
    onCancelMapPointPick,
    onCancelMapAddLocation,
    onCancelMapSearchReplace,
    onPickMapPoint,
    onRouteOverrideChange,
    onRouteEditCollaborationEvent,
    onRouteEditPresenceChange,
    onSelectPlaceDetails,
    onStartMapSearchReplace,
    onStartMapPointPick,
    routeOverridePointsBySegment,
    routeOverrideSaveError,
    routeEditCollaboration,
  };

  if (GoogleProvider) {
    return (
      <GoogleMapBoundary providerProps={providerProps}>
        <GoogleProvider {...providerProps} />
      </GoogleMapBoundary>
    );
  }

  return (
    <StaticMapProvider {...providerProps} />
  );
}
