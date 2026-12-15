# IRINS department page capture

This project explores how to save IIT Madras IRINS department pages
with less manual effort while a person handles any browser checks.

## Progress

- Verified that the saved Computer Science and Engineering page contained
  39 faculty cards with 39 distinct profile IDs.
- Created a bookmarklet that saves the currently displayed department as HTML.
- In my tests, Chrome downloaded the file immediately. Brave asked me to
  confirm where to save it.

## What I tested

- On IIT Madras Computer Science and Engineering, the home-page tile showed
  39 people. I verified 39 faculty cards and 39 distinct profile IDs.
- In my tests, Chrome's “HTML Only” save repeatedly produced Electrical
  Engineering even though Computer Science was open.
- Saving as MHTML preserved the correct department and all 39 cards.
  The archive was about 3.2 MB.
- Copying the loaded page's HTML directly also preserved the Computer
  Science heading and 39 cards. I used this approach for the bookmarklet.
- With my browser settings, Chrome downloaded the file immediately.
  Brave opened a Save dialog and required confirmation.
  Tested the capture and export workflow on two IIT Madras departments. Electrical Engineering had 75 faculty cards and Computer Science and Engineering had 39. Both counts matched the home-page tiles and department pages. The export contained 114 JSONL records, and the manifest identified the 16 departments still to capture.

## How to try the bookmarklet

1. Create a browser bookmark named “Save IRINS department”.
2. Copy the full line from save-department.js into the bookmark's URL field.
3. Open a department page and wait for the faculty cards to load.
4. Click the bookmark, then open the downloaded HTML and check its heading
   and card count against the department tile.
