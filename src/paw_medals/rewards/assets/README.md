# Reward fonts

The reward fonts are included here. All three are variable fonts taken from the
[google/fonts](https://github.com/google/fonts) repository, and each is licensed under the
SIL Open Font License 1.1 (see the `OFL-*.txt` file next to each font):

- `BricolageGrotesque.ttf` (Bricolage Grotesque, headings; licence `OFL-BricolageGrotesque.txt`)
- `Inter.ttf` (Inter, body text; licence `OFL-Inter.txt`)
- `Caveat.ttf` (Caveat, print captions; licence `OFL-Caveat.txt`)

The renderer sets the weight axis of each font (headings 700, body 400/500, captions 700).
If a file is missing, it falls back to Pillow's built-in scalable font, so the images
still render (just with plainer type).
