# Stats: the best-score card in the iOS app

- In the app, Share on the best-score card uses the share sheet only (Save
  Image, Messages, Files). Where the sheet won't take the picture it is a
  failure with the error tap, not a download that silently did nothing with
  the success tap. The web is unchanged. Save Image needs the app's new
  photo-library add permission string (Info.plist).
