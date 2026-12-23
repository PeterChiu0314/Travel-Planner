import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import AppToaster from "./components/AppToaster.jsx";
import "./styles.css";
import "./components/budget/budget-page.css";
import "./components/timeline/day-board.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
    <AppToaster />
  </React.StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
