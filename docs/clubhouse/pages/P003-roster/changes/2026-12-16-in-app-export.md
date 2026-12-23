# Roster: Export in the iOS app goes through the share sheet

- In the app, Export hands the roster CSV to the share sheet (Save to Files,
  Mail, AirDrop) instead of a download that did nothing there. "Roster
  exported" and the success tap come only when the sheet took the file;
  closing the sheet says nothing; a sheet that won't take it says the export
  failed and nothing was saved (CH-3005). The web is unchanged.
