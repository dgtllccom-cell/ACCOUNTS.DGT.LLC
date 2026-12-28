#!/usr/bin/env python3
"""Google Play listing graphics for DGT.llc B / BS, generated from docs/store/assets (nothing binary is duplicated in git).

    python3 scripts/store/play-listing-images.py            # writes fastlane/android/{b,bs}/<locale>/images/...

* icon.png            512x512 (32-bit PNG)          <- docs/store/assets/<app>/play-icon-512.png
* featureGraphic.png  1024x500 (24-bit PNG, no alpha) <- docs/store/assets/<app>/feature-graphic-1024x500.png
* phoneScreenshots    1080x2095 JPEG (Play: long side <= 2x short side) <- iPhone 6.9" shots, empty rows cropped first
* tenInchScreenshots  1536x2048 JPEG                 <- iPad 13" shots
Screenshots show only the public login / device-activation / offline / privacy pages (no business data).
Needs Pillow + numpy (the workflow installs them).
"""
import os
import sys

import numpy as np
from PIL import Image

ROOT = sys.argv[1] if len(sys.argv) > 1 else os.getcwd()
SRC = os.path.join(ROOT, "docs/store/assets")
SHOTS = ["login", "device-activation", "offline", "privacy"]
LOCALES = {"en-US": "en", "ar": "ar", "ur": "ur", "fa": "fa"}


def best_crop(im, keep):
    """Cut the image to `keep` rows, dropping the most uniform (empty) rows at the top/bottom."""
    a = np.asarray(im.convert("L"), dtype=np.float32)
    s = a.std(axis=1)
    cs = np.concatenate([[0], np.cumsum(s)])
    cut = a.shape[0] - keep
    best = max(range(cut + 1), key=lambda o: cs[o + keep] - cs[o])
    return im.crop((0, best, im.width, best + keep))


def main():
    for app in ("b", "bs"):
        for loc, lang in LOCALES.items():
            base = os.path.join(ROOT, "fastlane/android", app, loc, "images")
            os.makedirs(base, exist_ok=True)
            if loc == "en-US":  # Play falls back to the default-language graphics for the other languages
                Image.open(f"{SRC}/{app}/play-icon-512.png").convert("RGBA").resize((512, 512)).save(f"{base}/icon.png")
                Image.open(f"{SRC}/{app}/feature-graphic-1024x500.png").convert("RGB").resize((1024, 500)).save(f"{base}/featureGraphic.png")
            for dev, folder, size, keep in (("iphone-6.9", "phoneScreenshots", (1080, 2095), 2560),
                                            ("ipad-13", "tenInchScreenshots", (1536, 2048), None)):
                out = os.path.join(base, folder)
                os.makedirs(out, exist_ok=True)
                count = 0
                for i, shot in enumerate(SHOTS, 1):
                    f = f"{SRC}/ios/{dev}-{shot}-{lang}.jpg"
                    if not os.path.exists(f):
                        f = f"{SRC}/ios/{dev}-{shot}-en.jpg"
                    if not os.path.exists(f):
                        continue
                    im = Image.open(f).convert("RGB")
                    if keep and im.height > keep:
                        im = best_crop(im, keep)
                    im.resize(size, Image.LANCZOS).save(os.path.join(out, f"{i}_{shot}.jpg"), quality=90)
                    count += 1
                if count < 2:
                    sys.exit(f"{app}/{loc}/{folder}: Play needs at least 2 screenshots, found {count}")
                print(f"{app} {loc} {folder}: {count}")


if __name__ == "__main__":
    main()
