# GenSpec roadmap

## Now: real client drawings

Loading the engineer's TP1 reference markup (a three sheet nitrogen test pack, marked up in Acrobat) showed what breaks on a real client drawing.

- [x] Rotated sheets export the way the studio shows them: crop box and page rotation applied, so a portrait page shown landscape is not exported sideways.
- [x] Comments already on a drawing (Acrobat or Bluebeam markups) stay in the exported test pack, as the studio shows them.
- [x] Text is located along its own direction, so vertical line numbers and text on rotated sheets are found where they are printed.
- [x] The valve tool picks up area numbered tags such as 45BA-195 and 82-ESDV-301.
- [x] Mark up for me works on sheets with no text layer (scans, or text drawn as outlines): the AI gives an estimated spot, which is snapped to the pipe and flagged "check it".
- [ ] Run Mark up for me on the TP1 sheets with no text layer and judge how close the estimated spots land.

## Help for readers who are not engineers

So someone with no piping background can follow a job from start to finish.

- [x] **Help panel on every screen** (Help in the top bar, or the ? key): a guide to the current page (what it is for, steps, what to watch out for), a checklist for the current job that ticks itself off from what the job holds, a five-minute read on how a pipeline test works, and a searchable plain-English word list.
- [x] **Getting started card** on the dashboard: the guided demo, the basics, or the word list.
- [x] **Words that explain themselves.** Dotted-underline headings on Job setup, Calculations, Lists, Spread diagrams and Settings, and the tool name in the Markup studio's hint bar, open a short meaning when clicked. The Markup studio panel says what the selected item is.
- [ ] Engineer to read the help text (`src/help/glossary.ts` and `src/help/guides.ts`) and correct anything simplified too far, for example the B31.8 test factor, which depends on the location class.

## Next: house practice knowledgebase

Teach GenSpec how this business marks up a test pack, so its drawings and the AI's suggestions match what their engineers produce.

- [x] **House practice profile.** A House practice card in Settings, each value marked "Default, confirm with engineer": scope colour per test pack, valve open and closed colours, line-up prefix (v) and late valve letters, the SP prefix shared by spades and blinds, the callout wording for each kind of point (spade, blind, vent, drain, nitrogen injection or fill, instrument point) and when each point is used. Test pressure rules stay in `src/rules` as deterministic code, never the AI.
- [x] **AI instructions built from the profile.** The drawing reading prompt gets the house conventions for the job's test type (hydrotest or nitrogen leak test), with a worked example of the kinds of points and why. No client tags or names.
- [x] **Markup importer.** "Import comments as markups" in the studio reads the Acrobat and Bluebeam comments on the uploaded drawing: a v-number becomes the valve's line-up number (a green or red fill on the valve, left as a comment or painted into the page, sets it open or closed; a valve with neither is set closed and flagged for checking), "Install a spade SP n" or "Install a blind SP n" becomes a spade or blind flange with that tag, a vent, drain, injection or instrument point callout places that point at its arrow, a highlighter stroke becomes the test pack scope in the section of the nearest colour, the hand-drawn test pack legend is left out (GenSpec draws its own from the calculations), and any other comment becomes a note. Importing again replaces the earlier import. The original comments are then hidden on screen, in the AI's page images and in the export, so nothing shows twice; a checkbox brings them back. The PDF itself is never changed.
- [x] **AI scored against the engineer.** With imported markups on a page, the drawing register shows how the AI's read compares: what the engineer marked, what the AI found, missed and added, per kind of item, and whether valve positions agree. The AI side is where Mark up for me would place its suggestions on a clean sheet, so nothing is added to the drawing.
- [x] Import TP1 (locally, nothing sent anywhere): 97 comments give 94 markups, including 48 numbered valves (42 with their open or closed state read from the painted colours; the other 6 are on the scanned sheet), all 6 spades and blinds, the injection, vent and instrument points and 24 scope lines.
- [ ] Score the AI on TP1, once the engineer agrees the drawing may be sent to the AI service.
- [x] **Draw it their way.**
  - Scope line that follows the pipe, one colour per test pack, with the test pack legend giving each pack's calculated test pressure.
  - Valve line-up numbers (v1, v2...) in an orange badge, kept separate from the drawing tag, with a green or red fill for open or closed. Typed numbers are kept; the rest number in placement order.
  - One SP series for spades and blinds (the prefix is a setting).
  - Visible callout notes with a leader arrow (the Note tool), plus a one-click house wording callout for a selected point.
  - Numbers frozen when a pack is approved; a valve added later takes the nearest number with a letter (v41a).

## Then: design change markups

The engineer's second reference is a tie-in redline, not a test pack: three as-built P&IDs (two scanned sideways, one CAD print with no text layer) marked up in Acrobat with callouts, new lines, a reducing tee, a double block and bleed arrangement, and white boxes over parts of the original. GenSpec already does the hard parts (rotated scans, keeping the original unaltered, comments kept in the export, lists from markups). This is what it takes to produce that redline, and better, from the job data.

- [x] Turn a sheet that was scanned sideways, a quarter turn at a time. Markups follow the sheet and the export prints it upright.
- [x] Symbol size per drawing (50%, 75%, standard, 125%), for dense sheets where full size symbols cover the linework.
- [x] Note callouts with a leader arrow and an optional highlight (yellow box in the studio, red text in the export). An empty note is never printed.
- [x] **Design change tool set.** The toolbar switches between test pack tools and design change tools, so neither set crowds the other. Keyboard shortcuts work from either.
- [x] **New pipe run.** Drawn as a heavy red line, labelled with its size and line number (NL-1, NL-2... until the number is typed).
- [x] **Fittings.** Reducer, reducing tee, cap, line crossing and cut point, with their sizes printed beside them, turned in quarter steps. Flange pairs use the Joint tool, so they land in the joint register too.
- [x] **Off-sheet connector.** An arrow flag naming the drawing the line continues on.
- [x] **Double block and bleed as one item.** Two block valves with the bleed between, the valve and bleed sizes printed, one row in the valve line-up. The bleed shows open while the blocks are closed.
- [x] **Tie-in points.** TI-01, TI-02... in a hexagon bubble on a short leader, with size and type (cold cut, hot tap, flanged, welded).
- [x] **Removals shown, not hidden.** A hatched box over what is removed, so the original stays readable underneath (the reference blanks it out with white boxes).
- [x] **New construction marker.** A red dot on two short bars, as their drawings flag a newly constructed line, so an existing line can be marked as new without redrawing it over the original. It joins the new line list.
- [x] **Lists from the redline.** Tie-in register (size, type, existing and new line, isolation, sheet, status), new line list, and a rough material take-off (pipe, fittings, double block and bleeds) counted from the markups by deterministic code. They sit in their own "Design change" group on the Lists page, export to Excel, and join the test pack only when the drawing has a redline.
- [x] **More redline lists.** New valve list (valves placed with the design change tools, plus double block and bleeds, with type, rating, end connection and operator) and an isolation list for the tie-in work (every double block and bleed, plus any valve or blind linked to a tie-in, with the state it is held in, lock number and sign-offs). The tie-in register fills its isolation column from them; new valves join the take-off and the valve line-up.
- [ ] **Bolted joint material in the take-off.** Flanges, gaskets and bolt sets, once the pipe class sheets are in.
- [x] **Cross-sheet checks.** An off-sheet connector names the page of this drawing (or the other drawing) it continues on and the line it carries. GenSpec pairs it with the connector on that page pointing back and flags one with no matching end, pointing at its own page, or carrying a different line number (the kind of one digit slip seen in the reference). Flags show in the panel, as an amber outline in the studio (never exported) and in an "Off-sheet connections" list that joins the test pack.
- [x] **Revision clouds per revision.** A markup added after the first issue records its revision and carries a triangle with the letter, clouded while that revision is current; when the next revision is issued the cloud goes and the triangle stays. A "Changes by revision" list groups the redline items and every later addition by revision, in plain words, and joins the test pack.
- [x] **Redline feeds the test pack.** Job setup lists the new lines on the redline; one click makes a line a test section with its size, length (from the new line list), standard outside diameter and STD wall, and puts the tie-ins, valves and joints on that line in the same section. If a line's size or length changes later, the card says the section differs and can update it. Tie-ins join the joint register: a flanged tie-in as a bolted joint, a welded, cold cut or hot tap tie-in as a weld with no gasket or bolts.
- [x] **Edits and deletions per revision.** When a client comment starts the next revision, GenSpec keeps the markups as they were issued. Anything edited since (moved, opened or closed, resized, renumbered, moved to another section, reworded) gets the triangle of the revision that changed it, clouded while that revision is current; a deleted item leaves a cloud with its tag struck through until the next revision. The Changes by revision list adds a read only row for each edit ("Now open, was closed") and deletion. A line-up number written on at approval is not counted as a change.

### Questions for the engineer: design change

- [x] **Red dots.** Answered: a red dot marks a newly constructed pipeline.
- [ ] **Double bars.** What do the double bars beside each red dot mean: where the new construction starts, a cut, or a spade?
- [ ] **Line number.** One callout names a line number one digit different from the line it points to. Typo, or a different line?
- [ ] **Share of the work.** How much of the work is design change redlines compared with test packs? Should design change be its own job type in GenSpec?
- [ ] **Formats.** Is there a tie-in register, isolation list or MTO format the team already uses? A blank sample of each would set the columns.
- [ ] **Pipe class data.** Can we have the piping class sheets (flange rating, gasket, bolt sizes) so the MTO and the joint register fill themselves in?
- [ ] **Tie-in welds.** Are tie-in welds that cannot be pressure tested handled as golden welds (full NDT instead), and should the test pack list them?
- [ ] **White boxes.** Do the white boxes over the original always mean "removed"? Would struck through or hatched removals be acceptable instead?
- [ ] **Use of the drawing.** May this redline be sent to the AI service for testing and kept as a private benchmark (never shipped in the app)?

## Questions for the engineer: test packs

Conventions read from TP1 that need confirming before they become defaults:

- [ ] **Valve colours.** Is green open and red closed, for the test line-up?
- [ ] **Test pressure.** 90.25 bar is 0.95 x 95 barg. Is the rule 95% of design pressure, or 95% of the relief valve set pressure (also 95 barg on these sheets)?
- [ ] **Test type.** Is TP1 a nitrogen leak test with helium probing at the flanges? What hold time and acceptance criteria apply?
- [ ] **Valve numbers.** Do the v-numbers restart at v1 for each test pack?
- [ ] **Lettered items.** Why are SP A and Nitrogen injection Point B lettered when the others are numbered?
- [ ] **Spade or blind.** Is the choice between "Install a spade" and "Install a blind" only about the fitting (spade between flanges, blind on an open end)?
- [ ] **Late valves.** Are suffixes (v41a, v41b) the standard for valves added after the line-up is issued?
- [ ] **Use of the drawing.** May TP1 be sent to the AI service for testing and kept as a private benchmark (never shipped in the app)?
