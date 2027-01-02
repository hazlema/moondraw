# MoonDraw TODO

## File performance

- [ ] **Parse SVGs once when opening a file.** In `readFile()`, pass the SVG text to `openDrawing()` before calling `parseArt()` so `load()` handles validation. Verify that Open and drop open a new page, Place and Shift-drop insert artwork, and all four paths reject invalid SVGs.
- [x] **Skip the full editor refresh after saving.** Saving updates the page tabs and draft recovery without rebuilding the Layers panel. Verified with 401 visible layer rows.

## Collaboration

- [ ] **Prototype a shared drawing room.** Two people join by invite link and work on different parts of the same page, each using their own local AI provider. The server syncs drawing edits, named cursors, selections and agent progress. Keep CLI access and credentials on each person’s machine.
  - [ ] Automatically lock an object for the first person or agent to start editing it. Show their name and color on the object, with an hourglass for agent work. Release the lock when the edit ends, is canceled or the editor disconnects.
  - [ ] Let everyone preview agent proposals. The requester decides whether to apply an edit and can undo their own changes. Flag conflicts if the target has changed.
  - [ ] Test with two people designing a game HUD while their agents work on the health bar and inventory icons. Explore sharing the full canvas as visual context while limiting edits to the selection.
- [ ] **Bring people and agents into the same voice chat.** Give each agent a distinct voice and let everyone hear its replies. Try push-to-talk for commands so people can joke around without triggering edits. Capture the selection when the speaker starts talking to their agent.
  - [ ] Explore optional agent names, personalities and spoken replies when addressed by name.
  - [ ] **Try borrowing a teammate’s agent.** If your agent is busy, offer to send the request to an available agent whose owner has allowed you to use it. Show whose agent will handle the edit and let the owner revoke access.
  - [ ] **Demo the race for the sun.** Two people race to edit the sun. Only one gets the lock. “That was my sun!” and “Should’ve been faster!” stay in voice chat. The other person selects a mountain and tells their agent “Make this a volcano.” Everyone hears “One volcano coming right up” and sees the preview. Repeat with a borrowed agent.

## Animation

- [ ] **Explore a timeline saved inside the SVG.** Let users scrub, preview and keyframe position, rotation, scale and opacity on individual objects and groups.
  - [ ] Test `data-md-timeline` on the SVG root for format version, frame rate, duration and looping. Store keyframes, pivots and easing in `data-md-keys` on each animated object. Check that saving, reopening and agent edits preserve the motion.
  - [ ] Import tracks as editable Mooncut keyframes. Keep animated parts inside groups independently movable. Verify the puppy’s tail and squirrel’s head rotate around their own pivots while the clouds drift.
  - [ ] Render the same timeline to WebM. Explore a separate animated SVG for browser playback so the editable SVG still opens in both apps.

## Easter eggs

- [x] **Have a little cow jump over the moon in the About dialog.** A nod to the one letter that turns MooTools into MoonTools. Click the sky to jump back.
