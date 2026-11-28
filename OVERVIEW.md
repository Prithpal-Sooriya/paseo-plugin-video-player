Video player opens video files in a Paseo file tab and plays them with standard playback controls: play and pause, seeking, volume, playback speed, picture in picture and full screen.

It handles `.mp4`, `.m4v`, `.mov`, `.webm` and `.ogv` files. Open a video from the file explorer, or from a link an agent prints, and it plays in place instead of showing "Binary preview unavailable". This suits automations and skills that render videos, such as a daily digest or an explainer video.

The tab shows the file name and size, remembers where you stopped watching, and reloads the video when the file changes on disk, keeping your position.

## Known limits

- The whole file is transferred from the daemon to the app before playback starts, so very large files take a moment to open, especially from a remote host.
- Codec support comes from the app's platform. H.264 and AAC in MP4 play everywhere. HEVC, AV1 and some MOV codecs depend on the operating system.
- On iOS the video plays through the system web view with its own controls, and the saved position is not restored.
- Android cannot play video inside Paseo, so the tab shows a Play in browser button. The plugin's backend serves that one file at a random link that expires after an hour, on your computer's local network or Tailscale address, and opens it in the phone's browser. The phone must reach the daemon's computer on that network. While a link is live, anyone on the network who has it can watch that video.

Requires Paseo 0.13.0 or later. Desktop and iOS playback happens in the app. The backend only runs a small local file server when you tap Play in browser on Android, and it serves only the video you chose.
