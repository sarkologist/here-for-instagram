# Instagram promo

A 7-slide carousel (1080×1350) and a story (1080×1920) promoting the extension, built from the listing screenshots in `docs/screenshots/`. The caption, hashtags and alt text are in [caption.md](caption.md).

- `node promo/instagram/render.mjs` renders `slides.html` into `out/`, with the Playwright Firefox from `tests/`.
- `node promo/instagram/swatches.mjs <out.png> --slides s1,s3 e8467c ff3e7f` renders slides in other accent colours side by side; `slides.html?pink=<hex>` does the same in a browser.

Re-render after re-rendering the listing screenshots. The accent is raspberry `#e8467c`, the same as the wordmark's dot in the extension.
