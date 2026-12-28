# Using Spintelligence

Spintelligence is a case file with three index tabs: **Find a counter**, **My arsenal** and **Dossiers**. On phones the tabs sit at the bottom of the screen, on larger screens along the top of the folder. The screens are identical in the web app, the Android app and the Windows app.

Anything in ballpoint blue can be pressed.

## Find a counter

1. Answer **Who are you facing?** Tap the search box to open the full list, A to Z, and scroll to your opponent, or type to narrow it: a Takara Tomy name (*Dran Buster*), a Hasbro name (*Buster Dran*), a product code (*UX-01*) or part of a name. You can also tap one of the photos (your recent targets come first), or choose **Find it by photo** (see below).
2. The target's sheet shows its photo, type and what it is weak to, plus its stats on larger screens. **Open its file** shows its parts; **Change target** starts again.
3. **Best counters** puts the strongest pick on top and the rest in a ranked list below. Choose **Every model** or **Only mine**, and filter by type or line (BX, UX, CX, Hasbro). **Show more** extends the list.

### Find it by photo

Don't know its name? Choose **Find it by photo**, then **Take a photo** or **Choose a photo**. Shoot from straight above, with one Beyblade filling most of the picture and no strong glare. The app rings the Beyblade it found and names the blade, with other likely ones below in case the first is wrong.

- The ratchet and bit are hidden from above, so pick the version you are facing.
- Ring in the wrong place, or several Beyblades in the photo? Tap the right one in the photo.
- In *My arsenal*, the same button lets you add what you photograph.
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

- **Best plan**: your strongest way to win (knock it out, burst it or outspin it), with the stats behind it and the pressure it generates.
- **Watch for**: the opponent's strongest way to beat you.
- **Type**: the matchup on the official triangle.

**Compare head to head**, or a tap on any counter in the list, opens its file with both Beyblades' stats side by side. The higher number of each pair is inked in.

## My arsenal

List the Beyblades you own, so **Only mine** can pick the best counter you actually have.

- **Add**: tap the search box and pick from the list (type to narrow it), press **Add to arsenal** under any photo in Dossiers, or use **Find it by photo**. The button changes to **I own it**; press it again to remove the Beyblade.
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
