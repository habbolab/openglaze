export const PALETTE_TYPE = "application/x-glaze-palette";

const v = (key, value, type) => `<var key="${key}" value="${value}" type="${type}"/>`;
const vars = (...list) => `<variables>${list.join("")}</variables>`;
const QUIET = v("mouse_wheel_enabled", "false", "Boolean");

export const PALETTE = [
  { key: "frame", label: "Frame", base: "window", xml: `<frame x="40" y="40" width="300" height="200" params="1073774593" style="3" name="{name}" caption="Window" color="0xff418db0"><children/></frame>` },
  { key: "container", label: "Container", base: "box", xml: `<container width="120" height="60" params="16" style="3" name="{name}"><children/></container>` },
  { key: "background", label: "Fill", base: "fill", xml: `<background width="120" height="60" params="16" style="3" name="{name}" color="0xffffffff" background="true"><children/></background>` },
  { key: "panel", label: "Panel", base: "panel", xml: `<border width="160" height="80" params="144" style="3" name="{name}" color="0x0dadada"><children/></border>` },
  { key: "border", label: "Border", base: "border", xml: `<border width="120" height="60" params="16" style="4" name="{name}"><children/></border>` },
  { key: "region", label: "Region", base: "region", xml: `<region width="80" height="24" params="131089" style="0" name="{name}" treshold="0"><children/></region>` },
  { key: "text", label: "Text", base: "text", xml: `<text width="120" height="17" params="16" style="3" name="{name}" caption="Text">${vars(QUIET)}</text>` },
  { key: "title", label: "Title", base: "title", xml: `<text width="160" height="17" params="16" style="3" name="{name}" caption="Title">${vars(QUIET, v("bold", "true", "Boolean"))}</text>` },
  { key: "paragraph", label: "Paragraph", base: "paragraph", xml: `<text width="200" height="51" params="16" style="3" name="{name}" caption="Text">${vars(QUIET, v("word_wrap", "true", "Boolean"), v("multiline", "true", "Boolean"))}</text>` },
  { key: "button", label: "Button", base: "button", xml: `<button width="90" height="25" params="131089" style="3" name="{name}" caption="Button" width_min="90" width_max="90">${vars(v("text_style", "button_shiny_regular", "String"))}</button>` },
  { key: "button_red", label: "Red button", base: "button", xml: `<button width="90" height="25" params="131089" style="5" name="{name}" caption="Button" color="0x0e33934" width_min="90" width_max="90">${vars(v("text_style", "button_shiny_regular", "String"))}</button>` },
  { key: "input", label: "Input", base: "input", xml: `<border width="150" height="22" params="16" style="4" name="{name}_border"><children><input x="5" y="2" width="141" height="17" params="2177" style="3" name="{name}" caption=""/></children></border>` },
  { key: "checkbox", label: "Checkbox", base: "check", xml: `<container width="142" height="20" params="16" style="3" name="{name}_row"><children><checkbox x="0" y="1" width="20" height="20" params="17" style="3" name="{name}"/><region x="22" y="0" width="120" height="19" params="1" style="3" name="{name}_label"><children><text x="0" y="0" width="120" height="19" params="16" style="3" caption="Option">${vars(QUIET)}</text></children></region></children></container>` },
  { key: "radiobutton", label: "Radio", base: "radio", xml: `<container width="142" height="20" params="16" style="3" name="{name}_row"><children><radiobutton x="0" y="0" width="20" height="20" params="17" style="3" name="{name}"/><region x="22" y="0" width="120" height="19" params="1" style="3" name="{name}_label"><children><text x="0" y="0" width="120" height="19" params="16" style="3" caption="Option">${vars(QUIET)}</text></children></region></children></container>` },
  { key: "dropmenu", label: "Dropmenu", base: "menu", xml: `<dropmenu width="150" height="24" params="177" style="0" name="{name}"/>` },
  { key: "bitmap", label: "Picture", base: "picture", xml: `<bitmap width="48" height="48" params="16" style="0" name="{name}">${vars(v("pivot_point", "center", "String"), v("stretched_x", "false", "Boolean"), v("stretched_y", "false", "Boolean"))}</bitmap>` },
  { key: "static_bitmap", label: "Asset", base: "asset", xml: `<static_bitmap width="64" height="51" params="16" style="3" name="{name}">${vars(v("asset_uri", "wired_box_lines_png", "String"), v("stretched_x", "false", "Boolean"), v("stretched_y", "false", "Boolean"), v("fit_size_to_contents", "true", "Boolean"))}</static_bitmap>` },
  { key: "list", label: "List", base: "list", xml: `<scrollable_itemlist_vertical width="200" height="100" params="16" style="3" name="{name}">${vars(v("spacing", "6", "int"))}<children/></scrollable_itemlist_vertical>` },
  { key: "grid", label: "Grid", base: "grid", xml: `<scrollable_itemgrid_vertical width="200" height="100" params="2065" style="3" name="{name}"><children/></scrollable_itemgrid_vertical>` },
  { key: "tabs", label: "Tabs", base: "tabs", xml: `<tab_context width="240" height="30" params="16" style="3" name="{name}"><children><tab_button x="0" y="0" width="80" height="32" params="17" style="3" name="{name}_1" caption="One"/><tab_button x="80" y="0" width="80" height="32" params="17" style="3" name="{name}_2" caption="Two"/></children></tab_context>` },
];

export const names = (entry, base) => [...entry.xml.matchAll(/name="([^"]*)"/g)].map((found) => found[1].replaceAll("{name}", base));

export const markup = (entry, base) => entry.xml.replaceAll("{name}", base);
