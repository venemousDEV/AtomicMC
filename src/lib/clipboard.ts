// Small helper to put a picture on the system clipboard.
//
// The webview can write images straight to the Windows clipboard, so this
// needs no extra Tauri plugin. The picture arrives as a `data:` URL (that is
// how the backend sends screenshots) and the clipboard wants a real Blob.

/** Turns a `data:` URL into a Blob, keeping its image type. */
function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  // The header looks like "data:image/png;base64".
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? "image/png";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Copies a picture (given as a `data:` URL) to the system clipboard.
 *
 * Throws a readable error when the system cannot take an image, so the
 * caller can tell the user what to do next.
 */
export async function copyImageToClipboard(dataUrl: string): Promise<void> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
    throw new Error("This system cannot copy images to the clipboard");
  }
  const blob = dataUrlToBlob(dataUrl);
  if (typeof ClipboardItem.supports === "function" && !ClipboardItem.supports(blob.type)) {
    throw new Error(`This system cannot copy ${blob.type} images`);
  }
  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
}
