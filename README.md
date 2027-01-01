# MoonDraw

Open [MoonDraw.html](MoonDraw.html) in a desktop browser. The file contains the editor, font, icons, curve math and an editable example. You can draw, save, reopen and export with the network disconnected.

![MoonDraw with the editable Starling spacecraft](docs/MoonDraw.png)

## First drawing

Choose **File → New drawing** for a blank page. **R** draws rectangles, **E** draws ellipses, and **Shift** constrains them to squares and circles. Drag from the center with **Ctrl** or **Cmd**. Use **N** for freehand strokes, **P** for Bézier paths and **V** to move and resize.

Try making a striped planet.

1. Draw a circle. Press **D** or click **Draw inside**. The name of the container appears on the canvas.
2. Choose a contrasting swatch and drag a rectangle across the circle. The preview clips as you drag. Add more stripes or freehand details.
3. Press **Esc** to finish. Move the planet as a unit. Expand it in **Layers** to move a stripe or reshape the outline independently.
4. Try **Object → Release mask**, then undo. Save with **Ctrl+S** and reopen the SVG. The parts are still editable.

### Work on multiple pages

Click **+** beside the page tabs for a blank page with the same dimensions. Use **File → New drawing** to choose a different size. Opening an SVG or the Starling example adds a page. Double-click the active tab to rename it, or open the arrow next to **+** to switch, rename, duplicate or close pages.

Each page has its own editable SVG, zoom, selection, guides, undo history, prompt and agent request. You can copy artwork between pages. A dot marks unsaved changes. **Save SVG** and **Export** use the active page. Save each drawing you want to keep.

Start a request, switch tabs and draw or start another request there. An hourglass marks a running job. A green sparkle marks a reply ready for review. Return to its tab and click **Review edit**. Choose **Review later** to put a preview aside. A failed request marks its tab and leaves the prompt available to retry. Closing a busy page asks before canceling its request.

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

### Two drop targets

| Drop a layer onto… | What happens |
| --- | --- |
| The middle of a shape's **name** | The dropped art becomes a child clipped to the visible shape. |
| The **thumbnail** | The dropped art's opacity masks the destination. The mask is editable under the parent. |
| The upper or lower edge of a row | The layer moves above or below its neighbor. |
| A normal group name | The layer joins the group. To use the group's silhouette, select the group and press **D**. |
| Empty space below the layers | The layer moves to the top level. Pulling the outline out releases its contents. |

On a touch screen, start the drag on the thumbnail. On a narrow screen, open the side panel with the button at the top right. **Object** also offers both clipping and masking commands.

## Grids, snapping and paths

- Use the grid button or **'** to toggle the overlay. Open its arrow for automatic or fixed spacing, square, rectangular or isometric layouts, divisions, angle, origin and line colors. Drag a ruler onto the page for a guide. Drag the guide back to remove it.
- Open the magnet's arrow for presets, tolerance in screen pixels and individual targets. Look for alignment lines, node markers and equal-spacing measurements. Hold **Alt** to bypass snapping. **%** toggles snapping.
- **Shift-click** adds to a selection. Double-click to enter a group or edit a path. **Ctrl-click** goes directly to the underlying part. **F2** renames a layer.
- **A** edits nodes. Double-click anywhere on a segment to add a node halfway along it, even on curves. The new node is selected so you can drag it or press **Delete** to remove it. With the pen, drag to create handles. Click the first point to close a path or press **Enter** to finish an open path.
- **Path** contains Union, Difference, Intersection, Exclusion, Division, Cut path, Combine, Break apart and Object to path. Choose shapes at the same level in Layers. The top shape cuts the lower one, regardless of selection order. For an open Division, run the cutting path across the shape from edge to edge.
- Scroll to zoom around the pointer. Pan with **Space** and drag, the middle mouse button, or **H**. Two fingers pan and zoom together. **0** fits the page, **1** sets actual size, **2** fits the selection, **Tab** toggles panels, and **?** shows shortcuts.

## Take turns with an agent

Select a drawing, some shapes on the same layer level, a photo composition or a single part. Describe the change below the canvas. With nothing selected, the agent receives an empty canvas of the current size and can add a new drawing.

### Try the cockpit edit offline

1. Choose **File → Open Starling example** if needed. Expand **Starling** in Layers and select **Cockpit window**.
2. Enter “Shatter this window, keeping the rim” below the drawing. In the single-file app this prepares a prompt. Nothing is sent automatically.
3. For this demo, click **Load SVG…** in the reply dialog and pick [examples/Cracked-window.svg](examples/Cracked-window.svg). This is an included, hand-authored sample response.
4. Click **Preview**. Compare **In drawing**, **Original** and **Reply only**. Apply, move the window by hand, then undo twice. The first undo reverses the move and the second restores the old window.

For a real turn, **Copy prompt** to your model and attach the selection PNG if offered. Choose **Keep drawing** while you wait, then **Paste reply** to resume. A reply can be SVG text, a fenced SVG, or a JSON object with an `svg` string. An edit to the requested artwork invalidates the old reply. Changes elsewhere survive.

MoonDraw sends the prompt and selected SVG with the local definitions it needs. Embedded pictures travel as a PNG of the selection, up to 1200 pixels on the longest side, with image placeholders in the SVG. The rest of the page is composed locally for review. Pending requests are held in memory. Save work before leaving.

### Agent settings and installed CLIs

The single HTML file works offline with **Copy & paste**. To use a local CLI, sign in to it in your terminal, run `npm start` from the MoonDraw folder with Node.js installed, then open [127.0.0.1:4321](http://127.0.0.1:4321). The gear in the header and **Sparkles → Agent settings** open the same settings.

Choose an installed provider and a model, or leave the model at **CLI default**. **Custom model…** accepts an exact model ID. Pick an effort level or enable fast mode where available. A lightning bolt beside the provider shows when fast mode is selected. The provider determines model access and pricing. Fast mode can increase usage.

Settings are remembered per provider in this browser and apply to new requests across pages. In-flight requests keep their original settings.

| Provider | Executable | Model choices and controls | Optional executable override |
| --- | --- | --- | --- |
| Codex | `codex` | Local model catalog when available, model-specific effort and fast mode | `MOONDRAW_CODEX_BIN` |
| Claude Code | `claude` | Model aliases, effort and fast mode for compatible models | `MOONDRAW_CLAUDE_BIN` |
| Gemini CLI | `gemini` | Model aliases or a model ID | `MOONDRAW_GEMINI_BIN` |
| OpenCode | `opencode` | Recent and favorite models when available, `provider/model` IDs and effort variants | `MOONDRAW_OPENCODE_BIN` |
| Cursor Agent | `cursor-agent` | Custom model ID or CLI default. Vector selections only | `MOONDRAW_CURSOR_BIN` |

MoonDraw looks for supported executables on the server process’s `PATH`. Use the refresh button beside **Provider** after installing a CLI. If you changed `PATH`, restart the server from a terminal that sees the change. For an executable outside `PATH`, set its override to the executable path before starting MoonDraw. Paths may contain spaces. Set `PORT` to change the listening port.

Discovery checks executables and local model metadata without running a drawing job or testing sign-in. Codex is selected on first use if available. If your saved provider is missing, MoonDraw uses **Copy & paste**. Only submitting a connected request launches a CLI. The configured model service receives the request and may charge for it. Click **×** in the prompt bar to cancel.

The bridge listens on loopback, checks the host and origin, and runs each CLI in a separate temporary directory with tool restrictions. It passes the brief through standard input and removes temporary files afterward. Each CLI manages its own authentication, usage and retention. Tests use temporary executables and mock replies.

## File behavior

- **File → Open SVG** opens a new page in standalone MoonDraw. **Place image** or **Shift-drop** adds an SVG or embeds a PNG, JPEG, GIF or WebP reference. Pasting an image or SVG works on the canvas.
- **Save SVG** downloads the editable document. **Export** can save the page or just the selection as SVG or 1×–4× PNG. The white page is a viewing background. Use **View → Transparency grid** to see transparent areas, or choose the white background option for PNG.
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

### Mooncut preview

`npm run build:mooncut` generates `dist/Mooncut-with-MoonDraw.html` from a temporary copy of the neighboring Mooncut source tree. This adapter was tested against Mooncut `6111ca4`. Use `MOONCUT_DIR` for another checkout. The build checks the source locations it changes and fails if the expected integration points have moved.

In the preview choose **Assets → New asset → Generate asset**, then **Start drawing** or generate a draft as usual. The same editor replaces the static drawing preview. **Show generator** reopens the generation controls. **Rig drawing** and **Save to Assets** read the edited SVG. The original Mooncut checkout and shader generator remain untouched.

Mooncut's existing input checks still apply. A newly generated drawing must pass the plain SVG checks before editing. The rig and library accept local vector effects and masks, but reject embedded photos. Replace reference images with vectors first. Mooncut also has a 3 MB SVG limit. Run `npm run test:mooncut` for the separate browser integration check.

The design references were Affinity Designer's [grids](https://s3-eu-west-1.amazonaws.com/affinity-docs/help/designer/en-US.lproj/pages/DesignAids/grids.html), [snapping](https://s3-eu-west-1.amazonaws.com/affinity-docs/help/designer/en-US.lproj/pages/DesignAids/snapping.html) and [layer clipping](https://s3-eu-west-1.amazonaws.com/affinity-docs/help/designer/en-US.lproj/pages/Layers/layerClip.html), along with Inkscape's [Boolean operations](https://inkscape-manuals.readthedocs.io/en/latest/boolean-operations.html).
