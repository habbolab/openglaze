import { Gallery } from "./gallery.js";
import { assetVar } from "./edits.js";

export const createImages = (ctx, dialog) =>
  new Gallery(dialog, {
    client: () => ctx.stage.client,
    live: (name) => ctx.stage.hasAsset(name),
    canSet: () => ctx.current()?.node.tag === "static_bitmap",
    onInsert: (image) => {
      ctx.insertAsset(image);
      ctx.say(image.name);
    },
    onSet: ({ name, size }) => {
      ctx.change((node) => {
        assetVar(node, name);
        if (size) Object.assign(node.attrs, { width: String(size.width), height: String(size.height) });
      });
      ctx.say(name);
    },
    onFailed: (count) => ctx.say(`Bundles failed: ${count}`, true),
  });
