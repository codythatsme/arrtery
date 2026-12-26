`bricolage.ttf` is Bricolage Grotesque 1.001 by Mathieu Triay, under the SIL Open Font License in `OFL.txt`. It is cut to the Latin alphabets, one width, weights 400 to 700 and optical sizes 12 to 48:

```sh
fonttools varLib.instancer 'BricolageGrotesque[opsz,wdth,wght].ttf' wdth=100 wght=400:700 opsz=12:48 -o cut.ttf
pyftsubset cut.ttf --layout-features=kern,liga,calt,ccmp,locl,mark,mkmk,tnum,lnum,case,frac --output-file=bricolage.ttf \
  --unicodes=U+0020-007E,U+00A0-017F,U+0192,U+0218-021B,U+02C6-02DD,U+1E00-1EFF,U+2010-2015,U+2018-201E,U+2020-2022,U+2026,U+2030,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2190-2193,U+2212,U+00D7,U+2713
```

The family name in the file is then set to plain "Bricolage Grotesque". Other scripts are drawn with the browser's or the system's own fonts, which costs no download; `ui/letters.json` has titles to resolution at.
