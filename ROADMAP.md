# GenSpec roadmap

## Now: real client drawings

Loading the engineer's TP1 reference markup (a three sheet nitrogen test pack, marked up in Acrobat) showed what breaks on a real client drawing.

- [x] Rotated sheets export the way the studio shows them: crop box and page rotation applied, so a portrait page shown landscape is not exported sideways.
- [x] Comments already on a drawing (Acrobat or Bluebeam markups) stay in the exported test pack, as the studio shows them.
- [x] Text is located along its own direction, so vertical line numbers and text on rotated sheets are found where they are printed.
- [x] The valve tool picks up area numbered tags such as 45BA-195 and 82-ESDV-301.
- [x] Mark up for me works on sheets with no text layer (scans, or text drawn as outlines): the AI gives an estimated spot, which is snapped to the pipe and flagged "check it".
- [ ] Run Mark up for me on the TP1 sheets with no text layer and judge how close the estimated spots land.

## Next: house practice knowledgebase

Teach GenSpec how this business marks up a test pack, so its drawings and the AI's suggestions match what their engineers produce.

1. **House practice profile.** The conventions as editable data in Settings, each marked "Default, confirm with engineer": scope highlight colour, valve line-up numbering, callout wording, when each point is used. Test pressure rules stay in `src/rules` as deterministic code, never the AI.
2. **AI instructions built from the profile.** The drawing reading prompt assembled per test type (hydrotest or nitrogen leak test), with a worked example distilled from TP1 (kinds of points and why, no client tags or names).
3. **Markup importer.** Read Acrobat and Bluebeam comments from an uploaded drawing and turn them into GenSpec markups: v-numbers become the valve line-up, "Install a spade SP n" becomes a spade, highlighted lines become the scope, other callouts become notes. Each pack the engineers share then becomes a scored example for the AI.
4. **Draw it their way.**
   - Scope highlight that follows the pipe, one colour per test pack.
   - Valve line-up number (v1, v2...) kept separate from the drawing tag, with a green or red fill for open or closed.
   - One SP series for spades and blinds.
   - Visible callout notes with a leader arrow.
   - Test pack legend showing the calculated test pressure.
   - Numbers frozen once a pack is issued; valves added later take a suffix (v41a).

## Questions for the engineer

Conventions read from TP1 that need confirming before they become defaults:

- [ ] **Valve colours.** Is green open and red closed, for the test line-up?
- [ ] **Test pressure.** 90.25 bar is 0.95 x 95 barg. Is the rule 95% of design pressure, or 95% of the relief valve set pressure (also 95 barg on these sheets)?
- [ ] **Test type.** Is TP1 a nitrogen leak test with helium probing at the flanges? What hold time and acceptance criteria apply?
- [ ] **Valve numbers.** Do the v-numbers restart at v1 for each test pack?
- [ ] **Lettered items.** Why are SP A and Nitrogen injection Point B lettered when the others are numbered?
- [ ] **Spade or blind.** Is the choice between "Install a spade" and "Install a blind" only about the fitting (spade between flanges, blind on an open end)?
- [ ] **Late valves.** Are suffixes (v41a, v41b) the standard for valves added after the line-up is issued?
- [ ] **Use of the drawing.** May TP1 be sent to the AI service for testing and kept as a private benchmark (never shipped in the app)?
