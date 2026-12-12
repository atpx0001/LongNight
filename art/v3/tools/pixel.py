"""LongNight / 潮汐夜班. Original indexed-pixel drawing primitives. Python 3 + Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
import json, math, random
ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parents[1]
A='assault'; S='sniper'; G='gunner'; M='medic'; E='engineer'; C='commander'
Z='zombie_common'; R='zombie_runner'; B='zombie_brute'
crew=[A,S,G,M,E,C]; foes=[Z,R,B]; cast=crew+foes
names=dict(zip(cast,['突击手','狙击手','火力手','医疗兵','工程兵','指挥官','普通丧尸','疾行感染者','重击感染者']))
ink='0a0c20'; dark='171935'; steel='353b5d'; edge='7286a5'; ice='c5ebfa'; milk='fff4d8'
skin='f69b70'; lite='ffdb9e'; blush='bb4758'; coral='ff5859'; gold='ffbe45'
pal = {
 A:'103e58 087980 18cec2 89ffdf fff196', S:'22356b 3056b1 468df8 83d5ff ebfaff',
 G:'702c38 b95530 f59929 ffdb64 fff3be', M:'154258 13836d 52e49d a6ffd4 fffff0',
 E:'6c273b c4432c ff682b ffae45 fff090', C:'372866 6945a6 a181fd dcbaff fff3d0',
 Z:'214347 468356 9ace54 dff881 efffb8', R:'174052 21887a 56e1ae b2ffcb f3ffb4',
 B:'453560 70518b ab77bc e0adc1 ffe3bc'}
pal={k:v.split() for k,v in pal.items()}
muzzles={A:[[38,39],[38,35]], S:[[20,39],[20,34]], G:[[28,42],[28,36]], M:[[39,38],[39,35]], E:[[43,40],[43,37]], C:[[33,37],[33,34]]}
recoils=dict(zip(crew,[2,4,2,2,2,3]))
def rgba(c):
    return '#'+c if isinstance(c,str) and not c.startswith('#') else c
def empty(w=128,h=80,c=None):
    return Image.new('RGBA',(w,h),rgba(c))
class Pen:
    def __init__(self,im,x=0,y=0):
        self.im=im;self.x=x;self.y=y;self.d=ImageDraw.Draw(im)
    def at(self,x,y):return Pen(self.im,self.x+x,self.y+y)
    def pts(self,xy):return [(self.x+a,self.y+b) for a,b in zip(xy[::2],xy[1::2])]
    def p(self,c,*xy):self.d.polygon(self.pts(xy),fill=rgba(c))
    def l(self,c,*xy,w=1):self.d.line(self.pts(xy),fill=rgba(c),width=w,joint='curve')
    def b(self,c,x,y,r,s):self.d.rectangle(self.pts([x,y,r,s]),fill=rgba(c))
    def o(self,c,x,y,r,s):self.d.ellipse(self.pts([x,y,r,s]),fill=rgba(c))
    def dot(self,c,*xy):self.d.point(self.pts(xy),fill=rgba(c))
    def plus(self,c,x,y,r=3,t=1):
        self.b(c,x-r,y-t,x+r,y+t);self.b(c,x-t,y-r,x+t,y+r)
    def cut(self,c,x,y,r,s,n=1):
        self.p(c,x+n,y,r-n,y,r,y+n,r,s-n,r-n,s,x+n,s,x,s-n,x,y+n)
    def over(self,other,x=0,y=0):self.im.alpha_composite(other,(self.x+x,self.y+y))
def rim(im,c=ink):
    coat=empty(*im.size,c);coat.putalpha(im.getchannel('A').filter(ImageFilter.MaxFilter(3)))
    coat.alpha_composite(im);return coat
def save(im,path):
    p=ROOT/path;p.parent.mkdir(exist_ok=True,parents=True);im.save(p)
def read(path):return Image.open(ROOT/path).convert('RGBA')
def sheet(cells,cols):
    a,b=cells[0].size;image=empty(a*cols,b*(len(cells)//cols))
    for i,item in enumerate(cells):image.alpha_composite(item,(a*(i%cols),b*(i//cols)))
    return image
def jread(path):return json.loads(path.read_text())
def jwrite(data,path):(ROOT/path).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def zoom(img,s):return img.resize((round(img.width*s),round(img.height*s)),Image.Resampling.NEAREST)
def badge(p,x,y,c):
    p.p(c,x,y-3,x+1,y-1,x+3,y,x+1,y+1,x,y+3,x-1,y+1,x-3,y,x-1,y-1)
