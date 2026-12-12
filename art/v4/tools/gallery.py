"""Render all review material by reading the shipped atlas files."""
from cels import *
from functools import lru_cache
import json
from PIL import ImageOps
INDEX=json.loads((ROOT/'actors.json').read_text())
INK='#0d141e';PAPER='#ebe7db';DUST='#96afbc';TEAL='#73d5c1';AMBER='#ffbb72';CORAL='#f78563';RULE='#3a4d57'
def accent(i):return [AMBER,'#c2c2ff','#e6ba74',TEAL,'#eaa657','#70d3d4',CORAL,CORAL,CORAL][i]
def latin(i):return IDS[i].upper().replace('ZOMBIE_','')
def label(d,x,y,s,pt=20,color=PAPER,cn=False,anch='la'):
    d.text((x,y),s,font=font(pt,cn),fill=color,anchor=anch)
def cut(i,action='idle',r=0,c=0):
    img=sheet(i,action)
    assert c*W<img.width and r*H<img.height,(i,action,r,c)
    return img.crop((c*W,r*H,c*W+W,r*H+H))
@lru_cache(None)
def sheet(i,a):
    path=INDEX['actors'][IDS[i]]['actions'][a]['path']
    return Image.open(ROOT/path).convert('RGBA')
def stage(bg,s,x,y,f=1):
    d=ImageDraw.Draw(bg)
    w=(s.getbbox()[2]-s.getbbox()[0])*.47
    d.ellipse((x-int(w*f),y-round(4*f),x+int(w*f),y+round(5*f)),fill='#0f1620')
    if f>1:
        s=s.resize((round(W*f),round(H*f)),Image.Resampling.NEAREST)
        bg.paste(s,(x-round(AX*f),y-round(AY*f)),s)
    else:put(bg,s,x,y,f)
def scene(size):
    bg=Image.new('RGB',size,INK)
    return bg,ImageDraw.Draw(bg)
def header(d,w,title,s,detail,y=20):
    label(d,26,y,'LONGNIGHT',49,PAPER)
    d.polygon([(219,y+4),(227,y+4),(214,y+37),(206,y+37)],fill=AMBER)
    label(d,246,y+6,title,25,PAPER,True)
    label(d,w-28,y+1,s,24,TEAL,False,'ra')
    label(d,w-28,y+28,detail,16,DUST,False,'ra')

@lru_cache(None)
def theatre(enemy):
    bg=Image.new('RGB',(516,408))
    d=ImageDraw.Draw(bg)
    start,end=((37,35,43),(56,46,51)) if enemy else ((21,35,47),(34,55,67))
    for y in range(408):
        f=(y/408)**.85
        d.line((0,y,515,y),fill=tuple(round(a+(b-a)*f) for a,b in zip(start,end)))
    d.rectangle((0,373,515,407),fill='#201e28' if enemy else '#152333')
    d.line((0,372,515,372),fill='#56474c' if enemy else RULE)
    for x in range(-520,1060,100):
        d.line((x,405,x+124,344),fill='#483b43' if enemy else '#273e4c')
        d.line((x,405,x-124,344),fill='#483b43' if enemy else '#273e4c')
    return bg
def lineup():
    bg,d=scene((1624,1356))
    header(d,1624,'夜班阵容','ACTOR STUDIES    /    VOL. 04','SIX SURVIVORS      +      THREE INFECTED')
    for i in range(9):
        ox=22+(i%3)*532;oy=84+(i//3)*422
        pal=accent(i)
        bg.paste(theatre(i>=6),(ox,oy))
        d.line((ox,oy,ox+515,oy),fill='#514451' if i>=6 else RULE)
        d.rectangle((ox,oy,ox+68,oy+2),fill=pal)
        label(d,ox+16,oy+13,f'{i+1:02}',22,pal)
        label(d,ox+46,oy+11,NAMES[i],21,PAPER,True)
        label(d,ox+498,oy+13,latin(i),22,pal,False,'ra')
        for x,f,r,s in [(140,2,0,'FL    /    2.0'),(332,1,1,'BL    /    1.0'),(452,.5,0,'FL    /    0.5')]:
            sprite=cut(i,'idle',r)
            stage(bg,sprite,ox+x,oy+364,f)
            d.rectangle((ox+x-2,oy+371,ox+x+2,oy+373),fill=pal)
            label(d,ox+x,oy+383,s,16,DUST,False,'ma')
    bg.save(ROOT/'longnight-character-lineup-v4.png')

def sight(d,x,y,col=TEAL,r=5):
    d.line((x-r,y,x-2,y),fill=col);d.line((x+2,y,x+r,y),fill=col)
    d.line((x,y-r,x,y-2),fill=col);d.line((x,y+2,x,y+r),fill=col)
    d.point((x,y),fill=col)
def anchors():
    bg,d=scene((1624,750))
    header(d,1624,'动作定位','REGISTRATION    /    FL  +  BL','FIRE  01     |     256 × 200     |     PIVOT   128, 168')
    for i,k in enumerate(IDS[:6]):
        left=24+264*i
        label(d,left+8,79,NAMES[i],17,PAPER,True)
        label(d,left+246,80,latin(i),21,accent(i),False,'ra')
        for r,key in enumerate(['FL','BL']):
            top=109+206*r
            d.rectangle((left,top,left+255,top+199),fill='#172633')
            for x in range(32,W,32):
                d.line((left+x,top,left+x,top+199),fill='#1e3040')
            for y in range(8,H,32):
                d.line((left,top+y,left+255,top+y),fill='#1e3040')
            d.line((left,top+AY,left+255,top+AY),fill=RULE)
            label(d,left+243,top+10,key,17,DUST,False,'ra')
            s=cut(i,'fire',r,0)
            bg.paste(s,(left,top),s)
            x,y=INDEX['muzzle'][k][key]
            label(d,left+10,top+10,f'{x}, {y}',17,AMBER)
            d.line((left+10,top+29,left+x-21,top+29,left+x-5,top+y-6),fill='#ae855a')
            sight(d,left+x,top+y,AMBER,8)
            sight(d,left+AX,top+AY,TEAL,7)
            label(d,left+13,top+177,'128, 168',16,TEAL)
    label(d,27,543,'实机缩放   × 0.5',18,PAPER,True)
    label(d,1590,542,'IDLE     /     128 × 100     /     PIVOT   64, 84',19,DUST,False,'ra')
    for i in range(9):
        x=24+176*i
        d.rectangle((x,582,x+167,725),fill='#172633' if i<6 else '#2a2630')
        d.line((x,681,x+167,681),fill=RULE)
        for r in range(2):
            put(bg,cut(i,'idle',r),x+44+r*81,681,.5)
            sight(d,x+44+r*81,681,TEAL,4)
        label(d,x+84,696,latin(i),18,accent(i),False,'ma')
    bg.save(PROOF/'anchors.png')
def sequence(i):
    idle=('idle',0)
    walk=[('walk',j) for j in range(4)]
    take=[idle]+walk*2
    if i<6:
        take += [idle,('fire',0),('fire',1),idle,('fire',0),('fire',1),idle]
        if i>=3:take += [('support',0),('support',1),('support',2),idle]
        else:take += [idle,('fire',0),('fire',1),idle]
        take += [('downed',0),idle]
    elif i==6:
        take += [idle,('windup',0),('windup',1),('windup',1),('windup',1),('swipe',0),('swipe',1)]
        take += walk+[idle]*2
    else:
        skill='charge' if i==7 else 'slam'
        take += [('windup',0),('windup',1),('windup',1),('windup',1)]
        take += [(skill,j) for j in range(4)]
        take += [('hit',0),('hit',1),idle,('downed',0),idle]
    assert len(take)==22
    return take
def moving():
    frames=[]; durations=[]
    timing=[410]+[125]*8+[170,140,140,210,140,120,160,170,180,150,210,480,280]
    for r in range(2):
        for t in range(len(timing)):
            bg,d=scene((928,766))
            header(d,928,'动作检阅',['FL    /    FRONT LEFT','BL    /    BACK LEFT'][r],f'SOURCE   1:1      /      {t+1:02}    OF    22',16)
            for i in range(9):
                a,c=sequence(i)[t]
                row=r if sheet(i,a).height>H else 0
                x=18+300*(i%3);y=72+227*(i//3)
                d.rectangle((x,y,x+291,y+218),fill='#1a2a38' if i<6 else '#2b2731')
                d.rectangle((x,y,x+37,y+1),fill=accent(i))
                label(d,x+12,y+8,NAMES[i],16,PAPER,True)
                label(d,x+281,y+9,f'{a.upper()}   {c+1:02}',17,accent(i),False,'ra')
                d.line((x+12,y+196,x+280,y+196),fill=RULE)
                d.rectangle((x+144,y+196,x+148,y+197),fill=accent(i))
                put(bg,cut(i,a,row,c),x+146,y+196)
            frames.append(bg.quantize(colors=256,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE))
            durations.append(timing[t])
    frames[0].save(PROOF/'motion.gif',save_all=True,append_images=frames[1:],duration=durations,loop=0,disposal=1,optimize=False)
if __name__=='__main__':
    lineup();anchors();moving()
