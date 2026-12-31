import { useLayoutEffect } from "react";

export default function usePlacePreviewAnchor(
  dialog, { anchor, mapPixel, mapSelector = ".kyoto-area", gapAbove = 26, gapBelow = 34 },
) {
  useLayoutEffect(() => {
    if (!anchor && !mapPixel) return;
    const element = dialog.current;
    const surface = element.parentElement;
    const map = anchor ? surface.querySelector(mapSelector) : surface;
    if (!map) return;
    const topInset = 74;
    const bottomInset = 14;
    let side;
    function position() {
      const x = anchor ? map.offsetLeft + map.clientWidth * anchor.x / 800 : mapPixel.x;
      const y = anchor ? map.offsetTop + map.clientHeight * anchor.y / 800 : mapPixel.y;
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
  }, [dialog, anchor?.x, anchor?.y, mapPixel?.x, mapPixel?.y, mapSelector, gapAbove, gapBelow]);
}
