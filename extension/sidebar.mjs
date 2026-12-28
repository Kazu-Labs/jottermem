// Call directly from the original user gesture. Firefox uses a window sidebar.
export function openReview(tabId) {
  return chrome.sidePanel.open({ tabId });
}
