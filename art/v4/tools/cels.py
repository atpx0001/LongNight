"""Cut the isolated cels in the transparent masters and align them on a pixel grid."""
from pathlib import Path
from functools import lru_cache
from PIL import Image,ImageDraw,ImageFont,ImageFilter,ImageChops
import re
ROOT=Path(__file__).resolve().parents[1]
DIR=ROOT/'masters'
PROOF=ROOT/'proof'
OUT=ROOT/'sprites'
ANIM=OUT/'anim'
IDS='assault sniper gunner medic engineer commander zombie_common zombie_runner zombie_brute'.split()
NAMES='突击手 狙击手 火力手 医疗兵 工程兵 指挥官 游荡者 疾行者 重击者'.split()
SIZES=[143,146,150,141,145,147,137,127,160]
AX,AY=128,168
W,H=256,200
CUT=140

def components(alpha,cut=CUT):
    # Label opaque scanline runs with 8-connected components, ignoring distant matte noise.
    flat=alpha.point([0]*cut+[255]*(256-cut)).tobytes()
    w,h=alpha.size
    owners=[]
    def find(x):
        while owners[x]!=x:
            owners[x]=owners[owners[x]]
            x=owners[x]
        return x
    runs=[]; prev=[]
    for y in range(h):
        row=[]; skip=0
        for m in re.finditer(b'\xff+',flat[y*w:(y+1)*w]):
            a,b=m.span()
            while skip<len(prev) and prev[skip][1]<a:skip+=1
            label=None
            for j in range(skip,len(prev)):
                c,d,k=prev[j]
                if c>b:break
                k=find(k)
                if label is None:label=k
                elif label!=k:owners[k]=label
            if label is None:label=len(owners);owners.append(label)
            row.append((a,b,label));runs.append((y,a,b,label))
        prev=row
    groups={}
    for y,a,b,k in runs:
        k=find(k)
        item=groups.setdefault(k,[0,w,h,0,0,[]])
        item[0]+=b-a
        item[1]=min(a,item[1]);item[2]=min(y,item[2])
        item[3]=max(b,item[3]);item[4]=y+1
        item[5].append((y,a,b))
    return sorted(groups.values(),reverse=True)

def unpack(k,cut=CUT):
    sheet=Image.open(DIR/(k+'.png')).convert('RGBA')
    alpha=sheet.getchannel('A')
    groups=components(alpha,cut)
    visible=[part for part in groups if part[0]>1600]
    if k=='engineer':
        # The deployed device is intentionally separate from the placing hand in BL.3.
        device=next(p for p in visible if p[1:5]==[525,1300,596,1364])
        hand=next(p for p in visible if p[1:5]==[558,1119,719,1365])
        hand[1]=device[1];hand[5].extend(device[5]);visible.remove(device)
    return sheet,visible

def chunk(sheet,part):
    n,x,y,r,b,rows=part
    im=sheet.crop((x,y,r,b))
    mask=Image.new('L',im.size)
    d=ImageDraw.Draw(mask)
    for yy,a,z in rows:
        d.line((a-x,yy-y,z-1-x,yy-y),255)
    im.putalpha(mask)
    return im

@lru_cache(None)
def ordered(k):
    sheet,groups=unpack(k)
    rows={'scout':2,'transfer':2,'assault':4,'sniper':4,'gunner':4,'zombie_common':4,'watch':4,'reactions':4}.get(k,5)
    cols=2 if k=='transfer' else (3 if k in ('watch','reactions') else 4)
    grid=[[] for _ in range(rows)]
    for part in groups:
        n,x,y,r,b,_=part
        grid[min(rows-1,int((y+b)*rows/(2*sheet.height)))].append(part)
    result=[]
    for row in grid:
        row.sort(key=lambda a:a[1]+a[3])
        assert len(row)==cols,(k,[len(row) for row in grid])
        for part in row:
            result.append(chunk(sheet,part))
    return result

def stamp(k,idx,size,anchor=None,dy=0,mirror=False):
    """size is standing height, negative for horizontal poses measured by width."""
    src=ordered(k)[idx]
    if mirror:src=src.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    geo=src.width/src.height
    dims=(round(size*geo),size) if size>0 else (-size,round(-size/geo))
    cel=src.resize(dims, Image.Resampling.LANCZOS)
    # Preserve readable coloured highlights and ink edges at the target resolution.
    ink=cel.convert('RGB').filter(ImageFilter.UnsharpMask(radius=1,percent=70,threshold=5))
    ink.putalpha(cel.getchannel('A').point([0]*120+[255]*136))
    cel=ink.crop(ink.getbbox())
    if anchor is None:anchor=.5
    left=AX-round(cel.width*anchor)
    bottom=AY+dy+(min(25,round(cel.height*.43)) if size<0 else 0)
    top=bottom-cel.height
    assert 2<=left and 2<=top and left+cel.width<=W-2 and bottom<=H-2, (k,idx,cel.size,left,top)
    frame=Image.new('RGBA',(W,H))
    frame.paste(cel,(left,top),cel)
    return frame

def font(size,cn=False):
    if cn:return ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc',size,index=2)
    return ImageFont.truetype('/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf',size)

def put(bg,s,x,bottom,scale=1):
    if scale!=1:s=s.resize((round(W*scale),round(H*scale)),Image.Resampling.BOX)
    bg.paste(s,(x-round(AX*scale),bottom-round(AY*scale)),s)

if __name__=='__main__':
    import sys
    for path in sorted(DIR.glob('*.png')):
        k=path.stem
        if len(sys.argv)>1 and k not in sys.argv:continue
        sheet,g=unpack(k)
        print(k,sheet.size,len(g))
        try:
            a=ordered(k)
            print('  '+' '.join('%dx%d'%img.size for img in a))
        except AssertionError as e:
            print(e)
            print([(n,x,y,r,b) for n,x,y,r,b,_ in g])
