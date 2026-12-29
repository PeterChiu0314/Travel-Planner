import { useState } from "react";
import "./mobile-access-gate.css";

const preferenceKey = "travel-planner:mobile-desktop-access";

function shouldShowNotice() {
  const isPhone = navigator.userAgentData?.mobile ??
    /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent);
  if (!isPhone) return false;

  try {
    return window.localStorage.getItem(preferenceKey) !== "1";
  } catch {
    return true;
  }
}

export default function MobileAccessGate({ children }) {
  const [showNotice, setShowNotice] = useState(shouldShowNotice);
  if (!showNotice) return children;

  function continueToWorkspace() {
    try {
      window.localStorage.setItem(preferenceKey, "1");
    } catch {
      // Storage can be disabled. Continue for this page load.
    }
    setShowNotice(false);
  }

  return (
    <main className="mobile-access-gate" aria-labelledby="mobile-access-notice">
      <h1 id="mobile-access-notice">行動版介面調整中，請暫時使用電腦版。</h1>
      <button type="button" onClick={continueToWorkspace}>繼續使用電腦版</button>
    </main>
  );
}
