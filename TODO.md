# MoonDraw TODO

## File performance

- [ ] **Parse SVGs once when opening a file.** In `readFile()`, pass the SVG text to `openDrawing()` before calling `parseArt()` so `load()` handles validation. Verify that Open and drop open a new page, Place and Shift-drop insert artwork, and all four paths reject invalid SVGs.
- [ ] **Skip the full editor refresh after saving.** In `save()`, update the page tabs with `renderPages()` and keep draft recovery intact. Verify that saving updates the correct tab’s unsaved indicator without rebuilding the Layers panel, even with hundreds of rows expanded.

## Collaboration

- [ ] **Prototype a shared drawing room.** Two people join by invite link and work on different parts of the same page, each using their own local AI provider. The server syncs drawing edits, named cursors, selections and agent progress. Keep CLI access and credentials on each person’s machine.
  - [ ] Reserve only the artwork being edited. Let everyone preview agent proposals and flag conflicts if the target changes. Undo should affect only the requesting person’s edits.
  - [ ] Test with two people designing a game HUD while their agents work on the health bar and inventory icons. Explore sharing the full canvas as visual context while limiting edits to the selection.

## Animation

- [ ] **Explore a timeline saved inside the SVG.** Let users scrub, preview and keyframe position, rotation, scale and opacity on individual objects and groups.
  - [ ] Test `data-md-timeline` on the SVG root for format version, frame rate, duration and looping. Store keyframes, pivots and easing in `data-md-keys` on each animated object. Check that saving, reopening and agent edits preserve the motion.
  - [ ] Import tracks as editable Mooncut keyframes. Keep animated parts inside groups independently movable. Verify the puppy’s tail and squirrel’s head rotate around their own pivots while the clouds drift.
  - [ ] Render the same timeline to WebM. Explore a separate animated SVG for browser playback so the editable SVG still opens in both apps.
