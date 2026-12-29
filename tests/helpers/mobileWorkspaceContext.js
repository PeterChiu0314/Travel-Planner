export function newMobileWorkspaceContext(browser, { baseURL, viewport }) {
  return browser.newContext({
    baseURL,
    viewport,
    hasTouch: true,
    isMobile: true,
    storageState: {
      cookies: [],
      origins: [{
        origin: new URL(baseURL).origin,
        // Start after the user has chosen to continue through the #83 notice.
        localStorage: [{ name: "travel-planner:mobile-desktop-access", value: "1" }],
      }],
    },
  });
}
