// Rebuild from this directory with npm ci --ignore-scripts && node build.mjs.
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const mit = readFileSync("node_modules/fflate/LICENSE", "utf8");
const apache = readFileSync("node_modules/jsqr/LICENSE", "utf8");
for (const [name, contents, notices] of [
  ["zip", 'export {unzipSync} from "fflate";', mit],
  [
    "qr",
    'export {default as encode} from "qrcode-generator";export {default as decode} from "jsqr";',
    "qrcode-generator 1.4.4\n" +
      mit.replace("2026 Arjun Barrett", "2009 Kazuhiko Arase") +
      "\njsQR 1.4.0 by Cosmo Wolfe\n" +
      apache,
  ],
]) {
  await build({
    stdin: { contents, resolveDir: process.cwd() },
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    banner: { js: "/* Generated with scripts/vendor/build.mjs\n" + notices.replace(/[ \t]+$/gm, "") + "*/" },
    outfile: fileURLToPath(new URL("../../extension/vendor-" + name + ".mjs", import.meta.url)),
  });
}
