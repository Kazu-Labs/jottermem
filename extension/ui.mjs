export const $ = (id) => document.getElementById(id);
export const status = (message) => {
  document.querySelector('[role="status"]').textContent = message;
};

export function syncLabel(value) {
  if (!value) return "Sync devices";
  if (value.error) return "Sync needs attention";
  return (
    "Folder checked " + new Date(value.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  );
}

export async function request(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response || response.error)
    throw Object.assign(Error(response?.error || "Reopen the extension."), { code: response?.code });
  return response.value;
}
