# Type details

Use the faces and roles in the design system. These are the checks a type designer would make.

- Figures in columns of scores, dates or times are tabular and lining (`tabular-nums lining-nums`), so digits line up.
- No faked bold, italic or small caps: use only weights and styles the font files carry.
- Tracking follows size: 0 for text, slightly tighter for large headings. Never tighten small text.
- A width set in `ch` belongs on the element that carries the font size.
- Headings break on sense, with no lone word on the last line (`text-wrap: balance`). Two lines at most.
- Adjust width and line breaks before tightening letters.
- Align what the eye sees: a large figure or quotation mark may need a small nudge so its stem sits on the text's edge.
- Tables need no zebra fills when spacing and alignment do the work.
- Check long player names, accents and the largest Text Size.
