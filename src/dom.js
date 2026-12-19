export const h = (tag, props = {}, ...children) => {
  const el = document.createElement(tag);
  let initial = null;
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === "value") initial = String(value);
    else if (key.startsWith("on") && typeof value == "function") el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key in el && typeof value != "string") el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat(Infinity)) if (child != null && child !== false) el.append(child instanceof Node ? child : String(child));
  if (initial != null) el.value = initial;
  return el;
};

export const clear = (el) => {
  el.replaceChildren();
  return el;
};
