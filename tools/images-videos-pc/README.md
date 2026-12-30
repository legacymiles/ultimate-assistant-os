# images-videos-pc

Listens to videos (timed lines) and makes 1080p H.264 playing copies, on this PC.

    node tools/images-videos-pc/helper.mjs --check   # what is here, what is missing
    node tools/images-videos-pc/helper.mjs           # work the queue

Needs `IMAGES_VIDEOS_PC_TOKEN` (same value as the site's). Uses ffmpeg from PATH, the Whisper
already in WanGP's venv and the models in `~/.cache/whisper`. It installs and downloads nothing.
It does not start by itself at sign-in yet.
