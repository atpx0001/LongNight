"""Key poses for the night shift. Coordinates in local pixels, mirrored by the player."""
from pixel import *

def head(p,k,back):
    d,m,h,l,f=pal[k]; b=p.b; q=p.p; t=p.dot; u=p.l; o=p.o
    # Brow, cheek, ear and chin. Only the left-facing front shows the face.
    p.cut(ink,-11,-4,9,8,4)
    if not back:
        p.cut(blush,-10,-3,4,7,3);q(skin,-10,-2,4,-1,1,5,-3,7,-8,6,-10,4)
        b(lite,-9,0,-3,4);b(lite,-10,1,-9,3);b(skin,-1,5,1,6)
        b(ink,-8,1,-7,3);b(ink,-3,0,-1,3);b(milk,-2,1,-2,1)
        u(dark,-9,-1,-7,0,-6,0);u(dark,-4,0,-1,-1,0,-1)
        b(blush,-6,5,-4,5);b(ink,3,1,5,4);b(skin,3,2,4,3)
    else:
        p.cut(d,-10,-5,8,7,3);q(m,-9,-4,4,-4,6,2,2,5,-4,5,-9,1)
    if k==A: # turquoise motorcycle helmet, tipped fins and citrus flip visor
        q(d,-11,-3,-9,-7,-4,-9,4,-9,9,-6,11,-2,11,4,7,8,3,8,2,1,-9,-1)
        q(h,-11,-3,-8,-7,-4,-9,4,-9,8,-6,10,-3,8,2,4,2,2,-2,-7,-2)
        q(m,-9,-5,1,-5,4,-2,8,-2,9,0,6,4,2,0,-10,-2)
        q(l,-9,-6,-4,-9,3,-9,6,-7,0,-7,-4,-5)
        b(f,-5,-8,-2,-8);u(d,3,-8,6,-5,7,-3)
        q(ink,5,-6,12,-10,11,-5,7,-3);q(coral,7,-6,12,-10,10,-6)
        if back:
            p.cut(ink,-7,-3,10,3,2);b(h,-4,-2,8,1);b(l,-3,-2,4,-2)
            b(dark,-2,-2,1,2);b(gold,-1,-1,0,1);u(ice,4,5,7,4)
        else:
            p.cut(ink,-12,-3,4,4,2);p.cut('be4533',-11,-2,2,3);q(gold,-11,-2,1,-2,-2,1,-9,2,-11,1)
            u(milk,-10,-1,-6,-1);b('fff882',-3,-1,-1,-1);u('844039',-6,2,-4,0)
            p.cut(ink,4,-1,10,6,2);p.cut(m,5,0,9,5);b(l,6,0,8,1);b(h,6,2,7,4);t(milk,7,1)
            q(d,-9,5,-3,6,2,4,3,7,-3,9,-8,7);b(h,-6,6,-4,6)
    if k==S: # hood with raised seam, glass monocle, paired scarf tails
        q(d,-12,-2,-11,-6,-6,-10,2,-11,12,-7,9,-4,11,2,9,9,2,9,-2,6,1,-1,-7,-3)
        q(h,-12,-2,-10,-6,-5,-10,1,-11,11,-7,6,-6,9,0,7,5,4,4,1,-2,-6,-4)
        q(m,0,-8,10,-7,6,-5,10,-1,9,6,5,5,6,0,2,-4)
        q(l,-11,-5,-6,-9,1,-11,4,-9,-4,-7,-8,-4)
        u(f,-9,-6,-6,-8,-4,-8);u(d,-5,-6,0,-6,3,-3)
        if back:
            q(m,-10,-2,-7,-5,-2,-6,8,-1,6,5,1,7,-6,4)
            u(h,-9,0,-5,2,-2,2);u(l,1,2,4,4,6,1)
            b(d,-9,4,1,6)
        else:
            q(dark,-10,3,-5,4,1,2,3,6,-4,9,-9,7)
            u('3a5b87',-9,4,-5,5,-2,4);p.cut(ink,-6,-3,2,4,2)
            p.cut(m,-5,-2,1,3);p.cut('66f6ff',-4,-2,0,2);u(milk,-4,1,-2,-1,-1,-1);b(ink,2,-1,5,0)
            b(gold,4,-1,5,-1);b(ice,6,2,7,3)
    if k==G: # squared metal respirator with twin filters
        p.cut(d,-11,-7,11,6,3);p.cut(h,-11,-8,9,2,3)
        q(l,-10,-6,-7,-9,5,-9,8,-7,0,-7,-2,-5);b(f,-7,-8,-3,-8)
        b(m,4,-5,10,1);b(d,2,-7,3,-4);b(d,6,-7,7,-4);b(l,4,-7,5,-5)
        if back:
            p.cut(ink,-10,-3,10,4,1);p.cut(m,-9,-2,9,3);b(h,-8,-2,7,-2)
            for i in [-6,-3,0,3]:u(ink,i,1,i+1,0)
            b(l,7,0,8,2);b(h,7,4,8,5)
        else:
            p.cut(ink,-12,-4,5,4,2);b('493140',-11,-3,4,0)
            q(coral,-11,-2,3,-2,0,1,-8,1);b('fff7a3',-10,-2,1,-1)
            p.cut(ink,-10,2,1,8);p.cut(steel,-9,3,0,7);b(edge,-8,3,-2,3)
            for i in [-7,-4,-1]:b(dark,i,5,i,7)
            p.cut(ink,2,0,10,7);b(m,4,1,9,6);b(l,4,1,8,2);b(h,5,3,7,5)
            b(ink,-12,3,-10,6);b(h,-12,3,-11,5)
    if k==M: # mint pigtails, cream cap, coral cross
        p.cut(d,2,-4,9,7,2);o(d,6,-7,14,1);o(h,7,-7,13,-1);b(l,9,-7,11,-6)
        q(h,7,-3,12,-3,13,6,10,10,9,6,7,7);b(m,10,1,12,5);b(coral,8,-2,12,-1)
        if not back:
            q(m,-10,-2,-5,-6,6,-4,6,3,3,6,1,-1,-4,-2,-6,0)
            b(h,2,-3,3,2);b('ffffff',-1,3,1,4);q('b8eddd',-10,4,0,4,-1,7,-6,8,-9,6)
            b('fffff8',-9,4,-2,5)
        else:
            p.cut(m,-8,-3,7,7,2);u(h,-8,0,-5,3,-3,3);u(h,0,1,2,4,4,3)
            b(milk,-8,0,6,1);b(d,0,0,1,2)
        q('79b9c4',-12,-3,-9,-8,-2,-10,5,-10,10,-6,9,-1,3,-2,-3,-3,-9,-1)
        q(f,-11,-4,-8,-8,-2,-10,4,-10,8,-7,6,-3,-2,-4,-9,-2)
        b('d6e9e4',5,-7,7,-4);u('87bdba',-10,-3,-1,-4,6,-3)
        p.plus(coral,0 if back else -3,-7,3,1)
    if k==E: # ridged industrial hard hat, goggles and a side lamp
        if not back:
            p.cut(ink,-11,-2,3,4);b('03748a',-10,-1,2,3);b('77ebef',-10,0,-7,1);b('97fff4',-4,0,1,1)
            b(ink,-6,-1,-5,2);t(milk,-9,0,-3,0);q('884036',-8,6,-2,5,2,4,0,8,-6,9)
        p.cut(d,4,-2,10,6,2);b(h,6,0,9,4);b(l,8,1,9,2);b(dark,5,4,7,6)
        p.cut(m,-10,-8,10,-1,3);p.cut(h,-10,-9,8,-2,3);b(l,-8,-7,6,-4)
        b(d,0,-10,3,-4);b(h,-1,-11,2,-5);b(f,0,-11,1,-7)
        b(m,-6,-8,-5,-5);b(m,6,-8,7,-5)
        p.cut(d,-13,-4,11,-1);b(h,-12,-4,10,-3);b(l,-11,-4,-3,-4)
        if back:
            b(d,-8,-1,8,2);b(steel,-5,0,5,1);b(ice,0,0,4,0)
            u(gold,-8,4,-5,5,-4,4);u(gold,2,4,5,5,6,4)
        else:
            p.cut(ink,-9,-8,-3,-3);b(edge,-8,-7,-4,-4);b(milk,-7,-7,-5,-5)
            b(dark,1,-6,5,-5);b(milk,2,-6,4,-6)
    if k==C: # white officer's peaked cap and split purple hair
        q(d,0,-3,10,-4,12,5,8,10,6,7,3,8,2,4)
        q(h,0,-3,8,-3,10,4,7,8,7,4,5,6,3,0,2,5,-1,1)
        b(l,6,0,7,3);b(m,9,2,10,5)
        if back:
            p.cut(m,-8,-3,8,6);q(h,-6,0,8,-2,7,3,3,6,1,3,-2,5)
        else:
            b(ink,4,0,6,4);b(gold,5,1,6,3);u(dark,4,4,1,6,-1,6)
            b(dark,-7,5,-4,5)
        q(m,-12,-5,-8,-9,3,-11,12,-8,11,-4,7,0,0,-2,-10,-1)
        q('a9c8f4',-12,-6,-6,-10,3,-11,11,-8,10,-5,5,-4,-2,-5,-9,-3)
        q('fff7ec',-11,-6,-6,-10,3,-11,8,-9,1,-8,-2,-6)
        q(ink,-11,-4,-5,-6,8,-4,6,-1,-2,-2,-8,0,-14,-1)
        u(gold,-11,-3,-5,-4,3,-3);badge(p,0 if back else -5,-5,gold);t(milk,-5,-5)
        if back:b(d,-10,-1,6,1);b(l,-6,0,1,0)

def boot(p,x,y,w,near,k):
    d,m,h,l,f=pal[k]
    a=p.at(x,y);shoe='293055' if near else '1c2240'
    a.cut(ink,-w-2,-5,w,0);a.b(shoe,-w-1,-3,w-1,-1);a.b(steel,-w,-4,w-1,-3)
    a.b(edge if near else steel,-w-1,-3,-w+1,-3);a.b(dark,-w-1,-1,w-1,-1)
    a.b(m if near else d,1,-4,w-1,-3);a.b('514260',-w,-1,-w+2,-1)

def legs(p,k,phase,back,dy,charge=False,low=False):
    d,m,h,l,f=pal[k];fat=k in (G,B);thin=k in (R,S);w=4+fat*2-thin
    reach=6+(4 if k==R else 1 if fat else 0)+5*charge
    if low:reach+=3
    # Alternating planted leg and bent leg, separate arcs for the passing frames.
    a,b=[(-reach,reach),(-1,3),(reach,-reach),(3,-2)][phase]
    for side in [0,1]:
        far=(side==0)^back
        x=(a if far else b)+(2 if not far else -1)
        lift=4 if (phase==1 and not far or phase==3 and far) else 0
        y=(62 if side or phase in (1,3) else 61)-lift
        if lift:y-=2*charge
        root=3 if not far else -3
        knee=round((root+x)*.5)-2-(2 if lift else 0)
        if low:knee-=3
        color=steel if side else '262643'
        path=[root,47+dy,knee,54+dy-lift//2,x,y-(5 if fat else 3)]
        p.l(ink,*path,w=w*2+2);p.l(color,*path,w=w*2)
        p.cut(ink,knee-w,51+dy-lift//2,knee+w-1,56+dy-lift//2,1)
        p.cut((m if k in (A,M,S,E) else d) if side else dark,knee-w+1,52+dy-lift//2,knee+w-2,55+dy-lift//2)
        p.b((h if k in (A,S,M,E,R) else edge) if side else steel,knee-w+1,52+dy-lift//2,knee,52+dy-lift//2)
        boot(p,x,y,w,side,k)
    p.b((0,0,0,0),-44,63,44,77)

def pouch(p,k,x,y,back):
    d,m,h,l,f=pal[k];a=p.at(x,y)
    if k==S:
        a.p(d,-6,-7,2,-9,10,-5,13,8,6,6,3,11,-7,9)
        a.p(m,-5,-6,2,-7,8,-4,10,6,5,4,2,8,-5,7)
        a.l(h,-4,-4,3,1,8,-3);a.l(l,-2,-3,3,0,5,-1)
        a.b(ink,5,-6,6,5);a.b(gold,5,2,6,3)
        return
    wide=8 if k in (M,G) else 6
    a.cut(ink,-wide,-8,wide,8,2);a.cut(d,-wide+1,-7,wide-1,7,2)
    a.b(m,-wide+2,-6,wide-2,-2);a.b(h,-wide+2,-6,wide-2,-5)
    a.b(ink,-wide+1,-1,wide-1,0);a.b(m,-wide+2,1,wide-2,5)
    if k==M:
        a.cut('78baba',-6,-6,6,6);a.b(milk,-6,-6,4,4);a.plus('149071',-1,-1,4,1)
        a.b(coral,5,0,6,4)
    elif k==C:
        a.b(ink,3,-19,4,-5);a.b(ice,3,-18,3,-11);a.b(coral,3,-20,4,-19)
        a.b(dark,-4,-4,4,4);a.b('73fff5',-3,-3,2,-2)
        for i in range(3):a.b(gold if i==1 else edge,-3+i*3,1,-2+i*3,2)
    elif k==G:
        for i in [-5,-1,3]:
            a.b(d,i,-5,i+2,5);a.b(h,i,-4,i+1,0);a.b(l,i,-4,i+1,-4);a.b(gold,i,4,i+1,5)
    elif k==E:
        a.b(steel,-4,-4,4,4);a.l(edge,-2,-3,3,-9,w=3);a.b(edge,2,-11,6,-8);a.b(ink,4,-11,5,-10)
        a.b(h,-4,-1,4,1);a.b(l,-1,0,1,2);a.b(gold,-4,3,-3,4)
    else:
        a.b(ink,-4,-3,4,4);a.b(h,-3,-2,3,3);a.b(gold,-2,-1,0,2);a.b(milk,-2,-1,0,-1)
        a.b(d,1,0,2,2)

def shoulder(p,k,back):
    d,m,h,l,f=pal[k]
    if k==G:
        p.cut(ink,-8,-6,8,7,3);p.cut(m,-7,-5,7,6,2);p.cut(h,-7,-5,5,3,2)
        p.b(l,-5,-5,4,-4);p.b(f,-4,-5,-1,-5);p.b(d,-7,3,5,4)
        p.l(dark,-4,2,-1,-2,w=2);p.l(dark,0,2,3,-2,w=2);p.b(l,5,1,6,2)
    else:
        p.cut(ink,-6,-5,6,6,3);p.cut(m,-5,-4,5,5,2)
        p.p(h,-5,-2,-3,-4,3,-4,4,-2,2,1,-2,3,-5,1)
        p.b(l,-3,-4,2,-3);p.b(f,-3,-4,-1,-4)
        if k==M:p.plus(milk,0,0,3,1)
        elif k==C:p.b(ice,-5,-3,4,-2);p.b(gold,-4,-1,3,0);p.b(gold,3,1,4,3)
        elif k==A:p.l(d,-3,0,0,2,2,-1,w=2);p.dot(f,0,0)
        elif k==E:p.l(milk,-4,0,-2,2,4,0,w=2)
        else:p.l(l,-3,0,0,2,3,-1)

def arm(p,start,knee,end,k,w=6):
    d,m,h,l,f=pal[k];xy=(*start,*knee,*end)
    p.l(ink,*xy,w=w+2);p.l(d,*xy,w=w);p.l(m,*xy,w=w-2)
    x,y=end;p.cut(ink,x-3,y-3,x+3,y+3);p.b(steel,x-2,y-2,x+2,y+1);p.b(edge,x-2,y-2,x,y-2)

def weapon(p,k,back,aimx,aimy):
    # Barrel tip is the leftmost ink at the event anchor.
    v=p.at(aimx,aimy);d,m,h,l,f=pal[k]
    L=-aimx;sgn=1 if back else -1
    def path(x):return round((x-1)*sgn*(.105 if k!=G else .14))
    width=3 if k==G else 2 if k in (A,C) else 1
    for i in range(1,L+6):
        y=path(i)
        v.b(ink,i,y-width-1,i,y+width+1);v.b(steel,i,y-width,i,y+width);v.b(edge,i,y-width,i,y-width)
        if i>=8 and k==S and i<20:v.b(ice,i,y-1,i,y-1)
    muzzle=4 if k!=S else 7
    v.b(steel,1,-width,1+muzzle,width);v.b(edge,1,-width,muzzle,-width)
    v.b(ink,2,-width+1,3,width);v.b(gold if k!=S else l,1,0,1,0)
    if k==G:
        for x in [4,11,17]:
            t=path(x);v.b(ink,x,t-5,x+3,t+5);v.b(edge,x,t-4,x+1,t+3);v.b(ice,x,t-4,x+1,t-2)
        v.b(ink,19,-2,30,10);v.b(m,20,-1,29,9);v.b(h,21,0,27,7)
        for x in [22,25,28]:v.b(d,x,3,x,8)
    x=L-9;v=v.at(x,path(x))
    v.cut(ink,-5,-4,11,4,1);v.b(steel,-4,-3,9,1);v.b(edge,-4,-3,7,-3)
    v.b(m,-4,-2,6,0);v.b(l,-4,-2,3,-2);v.b(ink,-3,0,3,0)
    v.b(h,6,-2,9,1);v.b(gold,4,0,5,1)
    if k==S:
        v.b(ink,-7,-8,6,-4);v.b(edge,-7,-7,6,-6)
        v.b(ink,-9,-9,-5,-3);v.b(l,-8,-8,-7,-5);v.b(ice,-8,-8,-8,-7)
        v.b(ink,4,-8,7,-4);v.b(h,5,-7,6,-6)
    elif k==A or k==C:v.b(ink,-1,-6,4,-4);v.b(gold,0,-5,2,-5)
    if k!=G:v.p(ink,-3,2,2,2,4,8,-1,8);v.b(edge,-1,4,1,6)
    v.cut(ink,-8,1,-2,6);v.b(steel,-7,2,-3,5);v.b(l,-7,2,-4,2)
    v.b(dark,-6,4,-4,4)

def rescue(p,k,idx):
    d,m,h,l,f=pal[k]
    if k==C:
        x,y=[(-11,38),(-13,30),(-14,40)][idx];v=p.at(x,y)
        v.b(ink,-3,-6,3,5);v.b(steel,-2,-5,2,4);v.b(ink,-2,-12,-1,-5)
        v.b(coral,-2,-13,-1,-12);v.b('8cfff7',-1,-4,1,-3)
        if idx==1:
            v.l(l,-7,-9,-9,-6,-9,-4,-7,-1);v.l(ice,-10,-11,-12,-8,-12,-3,-11,-1)
    elif k==M:
        x,y=[(-12,40),(-21,35),(-15,41)][idx];v=p.at(x,y)
        v.cut(ink,-7,-6,7,5,2);v.cut(h,-6,-5,6,4);v.b(milk,-5,-5,4,3);v.plus(m,-1,-1,3,1)
        v.b(coral,5,-3,6,1)
        if idx==1:badge(v,-8,-9,l);v.plus(milk,4,-9,2,0)
    else:
        x,y=[(-13,44),(-17,55),(-15,47)][idx];v=p.at(x,y)
        v.cut(ink,-7,-3,7,3);v.b(h,-6,-2,6,1);v.b(dark,-3,-4,3,2);v.b('7dffee',-2,-4,2,-2)
        if idx==1:v.l(ice,-9,-5,-10,-7);v.l(gold,7,-5,9,-8)
    return x+3,y+3

def fallen(k,back):
    im=empty();p=Pen(im,64,54);d,m,h,l,f=pal[k];z=k in foes
    for x,y in [(27,-3),(23,4)]:
        p.l(ink,1,0,13,y-2,x,y,w=10);p.l(steel,1,0,13,y-2,x,y,w=7)
        p.cut(ink,x-3,y-7,x+4,y+2);p.b(dark,x-2,y-6,x+3,y);p.b(edge,x-1,y-6,x+2,y-6)
        p.b(m,x-2,y-3,x-1,y)
    p.cut(ink,-15,-8,10,7,4);p.cut(m,-14,-7,8,5,3);p.b(h,-10,-6,3,-4)
    p.b(dark,5,-7,8,5);p.b(edge,6,1,7,3)
    if not z:pouch(p,k,0,-2,True)
    if k==C:
        p.b((0,0,0,0),2,-24,5,-11);p.l(ink,3,-10,17,-12,w=3);p.l(edge,3,-10,17,-12);p.b(coral,17,-13,18,-12)
    if not z:head(p.at(-19,-1),k,False)
    else:zhead(p.at(-19,-1),k,back)
    if not back:
        p.l(ink,-27,0,-25,1,-23,0);p.l(ink,-22,0,-20,1,-18,0)
    arm(p,(-5,3),(-10,7),(-20,8),k,5 if k!=B else 8)
    if not z:shoulder(p.at(-4,5),k,False)
    else:p.cut(h,-23,6,-16,10);p.b(l,-22,6,-19,6)
    return rim(im)

def human(k,back,act,i):
    if act=='downed':return fallen(k,False)
    im=empty();p=Pen(im,64,0);d,m,h,l,f=pal[k]
    step=i if act=='walk' else 0;shoot=(act=='fire' and i==0);castnow=act=='support'
    lean=(0,0,-1,1)[step]+int(shoot);bob=(0,-1,0,-1)[step]
    if castnow:
        bob=[1,6 if k==E else -1,1][i];lean=[0,-3,-1][i]
    legs(p,k,step,back,bob//2)
    v=p.at(lean,bob);r=12 if k==G else 9 if k!=S else 8
    v.cut(ink,-r-1,32,r+1,51,3);v.cut(d,-r,33,r,50,3);v.cut(m,-r,34,r-1,46,2)
    v.b(h,-r+2,35,-3,42);v.l(dark,5,34,-6,46,w=3);v.l(edge,4,35,-5,45)
    v.b(ink,-r,46,r,49);v.b(edge,-3,47,0,48);v.b(gold,1,47,2,47)
    for x in [4,-r+1]:v.b(steel,x,46,x+3,50);v.b(edge,x,46,x+2,46)
    # Scarves stream behind the silhouette.
    if k in (S,A,C):
        tip=21 if k==S else 18
        t=[0,2,-1,1][step]
        scarf=h if k!=C else '53cfcf'
        v.p(d,2,33,10,32,tip+3,28+t,tip,33+t,tip+4,35+t,9,39,1,38)
        v.p(scarf,5,33,12,33,tip+3,28+t,tip-2,34+t,tip+2,35+t,9,37)
        v.l(l,8,33,13,33,tip+1,29+t)
        if k==S:v.p(m,9,35,17,37,22,43+t,14,40,13,43)
    if not back:pouch(v,k,r+2,41,False)
    # Far arm and collar.
    v.cut(d,-r-3,35,0,43);v.b(h,-r-2,35,-r+2,37)
    v.cut(ink,-9,31,8,37,2);v.cut(h if k!=C else '2dacb6',-8,32,7,36)
    v.b(l,-7,33,-1,33)
    tipx,tipy=muzzles[k][int(back)]
    if not castnow:
        tipx-=64+(0 if shoot else recoils[k])
        tipy+=(0 if shoot else 1)+bob
        if back:weapon(p,k,back,tipx,tipy)
    top=dict(zip(crew,[29,29,28,29,29,30]))[k]
    head(v.at(-2-(k==S)+int(shoot),top-int(shoot)),k,back)
    if not castnow and not back:weapon(p,k,back,tipx,tipy)
    if castnow:
        to=rescue(p,k,i);arm(p,(lean+4,39+bob),(lean-1,45+bob),to,k)
    else:
        hand=(-4+(2 if shoot else 0),tipy+3+(-2 if not back else 3))
        arm(p,(lean+7,39+bob),(lean+6,44+bob),hand,k,7 if k==G else 5)
    shoulder(v.at(8 if k!=G else 10,39),k,back)
    if back:pouch(v,k,4,41,True)
    if k==C and not back:v.b(gold,6,45,9,46)
    return rim(im)

def zhead(p,k,back):
    d,m,h,l,f=pal[k];b=p.b;q=p.p;u=p.l;t=p.dot
    p.cut(ink,-10,-7,9,8,4);p.cut(m,-9,-6,8,7,3)
    if k==B:
        q(d,-8,-4,-7,-8,-3,-6,0,-10,2,-6,7,-8,6,-5,10,0,7,3)
        u(h,-7,-6,-3,-4,0,-8,2,-5,5,-6)
        u(coral,1,-6,0,-9,-2,-6);b('ffb579',0,-8,0,-7)
    elif k==R:
        q('7d2147',-10,-3,-7,-10,-5,-8,-1,-12,1,-9,11,-11,8,-8,17,-8,10,-2,13,-2,7,4,-2,-1)
        q('ec3556',-8,-5,-7,-9,-5,-7,0,-11,0,-8,10,-11,6,-7,16,-8,8,-3,6,1)
        q('ff734e',-6,-6,0,-10,-1,-7,9,-10,4,-6,11,-6,5,-4)
        u('ffcf7b',-3,-7,3,-8,0,-7);u(coral,8,-2,12,-4)
    else:
        q('1f2848',-10,-2,-12,-7,-8,-6,-7,-10,-4,-8,0,-10,5,-8,7,-9,7,-6,11,-6,9,-3,11,1,6,5,0,3)
        q('415076',-10,-5,-6,-5,-6,-8,-3,-7,3,-9,6,-6,9,-5,4,-3,-1,-4,-4,-2)
        u('639593',-8,-6,-5,-6,-5,-7,-3,-6,2,-8,4,-7)
        b('d64256',5,-6,8,-4);t('ffae6b',6,-6,8,-5)
    if back:
        q(d,-9,-2,1,-4,7,-3,9,2,6,7,-3,7,-8,4)
        q(m,-7,-3,1,-3,7,-1,5,3,1,5,-5,3)
        if k==Z:
            q('344666',-9,-4,6,-5,9,-1,7,2,3,1,2,4,-1,2,-5,4,-6,1,-8,2)
            u('53688a',-6,-3,-2,-2,3,-4,6,-3)
        if k==R:q('be264f',-3,-4,8,-5,14,-2,10,0,12,1,4,4,5,1,-2,0)
        b(h,-9,2,-7,4);b(coral,-10,1,-9,2)
        return
    # Acid planes, coal sockets, scar and a gapped grin
    q(h,-10,-2,-7,-5,-2,-4,1,-6,4,-3,4,2,-1,7,-8,7,-10,5)
    q(l,-10,-2,-6,-5,1,-4,-3,-3,-7,0,-9,3)
    p.cut(ink,-11,-2,-7,2);p.cut(ink,-5,-2,2,2)
    b('ca2249',-10,-1,-8,1);b('ff3752',-4,-1,0,1)
    b('fff59e',-10,-1,-9,0);b('ffffac',-4,-1,-2,0)
    u(d,-6,1,-7,3,-6,3);q(ink,-9,4,-5,4,1,3,-1,7,-6,8,-9,7)
    b(milk,-8,4,-7,5);b(f,-4,4,-3,4);t(milk,-6,7,-3,6,-2,6)
    b(coral,-4,7,-2,7);b(m,2,2,4,4);b(h,5,1,7,3)
    t(d,2,-3,4,-2,-2,-3,0,2);u(blush,1,-1,3,0,2,2)
    if k==B:
        q(ink,-10,5,-8,7,-2,7,2,4,1,9,-3,10,-10,9)
        q(h,-10,6,-8,8,-1,8,1,6,0,9,-8,9)
        b(milk,-10,4,-9,7);b(milk,-1,4,0,7);b('ffc877',-6,8,-4,9)

def zarm(p,k,xy,near,fury,clench):
    d,m,h,l,f=pal[k];a,b,c,e,x,y=xy;heavy=k==B;w=12 if heavy else 6 if k==Z else 5
    p.l(ink,*xy,w=w+3);p.l(d,*xy,w=w+1);p.l(m if near else d,*xy,w=w-1)
    p.l(h if near else m,c-1,e-1,x-1,y-1,w=w-2)
    p.l(l if near else h,c-1,e-2,x,y-2,w=2 if heavy else 1)
    u=p.at(x,y)
    if heavy:
        u.cut(ink,-10,-8,9,8,3);u.cut(d,-9,-7,8,7,3);u.cut(m,-8,-7,6,5,2)
        u.p(h,-8,-5,-4,-7,5,-6,6,1,3,4,-7,3)
        u.b(l,-6,-6,2,-5);u.b('ff785e' if fury else '9c4055',-9,-2,5,2)
        for n in [-8,-4,0]:
            u.cut(ink,n,-3,n+3,4);u.b(gold if fury else 'dc775c',n+1,-2,n+2,2)
            u.b(milk if fury else 'ffc270',n+1,-2,n+2,-1)
        u.b(steel,5,-4,7,4);u.b(edge,5,-4,6,-2)
        u.b(gold,5,2,6,2)
    else:
        u.cut(d,-4,-3,3,3);u.cut(h if near else m,-4,-3,2,2)
        sign=1 if (y>e and not clench) else -1
        for a in range(3):
            xx=-4+a*3;yy=sign*(4+(a%2))
            u.l(h if near else m,xx,0,xx-1,yy,xx-2,yy+sign,w=2)
            u.dot('ff8667' if fury else l,xx-2,yy+sign,xx-1,yy)
        if fury:u.b(coral,-4,-2,1,-1)
        u.b(l if near else h,-3,-2,-1,-1)
    if heavy and fury:
        for xx,yy in [(-12,-5),(-11,0),(4,-10)]:
            u.l(coral,xx,yy,xx-2,yy-2)
            u.dot('ffea97',xx,yy)

def infected(k,back,act,i):
    if act=='downed':return fallen(k,back)
    im=empty();p=Pen(im,64,0);d,m,h,l,f=pal[k];heavy=k==B;run=k==R
    step=i if act in ('walk','charge') else 0;ready=act=='windup';rush=act=='charge';slam=act=='slam'
    lean=[0,2,1,-1][step];bob=[0,-2,0,-1][step]
    if ready:
        lean,bob=([(2,2),(4,-1)] if heavy else [(1,3),(-4,7)] if run else [(1,1),(3,-2)])[i]
    if rush:lean,bob=[(-6,6),(-8,8),(-7,7),(-5,5)][i]
    if act=='hit':lean,bob=[(6,-2),(2,2)][i]
    if act=='swipe':lean,bob=[(-6,4),(-3,2)][i]
    if slam:lean,bob=[(-4,2),(-8,8),(-6,6),(-2,2)][i]
    legs(p,k,step,back,bob//2,rush,ready or slam)
    wx,wy=lean,39+bob
    if heavy:
        near=(11,36,17,47,10,51);far=(-12,36,-22,39,-24,50)
        if ready:
            near=[(11,36,21,36,21,26),(11,37,21,27,17,17)][i]
            far=[(-11,35,-23,35,-25,27),(-11,33,-25,25,-26,17)][i]
        if slam:
            far=[(-10,36,-20,30,-33,35),(-11,43,-24,47,-35,55),(-11,42,-23,46,-29,55),(-11,35,-22,44,-24,49)][i]
            near=[(7,36,-2,29,-15,39),(6,44,-3,51,-12,57),(7,43,-3,50,-10,54),(11,38,15,49,6,52)][i]
    elif run:
        near=(6,35,14,44,20,40);far=(-11,36,-20,44,-21,52)
        if ready:
            near=[(5,35,13,45,6,53),(5,41,16,50,10,57)][i]
            far=[(-10,41,-21,42,-28,48),(-12,42,-24,48,-28,56)][i]
        if rush:
            near=(3,41,14,38,26-i,33+[2,-2,1,4][i]);far=(-15,45,-26,45,-36+(i%2)*6,45+i)
    else:
        near=(6,39,1,48,-7,54);far=(-9,38,-15,44,-18,51)
        if ready:
            near=[(6,38,-5,33,-18,32),(6,37,-9,26,-23,19)][i]
            far=(-9,39,-12,46,-22,47)
        if act=='swipe':
            near=[(0,40,-18,38,-32,41),(3,41,-6,50,-17,53)][i]
            far=(-9,40,-17,42,-20,50)
    if act=='walk':
        def sway(pose,n):
            a,b,c,e,x,y=pose;return (a,b,c+n//2,e,x+n,y-abs(n)//3)
        arc=[-3,2,6,0][i]
        near=sway(near,arc);far=sway(far,-arc)
    if act=='hit':
        near=(9,36,19,38,21,32) if not heavy else (10,34,21,41,20,43)
        far=(-7,37,-14,44,-17,46)
    if back:near,far=far,near
    def limb(xy,n):
        a,b,c,e,x,y=xy
        if act in ['walk','hit']:c+=lean;e+=bob
        zarm(p,k,(a+lean,b+bob,c,e,x,y),n,ready or rush or slam or act=='swipe',ready)
    limb(far,False)
    v=p.at(wx,wy);w=16 if heavy else 10 if not run else 9
    coat,fold,top={Z:('512653','a34275','ed7891'),R:('153751','28657c','52b2a3'),B:('382b4a','603858','905579')}[k]
    v.cut(ink,-w-2,-10,w+3,11,5)
    v.p(coat,-w,-6,-3,-11,w-3,-9,w+2,-2,w+1,9,5,12,-4,10,-w,6)
    v.p(fold,-w,-5,0,-10,w-3,-8,w+1,-2,w,6,5,5,1,9,-5,5)
    v.p(top,-w,-6,-4,-10,w-5,-8,w,-4,4,-5,1,-2,-3,-3)
    v.p(coat,-w+1,3,-4,7,1,5,7,7,w,4,w+1,12,w-4,9,5,12,3,10,-2,12,-4,9,-9,11)
    if back:
        for x in [-3,1,5]:v.l(coat,x+2,-4,x-1,3,w=2);v.l(coral,x+2,-4,x,0)
    if k==B:
        v.b(ink,-13,5,12,10);v.b('9c3b3b',-12,6,11,9);v.b('ee7642',-11,6,11,7)
        v.b('ffc457',-3,5,1,9);v.b(coat,-2,6,0,8)
        v.p(d,0,-8,3,-17,8,-13,11,-19,14,-11,20,-10,17,0,11,2)
        v.p(h,4,-10,4,-16,8,-11,11,-18,14,-10,17,-9,15,-5,10,-4)
        v.p(coral,8,-11,11,-17,11,-11);v.b(l,12,-13,12,-11)
        v.cut(ink,2,-8,17,2,3);v.cut(m,4,-7,16,1,3);v.b(h,7,-7,13,-5);v.b(l,7,-7,11,-7)
        v.l(coral,12,-5,9,-1,10,1,w=2)
    if run:
        v.p('8d2545',-13,-5,-4,-9,7,-7,24,-13,19,-8,28,-7,14,-3,7,1,-6,1)
        v.p(coral,-12,-5,-5,-8,6,-6,22,-11,15,-6,24,-7,12,-4,4,-1,-7,0)
        v.l('ff9957',0,-6,7,-6,19,-10)
        v.l(coral,-2,1,5,6,10,2,w=3)
    if k==Z:
        v.b(m,-3,5,1,7);v.dot(top,6,3,7,1,8,1,1,3)
    # Swing away from the eye line on the high anticipation.
    if ready and not heavy and not run and i==1:limb(near,True)
    zhead(v.at(-10 if run else -8 if heavy else -7, -7 if run else -10 if heavy else -9),k,back)
    if not (ready and not heavy and not run and i==1):limb(near,True)
    return rim(im)

def actor(k,back,act,i):
    return (human if k in crew else infected)(k,back,act,i)

def actions(k):
    if k in crew:return dict(walk=4,fire=2,downed=1,**({'support':3} if k in (M,E,C) else {}))
    if k==Z:return dict(walk=4,windup=2,swipe=2)
    if k==R:return dict(walk=4,windup=2,charge=4,hit=2,downed=1)
    return dict(walk=4,windup=2,slam=4,hit=2,downed=1)

def build():
    for k in cast:
        for act,n in actions(k).items():
            rows=1 if k in crew and act=='downed' else 2
            atlas=sheet([actor(k,bool(b),act,i) for b in range(rows) for i in range(n)],n)
            save(atlas,'sprites/anim/'+k+'-'+act+'.png')
        pose=actor(k,False,'windup' if k==Z else 'walk',int(k==Z))
        if k in foes:pose=ImageOps.mirror(pose)
        still=empty(512,768);still.alpha_composite(zoom(pose,5),(256-64*5,700-64*5));save(still,'sprites/'+k+'.png')
    save(zoom(sheet([actor(k,b,'walk',0).crop((12,10,96,68)) for k in crew for b in (False,True)],4),4),'proof/crew.png')
if __name__=='__main__':build()
