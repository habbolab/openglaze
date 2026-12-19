import "./dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundle, controls, fileSlug, layoutPath, manifest, slug, snippet, titleOf, uses, windowName } from "../src/export.js";
import { parse } from "../src/model.js";

const LAYOUT = parse(`<layout name="My%20Window" width="300" height="200" version="0.1"><window>
  <frame name="main" caption="Shop">
    <children>
      <button name="buy" caption="Buy"/>
      <button name="buy" caption="Again"/>
      <button name="header_button_close"/>
      <input name="amount"/>
      <checkbox name="gift"/>
      <dropmenu name="colour"/>
      <text name="label" caption="\${shop.title}"/>
    </children>
  </frame>
</window></layout>`);

test("slugs and paths", () => {
  assert.equal(slug(" My Window.XML "), "my_window");
  assert.equal(slug("***"), "window");
  assert.equal(fileSlug("My Ext v1.2"), "my-ext-v1.2");
  assert.equal(fileSlug("..."), "extension");
  assert.equal(windowName(LAYOUT), "my_window");
  assert.equal(layoutPath(LAYOUT, "x.xml"), "windows/my_window.xml");
  assert.equal(windowName(parse(`<layout name=""><window/></layout>`), "From File.xml"), "from_file");
});

test("titleOf prefers a plain frame caption", () => {
  assert.equal(titleOf(LAYOUT), "Shop");
  assert.equal(titleOf(parse(`<layout name="x"><window><frame caption="\${t}"/></window></layout>`)), "x");
  assert.equal(titleOf(parse(`<layout name="\${a}"><window/></layout>`)), "Window");
});

test("controls lists each named control once, skipping the close button", () => {
  assert.deepEqual(controls(LAYOUT), { buttons: ["buy"], inputs: ["amount"], checks: ["gift"], menus: ["colour"] });
});

test("the snippet opens the layout and wires every control", () => {
  const text = snippet(LAYOUT, "x.xml");
  assert.match(text, /ext\.ui\.layout\(ext\.layouts\["windows\/my_window\.xml"\], \{ menu: "Shop", command: ":my_window" \}\)/);
  assert.match(text, /win\.click\("buy", \(\) => \{/);
  assert.match(text, /win\.on\("amount", "change"/);
  assert.match(text, /win\.on\("gift", "WE_UNSELECTED"/);
  assert.match(text, /win\.on\("colour", "select"/);
  assert.match(text, /win\.open\(\);\n$/);
  assert.deepEqual(uses(text), []);
});

test("uses reads the permissions a script needs", () => {
  assert.deepEqual(uses("ext.packets.send('x')"), ["packets", "send"]);
  assert.deepEqual(uses("ext.game.say('hi'); ext.storage.get()"), ["send", "game", "storage"]);
  assert.deepEqual(uses("ext.state('a', 1, { persist: true })"), ["storage"]);
});

test("manifest and bundle", () => {
  const parts = { name: "My Ext", version: "1.0.0", script: "ext.game.whisper('a')", path: "windows/w.xml", xml: "<layout/>" };
  assert.deepEqual(manifest(parts), { name: "My Ext", version: "1.0.0", uses: ["send", "game"], files: ["my-ext.js"], layouts: ["windows/w.xml"] });
  assert.equal(manifest({ ...parts, id: "x" }).id, "x");
  const { name, bytes } = bundle(parts);
  assert.equal(name, "my-ext.zip");
  const text = new TextDecoder().decode(bytes);
  for (const file of ["my-ext/extension.json", "my-ext/my-ext.js", "my-ext/windows/w.xml"]) assert.ok(text.includes(file), file);
});
