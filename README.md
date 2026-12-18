# Ab Roller Counter

English | [简体中文](README.zh-CN.md)

Put your phone in the ab roller bracket and let its motion sensors count reps. Supports Chinese/English switching, voice count correction, spoken rep counts, Picture-in-Picture, and on-device workout stats — a pure static front end with no backend.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/training-zh.png" width="280" alt="Workout screen in Chinese" /><br /><sub>Workout · Chinese</sub></td>
    <td align="center"><img src="docs/screenshots/training-en.png" width="280" alt="Workout screen in English" /><br /><sub>Workout · English</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/stats-zh.png" width="240" alt="Stats screen in Chinese" /><br /><sub>Stats · Chinese</sub></td>
    <td align="center"><img src="docs/screenshots/stats-en.png" width="240" alt="Stats screen in English" /><br /><sub>Stats · English</sub></td>
  </tr>
</table>

> Try it at <https://abroller.fish95.com> — open it on your phone and add it to your home screen.

## Features

- **Automatic rep counting**: detects the push-and-pull motion from the angle between gravity vectors; works with the phone in portrait or landscape. Five sensitivity levels, with the tilt angle shown live.
- **Calibration and false-trigger protection**: hold the starting position for about 1.4 seconds after starting to calibrate. Movements that are too small, too slow, or abnormally fast are not counted.
- **Audio feedback**: WebAudio cues plus Chinese/English spoken rep counts (Web Speech Synthesis).
- **Voice correction**: say a number during a workout to fix the current count, using the browser's Web Speech Recognition with no API key. "set to 12", "change it to twenty five", "twelve reps", or "not five, it's twelve" all work; the mic is muted automatically while the app is speaking.
- **Picture-in-Picture**: show the rep count in a small floating window so you can follow along while watching something else.
- **Workout stats**: today's reps, a 7-day bar chart, workout count, and recent sessions (up to 20), stored only in this browser's `localStorage`.
- **Chinese/English toggle**: switch anytime with the language button in the top-right corner. On first visit the app follows the browser language and remembers your choice afterward; the UI, prompts, speech recognition language, and voice all switch together.
- **PWA metadata**: ships a manifest and icon so it can be added to the home screen.

## Project structure

```text
.
├── index.html                  # Page markup (semantic HTML + i18n attributes)
├── abroller.html               # Redirects the old path to the home page
├── manifest.webmanifest        # PWA manifest
├── favicon.svg                 # Site icon
├── _headers                    # Response headers (security and permissions policy)
├── wrangler.toml               # Static hosting config
├── .gitignore
├── README.md                   # English README
├── README.zh-CN.md             # Chinese README
├── docs/
│   └── screenshots/            # README screenshots (Chinese/English workout and stats)
└── assets/
    ├── css/
    │   └── styles.css          # All styles, including landscape layout
    └── js/
        ├── app.js              # Page wiring, event bindings, stats and PiP rendering
        ├── i18n.js             # Chinese/English copy dictionary and static text binding
        ├── store.js            # localStorage read/write plus date and stats helpers
        ├── audio.js            # WebAudio cues and speech-synthesis announcements
        ├── voice.js            # Speech recognition lifecycle, echo muting, Chinese/English number parsing
        └── motion.js           # Sensor listeners, calibration, gravity-vector angle state machine
```

Modules stay focused: `motion.js` only emits semantic events (calibration, sample, valid rep, invalid reason, etc.), and `app.js` maps those events to copy and sound. Changes to detection, voice parsing, or copy usually touch just the matching file.

## Run locally

For normal use, just add <https://abroller.fish95.com> to your home screen. To change the code locally, the simplest option is your editor's Live Server extension (VS Code / Cursor: right-click `index.html` → Open with Live Server); if you have Node, `npx serve .` works too. The project uses native ES Modules, so opening `index.html` by double-clicking fails because of `file://` restrictions.

Motion sensors, the microphone, and Picture-in-Picture require a secure context (HTTPS), and **counting only works on a phone**; desktop browsers are only useful for viewing stats and the UI.

## Usage

1. Place the phone firmly in the bracket, portrait or landscape.
2. Tap **Start workout**, allow Motion & Orientation access when prompted, then hold the starting position for about 1.4 seconds to calibrate.
3. Roll out and back. Each valid rep adds 1 and is spoken aloud.
4. If the count is wrong, enable **Voice fix** and simply say the number, for example "set to 12", "change it to twenty five", "twelve reps", or "not five, it's twelve".
5. Tap **Finish & save** when done to record the workout. **PiP** opens a Picture-in-Picture window in supported browsers.

### Permissions and data

- **Motion permission**: iOS Safari asks for Motion & Orientation access when you start; Android Chrome usually works directly. HTTPS is required.
- **Microphone permission**: only needed when Voice fix is enabled and speech recognition is used, and granted per site; different domains or origins need separate grants. If you denied it in Chrome, set Microphone back to "Allow" in the site settings from the icon at the left of the address bar.
- **Network**: speech recognition runs through the browser's online service and needs a connection; speech synthesis and audio cues work locally.
- **Privacy**: workout history and settings stay in the current browser's `localStorage` (key `abroller-v1`) and are never uploaded to any server.
- **Silent switch**: on iPhone, the hardware silent switch may mute web audio. If you hear no cues, check the side switch and media volume.

### Browser support

- Recommended: Android Chrome / Edge and recent iOS Safari.
- Speech recognition, Picture-in-Picture, and motion permission availability depend on the browser version; the page shows a notice when something is unsupported.
- Desktop browsers have no usable motion sensor, so counting workouts is not possible, but stats and language switching still work.

## Customizing

- Adding or editing copy and translations: edit [assets/js/i18n.js](assets/js/i18n.js); static page text is linked to dictionary keys via `data-i18n`, `data-i18n-title`, and `data-i18n-aria-label`.
- Sensitivity and detection thresholds: edit `SENS_FACTORS`, `thresholdsFor()`, and `MIN_DURATION` / `MAX_DURATION` in [assets/js/motion.js](assets/js/motion.js).
- Spoken number parsing: edit `parseSpokenCount()` (`parseSpokenZhCount` for Chinese, `parseSpokenEnCount` for English) in [assets/js/voice.js](assets/js/voice.js).
- Audio cues and announcements: edit [assets/js/audio.js](assets/js/audio.js).
- Styles and landscape layout: edit [assets/css/styles.css](assets/css/styles.css).
- Data shape and default settings: edit [assets/js/store.js](assets/js/store.js).

## Tech stack

Plain HTML / CSS / JavaScript (ES Modules), with no runtime dependencies and no build step. Browser APIs used:

- `DeviceMotionEvent` / `DeviceOrientationEvent` (gravity-vector tilt detection)
- Web Audio API (audio cues) and Web Speech API (speech synthesis / recognition)
- Screen Wake Lock (keeps the screen on during workouts)
- Picture-in-Picture + Canvas `captureStream`
- `localStorage`, Web App Manifest

Fonts are loaded from Google Fonts (Barlow / Barlow Condensed) with a fallback to system fonts offline.
