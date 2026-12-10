import sys
BASE='''<!DOCTYPE html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Inter:wght@500;600&display=block" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
:root{--ink:oklch(97% .01 80);--gold:oklch(80% .14 75);--muted:oklch(82% .02 80);--red:oklch(58% .21 30)}
html,body{width:1080px;height:1350px}
body{background:#0b0807;color:var(--ink);font-family:Inter,sans-serif;position:relative;overflow:hidden}
.ph{position:absolute;background-size:cover;background-position:center;filter:contrast(1.06) saturate(.92) brightness(.94)}
.full{inset:0}
.vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 75% 65% at 50% 45%,transparent 55%,rgba(0,0,0,.5) 100%)}
.grain{position:absolute;inset:-50%;pointer-events:none;opacity:.16;mix-blend-mode:overlay;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")}
.mark{position:absolute;width:78px;height:78px;border-radius:50%;background:url(logo.jpg) -28px -15px/129px no-repeat;border:3px solid var(--ink)}
.kick{font:600 22px Inter;letter-spacing:.32em;text-transform:uppercase;color:var(--gold)}
.line{display:flex;align-items:center;gap:18px}.line:before{content:"";width:48px;height:2px;background:var(--gold)}
h1{font:400 150px/.88 'Bebas Neue';letter-spacing:.01em;text-shadow:0 6px 40px rgba(0,0,0,.45)}
.sub{font:500 30px/1.4 Inter;color:var(--muted)}
@@CSS@@
</style></head><body>@@HTML@@<div class="grain"></div></body></html>'''
V={
'before':('''.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,6,5,.75) 0%,rgba(0,0,0,0) 22%,rgba(0,0,0,0) 48%,rgba(8,6,5,.8) 74%,rgba(8,6,5,.97) 100%)}
.top{position:absolute;top:70px;left:0;right:0;text-align:center}
.bot{position:absolute;bottom:80px;left:0;right:0;text-align:center}
h1{font-size:160px;margin-top:0}
.pin{margin-top:30px;display:inline-flex;align-items:center;gap:12px;font:600 28px Inter;letter-spacing:.04em;border:2px solid oklch(97% .01 80 / .5);border-radius:99px;padding:14px 28px 14px 22px}
.pin svg{width:22px;height:28px}''',
'''<div class="ph full" style="background-image:url(store.jpg)"></div><div class="shade"></div><div class="vig"></div>
<div class="top"><div class="kick">Fresh Noodles &nbsp;·&nbsp; Asian Food</div></div>
<div class="bot"><h1>Your table<br>is waiting.</h1><div class="pin"><svg viewBox="0 0 22 28"><path d="M11 0C5 0 0 4.7 0 10.6 0 18 11 28 11 28s11-10 11-17.4C22 4.7 17 0 11 0zm0 15a4.4 4.4 0 110-8.8 4.4 4.4 0 010 8.8z" fill="oklch(80% .14 75)"/></svg>Agora Mall</div></div>'''),
'after-1':('''.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0) 46%,rgba(8,6,5,.88) 66%,rgba(8,6,5,.98) 100%)}
.txt{position:absolute;left:72px;bottom:84px}.txt h1{margin-top:22px}.txt .sub{margin-top:24px}''',
'''<div class="ph full" style="background-image:url(pull.jpg)"></div><div class="shade"></div><div class="vig"></div><div class="mark" style="top:56px;right:56px"></div>
<div class="txt"><div class="kick line">Fresh Noodles</div><h1>Fresh is<br>in the name.</h1><div class="sub">Tossed in the wok and served hot.</div></div>'''),
'after-2':('''.shade{position:absolute;inset:0;background:linear-gradient(200deg,rgba(8,6,5,.6) 0%,rgba(0,0,0,0) 45%)}
.txt{position:absolute;right:72px;top:96px;text-align:right}.txt h1{margin-top:20px;font-size:132px}.txt .sub{margin-top:22px;font-size:28px}
.kick{display:inline-flex;align-items:center;gap:18px}.kick:after{content:"";width:48px;height:2px;background:var(--gold)}''',
'''<div class="ph full" style="background-image:url(ramen.jpg)"></div><div class="shade"></div><div class="vig"></div><div class="mark" style="bottom:56px;right:56px"></div>
<div class="txt"><div class="kick">Ramen season</div><h1>Warm bowls,<br>cold nights.</h1><div class="sub">Rich broth. Soft egg.<br>Proper comfort.</div></div>'''),
'after-3':('''body{background:#100c0a}
.frame{position:absolute;left:64px;right:64px;top:64px;height:860px;background:url(spicy-szechuan-chicken.jpg) center 60%/cover;filter:contrast(1.06) saturate(.95);box-shadow:0 30px 60px rgba(0,0,0,.6)}
.cap{position:absolute;left:64px;right:64px;top:968px;display:flex;justify-content:space-between;align-items:flex-start;border-top:2px solid oklch(97% .01 80 / .18);padding-top:34px}
.cap h1{font-size:118px;line-height:.9}
.item{text-align:right;padding-top:8px}.item .n{font:600 26px Inter;color:var(--ink)}.item .p{margin-top:10px;font:400 64px/1 'Bebas Neue';color:var(--gold);letter-spacing:.03em}.item .p small{font-size:30px;margin-left:6px;color:var(--muted)}''',
'''<div class="frame"></div><div class="mark" style="top:96px;right:96px"></div>
<div class="cap"><h1>Straight off<br>the wok.</h1><div class="item"><div class="kick">On the menu</div><div class="n" style="margin-top:18px">Szechuan Chicken</div><div class="p">370<small>EGP</small></div></div></div>'''),
'after-4':('''.ph.top{left:0;right:0;top:0;height:820px;background-position:center 40%}
.band{position:absolute;left:0;right:0;bottom:0;height:530px;background:var(--red);padding:70px 72px 0}
.band h1{font-size:160px;text-shadow:none}
.band .sub{margin-top:26px;color:oklch(97% .01 80 / .85);font-size:28px}
.band .sub b{color:#fff;font-weight:600}''',
'''<div class="ph top" style="background-image:url(chicken-ramen-buldak.jpg)"></div><div class="vig" style="bottom:530px"></div>
<div class="band"><h1>Bring your<br>appetite.</h1><div class="sub"><b>Chicken Ramen with Buldak Sauce</b> &nbsp;·&nbsp; 400 EGP</div></div>
<div class="mark" style="right:64px;bottom:400px;border-color:#fff"></div>'''),
'after-5':('''.head{position:absolute;left:72px;right:72px;top:72px;display:flex;justify-content:space-between;align-items:flex-end}
.head h1{font-size:128px;margin-top:18px}
.strips{position:absolute;left:0;right:0;top:400px;bottom:0;display:grid;grid-template-rows:1fr 1fr 1fr;gap:8px}
.s{position:relative;background-size:cover;filter:contrast(1.06) saturate(.92) brightness(.9)}
.s span{position:absolute;z-index:2;color:#fff;left:72px;bottom:26px;font:400 44px/1 'Bebas Neue';letter-spacing:.08em;text-shadow:0 2px 16px rgba(0,0,0,.8)}
.s:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.75),rgba(0,0,0,0) 50%)}''',
'''<div class="head"><div><div class="kick line">Fresh Noodles</div><h1>Pick your<br>comfort.</h1></div><div class="mark" style="position:static"></div></div>
<div class="strips">
<div class="s" style="background-image:url(ramen.jpg);background-position:center 62%"><span>Ramen</span></div>
<div class="s" style="background-image:url(spicy-szechuan-chicken.jpg);background-position:center 55%"><span>From the wok</span></div>
<div class="s" style="background-image:url(pull.jpg);background-position:center 35%"><span>Noodles</span></div>
</div>'''),
}
for k,(css,html) in V.items(): open(f"v-{k}.html","w").write(BASE.replace("@@CSS@@",css).replace("@@HTML@@",html))
