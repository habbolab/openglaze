export const TYPES = [
  "background", "bitmap", "bitmap_fill", "border", "border_notify", "boxsizer", "bubble", "bubble_pointer_down", "bubble_pointer_left",
  "bubble_pointer_right", "bubble_pointer_up", "button", "button_group_center", "button_group_left", "button_group_right", "button_icon",
  "button_thick", "checkbox", "closebutton", "container", "container_button", "display_object_wrapper", "dropmenu", "dropmenu_item",
  "droplist", "droplist_item", "formatted_text", "frame", "frame_notify", "gradient", "header", "html", "icon", "iconbutton", "input",
  "itemgrid", "itemgrid_horizontal", "itemgrid_vertical", "itemlist", "itemlist_horizontal", "itemlist_vertical", "label", "link",
  "maximizebox", "menu", "menu_item", "minimizebox", "notify", "null", "password", "radiobutton", "region", "restorebox", "scaler",
  "scaler_horizontal", "scaler_vertical", "scrollable_itemgrid_vertical", "scrollable_itemlist", "scrollable_itemlist_horizontal",
  "scrollable_itemlist_vertical", "scrollbar_horizontal", "scrollbar_vertical", "selector", "selector_list", "shape", "static_bitmap",
  "stroke", "submenu", "tab_button", "tab_container_button", "tab_content", "tab_context", "tab_selector", "text", "toolbar", "tooltip", "widget",
];

export const COMMON = ["frame", "container", "border", "background", "region", "text", "button", "input", "checkbox", "radiobutton", "dropmenu", "bitmap", "static_bitmap", "itemlist_vertical", "scrollable_itemlist_vertical", "itemgrid_vertical", "scrollable_itemgrid_vertical", "tab_context", "tab_button"];

export const HOLDERS = new Set(["frame", "container", "border", "background", "region", "header", "itemlist", "itemlist_horizontal", "itemlist_vertical", "itemgrid", "itemgrid_horizontal", "itemgrid_vertical", "scrollable_itemlist", "scrollable_itemlist_vertical", "scrollable_itemlist_horizontal", "scrollable_itemgrid_vertical", "tab_context", "tab_content", "tab_selector", "selector", "selector_list", "container_button", "tab_container_button", "boxsizer", "bubble", "toolbar", "widget", "gradient", "frame_notify", "border_notify", "notify"]);

export const VAR_TYPES = ["String", "Boolean", "int", "uint", "Number", "hex", "Array", "Map"];

export const ATTRIBUTES = ["name", "caption", "x", "y", "width", "height", "params", "style", "color", "background", "visible", "blend", "tags", "treshold", "clipping", "dynamic_style", "id", "width_min", "width_max", "height_min", "height_max"];

export const KINDS = {
  name: "string", caption: "string", tags: "string",
  x: "int", y: "int", width: "int", height: "int", width_min: "int", width_max: "int", height_min: "int", height_max: "int", id: "int", treshold: "int",
  params: "uint", style: "uint", blend: "number", color: "color",
  visible: "boolean", background: "boolean", clipping: "boolean", dynamic_style: "dynamic",
};

export const DYNAMIC_STYLES = ["lifted_hover", "button", "brightness_and_shadow_under", "brightness_and_shadow_under_gentle", "reward_track_item"];

export const PARAM_GROUPS = [
  { key: "hscale", label: "H scale", mask: 192, options: [[0, "fixed"], [64, "move"], [128, "stretch"], [192, "center"]] },
  { key: "vscale", label: "V scale", mask: 3072, options: [[0, "fixed"], [1024, "move"], [2048, "stretch"], [3072, "center"]] },
  { key: "halign", label: "H align", mask: 786432, options: [[0, "left"], [262144, "right"], [786432, "center"]] },
  { key: "valign", label: "V align", mask: 3145728, options: [[0, "top"], [1048576, "bottom"], [3145728, "middle"]] },
];

export const PARAM_FLAGS = [
  ["input_event_processor", 1],
  ["route_input_events_to_parent", 2, 3],
  ["observe_parent_input_events", 4, 5],
  ["internal_event_handling", 8, 9],
  ["use_parent_graphic_context", 16],
  ["bound_to_parent_rect", 32],
  ["mouse_dragging_trigger", 256, 257],
  ["mouse_dragging_target", 32768],
  ["horizontal_mouse_scaling_trigger", 4096],
  ["vertical_mouse_scaling_trigger", 8192],
  ["mouse_scaling_target", 65536],
  ["expand_to_accommodate_children", 131072],
  ["resize_to_accommodate_children", 16384, 147456],
  ["reflect_horizontal_resize_to_parent", 4194304],
  ["reflect_vertical_resize_to_parent", 8388608],
  ["force_clipping", 1073741824],
  ["inherit_caption", 2147483648],
].map(([name, bit, value = bit]) => ({ name, bit, value }));

export const STATES = [["hover", 4], ["pressed", 16], ["selected", 8], ["focused", 2], ["active", 1], ["disabled", 32]];

export const PARAM_KNOWN = [...PARAM_GROUPS.map((group) => group.mask), ...PARAM_FLAGS.map((flag) => flag.bit)].reduce((all, bits) => (all | bits) >>> 0, 0);

export const decodeParams = (bits) => ({
  groups: Object.fromEntries(PARAM_GROUPS.map((group) => [group.key, (bits & group.mask) >>> 0])),
  flags: new Set(PARAM_FLAGS.filter((flag) => (bits & flag.bit) !== 0).map((flag) => flag.name)),
  rest: (bits & ~PARAM_KNOWN) >>> 0,
});

export const CAPTIONED = new Set(["frame", "text", "button", "button_thick", "input", "password", "label", "link", "tab_button", "checkbox", "radiobutton", "dropmenu_item", "droplist_item", "menu_item", "header", "tooltip", "formatted_text", "html", "notify", "frame_notify", "bubble"]);

const v = (key, value, type) => ({ key, value, type });
const TEXT_VARS = [v("mouse_wheel_enabled", "false", "Boolean")];

export const TEMPLATES = {
  frame: { attrs: { width: "300", height: "200", params: "1073774593", style: "3", caption: "Window", color: "0xff418db0" }, kids: [] },
  container: { attrs: { width: "120", height: "60", params: "16", style: "3" }, kids: [] },
  border: { attrs: { width: "120", height: "60", params: "16", style: "4" }, kids: [] },
  background: { attrs: { width: "120", height: "60", params: "16", style: "3", color: "0xffffffff", background: "true" }, kids: [] },
  region: { attrs: { width: "80", height: "24", params: "17", style: "3", treshold: "0" }, kids: [] },
  text: { attrs: { width: "120", height: "17", params: "16", style: "3", caption: "Text" }, vars: TEXT_VARS },
  button: { attrs: { width: "90", height: "25", params: "131089", style: "3", caption: "Button", width_min: "90", width_max: "90" } },
  button_thick: { attrs: { width: "120", height: "28", params: "131089", style: "3", caption: "Button", width_min: "120", width_max: "120" } },
  input: { attrs: { width: "120", height: "17", params: "2177", style: "3", caption: "" } },
  checkbox: { attrs: { width: "20", height: "20", params: "17", style: "3" } },
  radiobutton: { attrs: { width: "20", height: "20", params: "17", style: "3" } },
  dropmenu: { attrs: { width: "150", height: "24", params: "17", style: "3" } },
  bitmap: { attrs: { width: "40", height: "40", params: "16", style: "0" } },
  static_bitmap: { attrs: { width: "40", height: "40", params: "16", style: "0" }, vars: [v("asset_uri", "", "String")] },
  itemlist_vertical: { attrs: { width: "150", height: "100", params: "16", style: "3" }, kids: [] },
  scrollable_itemlist_vertical: { attrs: { width: "150", height: "100", params: "16", style: "3" }, kids: [] },
  itemgrid_vertical: { attrs: { width: "150", height: "100", params: "16", style: "0" }, kids: [] },
  scrollable_itemgrid_vertical: { attrs: { width: "150", height: "100", params: "16", style: "3" }, kids: [] },
  tab_context: { attrs: { width: "200", height: "30", params: "16", style: "3" }, kids: [] },
  tab_button: { attrs: { width: "80", height: "32", params: "17", style: "3", caption: "Tab" } },
};

export const template = (tag) => {
  const found = TEMPLATES[tag] ?? { attrs: { width: "60", height: "20", params: "16", style: "3" } };
  return { attrs: { ...found.attrs }, vars: found.vars ? found.vars.map((item) => ({ ...item })) : null, kids: found.kids ? [] : null };
};
