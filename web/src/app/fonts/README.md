# Fonts

Kept here rather than fetched from Google Fonts at build time: `next/font/google` downloads them
during `next build`, and a build fails whenever Google answers with font URLs Turbopack can't
read (`next/font/google queries have exactly one entry`), as it did on the server.

Both are variable fonts from [google/fonts](https://github.com/google/fonts), under the SIL Open
Font License (`OFL-*.txt`), cut down with fontTools to Latin and Latin Extended (names with
accents) and saved as WOFF2:

| File | Source | Axes kept |
| --- | --- | --- |
| `Archivo.woff2` | `ofl/archivo/Archivo[wdth,wght].ttf` | width 62–125, weight 100–900 |
| `JetBrainsMono.woff2` | `ofl/jetbrainsmono/JetBrainsMono[wght].ttf` | weight 500–600 |

To make them again:

```sh
pip install fonttools brotli
U="U+0000-00FF,U+0100-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2000-206F,U+20A0-20C0,U+2113,U+2122,U+2190-2199,U+2212,U+2215,U+2C60-2C7F,U+A720-A7FF,U+FEFF,U+FFFD"
python -m fontTools.subset "Archivo[wdth,wght].ttf" --unicodes="$U" --layout-features='*' --flavor=woff2 --output-file=Archivo.woff2
python -m fontTools.varLib.instancer "JetBrainsMono[wght].ttf" "wght=500:600" -o jbm.ttf
python -m fontTools.subset jbm.ttf --unicodes="$U" --layout-features='*' --flavor=woff2 --output-file=JetBrainsMono.woff2
```
