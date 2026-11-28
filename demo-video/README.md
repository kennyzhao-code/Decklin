# Decklin demo video

The Remotion composition runs for 60 seconds at 1920 × 1080 and 30 fps. It combines excerpts of the supplied presenter recording, current Decklin screen captures, and local synthetic narration for the product walkthrough. The session notes and suggested edit shown use the Fieldnote demo fixture.

From this directory, run `npm ci` and `npm run studio` to edit the composition. Run `npm run render` to export `out/decklin-demo.mp4`.

The assets in `public/` are ready to render. To refresh the app screens, run the Decklin dev server and then run `npm run capture` here. The capture defaults to Chrome on macOS and `http://127.0.0.1:3000`. Set `CHROME_PATH` or `DECKLIN_URL` to override either.
