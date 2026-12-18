"""Contact sheet per device, plus a check of every final image.   python AppStoreAssets/source/contact-sheets.py

App Store Connect refuses screenshots with an alpha channel, so any image saved with one (all of them are opaque) is
rewritten as RGB first.
"""
from pathlib import Path
from PIL import Image

FINAL = Path(__file__).resolve().parent.parent / 'final'
SIZES = {'iphone': (1242, 2688), 'iphone-6.3': (1206, 2622), 'ipad': (2064, 2752)}
for folder, size in SIZES.items():
    files = sorted((FINAL / folder).glob('0*.png'))
    assert len(files) == 6, (folder, len(files))
    images = []
    for f in files:
        im = Image.open(f)
        if im.mode != 'RGB':
            assert im.mode != 'RGBA' or im.getextrema()[3][0] == 255, (f, 'has transparent pixels')
            im = im.convert('RGB')
            im.save(f)
        assert im.size == size and 'transparency' not in im.info, (f, im.size, im.mode)
        images.append(im)
    w, gap = 400, 24
    h = round(w * size[1] / size[0])
    sheet = Image.new('RGB', (6 * w + 7 * gap, h + 2 * gap), '#f2f2f2')
    for i, im in enumerate(images):
        sheet.paste(im.resize((w, h), Image.LANCZOS), (gap + i * (w + gap), gap))
    sheet.save(FINAL / f'contact-sheet-{folder}.png')
    print(folder, size, 'RGB, no alpha, 6 files: ok')
