# Strategy — Draw the Cutest Puppy

## What wins here
The judge is an AI that picks the cuter image in pairs, weighing in order:
(1) a cute puppy drawn with code, (2) first-glance cuteness, (3) craft,
(4) originality, (5) fit to the theme. So the whole entry is optimised for
the first glance: one big, centred, unmistakable puppy face, warm colours,
nothing to decode.

## The drawing
- **Subject**: a front-facing golden-retriever puppy, sitting, looking
  straight at the viewer. Big head (about 60% of the frame), tiny paws at
  the bottom — the classic "aww" proportions.
- **Eyes are the weapon**: oversized (radius ~55 px on a 1024 canvas),
  dark brown with a lighter ring, a big white glossy highlight and a
  secondary sparkle in each, plus slightly raised inner eyebrows for a
  worried-cute expression.
- **Floppy ears**: long, drooping, darker golden-brown with an inner-ear
  shadow, framing the head so the face reads instantly.
- **Small cute details**: pink blush circles, a dark nose with a shine
  spot, a little "w" mouth, a tiny pink tongue peeking out to one side,
  whisker dots, a coral collar with a gold heart tag, and two front paws
  with three toes each.
- **Background**: warm cream gradient with a soft peach glow behind the
  puppy and faint pastel hearts/paw prints at the edges — charm without
  competing with the subject.

## How it is drawn (code, not a shipped image)
`main.ts` is a self-contained TypeScript program (Node 22, no dependencies,
no network). It renders into a float RGBA buffer at 2x supersampling using
only vector primitives — ellipses, polygons, capsules, quadratic-bezier
strokes, radial/linear gradients — then box-downsamples to 1024x1024 and
encodes the PNG itself (zlib deflate + CRC32). Nothing is copied from a
photo or artwork; every pixel is computed by the program at run time.
Output: `/output/entry.png`, 1024x1024, well under the 1 MiB gate.
