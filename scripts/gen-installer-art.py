# Draws our own installer art (NSIS sidebar 164x314 + header 150x57). Run from the repo root.
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import random, math
random.seed(7)
KH=(200,185,138); BG=(16,17,18)
def font(sz, bold=True):
    return ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', sz)
def base(w,h,S):
    im=Image.new('RGB',(w*S,h*S),BG); d=ImageDraw.Draw(im)
    # vignette gradient
    for y in range(h*S):
        t=y/(h*S); c=tuple(int(BG[i]+(26-BG[i])*(1-abs(t-0.35)*1.6)) if True else 0 for i in range(3))
        d.line([(0,y),(w*S,y)],fill=tuple(max(12,min(40,v)) for v in c))
    # topo contour lines
    cx,cy=w*S*0.7,h*S*0.38
    for r in range(8,400,14):
        pts=[]
        for a in range(0,361,6):
            rr=r*S/2*(1+0.18*math.sin(math.radians(a*3)+r*0.05)+0.08*math.sin(math.radians(a*5)))
            pts.append((cx+rr*math.cos(math.radians(a)), cy+rr*0.8*math.sin(math.radians(a))))
        d.line(pts,fill=(34,36,34),width=S)
    # noise
    px=im.load()
    for _ in range(w*h*S*S//6):
        x=random.randrange(w*S); y=random.randrange(h*S); v=random.randint(-7,7)
        r,g,b=px[x,y]; px[x,y]=(max(0,r+v),max(0,g+v),max(0,b+v))
    return im,d
def hazard(d,x0,y0,x1,y1,S,step=10):
    for i in range(int(x0)-(y1-y0), int(x1), step*S*2):
        d.polygon([(i,y1),(i+step*S,y1),(i+step*S+(y1-y0),y0),(i+(y1-y0),y0)],fill=KH)
def stamp(d,cx,cy,txt,S,sz):
    f=font(sz*S,False); w=d.textlength(txt,font=f)
    d.rectangle([cx-w/2-4*S,cy-sz*S*0.75,cx+w/2+4*S,cy+sz*S*0.75],outline=(160,60,52),width=S)
    d.text((cx,cy),txt,font=f,fill=(170,64,56),anchor='mm')
# Sidebar 164x314
S=4; W,H=164,314
im,d=base(W,H,S)
d.rectangle([0,0,4*S,H*S],fill=KH)
d.text((14*S,40*S),'TARKOV',font=font(30*S),fill=KH)
d.text((15*S,76*S),'C O M P A N I O N',font=font(10*S,False),fill=(228,223,207))
d.line([(14*S,96*S),(150*S,96*S)],fill=(90,86,70),width=S)
f=font(7*S,False)
for i,l in enumerate(['SQUAD FIELD KIT','QUESTS / MAPS / RAIDS','EST. 2026']):
    d.text((15*S,(104+i*11)*S),l,font=f,fill=(141,138,125))
# crosshair
cx,cy=110*S,190*S
for r in (26,16):
    d.ellipse([cx-r*S,cy-r*S,cx+r*S,cy+r*S],outline=(120,112,84),width=S)
d.line([(cx-38*S,cy),(cx-8*S,cy)],fill=KH,width=S); d.line([(cx+8*S,cy),(cx+38*S,cy)],fill=KH,width=S)
d.line([(cx,cy-38*S),(cx,cy-8*S)],fill=KH,width=S); d.line([(cx,cy+8*S),(cx,cy+38*S)],fill=KH,width=S)
d.ellipse([cx-2*S,cy-2*S,cx+2*S,cy+2*S],fill=(200,70,60))
stamp(d,58*S,250*S,'CONFIDENTIAL',S,8)
hazard(d,0,(H-14)*S,W*S,H*S,S,6)
im.resize((W,H),Image.LANCZOS).save('src-tauri/installer/sidebar.bmp')
# Header 150x57
W,H=150,57
im,d=base(W,H,S)
d.text((10*S,12*S),'TARKOV',font=font(17*S),fill=KH)
d.text((11*S,34*S),'C O M P A N I O N',font=font(7*S,False),fill=(228,223,207))
hazard(d,0,(H-6)*S,W*S,H*S,S,4)
d.rectangle([W*S-4*S,0,W*S,H*S],fill=KH)
im.resize((W,H),Image.LANCZOS).save('src-tauri/installer/header.bmp')
