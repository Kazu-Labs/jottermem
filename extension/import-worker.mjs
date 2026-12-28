// Keep decompression and parsing off the library page. Terminating this worker
// cancels processing without leaving unreviewed text in browser storage.
import { readFiles } from "./import-reader.mjs";

self.onmessage = async ({ data: { files, notes } }) => {
  try {
    self.postMessage({ result: await readFiles(files, notes) });
  } catch (error) {
    self.postMessage({
      error:
        error.code !== undefined
          ? "Couldn’t read the ZIP. Extract it and choose the text or JSON files."
          : error.message,
    });
  }
};
