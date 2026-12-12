"""LongNight — game cels and animation manifests. Run with Python 3 and Pillow."""
from cels import *
import json
from statistics import median
from first import first

# Register the weight-bearing hip, ignoring tails, capes, reaching hands, and held gear.
idleX=[(.51,.53),(.53,.49),(.6,.58),(.47,.56),(.48,.53),(.42,.49),(.56,.56),(.55,.57),(.51,.53)]
walkX=[
    [.53,.61,.53,.60, .56,.65,.56,.60],
    [.53,.52,.50,.50, .57,.56,.56,.48],
    [.60,.58,.55,.55, .58,.58,.58,.54],
    [.53,.55,.54,.53, .54,.56,.54,.54],
    [.51,.54,.52,.53, .53,.54,.55,.52],
    [.44,.47,.48,.49, .49,.47,.45,.45],
    [.60,.60,.62,.56, .57,.60,.58,.54],
    [.58,.58,.57,.57, .56,.58,.58,.55],
    [.52,.55,.54,.55, .57,.56,.60,.55],
]
fireX=[
    [.53,.59,.60,.63], [.52,.55,.53,.54], [.58,.58,.60,.62],
    [.56,.59,.56,.58], [.52,.54,.55,.58], [.50,.50,.53,.54],
]
suppX=[
    [.50,.64,.57, .51,.64,.59], [.50,.65,.62,.52,.64,.61], [.43,.39,.39,.43,.39,.39],
]
# 0-based row-major indices in our source sheets.
def ready(i):
    k=IDS[i]
    if i<3:return [stamp(k,14+r,SIZES[i],idleX[i][r]) for r in range(2)]
    j=(i-3)%3+(6 if i>=6 else 0)
    return [stamp('watch',j+3*r,SIZES[i],idleX[i][r],mirror=(r==0 and i<6)) for r in range(2)]

def stride_join(stride,body,r):
    # Hand-traced waist seam around the two hip pouches on the second footfall.
    edge=[
       [(70,108),(87,108),(95,103),(102,100),(110,99),(116,98),(122,97),(130,94),(143,96),(151,98),(170,97)],
       [(70,104),(85,103),(95,98),(104,94),(110,95),(118,93),(124,94),(142,94),(147,98),(156,97),(170,97)]
    ][r]
    mask=Image.new('1',(W,H))
    ImageDraw.Draw(mask).polygon([(0,0),(0,108),*edge,(W,97),(W,0)],1)
    return Image.composite(body,stride,mask)

def walk(i):
    name=IDS[i]
    if i==0:name='scout'
    h=SIZES[i]
    # Rise slightly as the toe swings past, descend on the heel strike.
    motion=[-1,1,-1,1]*2
    if i==2:motion=[-2,0,-2,0]*2
    if i==7:motion=[1,-2,1,-2]*2
    if i==8:motion=[-2,1,-2,1]*2
    # Pixel nudges to keep the head over the support foot on overlapping strides.
    adjust=[
        [0,0,1,-2, 2,-2,2,-5],
        [0,-1,0,-6, 2,0,1,-8],
        [0,-2,2,-3, 1,-6,3,-5],
        [1,-1,1,-6, -3,2,-2,1],
        [-2,0,2,0, 0,0,0,-1],
        [0,0,0,3, -4,1,1,1],
        [-2,1,0,0, 1,0,0,-1],
        [-4,1,0,3, -4,1,1,1],
        [-4,-3,1,5, -2,-1,4,0],
    ][i]
    cycle=[shift(stamp(name,j,h+motion[j],walkX[i][j]),adjust[j]) for j in range(8)]
    if i==0:
        for t,src,hip in [(2,1,.43),(6,3,.47)]:
            stride=stamp("transfer",src,138,hip)
            cycle[t]=stride_join(stride,cycle[t],t//4)
    return cycle

def shift(s,dx,dy=0):
    f=Image.new('RGBA',(W,H))
    f.paste(s,(dx,dy))
    return f

def tip(im):
    # Observe the inked left end in the upper body region, independent of the feet.
    top=im.getbbox()[1]; cap=top+round((AY-top)*.32)
    box=im.crop((0,top+8,AX,cap)).getbbox()
    x=box[0]
    line=im.getchannel('A')
    ys=[y for y in range(top+8,cap) if line.getpixel((x,y))]
    return [x,round(median(ys))]

def fixed_legs(base,upper,cut):
    # Both shots share the same weight-bearing boots. The arm, shoulder and
    # head drawing changes between recoil and recovery above the belt.
    # Choose an ink-to-ink joint along clothing rather than a horizontal
    # cut across a pouch or cape. Source pixels on both sides remain intact.
    a=base.load(); b=upper.load()
    low,high=cut-12,cut+10
    previous={y:0 for y in range(low,high+1)}
    parents=[]
    for x in range(W):
        current={}; paths={}
        for y in previous:
            pa,pb=a[x,y],b[x,y]
            diff=sum(abs(pa[j]-pb[j]) for j in range(3)) if pa[3]==pb[3] else 1100
            val,prev=min((previous[p]+14*abs(p-y),p) for p in range(max(low,y-1),min(high,y+1)+1))
            current[y]=val+diff+4*abs(y-cut)
            paths[y]=prev
        parents.append(paths);previous=current
    seam=min(previous,key=previous.get)
    mask=Image.new('1',(W,H))
    d=ImageDraw.Draw(mask)
    for x in range(W-1,-1,-1):
        d.line((x,0,x,seam),1)
        seam=parents[x][seam]
    return Image.composite(upper,base,mask)

def shots(i):
    k=IDS[i]
    h=SIZES[i]-[4,5,4,3,4,4][i]
    f=[]
    for r in range(2):
        a=stamp(k,8+2*r,h,fireX[i][2*r])
        b=stamp(k,9+2*r,h,fireX[i][2*r+1])
        # Register the two layers where the torso meets the waist.
        # Pick the frame with more shoulder displacement as the first pose.
        # Keep both planted legs from the first drawing through recovery.
        kick,level=(b,a) if tip(b)[0]>tip(a)[0] else (a,b)
        distance=[4,6,4,4,2,3][i]
        delta=distance-(tip(kick)[0]-tip(level)[0])
        join=AY-round(h*.54)-[8,3,10,4,10,6][i]
        k1=fixed_legs(a,shift(kick,round(delta/2),-1),join)
        k2=fixed_legs(a,shift(level,round(delta/2)-delta),join)
        f.extend([k1,k2])
    return f

def support(i):
    h=SIZES[i]
    sizes=[h-2,h-3,h-2]*2
    order=[12,13,14,16,17,18]
    if i==4:sizes=[h-1,110,130,h,114,134]
    if i==5:order=[13,14,12,17,18,16]
    return [stamp(IDS[i],order[j],sizes[j],suppX[i-3][j]) for j in range(6)]

def monsters(i):
    k=IDS[i]
    def cuts(indices,heights,weights,source=k,dy=None):
        return [stamp(source,j,heights[n],weights[n],dy[n] if dy else 0) for n,j in enumerate(indices)]
    if i==6:
        return {
            'windup':cuts([8,9,12,13],[134,148,134,148],[.56,.55,.57,.57]),
            'swipe':cuts([10,11,14,15],[131,119,131,119],[.59,.57,.62,.59])
        }
    if i==7:
        return {
            'windup':cuts([8,9,10,11],[114,96,114,96],[.61,.64,.61,.64]),
            'charge':cuts(range(12,20),[109,96,109,109,111,97,111,111],[.61,.57,.57,.59,.55,.54,.58,.59],dy=[0,-9,0,0,0,-9,0,0]),
            'hit':cuts([0,1,3,4],[141,121,141,121],[.45,.53,.44,.56],'reactions'),
            'downed':cuts([2,5],[-153,-153],[.5,.5],'reactions')
        }
    return {
        'windup':cuts([8,9,10,11],[146,164,146,164],[.55,.51,.54,.52]),
        'slam':cuts(range(12,20),[145,117,108,143,145,120,109,143],[.60,.62,.61,.56,.61,.60,.58,.57]),
        'hit':cuts([6,7,9,10],[164,146,164,146],[.44,.54,.45,.52],'reactions'),
        'downed':cuts([8,11],[-184,-184],[.5,.5],'reactions')
    }

def poses(i):
    result={'idle':ready(i),'walk':walk(i)}
    if i<6:
        result['fire']=shots(i)
        result['downed']=[stamp(IDS[i],[12,12,13,15,15,15][i],-[146,153,156,145,151,152][i])]
        if i>=3:result['support']=support(i)
    else:result.update(monsters(i))
    return result

def clean_medic(cels):
    # After sampling, isolated single pixels at the ponytail would blink.
    # Only remove verified singletons from these two final output cels.
    for action,j in [('walk',7),('fire',1)]:
        s=cels[action][j]
        for area,x,y,right,bottom,_ in components(s.getchannel('A'))[1:]:
            if area==1 and (x,y) in ((142,47),(147,40)):
                s.putpixel((x,y),(0,0,0,0))

def save(i,only=None):
    k=IDS[i]
    track,muzzle={},None
    frames=poses(i)
    if k=='medic':clean_medic(frames)
    for action,cels in frames.items():
        if only and action not in only:continue
        rows=1 if len(cels)==1 else 2
        cols=len(cels)//rows
        sheet=Image.new('RGBA',(cols*W,rows*H))
        for j,s in enumerate(cels):
            sheet.paste(s,(j%cols*W,j//cols*H))
        path=ANIM/f'{k}-{action}.png'
        sheet.save(path)
        track[action]={'path':str(path.relative_to(ROOT)),'cols':cols,'rows':rows}
        if action=='idle':cels[0].save(OUT/f'{k}.png')
        if action=='fire':muzzle={'FL':tip(cels[0]),'BL':tip(cels[2])}
    return {'name':NAMES[i],'static':f'sprites/{k}.png','height':SIZES[i],'actions':track},muzzle

def build():
    idx={'cell':[W,H],'anchor':[AX,AY],'muzzle':{},'idle':IDS,'scale':.5,'rows':['FL','BL'],'actors':{}}
    for i,k in enumerate(IDS):
        a,m=save(i)
        idx['actors'][k]=a
        if m:idx['muzzle'][k]=m
        print(k,m)
    (ROOT/'actors.json').write_text(json.dumps(idx,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    first()
if __name__=='__main__':build()
