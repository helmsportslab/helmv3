# Rounds: the round card in the iOS app

- The card page's Print key is left out in the app (its web view cannot
  print), on any width; Share card stays, and its sheet can print.
- Share this card: in the app a share sheet that is missing or refuses is a
  failure (CH-11923), never a "Card saved" download that did nothing
  (`deliverCard`'s `inApp`). The web still falls back to the download.
