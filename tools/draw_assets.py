"""Draw the project identity and a synthetic request trace. No screenshots, network or user inputs.

Optional: run on Windows with Python 3, Pillow and NumPy. Not part of the patch build.
"""
from functools import lru_cache
from math import cos, pi, sin
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / 'assets'
OUT.mkdir(exist_ok=True)
RED, ROSE, GREEN = '#ff4057', '#ff8493', '#59e0b5'
FG, MUTED, LINE = '#f4f7fc', '#a2afc4', '#293448'
S = 2


@lru_cache(None)
def font(family, px):
    file = {'sans': 'segoeui', 'bold': 'segoeuib', 'medium': 'seguisb', 'mono': 'consola', 'code': 'consolab'}[family]
    return ImageFont.truetype(file + '.ttf', round(px * S))


def rect(x, y, w, h, fill, r=0, edge=None, width=1):
    d.rounded_rectangle(tuple(round(v * S) for v in (x, y, x + w, y + h)), round(r * S), fill, edge, round(width * S))


def circle(x, y, r, fill, edge=None, width=1):
    d.ellipse(tuple(round(v * S) for v in (x - r, y - r, x + r, y + r)), fill, edge, round(width * S))


def line(points, color, weight=1):
    d.line([(round(x * S), round(y * S)) for x, y in points], color, round(weight * S), joint='curve')


def label(x, y, string, size, color=FG, face='sans', anchor='lm'):
    d.text((round(x * S), round(y * S)), string, fill=color, font=font(face, size), anchor=anchor)


def plus(x, y, radius, weight, color):
    rect(x - radius, y - weight / 2, radius * 2, weight, color, weight / 2)
    rect(x - weight / 2, y - radius, weight, radius * 2, color, weight / 2)


def curve(a, b, c, end):
    return [tuple((1-t)**3*p+3*t*(1-t)**2*q+3*t*t*(1-t)*r+t**3*s for p, q, r, s in zip(a,b,c,end)) for t in (i/80 for i in range(81))]


def background(w, h, lights):
    y, x = np.ogrid[:h*S, :w*S]
    base = np.full((h*S, w*S, 3), [12, 17, 26], dtype=np.float32)
    for cx, cy, rx, ry, color in lights:
        scale = np.exp(-(((x/S-cx)/rx)**2+((y/S-cy)/ry)**2)).astype('f')
        for i, channel in enumerate(color):
            base[:, :, i] += channel * scale
    return Image.fromarray(np.clip(base, 0, 255).astype('uint8'))


def brand():
    global d
    w, h = 1440, 450
    img = background(w, h, [(1090, 245, 310, 260, (49, 4, 16)), (1280, 63, 190, 170, (13, 26, 41)), (147, 21, 408, 360, (8, 13, 22))])
    d = ImageDraw.Draw(img, 'RGBA')
    for y in range(25, h, 25):
        for x in range(660, w, 25):
            circle(x, y, 1, (212, 218, 240, 36))
    for x in (705, 1369):
        for y in (65, 385):
            plus(x, y, 6, 1, '#596275')
    rect(77, 62, 31, 31, RED, 9)
    plus(92.5, 77.5, 9, 4, '#ffffff')
    label(125, 78, 'CHERRY STUDIO   /   ENHANCED EDITION', 21, MUTED, 'mono')
    label(69, 184, 'Cherry', 111, FG, 'bold')
    offset = d.textlength('Cherry', font=font('bold', 111))/S
    label(69 + offset, 184, 'Plus', 111, RED, 'bold')
    label(79, 282, 'Built for resilience.', 32, '#d1dae7', 'medium')
    label(79, 324, 'Designed for uninterrupted work.', 32, '#d1dae7')
    label(80, 396, 'TUR1412   /   WINDOWS x64', 20, MUTED, 'mono')
    # The two lobes are the failed and recovered halves of the same model step.
    def orbit(t, a, b):
        return (1039+a*cos(t), 228+b*sin(t)*cos(t)-.18*a*cos(t))
    for a, b in [(325, 308), (311, 277), (296, 258), (225, 160), (216, 141)]:
        line([orbit(i*pi/240, a, b) for i in range(481)], (249, 133, 153, 47), 1)
    for k in range(17, 0, -1):
        line([orbit(i*pi/240, 258, 206) for i in range(481)], (255, 38, 76, 4), 6+k*4)
    for i in range(480):
        t = (i*pi/240+.48) % (2*pi)
        u = (1+sin(t-.28))/2
        color = (255, int(56+u*89), int(79+u*109))
        line([orbit(t,258,206),orbit(t+pi/235,258,206)], color, 15)
    for i in (30, 71, 176, 247, 324, 391, 450):
        x, y = orbit(i*pi/240,258,206)
        circle(x,y,8,'#141929',FG,3)
    circle(1039,228,60,'#171723', (255,255,255,46),1)
    circle(1039,228,49,RED)
    plus(1039,228,26,11,'white')
    line([(832,134),(866,100),(921,100)],'#945368',1.5)
    circle(832,134,3,ROSE)
    label(861,81,'01 / RETRY',17,ROSE,'mono')
    line([(1238,296),(1209,331),(1155,331)],'#488374',1.5)
    circle(1238,296,4,GREEN)
    label(1156,354,'02 / RESUME',17,GREEN,'mono')
    img.resize((w,h),Image.Resampling.LANCZOS).save(OUT/'cherryplus.png', optimize=True)


def trace():
    global d
    w,h=1120,344
    bg=background(w,h,[(45,36,400,255,(8,13,23)),(990,344,320,200,(1,16,18))])
    steps=[('01','503','Overload','KEY 01'),('02','522','Timeout','KEY 01'),('03','502','Gateway','KEY 01'),('04','EOF','Stream lost','KEY 02'),('05','200','Completed','KEY 02')]
    centers=[116,335,554,773,992]
    imgs=[];times=[]
    for phase in [4,0,1,2,3,4]:
        img=bg.copy();d=ImageDraw.Draw(img,'RGBA')
        rect(1,1,w-3,h-3,None,17,'#293548',2)
        label(46,46,'MODEL STEP   /   SIMULATION',21,'#c6d1e3','code')
        mark=GREEN if phase==4 else ROSE
        label(w-47,46,'RECOVERED' if phase==4 else 'RETRYING',21,mark,'code','rm')
        circle(w-172,46,5,mark)
        line([(45,84),(w-45,84)],LINE)
        for i,(n,code,name,key) in enumerate(steps):
            x=centers[i];active=i<=phase
            c=(GREEN if i==4 else ROSE) if active else '#516076'
            if i:line([(centers[i-1]+16,161),(x-16,161)],c if active else LINE,2.5)
            if phase==i:circle(x,161,24,(*bytes.fromhex(c[1:]),30))
            circle(x,161,13,'#121722',c,2)
            if active:
                if i==4:line([(x-6,161),(x-1,166),(x+7,156)],GREEN,2.6)
                else:circle(x,161,4,c)
            label(x,116,key,19,FG if active else '#768399','mono','mm')
            label(x,211,code,30,c,'code','mm')
            label(x,245,name,20,FG if active else '#78859a','medium','mm')
        line([(45,273),(w-45,273)],LINE)
        notes=['Same step. Same key.','Respect the provider cooldown.','Next enabled key. Same route.','Discard the draft. Retry this step.','Commit the final answer once.']
        label(46,307,notes[phase],21,'#d3dbea','medium')
        label(w-47,307,'ATTEMPT  0'+str(phase+1),19,MUTED,'mono','rm')
        imgs.append(img.resize((w,h),Image.Resampling.LANCZOS))
        times.append(2000 if phase==4 else 1300)
    imgs[0].save(OUT/'trace.png',optimize=True)
    palette=imgs[0].quantize(colors=192,method=Image.Quantize.MEDIANCUT)
    frames=[im.quantize(palette=palette,dither=Image.Dither.NONE) for im in imgs]
    frames[0].save(OUT/'trace.gif', save_all=True,append_images=frames[1:],duration=times,loop=0,disposal=1,optimize=False)


if __name__=='__main__':
    brand()
    trace()
