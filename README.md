# TSPaint

A free, open-source raster editor with layers. No ads, tracking, or uploads. Your images and edits stay in the browser.

Open **tspaint.html** in a current desktop browser. The portable file includes the editor, artwork, icons, compression code, and licenses. You can also open **index.html** directly or publish it with style.css, sample.js, png.js, transform.js, editor.js, and vendor/ on any static host. No build, server API, account, or network connection is required.

## Working with images

- Start with the editable Alpine Glow landscape, use **File → New** for a blank canvas, or open one or more images in tabs.
- Drop files to open them. Shift-drop, paste an image, or use **Layers → Import as layer** to center it on a new layer. Oversized pasted images scale down to fit. For full resolution, open the original in its own tab.
- Use the left toolbar and the settings across the top. Hover over a tool for its keyboard shortcut. The right panel contains color, layers, and history. On narrow screens the panel button is beside Export.
- Choose **File → Save project** to download an editable .tspaint file. Reopen it with Open. Projects store layer pixels, names, order, opacity, blend modes, visibility, and locks. History, clipboard, and selections are session-only. There is no autosave.
- Export flattens visible layers. The default **PNG · smaller** mode builds a palette of up to 256 colors, including transparency, in a background worker. Reducing the palette further can help with file size at the cost of color accuracy. The editor keeps the lossless version if it is smaller. Use the **100%** preview and hold the comparison button to check fine detail and smooth gradients.
- Choose **PNG · lossless** for exact pixel preservation. The editor tries an extra compression pass below 12 megapixels. JPG composites over white. JPG and WebP have adjustable quality. All formats show the encoded file size before download.

## Shortcuts

Open **Help → Keyboard shortcuts** or press **?** to search by key or action. Use Command in place of Ctrl on macOS. Browser shortcuts can take priority.

| Action | Keys |
| --- | --- |
| Free Transform (rotate, scale, move) | Shift+T, or Ctrl+T / ⌘T if available |
| Text | T |
| Undo / redo | Ctrl+Z / Ctrl+Shift+Z |
| Add layer | Ctrl+Shift+N |
| Select all / deselect | Ctrl+A / Ctrl+D |
| Open / save project / export | Ctrl+O / Ctrl+S / Ctrl+Shift+S |
| Cancel preview or drag | Escape |

Free Transform puts a box around the selection or the visible pixels of the active layer.

- Drag inside to move. Drag a corner for proportional resizing, Shift-drag a corner to stretch freely, or drag a side to stretch one axis.
- Drag the round handle or outside the box to rotate. Ctrl, Command, or Alt/Option while starting a drag also rotates. Hold Shift to snap to 15° steps.
- Enter exact percentages, rotation in degrees, or X/Y offsets in pixels on the toolbar. Press Enter to apply or Escape to cancel. Switching tools applies the transform. Pixels moved beyond the document edges are clipped when applied.

If Ctrl+T or ⌘T opens a new browser tab, use Shift+T or **Layers → Transform**.

## Techniques

Hold Space and drag to pan. Scroll to zoom toward the pointer. Press Ctrl+0 to fit or Ctrl+1 for actual size. Use Command on macOS. Use [ and ] to change brush size. Right-click to paint with the secondary color. X swaps colors and D restores black and white.

Hold Shift to constrain shapes or snap lines to 45° increments. Ctrl or Command adds to selections and Alt subtracts. Shift-click with the wand or bucket to match disconnected regions. With Move, Shift-drag copies pixels and Alt-drag moves the selection outline. Use arrow keys to nudge and Shift for larger steps. Alt-click samples a clone source with Stamp.

Drag layer rows to reorder. Double-click a name to rename. Select a history row to revisit a previous state. Large images retain fewer undo steps.

## Limits

This is a browser raster editor inspired by Paint.NET. It does not load PDN files or native plugins. Text and shapes are rasterized when committed. Browser codec and clipboard support vary. If the browser restricts clipboard access, use keyboard paste or the in-app Edit menu. The main target is desktop Chrome. Some effects require Canvas 2D filters. Image dimensions are capped at 16,384 pixels per side and 40 megapixels total. Available memory and browser canvas limits may impose smaller practical limits, especially with many layers.

## Development

Edit the multi-file source. Run `node bundle.mjs` to regenerate tspaint.html with an updated script policy. No build dependencies are needed. Lucide icon data and fflate are vendored with their licenses.

The optional smoke test needs Node.js, Google Chrome, and playwright-core. Run `npm install --no-save --package-lock=false playwright-core` then `node tests/editor.cjs` or `node tests/editor.cjs tspaint.html`. It opens the app from disk, checks for HTTP requests, exercises tools and dialogs, saves and reopens images and a project, and writes screenshots and downloads in a temporary directory.


## Cloudflare Workers

For drag-and-drop hosting, upload the **dist** folder. It contains one self-contained **index.html** at its root. Run `node bundle.mjs` after source changes to refresh it.

The [static assets configuration](https://developers.cloudflare.com/workers/static-assets/get-started/) serves only the generated site from `dist/`. No backend or bindings are needed.

1. Run `node bundle.mjs` to generate `dist/index.html` and the identical portable `tspaint.html`.
2. Use `npx wrangler dev` to preview locally. To publish, run `npx wrangler deploy` from the project root. Wrangler also runs the build command automatically.
3. Attach `tspaint.ro-tools.com` as a custom domain on the Worker in Cloudflare. The repository does not modify DNS.

The host receives normal page requests. The editor makes no image uploads or analytics requests. Opening the GitHub link navigates to GitHub.

## License

[MIT](LICENSE). Third-party notices are in `vendor/` and the portable file.
