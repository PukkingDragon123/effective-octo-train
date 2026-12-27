// Files that are not worth waiting for: a picture is downloaded when something that wears it comes near the camera
// (textureStream.js calls the function), and all others in the background once the menu is up (fetchLaterFiles).
const queue = [];

export function laterFile(url) {
  let p = null;
  const get = () => (p ||= fetch(url, { cache: 'force-cache' }).then((r) => (r.ok ? r.blob() : null)).catch(() => (p = null)));
  queue.push(get);
  return get;
}

/** The rest, a few at a time so that whatever is needed now goes first. */
export async function fetchLaterFiles(lanes = 3) {
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (queue.length) await queue.shift()();
  }));
}
