"""Status glyphs, 1x deployables, UI and transients."""
from pixel import *
clear=(0,0,0,0)
teal='44f9d6';cream='fff2d4';lemon='ffd664';sky='83d9ff';violet='b69bff'
def marker(p,n):
    if n==0:
        p.cut(ink,-6,-6,6,6,3);p.cut(lemon,-5,-5,5,5,3);p.cut(dark,-3,-3,3,3,1)
        p.l(cream,0,-3,0,0,2,1,w=2)
    if n==1:
        p.p(ink,0,-6,6,0,0,6,-6,0);p.p(teal,0,-5,4,0,0,5,-4,0);p.b(milk,-1,-2,1,1)
    if n==2:
        p.cut(ink,-6,-5,6,5,2);p.cut('1c7768',-5,-4,5,4);p.l('baffcc',-4,0,-1,2,4,-3,w=2)
def box(kind,state=1,small=False):
    ammo=kind=='ammo';med=kind=='medical';ready=state==1
    d,m,h,l,f=(['622f3b','b7552a','f58a32','ffd76b','fff7bf'] if ammo else
        ['124053','168e81','56e9ad','bfffc5','fffde3'] if med else ['203275','445ccb','659dfc','96efff','e5f8ff'])
    if not ready:m,h,l,f='3d465e','65778c','a09faf','d0bc91' if ammo else '92c4e3'
    im=empty(32,32) if small else empty(40,40)
    p=Pen(im,15,25) if small else Pen(im,19,31)
    w=12 if small else 15 if ammo else 12;top=-11 if ammo else -14
    if small:top=-12
    b=p.b;q=p.p;u=p.l
    q(ink,-w,top,-w+6,top-5,w+1,top-5,w+1,-4,w-5,1,-w,1)
    b(m,-w+1,top+1,w-5,-1);b(h,-w+1,top+1,w-6,top+3)
    q(d,w-4,top+1,w,top-4,w,-4,w-4,-1)
    b(ink,w-4,top,w-4,-1);u(h,w-2,top,w-2,-5)
    for x in [-w+1,w-7]:
        b(ink,x,top+1,x+2,0);b(h,x,top+1,x+1,-3);b(l,x,top+1,x+1,top+2);b(edge,x,-2,x+1,-2)
    b(ink,-w+4,top+2,w-8,-2)
    if state==2:
        q(ink,-w+5,top-11,w+1,top-11,w+1,top-4,w-5,top,-w,top)
        b(h,-w+6,top-10,w,top-6);b(dark,-w+7,top-9,w-1,top-6)
        q('151b37',-w+2,top,-w+5,top-4,w-2,top-4,w-5,top)
        u(edge,-w+1,top,w-5,top,w,top-4)
    else:
        q(h,-w+1,top,-w+6,top-4,w,top-4,w-5,top);b(l,-w+4,top-2,w-4,top-1)
        b(f,-w+4,top-1,-3,top-1)
        for x in [-w+2,w-6]:u(d,x,top,x+4,top-4,w=2)
        b(ink,-5,top-6,2,top-4);b(l,-4,top-5,1,top-5)
    a=p.at(-2,(top//2))
    if ammo:
        for x in [-4,0,4]:
            a.b(l,x-1,-2,x+1,1);a.b(f,x,-3,x,0);a.b(h,x-1,3,x+1,3)
    elif med:
        a.b(f,-5,-4,5,4);a.plus(m,0,0,3,1)
    else:
        a.b(l,-5,-3,5,3);a.b(f,-3,-2,1,2)
        a.b(ink,-5,-1,-4,0);a.b(ink,4,-1,5,0)
        for j in [-3,0,2]:a.b(d,2,j,2,j+1)
    if not small:marker(p.at(11,-22),state)
    return rim(im)
def device(i):
    im=empty(40,40);p=Pen(im,20,31);c=teal if i==1 else '617599';b=p.b;q=p.p
    p.o(ink,-14,-9,14,1);p.o(steel,-13,-9,13,-1)
    for x in [-12,9]:
        b(ink,x,-9,x+4,-1);b('bd5033',x+1,-9,x+3,-3);b(gold,x+1,-9,x+3,-8)
    p.cut(ink,-7,-13,7,-2,2);b('137380',-5,-10,5,-5)
    b(c,-5,-8,5,-7);b(dark,-2,-14,2,-9);b(c,0,-15,0,-9)
    p.cut(ink,-5,-18,5,-13);b(c,-4,-17,4,-15);b(ice if i==1 else edge,-2,-17,1,-17)
    if i==1:
        for s in [1,-1]:
            for n in [8,12]:
                p.l(c,n*s,-20,(n+2)*s,-17,(n+2)*s,-15,n*s,-12)
        p.dot(milk,0,-22)
    elif i==0:marker(p.at(10,-22),0)
    else:p.l(coral,-3,-18,3,-13,w=2)
    return rim(im)

def icons(kind):
    im=empty(32,32);p=Pen(im);q=p.p;l=p.l;b=p.b;u=p.cut;t=p.dot
    if kind in ['clock','waiting','search_available']:
        search=kind=='search_available';c=cream if kind=='clock' else lemon
        r=22 if search else 27
        u(c,4,4,r,r,6);u(clear,8,8,r-4,r-4,4)
        if search:l(c,19,19,27,27,w=6);b(milk,10,8,14,9)
        else:b(c,14,9,16,16);b(c,14,15,21,17)
    if kind in ['health','vitality']:
        q(cream if kind=='health' else 'ff6680',4,9,8,5,13,5,16,8,19,5,24,5,28,9,28,15,16,28,4,15)
        if kind=='vitality':p.plus(cream,16,15,6,1)
        else:b(clear,8,9,11,10)
    if kind=='ammo':
        for x in (5,13,21):
            q(cream,x,10,x+2,4,x+3,4,x+5,10,x+5,22,x,22);b(cream,x,25,x+5,27)
    if kind=='aim':
        for x in [4,24]:
            for y in [4,24]:
                b(cream,x,4 if y==4 else 19,x+3,12 if y==4 else 27)
                b(cream,4 if x==4 else 19,y,12 if x==4 else 27,y+3)
        b(cream,14,14,17,17)
    if kind=='hand':
        for x,y in [(9,7),(14,4),(19,6),(24,10)]:u(cream,x,y,x+3,20)
        q(cream,9,15,27,15,27,20,22,27,13,27,4,17,4,14,6,14,10,18)
        b(cream,12,25,23,27)
    if kind=='search_active':
        b(teal,6,4,25,7);b(teal,6,24,25,27)
        for x in [8,21]:
            l(teal,x,7,x,10,16,16,x,22,x,25,w=3)
        q(milk,10,9,21,9,16,14);q(milk,10,23,16,18,21,23)
    if kind in ['search_complete','claimed']:
        if kind=='claimed':u('208b80',4,4,27,27,4)
        l(teal if kind!='claimed' else cream,6,15,13,22,26,8,w=5)
    if kind=='firepower':
        q('ff7845',5,19,9,12,12,16,12,9,18,3,19,11,22,14,24,10,27,18,25,23,20,28,11,28,6,24)
        q(lemon,9,22,13,18,15,21,18,14,22,21,19,27,12,27)
        q(cream,13,25,17,20,18,26)
    if kind=='mobility':
        for x in [4,15]:q(sky if x==4 else teal,x,6,x+6,6,x+13,15,x+13,17,x+6,26,x,26,x+7,16)
    if kind=='heal':
        p.plus('158276',16,16,12,5);p.plus('71ffb5',16,15,11,4);p.plus(milk,16,15,8,2)
    if kind=='slow_field':
        u('386196',5,19,26,25);b(teal,7,19,24,21);b(sky,14,8,17,20)
        for x in [5,10]:
            l(teal,x+2,5,x,9,x,12,x+2,15,w=2);l(teal,29-x,5,31-x,9,31-x,12,29-x,15,w=2)
        b(cream,14,8,17,11);b(gold,5,22,8,25);b(gold,23,22,26,25)
    if kind in ['ammo_crate','supply_crate']:
        c=lemon if kind=='ammo_crate' else sky
        u(c,4,8,27,26,2);b(c,10,5,21,7);b(dark,7,12,24,23)
        if kind=='ammo_crate':
            for x in [9,14,19]:b(c,x,15,x+2,21);b(milk,x+1,13,x+1,17)
        else:
            b(c,9,14,22,21);b(dark,9,17,10,18);b(dark,21,17,22,18);b(dark,17,14,18,16);b(dark,17,20,18,21)
    if kind=='voucher':
        u(lemon,3,7,28,24,2);u('a75632',6,10,25,21)
        b(clear,3,14,7,17);b(clear,24,14,28,17);b(lemon,19,9,20,22)
        q(cream,13,11,17,15,13,20,9,15)
    if kind=='ready':
        q(teal,16,3,27,16,16,28,5,16);q(milk,16,8,22,16,16,23,10,16)
    return im
ui={'demo-hud-icons':'clock health ammo aim hand','wave-survival-icons':'search_available search_active search_complete firepower vitality mobility','support-class-icons':'heal slow_field ammo_crate supply_crate voucher ready waiting claimed'}
def fx():
    for effect in ['muzzle-flash','claw-swipe','medic-heal']:
        parts=[]
        for i in range(3 if effect=='medic-heal' else 2):
            if effect=='muzzle-flash':
                im=empty(32,24);p=Pen(im);z=11*i
                p.p('ff653c',3,10,9,9,8,3,16,8,22-z,8,19-z//2,11,29-z,12,18-z//2,14,21-z//3,19,12,16,8,20,8,15,3,14)
                p.p(lemon,3,10,12,10,10,6,17,11,26-z,12,14,14,11,17,11,14,3,14)
                p.b('fffde5',3,11,14-i*4,13);p.dot(cream,23,6,27-i,17,7,4,6,17)
            if effect=='claw-swipe':
                im=empty(64,48);p=Pen(im,3+i*4,0)
                for j in range(3):
                    a=4+j*6;h=12+i*10
                    pts=[(h,a),(29,a+2),(42,a+7),(49,a+13),(51,a+20),(47,a+25)]
                    p.d.line(pts if i==0 else pts[1:],fill=rgba('fd494e' if not i else 'ff7851'),width=4-2*i,joint='curve')
                    p.d.line([(x-1,y+1) for x,y in pts[1:]],fill=rgba(cream if not i else gold),width=2-i)
                for x,y in [(52,12),(50,39),(41,42)]:p.l(gold,x,y,x+2,y-2)
            if effect=='medic-heal':
                im=empty(48,48);p=Pen(im);y=28-i*9
                p.plus('0c856d',24,y,8-i,3);p.plus('5efcaa',24,y-1,8-i,2);p.plus('eeffe6',24,y-2,5-i,1)
                p.plus(teal,10,y+6,3,1);p.plus(milk,37,y-4,3,1)
                p.dot(teal,16,y-6,34,y+4,7,y+1)
                if i<2:p.l('4bf3ae',7,37,11,40,22,42,34,40,40,37,w=2-i)
            parts.append(im)
        save(sheet(parts,len(parts)),'fx/'+effect+'.png')
    im=empty(64,64);p=Pen(im)
    p.o((22,217,197,15),2,2,61,61)
    for a in range(0,360,18):p.d.arc((2,2,61,61),a,a+10,fill=(88,244,219,175),width=1)
    for x,y in [(31,3),(3,31),(60,31),(31,60)]:p.b('aaffdf',x-1,y-1,x+1,y+1)
    save(im,'fx/engineer-range.png')
def build():
    for k in ['ammo','medical']:save(box(k,1,True),'scene/'+k+'-crate.png')
    for k,n in [('ammo','commander-ammo'),('supply','commander-supplies'),('device','engineer-device')]:
        save(sheet([device(i) if k=='device' else box(k,i) for i in range(3)],3),'scene/'+n+'.png')
    for n,keys in ui.items():save(sheet([icons(k) for k in keys.split()],len(keys.split())),'ui/'+n+'.png')
    fx()
# Optional encyclopedia strip, one cell per skill JSON. Live HUD still uses the three fixed strips.
skillorder='assault_rifle assault_mark sniper_rifle sniper_interrupt gunner_lmg gunner_suppress medic_carbine medic_heal engineer_smg engineer_slow_device commander_rifle commander_ammo_crate commander_supply_crate zombie_pursuit zombie_swipe zombie_runner_swipe zombie_runner_charge zombie_brute_smash'.split()
def glyph(k):
    primary=['assault_rifle','sniper_rifle','gunner_lmg','medic_carbine','engineer_smg','commander_rifle']
    mapped={'medic_heal':'heal','engineer_slow_device':'slow_field','commander_ammo_crate':'ammo_crate','commander_supply_crate':'supply_crate'}
    if k in mapped:return icons(mapped[k])
    im=empty(32,32);p=Pen(im);b=p.b;q=p.p;u=p.l
    if k in primary:
        n=primary.index(k);c=pal[crew[n]][2]
        if n==0:
            for x in [4,13]:q(c,x,8,x+6,8,x+13,15,x+13,17,x+6,24,x,24,x+7,16)
            b(cream,5,15,12,17)
        if n==1:
            p.o(c,5,5,26,26);p.o(clear,8,8,23,23);u(ice,4,26,26,4,w=3)
            for x,y in [(3,15),(25,15),(15,3),(15,25)]:b(cream,x-1,y-1,x+2,y+2)
        if n==2:
            for i in range(3):u(c,4,7+i*8,20,7+i*8,w=3);b(milk,23,6+i*8,26,8+i*8)
        if n==3:u(c,5,23,23,5,w=6);p.plus(cream,21,21,6,2);u(ice,4,16,15,5,w=2)
        if n==4:
            for i in [4,11,18]:u(c,i,25,i+8,6,w=4);b(lemon,i+5,6,i+9,9)
        if n==5:
            q(c,4,9,16,4,28,9,28,16,16,28,4,16)
            for y in [10,16]:u(cream,8,y,16,y+4,24,y,w=3)
    if k=='assault_mark':
        for x in [4,19]:
            for y in [4,24]:b(gold,x,y,x+8,y+3)
        for x in [4,24]:
            for y in [4,19]:b(gold,x,y,x+3,y+8)
        q(cream,16,9,22,16,16,22,10,16)
    if k=='sniper_interrupt':
        u(sky,5,20,5,10,11,5,w=4);u(sky,26,11,26,21,20,26,w=4)
        q(cream,17,3,24,3,17,13,23,13,8,28,13,17,8,17)
    if k=='gunner_suppress':
        for y in [5,14]:q(teal,4,y,16,y+6,27,y,27,y+6,16,y+12,4,y+6)
    if k=='zombie_pursuit':
        q(pal[Z][2],3,16,9,8,21,8,28,16,21,24,9,24);p.o(ink,9,9,22,22);p.o(coral,13,11,18,19);b(cream,14,11,16,14)
    if k in ('zombie_swipe','zombie_runner_swipe'):
        c=pal[Z][2] if k=='zombie_swipe' else coral
        for i in [0,6,12]:q(c,3+i,26,6+i,15,15+i,5,10+i,16)
    if k=='zombie_runner_charge':
        q(coral,3,13,16,13,16,5,29,16,16,27,16,19,3,19);b(cream,9,15,20,16)
        b(gold,5,8,12,10);b(gold,5,22,12,24)
    if k=='zombie_brute_smash':
        for i in range(4):p.cut('d89ae0',5+i*5,6,8+i*5,16);b(lemon,6+i*5,7,7+i*5,10)
        b('a46daa',7,17,22,21);u(coral,3,23,8,26,23,26,27,23,w=3)
    return im
def skills():save(sheet([glyph(k) for k in skillorder],len(skillorder)),'ui/skill-icons.png')

if __name__=='__main__':build();skills()
