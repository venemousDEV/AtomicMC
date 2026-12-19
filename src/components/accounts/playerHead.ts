// Draws a small square "player head" picture for an account: the head face of
// the skin assigned to it (offline accounts only), or a simple pixel face
// made from the theme colours when no skin is assigned. Returns a data URL so
// it can go straight into an <img>: the account rows and sidebar use the real
// head, and the add-account form previews the fallback face.

import { listSkinAssignments, readSkinPng } from "@/lib/skins";

/** Size of the generated head picture, in pixels. */
const HEAD_SIZE = 64;

/** Returns the head picture for `accountUuid`, or a fallback pixel face. */
export async function readPlayerHead(
  accountUuid: string,
  username: string,
): Promise<string> {
  try {
    const assignments = await listSkinAssignments();
    const skinId = assignments[accountUuid];
    if (skinId !== undefined) {
      const bytes = await readSkinPng(skinId);
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], { type: "image/png" }),
      );
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const head = drawSkinHead(image);
        if (head !== null) return head;
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  } catch (err: unknown) {
    console.error("Could not read the skin for the account card", err);
  }
  return drawAccountFace(username);
}

/** Copies the head face (8 x 8 at 8,8) and the hat layer on top. */
function drawSkinHead(image: HTMLImageElement): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = HEAD_SIZE;
  canvas.height = HEAD_SIZE;
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.imageSmoothingEnabled = false;
  context.scale(HEAD_SIZE / 8, HEAD_SIZE / 8);
  context.drawImage(image, 8, 8, 8, 8, 0, 0, 8, 8);
  // Only 64x64 skins have the hat layer.
  if (image.naturalHeight === 64) {
    context.drawImage(image, 40, 8, 8, 8, 0, 0, 8, 8);
  }
  return canvas.toDataURL("image/png");
}

/** A tiny pixel face drawn in theme colours for accounts without a skin. */
export function drawAccountFace(username: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 8;
  const context = canvas.getContext("2d");
  if (context === null) return "";

  const styles = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;
  const face = token("--card", "#ffffff");
  const hair = token("--foreground", "#111111");
  const background = token("--muted", "#888888");
  // A light accent varies the hair with the name so faces are not identical.
  let hash = 0;
  for (const char of username) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const tone = token("--primary", hair);

  context.fillStyle = background;
  context.fillRect(0, 0, 8, 8);
  context.fillStyle = face;
  context.fillRect(1, 2, 6, 6);
  context.fillStyle = hash % 2 === 0 ? hair : tone;
  context.fillRect(1, 1, 6, 1);
  context.fillRect(1, 2, 1, 2);
  context.fillRect(6, 2, 1, 2);
  context.fillRect(2, 5, 1, 1);
  context.fillRect(5, 5, 1, 1);
  context.fillStyle = hair;
  context.fillRect(3, 6, 2, 1);
  return canvas.toDataURL("image/png");
}
