import { sizeOf, union } from "./canvas.js";
import { walk } from "./model.js";
import { num, tops } from "./state.js";

export const GAP = 6;
export const MARGIN = 10;
export const DISTRIBUTE_MIN = 3;

const boxOf = (node) => ({ x: num(node.attrs.x), y: num(node.attrs.y), width: num(node.attrs.width), height: num(node.attrs.height) });

export const preferred = (parent, after) => {
  if (after) return { x: num(after.attrs.x), y: num(after.attrs.y) + num(after.attrs.height) + GAP };
  if (!parent.kids?.length) return { x: MARGIN, y: MARGIN };
  const boxes = parent.kids.map(boxOf);
  return { x: Math.min(...boxes.map((box) => box.x)), y: Math.max(...boxes.map((box) => box.y + box.height)) + GAP };
};

// A frame stacks the new element under its content and grows to fit; other holders try the preferred point, the corner, then beside each child.
export const spot = (made, parent, room, wanted) => {
  const area = room ? { width: Math.round(room.width), height: Math.round(room.height) } : { width: num(parent.attrs.width), height: num(parent.attrs.height) };
  const { width, height } = boxOf(made);
  const boxes = (parent.kids ?? []).map(boxOf);
  const fits = ({ x, y }) => x >= 0 && y >= 0 && x + width <= area.width && y + height <= area.height;
  const free = ({ x, y }) => boxes.every((box) => x >= box.x + box.width || x + width <= box.x || y >= box.y + box.height || y + height <= box.y);
  const x = Math.max(0, Math.min(wanted.x, area.width - width));
  if (parent.tag === "frame") {
    const y = free({ x, y: wanted.y }) ? wanted.y : Math.max(MARGIN, ...boxes.map((box) => box.y + box.height + GAP));
    return { x, y, grow: Math.max(0, y + height + MARGIN - area.height) };
  }
  const tries = [wanted, { x: MARGIN, y: MARGIN }, ...boxes.flatMap((box) => [{ x: box.x, y: box.y + box.height + GAP }, { x: box.x + box.width + GAP, y: box.y }])];
  return tries.find((at) => fits(at) && free(at)) ?? { x, y: Math.max(0, Math.min(wanted.y, area.height - height)) };
};

export const aligned = (items, box, axis, at) => {
  const size = sizeOf(axis);
  return items.map((item) => ({ ...item, from: item, [axis]: item[axis] + Math.round(box[axis] + (box[size] - item.rect[size]) * at - item.rect[axis]) }));
};

// Spreads items so the gaps between them are equal; when they overlap too much for that, spaces their centres evenly instead.
export const distributed = (list, axis, order) => {
  const size = sizeOf(axis);
  const centre = (item) => item.rect[axis] + item.rect[size] / 2;
  const by = (key) => (a, b) => key(a) - key(b) || order.get(a.id) - order.get(b.id);
  const items = [...list].sort(by((item) => item.rect[axis]));
  if (items.length < DISTRIBUTE_MIN) return [];
  const box = union(items.map((item) => item.rect));
  const gap = (box[size] - items.reduce((sum, item) => sum + item.rect[size], 0)) / (items.length - 1);
  const to = (item, start) => ({ ...item, from: item, [axis]: item[axis] + Math.round(start) - Math.round(item.rect[axis]) });
  if (gap < 0) {
    const ordered = items.sort(by(centre));
    const first = centre(ordered[0]);
    const step = (centre(ordered.at(-1)) - first) / (ordered.length - 1);
    return ordered.map((item, index) => to(item, first + step * index - item.rect[size] / 2));
  }
  let at = box[axis];
  return items.map((item) => {
    const start = at;
    at += item.rect[size] + gap;
    return to(item, start);
  });
};

export const moved = (list) => list.filter((item) => item.x !== item.from.x || item.y !== item.from.y);

export const createArrange = (ctx, buttons) => {
  const placed = () => ctx.shapesOf(ctx.app.selection, "move").map((item) => ({ ...item, rect: ctx.stage.rect(item.id) })).filter((item) => item.rect);
  const apply = (list) => {
    const changed = moved(list);
    if (changed.length) ctx.applyShapes(changed, true);
  };
  const treeOrder = () => {
    const order = new Map();
    walk(ctx.app.layout, (node) => {
      order.set(node.id, order.size);
    });
    return order;
  };
  return {
    align(axis, at) {
      const items = placed();
      const box = items.length > 1 ? union(items.map((item) => item.rect)) : items.length ? ctx.areaOf(items[0].id) : null;
      if (box) apply(aligned(items, box, axis, at));
    },
    distribute(axis) {
      apply(distributed(placed(), axis, treeOrder()));
    },
    refreshArrange() {
      const count = tops(ctx.app.layout, ctx.app.selection).length;
      for (const button of buttons) button.disabled = button.dataset.action.startsWith("distribute-") ? count < DISTRIBUTE_MIN : !count;
    },
  };
};
