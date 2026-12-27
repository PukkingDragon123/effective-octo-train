// The build (vite.config.js) gzips big geometry files in place, under the same name: about half the download.
// Whoever reads one goes through unpack(); a file that is not gzipped (dev server, or a host that already unpacked it) passes.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function unpack(buffer) {
  const b = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buffer;
  return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const parse = GLTFLoader.prototype.parse;
GLTFLoader.prototype.parse = function (data, path, onLoad, onError) {
  if (!(data instanceof ArrayBuffer)) return parse.call(this, data, path, onLoad, onError);
  unpack(data).then((d) => parse.call(this, d, path, onLoad, onError)).catch((e) => (onError ? onError(e) : console.error(e)));
};
