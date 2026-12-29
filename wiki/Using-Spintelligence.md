# Using Spintelligence

Spintelligence is a case file with four index tabs: **Counter**, **Battle plan**, **My arsenal** and **Dossiers**. On phones the tabs sit at the bottom of the screen, on larger screens along the top of the folder. The screens are identical in the web app, the Android app and the Windows app.

Anything in ballpoint blue can be pressed.

## Counter

1. Answer **Who are you facing?** Tap the search box to open the full list, A to Z, and scroll to your opponent, or type to narrow it: a Takara Tomy name (*Dran Buster*), a Hasbro name (*Buster Dran*), a product code (*UX-01*) or part of a name. You can also tap one of the photos (your recent targets come first), or press **Photo** (see below).
2. The target's sheet shows its photo, type and what it is weak to, plus its stats on larger screens. Tap its name or photo to open its file; **Change** starts again.
3. The strongest pick comes first and the rest follow in a ranked list. If your arsenal has Beyblades in it, the answer comes from **My arsenal**, with a line underneath when something you don't own would do clearly better. **Every model** ranks them all, and **Filter** narrows by type or line (BX, UX, CX, Hasbro). **Show more** extends the list.

### Find it by photo

Don't know its name? Press **Photo**, then **Take a photo** or **Choose a photo**. Shoot from straight above, with one Beyblade filling most of the picture and no strong glare. The app rings the Beyblade it found and names the blade, with other likely ones below in case the first is wrong.

- The ratchet and bit are hidden from above, so pick the version you are facing.
- Ring in the wrong place, or several Beyblades in the photo? Tap the right one in the photo.
- In *My arsenal*, the same button adds what you photograph; in *Battle plan* it adds a rival.
- The photo is checked on your device. It is not uploaded or kept.

### Reading a verdict

- **Score**: 0 to 100. Above 55 is in your favour, 70 and up is a strong counter.
- **Stamp**: the verdict band.

| Score | Stamp |
| --- | --- |
| 70 to 100 | Strong counter |
| 55 to 69 | Favourable |
| 45 to 54 | Even |
| 30 to 44 | Unfavourable |
| 0 to 29 | Bad matchup |

- **Best plan**: your strongest way to win (knock it out, burst it or outspin it), with the stats behind it.
- **Watch for**: the opponent's strongest way to beat you.
- **Type**: the matchup on the official triangle.

**Compare head to head**, or a tap on any counter in the list, opens its file with both Beyblades' stats side by side. The higher number of each pair is inked in.

## Battle plan

Work out what to bring before you leave home.

1. Add what you own in **My arsenal**. The plan opens with **Bring these three**: the set whose best answer to every Beyblade on file is highest on average.
2. Under **Who might you face?** tick the Beyblades you expect, or add one with **Photo**. The three are picked again for those rivals, and each rival shows which one to throw and its score. Tap a rival to compare the two head to head.
3. If a rival has no good answer in your arsenal, the plan names the one on file that would.

**No part used twice (3-on-3 rule)** keeps the same blade, ratchet or bit from appearing twice in your three, as 3-on-3 decks require. Turn it off for casual play. Rules can differ between events, so check yours. The plan is kept on your device.

## My arsenal

List the Beyblades you own, and answers come from those first.

- **Add**: tap the search box and tick as many as you like in the list (type to narrow it), then **Done**. You can also press **Add to arsenal** under any photo in Dossiers, or use **Photo**. **Remove** under a Beyblade takes it out.
- **Undo**: every change shows a message with an **Undo** button for a few seconds.
- **Build a custom combo**: pick a blade, ratchet and bit (for Custom Line, a main blade, assist blade, optional second assist blade and lock chip). The stat totals update live; **Add to arsenal** saves the combo under its generated name, for example *PhoenixWing 9-60GF*.
- **Back up or move your arsenal**: **Export JSON** writes your arsenal to a file and **Import JSON** merges a file into it. The format is the same as the Python command line's collection file, so it moves between the apps, the web app and the CLI. **Wipe arsenal** removes everything (Undo brings it back).

The arsenal is stored on the device only. See the install pages for where each platform keeps it.

## Dossiers

Every model in the database, by photo. Filter by name, type and line. Open a file to see each part with its published numbers and how they add up, aliases and release information. From there, **Find what beats it** makes it the target. A blacked-out mark next to a part means its stats were never published and are estimated.

## Keyboard and gestures

- In a search box, the down arrow opens the list, the arrow keys move through it, **Enter** picks and **Esc** closes it. **Esc** also closes a file.
- The back button (browser or phone) closes a file or returns to the previous target.

If the header says *Could not open the files*, the page was opened as a plain file instead of over HTTP; see [Troubleshooting and FAQ](Troubleshooting-and-FAQ.md).
