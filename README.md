# openGlaze

A studio for designing Habbo windows in Habbo's own layout XML, drawn by a real openclient as you work.

![openGlaze with the navigator from Examples open and an element selected](docs/images/studio.png)

**[Open in your browser](https://habbolab.github.io/openglaze/)** ·
**[openclient](https://github.com/habbolab/openclient)** ·
**[Extension store](https://github.com/habbolab/extensions)** ·
**[Write an extension](https://github.com/habbolab/openclient/blob/main/docs/extensions.md)**

## What you can do

- **See the real thing.** The stage is a live openclient, so a window looks exactly as the game draws it.
- **Build by hand or by mouse.** Add elements, drag, resize and edit every attribute, or type the XML and watch it
  change.
- **Start from Habbo's own windows.** Examples opens any layout from the client's bundles.
- **Bring in any window.** Import opens a layout from a `.hab` bundle, or a window open in the client.
- **Use the game's images.** Images browses the pictures in the client's bundles and adds one as an Asset.
- **Switch the look.** Theme converts the layout or the selection to Volter, Ubuntu, Illumina Light or Illumina Dark.
- **Try it in the game.** Try hands the mouse and keyboard to the client, so buttons, inputs and tabs work.
- **Run a script with it.** The Extension tab installs your window and its script into the client on the stage.
- **Take it with you.** Copy the XML, copy a script that opens it, or download a whole extension as a zip.

![The Extension tab running a window, and the Export panel](docs/images/overview.png)

## Put a design in an extension

Download zip in the Export tab gives a folder that openclient installs as it is:

| File | What is in it |
|---|---|
| `extension.json` | the name and version from the Export tab, `uses`, `files` and `layouts` |
| `<name>.js` | the script from the Extension tab, or the snippet Copy JS gives when that is empty |
| `windows/<layout name>.xml` | the layout |

Open the zip in openclient under From a file, or unzip it into a folder extension. The `layouts` field lists the XML
files, and the client hands their text to the script in `ext.layouts`:

```json
{
 "name": "My window",
 "version": "1.0.0",
 "files": ["my-window.js"],
 "layouts": ["windows/my_window.xml"]
}
```

```js
const ext = oc.extension();
const win = ext.ui.layout(ext.layouts["windows/my_window.xml"], { menu: "My window", command: ":my_window" });
win.click("save", () => win.text("title", win.value("greeting")));
win.open();
```

Copy JS gives a script like this one, with a handler for every named button, input, checkbox and dropmenu. Copy XML
gives the layout alone, to put in such a file or to pass to `ext.ui.layout` as a string.

`ext.ui.layout` needs a recent openclient; on an older one the snippet stops with an error in the log.

## Run it locally

You need [Node 18](https://nodejs.org) or newer for the build, and any static server. There is no npm install and no
framework: plain HTML, CSS and ES modules.

```sh
node build.mjs
python3 -m http.server 8080
```

Then open `http://localhost:8080/`. The status at the top says Ready once the client has started.

| Command | What it does |
|---|---|
| `node build.mjs` | puts an openclient build into ./client, from ../openclient |
| `node build.mjs --from <folder>` | builds it from another openclient checkout |
| `node build.mjs --download` | uses the latest openclient release instead |
| `node --test test/*.test.js` | runs the tests in ./test |

The stage uses `./client` when there is one, else `../openclient/` next to the page, as on GitHub Pages. `./client` is
not committed.

It opens the client with `index.html?embed`. Embed mode starts the game without a login, without the start page and
with none of your own extensions. Run installs your extension as a temporary one, so a normal start of openclient
removes it.

## Reference

### The studio

| Part | What it does |
|---|---|
| Elements | click to add into the selected container, or drag onto the stage; the list below adds any element type |
| Layout | the element tree as `name [type]`; click to select, Shift or Ctrl click to add to the selection, drag to reorder or to move into another container; Up and Down with Shift move to the first or last place |
| Visible | the checkbox on each row shows or hides the element on the stage only; the `visible` attribute is not changed |
| Search, Tags, + and - | filter the tree by name, type, caption or tag; show the tags on each row; expand or collapse every row |
| Warnings | under the tree, with the rows marked: duplicate names in a window, `threshold` for `treshold`, attributes the parser ignores, a style with no skin and no theme, variables the type does not read, a child wholly outside its parent |
| Stage | the window as the game draws it; click to select (Alt: the parent), drag to move, the 8 handles resize, double click edits the caption |
| Arrange | align left, right, top or bottom, centre horizontally or vertically, distribute horizontally or vertically; to the selection's bounds, or to the parent for a single element |
| Guides | moves and resizes snap edges and centres to the siblings and the parent, and moves to equal gaps, ahead of the Snap step; Alt during a drag turns them off |
| Grid, Snap | snap moves and resizes to the Snap step |
| Rects | outlines every element, the invisible ones dashed |
| Background | the stage colour, kept between visits, and an image from a file behind the window with its opacity, for the session only; Clear resets them |
| Status bar | the cursor on the desktop, the cursor in the selected element, and the selection's rectangle |
| Localise | captions and texts as the hotel shows them, or their raw keys |
| Locale | the hotel whose language the stage uses; changing it restarts the client |
| Try | hands the mouse and keyboard to the game, to use the window as it works |
| State | shows the selected element, or its whole window, hovered, pressed, selected, focused, active or disabled on the stage; the XML is not changed, and selecting another element clears it |
| Theme | converts the whole layout, or the selection with everything in it, to Volter, Ubuntu, Illumina Light or Illumina Dark: each style becomes the target theme's style with the same intent, or its base style when there is none, as Habbo's ThemeManager does, and its color is cleared; styles with no theme are counted as skipped, and converting back can give another style; one undo step |
| Properties | the selected element: every attribute the window manager reads, theme and style by intent, the params bits as Flags, and the variables, with the keys the type reads, their types, values and current defaults |
| XML | the document as text; edits apply as you type, the caret selects the element it is in |
| Export | Copy XML, Copy JS or Download zip, see [Put a design in an extension](#put-a-design-in-an-extension); Save PNG saves the selected element as the stage draws it |
| Extension | the extension's script; Run (Ctrl+Enter) installs it with the layout into the client on the stage, Stop removes it, the log shows its errors and the client's console |
| Examples | the client's own window layouts, to start from |
| Import | Bundle lists the layouts in a `.hab` file to open one; Client lists the windows open in the client on the stage and opens one as XML, as the client serialises it; a name typed in Search finds a nested window too |
| Images | the PNG images in the client's bundles, searched by name; Insert adds an Asset (`static_bitmap`) with `asset_uri` set and the image's size, Set puts it on the selected Asset; only the window manager's images show on the stage, All bundles lists the rest too |
| Open, Save, Save as | `.xml` files, written in place where the browser allows it, else uploaded and downloaded |

A `.xml` file dropped on the page opens it; a `.hab` file opens in Import.
The open document is kept in the browser between visits.

### Keys

| Key | What it does |
|---|---|
| Ctrl+Z, Ctrl+Shift+Z | undo, redo |
| Ctrl+S, Ctrl+Shift+S, Ctrl+O | save, save as, open |
| Ctrl+D | duplicate |
| Ctrl+C, Ctrl+X, Ctrl+V | copy, cut and paste the selection as layout XML, between documents and tabs too; pasted names are made unique |
| Delete | remove |
| Escape | select the parent |
| Arrows | move the selection by 1; with Shift by the Snap step, or 10 when it is 1 |
| Alt and arrows | resize the selection |
| Ctrl+Enter | in the script, run the extension |

In the Layout tree the arrows walk the rows and open or close them; in the tabs they switch tabs. In the script, Tab
indents; Escape then Tab leaves the editor. The stage takes focus too, so every edit works without a mouse.

### Layout files

openGlaze reads and writes the XML the client's window manager reads:

```xml
<layout name="my_window" width="300" height="200">
  <window>
    <frame x="80" y="60" width="300" height="200" params="1073774593" style="3" caption="My window">
      <children>
        <button x="14" y="12" width="90" height="25" params="131089" style="3" name="save" caption="Save"/>
      </children>
    </frame>
  </window>
</layout>
```

A bare `<window>` or a single element opens too and is saved wrapped in a `<layout>`. The client's own layouts, in
openclient's `src/assets/*/*.xml`, open as they are.

### ext.ui.layout

`ext.ui.layout(xml, options)` builds a window from layout XML and returns a handle to it.

| | |
|---|---|
| Options | `title` (the frame caption), `menu` (`true` or a caption: a settings menu entry), `command` (chat commands that open it), `shortcut` (a key combo that toggles it), `x`, `y`, `center` |
| Showing | `open()`, `close()`, `toggle()`, `isOpen`, `dispose()`; the frame's close button closes it |
| Elements | `element`, `find(name)` |
| Values | `text(name, value?)`, `value(name, value?)`, `checked(name, value?)`, `bind(name, ref)` |
| Looks | `show(name, visible)`, `enable(name, enabled)`, `color(name, "rrggbb")` |
| Events | `on(name, type, fn)`, `click(name, fn)` |

See openclient's [extension guide](https://github.com/habbolab/openclient/blob/main/docs/extensions.md) for the rest.

## Source

| File | What it holds |
|---|---|
| `src/main.js`, `src/starter.js` | wires the parts together: update, select, load, the actions and the tabs |
| `src/state.js`, `src/store.js` | app state, undo and saved settings |
| `src/edits.js` | adding, placing, moving, duplicating, removing, pasting |
| `src/arrange.js` | placement, align and distribute |
| `src/source.js`, `src/lines.js`, `src/editor.js` | the XML tab and the code editor |
| `src/examples.js`, `src/importer.js`, `src/images.js`, `src/gallery.js`, `src/theme.js`, `src/dialogs.js` | the Examples, Import, Images and Theme tools |
| `src/publish.js` | the Export and Extension tabs |
| `src/toolbar.js`, `src/palette.js`, `src/keys.js`, `src/files.js` | stage toolbar, palette, keys, clipboard, files and file drops |
| `src/model.js`, `src/schema.js`, `src/validate.js`, `src/export.js`, `src/zip.js`, `src/layouts.js` | the document model and the pure logic the tests cover |
| `src/host.js`, `src/canvas.js`, `src/tree.js`, `src/inspector.js`, `src/extension.js`, `src/dom.js` | the stage, the overlay on it, the tree, the properties and the workbench |

## License

[MIT](LICENSE)
