# Hyperframes Composition Brief: Analyst AI

## Objective
Create a 21-second launch video showing Analyst AI in use.

## Output
- Composition: `brag-output/composition/`
- Video: `brag-output/brag.mp4`
- Format: landscape 1920x1080
- Duration: 21 seconds

## Source material
- Root: `/Users/kaustubhhiwanj/Analyst_AI`
- Read: `README.md`, `Frontend/app/routes/home.tsx`, `Frontend/app/components/UploadSection.tsx`, `InsightsSection.tsx`, `ChartsSection.tsx`, `QuerySection.tsx`, and `Frontend/app/app.css`.
- Product name: Analyst AI
- Exact copy to use: “Drop your CSV here”; “Analysis overview”; “Ask your data”; “Turn your data into clear insights.”
- Product moments: file upload, insight summary cards, chart, chat answer, CSV export.

## Creative direction
- Tone: polished, crisp product demo.
- Hook: “A CSV is not an answer.”
- End: product headline with wordmark.
- Use fictional illustrative data only. Do not claim any number is a real analysis result.
- Avoid generic SaaS language, abstract filler, and unrelated visual redesign.

## Visual identity
- Background `#f8fafc`, surface `#ffffff`, text `#0f172a`, brand `#4f46e5`, muted `#475569`, border `#e2e8f0`.
- Font: Inter, fallback sans-serif.
- Reference: white rounded workspace panels, subtle borders, indigo icons and controls, simple chart colors.

## Storyboard
Follow `brag-plan.md` exactly for five scenes: hook (3s), upload (4s), overview/charts (5s), chat/export (5s), wordmark (4s).
Keep the upload, overview, chart, and chat recreation recognizable from the actual app. Provide readable holds after each motion.

## Audio
- Music: `assets/music/happy-beats-business-moves-vol-10-by-ende-dot-app.mp3`.
- Source cue preset: the brag skill’s matching music cue JSON, with useful major cues near 15.82s and 20.19s.
- Treatment: low music bed, fade in/out, sparse file-drop/card/chat/export accents.
- Audio-reactive: subtle indigo control presence if extraction is available; otherwise keep visuals deterministic.
- SFX guidance: the brag skill’s `assets/sfx/sfx-analysis.md`; choose quiet interface sounds to match exact moments.
- No narration.

## Hyperframes instructions
Use the current Hyperframes composition and CLI guidance. Run `npx hyperframes check` before rendering, fix all errors, and render locally. Show at least one actual UI element. Keep claims grounded in the source project and the runtime free of user data.
