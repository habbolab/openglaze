export const h = (tag, props = {}, ...children) => {
  const el = document.createElement(tag);
  let initial = null;
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null) continue;
    if (key.startsWith("on")) {
      if (typeof value != "function") throw new TypeError(`${key} must be a function`);
      el.addEventListener(key.slice(2), value);
    } else if (key === "value") initial = String(value);
    else if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key in el && typeof value != "string") el[key] = value;
    else if (/^(aria|data)-/.test(key)) el.setAttribute(key, String(value));
    else if (value !== false) el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat(Infinity)) if (child != null && child !== false) el.append(child instanceof Node ? child : String(child));
  if (initial != null) el.value = initial;
  return el;
};

export const disclose = (button, bar) =>
  button.addEventListener("click", () => {
    bar.hidden = !bar.hidden;
    button.setAttribute("aria-expanded", String(!bar.hidden));
  });
