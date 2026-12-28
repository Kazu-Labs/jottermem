import { unzipSync } from "./vendor-zip.mjs";
import { reviewFiles } from "./imports.mjs";
const limit = 40 * 1024 * 1024;
const tooLarge = "Choose at most 40 MB of text and up to 2,000 files. Extract large exports first.";

export async function readFiles(files, notes) {
  let size = 0,
    count = 0;
  const decoded = [];
  if (files.reduce((sum, f) => sum + f.size, 0) > limit || files.length > 2000) throw Error(tooLarge);
  function include(name, length) {
    if (!/\.(md|txt|json)$/i.test(name) || /(?:^|\/)(?:\.|__MACOSX)/.test(name)) return false;
    size += length;
    if (size > limit || ++count > 2000) throw Error(tooLarge);
    return true;
  }
  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      const data = new Uint8Array(await file.arrayBuffer());
      const all = unzipSync(data, {
        filter: (entry) => {
          if (
            /\.json$/i.test(entry.name) &&
            !/(?:^|\/)(?:conversations(?:-\d+)?|MyActivity|chat_messages|messages)\.json$/i.test(entry.name)
          )
            return false;
          return include(entry.name, entry.originalSize);
        },
      });
      for (const [name, raw] of Object.entries(all))
        decoded.push({ name: name.split("/").pop(), text: new TextDecoder().decode(raw) });
    } else if (include(file.name, file.size)) decoded.push({ name: file.name, text: await file.text() });
  }
  if (!decoded.length)
    throw Error("No supported files found. Try the exported conversations.json or Markdown files.");
  return reviewFiles(decoded, notes);
}
