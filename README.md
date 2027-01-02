<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-on-dark.svg">
    <img src="docs/logo-on-light.svg" alt="MoonDraw" height="56">
  </picture>
</h1>

Draw and edit SVGs by hand, or select part of a drawing and describe the change you want. Preview the result before you apply it.

**[Download MoonDraw for Linux, Windows or Intel Mac](https://github.com/hazlema/moondraw/releases/latest)** · [Desktop setup](docs/desktop.md) · [Try an edit offline](#try-the-cockpit-edit-offline)

For the browser version, download [MoonDraw.html](https://github.com/hazlema/moondraw/raw/refs/heads/main/MoonDraw.html) and open it locally. The file contains the editor, font, icons, curve math and an editable example. Both versions let you draw, save, reopen and export offline.

![MoonDraw with the editable Starling spacecraft](docs/MoonDraw.png)

Choose **Help → About MoonDraw** for the version, MoonTools links and contributors. Click the sky to replay the jump. The links open in a new browser tab. In the desktop app, click a link to copy it.

## First drawing

Choose **File → New drawing** for a blank page. **R** draws rectangles, **E** draws ellipses, and **Shift** constrains them to squares and circles. Drag from the center with **Ctrl** or **Cmd**. Use **N** for freehand strokes, **P** for Bézier paths and **V** to move and resize.

Try making a striped planet.

1. Draw a circle. Press **D** or click **Draw inside**. The name of the container appears on the canvas.
2. Choose a contrasting swatch and drag a rectangle across the circle. The preview clips as you drag. Add more stripes or freehand details.
3. Press **Esc** to finish. Move the planet as a unit. Expand it in **Layers** to move a stripe or reshape the outline independently.
4. Try **Object → Release mask**, then undo. Save with **Ctrl+S** and reopen the SVG. The parts are still editable.

Use the small arrows beside a number to adjust it one step at a time. You can also focus the field and press **↑** or **↓**, or type an exact value and press **Enter**.

### Text

Press **T** and click to type a label, or drag a box to wrap a paragraph. **Enter** starts a new line. Click **Done**, press **Ctrl+Enter** or **Cmd+Enter**, or click outside the box to finish. **Esc** cancels the edit. The finished edit takes one undo step.

- Click existing lettering with **Text**, or double-click it with **Move**. Drag the handles on a finished text box to reflow its words. The box grows to fit extra lines. Widening it keeps the line breaks you typed. Text that runs past the page edge appears in gray while you type and stays outside the exported page.
- The toolbar sets the font, size, alignment, letter spacing and line height for the whole text object. While typing, **Ctrl+B**, **Ctrl+I** and **Ctrl+U** toggle bold, italic and underline. On a Mac, use **Cmd**. Look under **More text options** on a narrow screen.
- Open the font menu and hover or use the arrow keys to preview your lettering. Click a family or press **Enter** to use it. **Load installed fonts** requests family names on this device. The local server checks for `fc-list` on your PATH. The standalone file and systems without Fontconfig use browser font access when available. You can always type a family name.

MoonDraw saves editable SVG text and line spans. Fonts are referenced by name, so the same font needs to be installed on another device for a matching appearance. For imported SVGs with individually positioned or styled segments, including text on a path, click a segment to edit its wording and press **Enter** to finish.

### Work on multiple pages

Click **+** beside the page tabs for a blank page with the same dimensions. Use **File → New drawing** to choose a different size. Opening an SVG or the Starling example adds a page. Double-click the active tab to rename it, or open the arrow next to **+** to switch, rename, duplicate or close pages.

Each page has its own editable SVG, zoom, selection, guides, undo history, prompt and agent request. You can copy artwork between pages. A dot marks unsaved changes. **Save SVG** and **Export** use the active page. Save each drawing you want to keep.

Start a request, switch tabs and draw or start another request there. An hourglass marks a running job. A green sparkle marks a reply ready for review. Return to its tab and click **Review edit**. Choose **Review later** to put a preview aside. Closing the preview with **Esc** or **×** also keeps the reply. **Cancel** discards it. A failed request marks its tab and leaves the prompt available to retry. Closing a busy page asks before canceling its request.

### Place an SVG or convert a picture

Choose **File → Place SVG or image** or the picture tool on the left. An SVG goes straight onto the current page as an editable group. A picture opens a preview. For a tracing reference, choose **Place as image** to embed it locally.

1. Optionally add **Guidance**, such as “Remove the background and keep the planet and rings on separate layers.” Leave it blank for a faithful redraw.
2. Choose **Convert to SVG**. The selected provider receives a PNG of the picture, the conversion instructions and your guidance. Your existing artwork, selection and filename stay local. You can work on another page and return to **Review SVG**.
3. Compare **In drawing**, **Source image** and **SVG only**. **Edit guidance** lets you try again with the same file. **Place SVG** adds one editable group. **Ctrl+Z** removes it in one step.

With **Copy & paste** or a text-only model, copy the prompt and attach **Source PNG** to an image-capable model yourself. Paste the reply or load its SVG, then choose **Preview**. MoonDraw sends nothing automatically in this mode.

Place remembers the original group or **Draw inside** layer while you work. If that layer is deleted or locked, the preview offers to add the group to the page instead. If the conversion fails, **Retry conversion** brings back the picture and guidance for another attempt.

### Solid and gradient fills

Select a shape and click the **Fill** swatch in Appearance or the left toolbar. The popup opens on the current fill type. In **Solid**, pick a color or choose **No paint** to apply it immediately.

Switch to **Gradient** to preview the fill on your artwork. Drag the compass or enter an **Angle**. The pointer aims toward the last color. **Horizontal** points right (0°) and **Vertical** points down (90°). Hold **Shift** while dragging to snap to 15° steps, or focus the dial and use the arrow keys for 1° steps. Choose **Radial** for a fill that spreads out from the center.

The strip always runs from the first color to the last. Click a node below it to change its color and opacity. The checkerboard shows transparency. You can switch to **Solid** and back without losing your gradient draft while the popup is open.

- **Add node** inserts a node at 50% and samples the gradient there. Drag it along the strip or enter a **Position**. The arrows beside the node count let you select overlapping nodes.
- Click the trash icon or press **Delete** on a node to remove it. At least two nodes remain.
- **Apply gradient** commits the preview as one undoable edit. **Esc** cancels. Reopen the fill to edit the nodes again, including in imported SVGs.

### Swatches

In **Appearance → Swatches**, click **Fill** or **Stroke** to switch which paint a swatch changes. Click **+** to save that paint immediately. For a gradient, this saves the individual stop colors.

Choose **Edit** beside Swatches to change the palette without repainting anything.

- Pick a color or enter a hex value and click **Add color**.
- **From drawing** collects colors from the active page, including strokes, gradient stops, effects and embedded pictures. **From image…** reads a local picture or SVG without placing it or sending it to an agent.
- Select one or more colors and click **Remove**. You can also use the arrow keys to move, **Space** to select and **Delete** to remove the selection. **No paint** always stays available.
- To build a palette from just your artwork, use **Select all → Remove → From drawing**.
- **Restore defaults** brings back the original colors. Click **Save swatches** to keep your changes or **Cancel** to discard them.

The standalone editor remembers up to 512 solid colors in this browser across pages and sessions. It skips duplicates and fully transparent colors. For pictures, it keeps up to 64 distinct sampled colors or picks up to 24 representative colors from a more complex image.

### Effects

In **Effects**, check any combination of **Drop shadow**, **Glow** and **Blur**. Click an enabled effect’s name to edit its settings below the list. Uncheck it to compare the drawing with and without that effect. Checking it again restores its settings, even after saving and reopening the SVG.

Shift-click objects or groups to edit them together. A dash in a checkbox means only some layers use that effect. Click it to enable the effect on the remaining layers. A dash in a number field or a split color swatch means the settings vary. The arrows adjust each layer from its own starting value. Type a number to give them all the same value.

MoonDraw applies the checked effects in list order, after any imported SVG filter. **Clear all** removes the selected layers’ filters and remembered settings. **Ctrl+Z** undoes each change across the selection in one step.

### Shape controls

Press **S** and drag a star. Set **Points** to **8** for an octo-star. Lower **Inner radius** for longer spikes or raise it for shallower notches. You can type a percentage, or drag the slider on wider screens. A single undo reverses the whole drag.

Use **Move** (**V**) to select a shape and bring its settings back to the top bar, even after saving and reopening the SVG.

| Shape | Settings |
| --- | --- |
| Star (**S**) | 3–32 points and 1–99% inner radius |
| Polygon (**Y**) | 3–32 sides |
| Rectangle (**R**) | Corner radius |
| Ellipse (**E**) or SVG circle | Horizontal and vertical radii, or one radius for a circle |
| Line (**L**) | Length and angle from the first endpoint |

With nothing selected, the Star, Polygon and Rectangle controls set the next shape's defaults. Moving, resizing and rotating preserve the shape controls. Editing individual nodes or choosing **Path → Object to path** turns the shape into a freeform curve.

### Shape Builder

Select overlapping shapes or paths at the same level in Layers, then press **B** or choose **Path → Shape Builder**. You can also start with the tool and drag a selection box. **Shift-click** adds or removes shapes.

- Hover to see a region. **Click** to separate it into an editable piece.
- **Drag** across regions to merge them. The first region supplies the paint. For example, start on the red side of two overlapping circles and drag through the overlap to make it red too.
- **Alt-click** or **Alt-drag** to cut regions away. On a touchscreen, switch between **Merge** and **Remove** in the top bar.

An open line or curve can divide a shape where it crosses the outline. You can recolor a new piece immediately and keep painting across the other pieces. **Esc** cancels a stroke in progress, and each finished edit takes one undo step. Choose **Done** or press **V** to move the result.

### Group, reorder and mask layers

Select layers at the same level and press **Ctrl+G** to group them. **Ctrl+Shift+G** ungroups an ordinary group. To add a layer to an existing group, drag it onto the middle of the group's row. Layers that were below the group stay behind its artwork.

Double-click a group on the canvas to edit its children. Select the folder in Layers or press **Esc** to move the group as a unit again.

| Drop a layer onto… | What happens |
| --- | --- |
| The upper or lower edge of any row, including the thumbnail | Move above or below that layer. |
| A group folder's **name or thumbnail** | Move into the group. The layer remains visible beyond the group's edges. |
| A shape's **name or thumbnail** | The destination shape stays in place and clips the dropped artwork to its outline. |
| The active **Draw inside** row | Clip to the selected shape or group silhouette. |
| A shape or group **thumbnail** while holding **Shift** | Use the dragged layer as a mask for the destination. |
| The middle of a **Mask** or **Clip** row or its outline | Add to the existing masked or clipped contents. |
| The panel margin or the indent to the left of a child | Move to the top level at the highlighted line. |
| Empty space below the layers | Move behind all other top-level layers. |

Dragging a mask or clip outline out to the top level releases its contents in place.

To clip to a whole group, select its folder, press **D** and drop a layer onto the highlighted row. This also works for an existing child, which clips to the rest of the group. **Esc** finishes Draw inside.

With **Move** (**V**), a clipped layer keeps its full selection box. Drag the empty box to bring hidden artwork back into view. If you deselected it, pick the child again in Layers.

To mask with a selection, put the mask above the target, select both, then choose **Object → Use top layer as mask**. Click the **Mask** or **Clip** badge in Layers to release that mask or clip. **Ctrl+Z** reverses the release.

On a touch screen, start the drag on the thumbnail. On a narrow screen, open the side panel with the button at the top right.

## Grids, snapping and paths

- Use the grid button or **'** to toggle the overlay. Open its arrow for automatic or fixed spacing, square, rectangular or isometric layouts, divisions, angle, origin and line colors. Drag a ruler onto the page for a guide. Drag the guide back to remove it.
- Open the magnet's arrow for presets, tolerance in screen pixels and individual targets. Look for alignment lines, node markers and equal-spacing measurements. Hold **Alt** to bypass snapping. **%** toggles snapping.
- **Shift-click** adds to a selection. Double-click to enter a group or edit a path. **Ctrl-click** goes directly to the underlying part. **F2** renames a layer.
- Select a shape and press **A** to edit its nodes. Drag a box from inside or outside the shape to select nodes. **Shift-drag** adds to the selection and **Shift-click** toggles one node. Drag a selected node or use the arrow keys to move the selection together. **Ctrl+A** selects all nodes on the active path, **Esc** clears the node selection and **V** returns to object selection.
- Double-click anywhere on a segment in Node mode to add a node halfway along it, even on curves. The new node is selected so you can drag it or press **Delete** to remove it. With the pen, drag to create handles. Click the first point to close a path or press **Enter** to finish an open path.
- **Path** contains Union, Difference, Intersection, Exclusion, Division, Cut path, Combine, Break apart and Object to path. Choose shapes at the same level in Layers. The top shape cuts the lower one, regardless of selection order. For an open Division, run the cutting path across the shape from edge to edge.
- Scroll to zoom around the pointer. Pan with **Space** and drag, the middle mouse button, or **H**. Two fingers pan and zoom together. **0** fits the page, **1** sets actual size, **2** fits the selection, **F** toggles panels, and **?** shows shortcuts.

## Take turns with an agent

Select a drawing, some shapes on the same layer level, a photo composition or a single part. Describe the change below the canvas. With nothing selected, the agent receives an empty canvas of the current size and can add a new drawing.

### Try the cockpit edit offline

1. Choose **Copy & paste** in Agent settings if you have a connected provider. Choose **File → Open Starling example** if needed. Expand **Starling** in Layers and select **Cockpit window**.
2. Enter “Shatter this window, keeping the rim” below the drawing. In the single-file app this prepares a prompt. Nothing is sent automatically.
3. For this demo, click **Load SVG…** in the reply dialog and pick [examples/Cracked-window.svg](examples/Cracked-window.svg). This hand-authored reply is also in [the desktop app’s resources](docs/desktop.md#try-the-example).
4. Click **Preview**. Compare **In drawing**, **Original** and **Reply only**. Apply, move the window by hand, then undo twice. The first undo reverses the move and the second restores the old window.

For a real turn, **Copy prompt** to your model and attach the selection PNG if offered. Choose **Keep drawing** while you wait, then **Paste reply** to resume. A reply can be SVG text, a fenced SVG, or a JSON object with an `svg` string. An edit to the requested artwork invalidates the old reply. Changes elsewhere survive.

MoonDraw sends the prompt and selected SVG with the local definitions it needs. Embedded pictures travel as a PNG of the selection, up to 1200 pixels on the longest side, with image placeholders in the SVG. The rest of the page is composed locally for review. Pending requests are held in memory. Save work before leaving.

### Agent settings and installed CLIs

The single HTML file works offline with **Copy & paste**. To use a local CLI, sign in to it in your terminal and launch the [desktop app](docs/desktop.md). For the browser, run `npm start` from the MoonDraw folder with Node.js installed, then open [127.0.0.1:4321](http://127.0.0.1:4321). The gear in the header and **Sparkles → Agent settings** open the same settings.

Choose an installed provider and a model, or leave the model at **CLI default**. **Custom model…** accepts an exact model ID. Pick an effort level or enable fast mode where available. A lightning bolt beside the provider shows when fast mode is selected. The provider determines model access and pricing. Fast mode can increase usage.

Settings are remembered per provider in this browser and apply to new requests across pages. In-flight requests keep their original settings.

| Provider | Executable | Model choices and controls | Optional executable override |
| --- | --- | --- | --- |
| Codex | `codex` | Local model catalog when available, model-specific effort and fast mode | `MOONDRAW_CODEX_BIN` |
| Claude Code | `claude` | Model aliases, effort and fast mode for compatible models | `MOONDRAW_CLAUDE_BIN` |
| Gemini CLI | `gemini` | Model aliases or a model ID | `MOONDRAW_GEMINI_BIN` |
| OpenCode | `opencode` | Recent and favorite models when available, `provider/model` IDs and effort variants | `MOONDRAW_OPENCODE_BIN` |
| Cursor Agent | `cursor-agent` | Custom model ID or CLI default. Vector selections only | `MOONDRAW_CURSOR_BIN` |

MoonDraw looks for supported executables on the server process’s `PATH`. Use the refresh button beside **Provider** after installing a CLI. If you changed `PATH`, restart the app or server from a terminal that sees the change. For an executable outside `PATH`, set its override to the executable path before starting MoonDraw. Paths may contain spaces. Set `PORT` for the browser server or `MOONDRAW_DESKTOP_PORT` for the desktop app.

Discovery checks executables and local model metadata without running a drawing job or testing sign-in. Codex is selected on first use if available. If your saved provider is missing, MoonDraw uses **Copy & paste**. Only submitting a connected request launches a CLI. The configured model service receives the request and may charge for it. Click **×** in the prompt bar to cancel.

The bridge listens on loopback, checks the host and origin, and runs each CLI in a separate temporary directory with tool restrictions. It passes the brief through standard input and removes temporary files afterward. Each CLI manages its own authentication, usage and retention. Tests use temporary executables and mock replies.

## File behavior

- **File → Open SVG** or dropping an SVG opens a new page in standalone MoonDraw. **Shift-drop** places it at the pointer. Pasting an SVG adds it to the current drawing.
- Dropping or pasting a picture opens the same preview as **Place SVG or image**. Placement uses the drop point or the center of the page. MoonDraw accepts PNG, JPEG, GIF, WebP and other pictures the browser can decode. Conversion uses a still PNG of up to one megapixel and 1,536 pixels on its longest side. Embedded PNG, JPEG, GIF and WebP references keep the original file data.
- The first **Save SVG** on a page opens one Save As dialog. Saving again writes to the same file without asking. Rename the page or choose **File → Save as…** to pick another file. A drawing brought in with **Open SVG** asks on its first save, because the browser doesn't say where it came from. The page tab and browser title update when the write succeeds. If the browser lacks a file picker, the local MoonDraw server can open the desktop dialog using `zenity` on your PATH. Only the chosen filename and a random ID for repeat saves return to the editor. The ID works until the server stops, and then the next save asks again.
- Without either picker, **Save SVG** starts a normal browser download using the page name every time. Double-click the tab to change the suggested name. The browser doesn't report renames or cancellations in its download dialog.
- **Export** saves a copy of the page or selection as SVG or 1×–4× PNG without renaming the page. The white page is a viewing background. Use **View → Transparency grid** to see transparent areas, or choose the white background option for PNG.
- The standalone app tries to recover all open pages, the active tab and preferences from browser storage, including older single-drawing drafts. Browser limits and private browsing can prevent recovery, especially with large photographs. Save a file for durable storage. Undo history, ruler guides, prompts, pending requests and replies are session-only.
- This first build supports static SVG primitives, groups, text, local paint references, masks and a subset of filters including editable blur, glow and shadow. Stylesheets, nested SVG viewports, scripts, animation and external resources are unsupported. Some unsupported attributes are stripped. Keep original source files when importing complex artwork.
- Limits include 24 MB per SVG, 16 MB per placed picture, 12,000 SVG elements, and 48 megapixels per PNG. Agent replies are limited to 800,000 characters and must be self-contained vectors.

## Build and test

The build and tests use Node.js. They were tested with Node 24 and Google Chrome. Set `CHROME_PATH` if the browser is in a different location.

```sh
npm ci
npm run build
npm test
```

`npm run build` writes the standalone HTML and `dist/moondraw.js`. The latter exposes `MoonDraw.SvgEditor`. The editor uses native SVG for the document and a separate overlay for interaction. Paper.js handles geometry. The file includes licenses for Paper.js, DM Sans and Lucide.

```html
<div id="drawing" style="height: 700px"></div>
<script src="dist/moondraw.js"></script>
<script type="module">
  const editor = new MoonDraw.SvgEditor(document.querySelector('#drawing'), {
    onChange(svg, { name, kind }) {
      // Keep this draft separate from the host's saved assets.
    }
  })
  await editor.ready
  await editor.load(null, { name: 'New drawing', width: 960, height: 720 })
  // editor.load also accepts markup, a File, a Blob or a readable byte stream.
  const svg = editor.exportSVG()
  // Call editor.destroy() when the host is removed.
</script>
```

A host may pass `svg` and `name` at construction, an `onSave(svg, name)` callback, and an async `agent({ prompt, svg, brief, png, hasImages, replace, signal })` function that returns SVG text. Embedded editors keep a single host-owned document and agent connection. Each mounted editor owns its selection, undo history, pending request and input handling.

### MoonCut preview

`npm run build:mooncut` generates `dist/MoonCut-with-MoonDraw.html` from a temporary copy of the neighboring MoonCut source tree. This adapter was tested against MoonCut `6111ca4`. Use `MOONCUT_DIR` for another checkout. The build checks the source locations it changes and fails if the expected integration points have moved.

In the preview choose **Assets → New asset → Generate asset**, then **Start drawing** or generate a draft as usual. The same editor replaces the static drawing preview. **Show generator** reopens the generation controls. **Rig drawing** and **Save to Assets** read the edited SVG. The original MoonCut checkout and shader generator remain untouched.

MoonCut's existing input checks still apply. A newly generated drawing must pass the plain SVG checks before editing. The rig and library accept local vector effects and masks, but reject embedded photos. Replace reference images with vectors first. MoonCut also has a 3 MB SVG limit. Run `npm run test:mooncut` for the separate browser integration check.

The design references were Affinity Designer's [grids](https://s3-eu-west-1.amazonaws.com/affinity-docs/help/designer/en-US.lproj/pages/DesignAids/grids.html), [snapping](https://s3-eu-west-1.amazonaws.com/affinity-docs/help/designer/en-US.lproj/pages/DesignAids/snapping.html) and [layer clipping](https://s3-eu-west-1.amazonaws.com/affinity-docs/help/designer/en-US.lproj/pages/Layers/layerClip.html), along with Inkscape's [Boolean operations](https://inkscape-manuals.readthedocs.io/en/latest/boolean-operations.html).
