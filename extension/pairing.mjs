import { $, status } from "./ui.mjs";
import { connection } from "./sync.mjs";

const help = [
  "Create Jottermem in iCloud Drive. In Finder, choose Keep Downloaded.",
  "In Google Drive for desktop, create My Drive → Jottermem. Mark it Available offline.",
  "Create Dropbox → Jottermem. Right-click the folder and choose Make available offline.",
  "Create OneDrive → Jottermem. Right-click it and choose Always keep on this device.",
  "Create an empty Jottermem folder that your file provider mirrors to both computers.",
];
const prefix = "jottermem-pair-1:";
export function pairing() {
  const modal = $("qr-modal"),
    video = $("scan"),
    canvas = $("qr-code");
  const guide = () => {
    $("guide").textContent = help[$("provider").selectedIndex];
  };
  guide();
  $("provider").onchange = guide;
  let timer, timeout;
  function end() {
    clearTimeout(timer);
    clearTimeout(timeout);
    video.srcObject?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    video.hidden = canvas.hidden = true;
    canvas.width = 0;
  }
  modal.onclose = end;
  $("end-qr").onclick = () => modal.close();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) modal.close();
  });
  window.addEventListener("pagehide", end);
  function open(text) {
    $("qr-text").textContent = text;
    modal.showModal();
    timeout = setTimeout(() => modal.close(), 60000);
  }
  function fail(e) {
    modal.close();
    status(e.message);
  }
  $("show-qr").onclick = async () => {
    try {
      const { encode } = await import("./vendor-qr.mjs");
      const config = await connection();
      if (!config) return;
      const qr = encode(0, "M");
      qr.addData(prefix + config.code);
      qr.make();
      const count = qr.getModuleCount(),
        pixel = 8;
      canvas.width = canvas.height = (count + 8) * pixel;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "black";
      for (let y = 0; y < count; y++)
        for (let x = 0; x < count; x++)
          if (qr.isDark(y, x)) ctx.fillRect((4 + x) * pixel, (4 + y) * pixel, pixel, pixel);
      canvas.hidden = false;
      open(
        "On the second computer, choose Join another device and scan this code. Keep it private. Anyone with this code and the sync files can read your notes.",
      );
    } catch (e) {
      fail(e);
    }
  };
  async function scan(frame, w, h) {
    const { decode } = await import("./vendor-qr.mjs");
    const scale = Math.min(1, 1200 / Math.max(w, h));
    const image = document.createElement("canvas");
    image.width = Math.round(w * scale);
    image.height = Math.round(h * scale);
    const ctx = image.getContext("2d");
    ctx.drawImage(frame, 0, 0, image.width, image.height);
    const data = decode(
      ctx.getImageData(0, 0, image.width, image.height).data,
      image.width,
      image.height,
    )?.data;
    if (!data?.startsWith(prefix) || !/^[a-zA-Z0-9_-]{43}$/.test(data.slice(prefix.length))) return false;
    $("code").value = data.slice(prefix.length);
    modal.close();
    status("Code read locally. Choose the same synced folder to finish.");
    return true;
  }
  $("camera").onclick = async () => {
    try {
      open("Point your camera at the QR code on your first computer. Images stay on this device.");
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (!modal.open) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      video.hidden = false;
      video.srcObject = stream;
      async function next() {
        try {
          if (!modal.open) return;
          if (video.videoWidth && (await scan(video, video.videoWidth, video.videoHeight))) return;
          timer = setTimeout(next, 300);
        } catch (e) {
          fail(e);
        }
      }
      next();
    } catch {
      fail(Error("Camera unavailable. Use a QR image or paste the sync code."));
    }
  };
  $("read-qr").onclick = () => $("qr-file").click();
  $("qr-file").onchange = async () => {
    const file = $("qr-file").files[0];
    $("qr-file").value = "";
    if (!file) return;
    let image;
    try {
      if (file.size > 8 * 1024 * 1024) throw Error("Choose a QR image under 8 MB.");
      image = await createImageBitmap(file);
      if (!(await scan(image, image.width, image.height))) throw Error("No Jottermem pairing code found.");
    } catch (e) {
      fail(e);
    } finally {
      image?.close();
    }
  };
}
