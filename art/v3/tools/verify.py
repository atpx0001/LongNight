"""Produce runtime indexes and validate original art against code, config and Chrome captures."""
from pixel import *
from actors import actions
from items import ui,skillorder
from decals import decals
from PIL import ImageChops
from hashlib import sha256
from collections import Counter
from math import hypot
import re
cell=[128,80];anchor=[64,64]
directions={k:dict(row=int(k[0]=='B'),mirrorX=k[1]=='R') for k in ('FL','BL','FR','BR')}
firing=dict(zip(crew,[[50,50],[60,80],[40,60],[48,58],[40,52],[53,58]]))
def asset(path,**fields):return dict(path=path,size=list(read(path).size),**fields)
def strip(path,w,h,x,y,**fields):return asset(path,cell=[w,h],anchor=[x,y],**fields)
def atlas(name,keys):return strip('ui/'+name+'.png',32,32,16,16,icons={k:i for i,k in enumerate(keys)})
def actorIndex(k):
    d={}
    for act,n in actions(k).items():
        a=strip('sprites/anim/'+k+'-'+act+'.png',128,80,64,64,frames=list(range(n)),loop=act=='walk')
        timing={'walk':[{Z:150,R:100,B:245}.get(k,100)]*4,'fire':firing.get(k),'support':[105]*3,'swipe':[60,100],'slam':[80]*4,'hit':[70,70]}
        if act in timing:a['frameMs']=timing[act]
        if act=='fire':a['muzzleFirstFrame']=dict(zip(['FL','BL'],muzzles[k]))
        if act=='downed' and k in crew:a['rows']={side:0 for side in directions}
        if act=='windup':a.update(fractions=[.35,.65],clock='windupProgress')
        if act=='charge':a.update(fractions=[.25]*4,clock='chargeProgress')
        d[act]=a
    d['static']=asset('sprites/'+k+'.png',anchor=[256,700],scale=.2,direction='FR' if k in foes else 'FL',source='windup' if k==Z else 'walk',frame=1 if k==Z else 0)
    return d
def supportIndex():
    objs={}
    for kind,file in [('ammo_crate','commander-ammo'),('supply_crate','commander-supplies'),('slow_field','engineer-device')]:
        objs[kind]=strip('scene/'+file+'.png',40,40,20,32,states={'waiting':0,'available':1,('expired' if kind=='slow_field' else 'claimed'):2})
    fx=dict(heal=strip('fx/medic-heal.png',48,48,24,42,frames=[0,1,2],frameMs=[120]*3),
            slow_field_range=asset('fx/engineer-range.png',anchor=[32,32],radiusPx=30,space='world'))
    visuals=dict(medic_heal=dict(actor=M,clip='support',icon='heal',fx='heal'),
                 engineer_slow_device=dict(actor=E,clip='support',icon='slow_field',object='slow_field',fx='slow_field_range'),
                 commander_ammo_crate=dict(actor=C,clip='support',icon='ammo_crate',object='ammo_crate'),
                 commander_supply_crate=dict(actor=C,clip='support',icon='supply_crate',object='supply_crate'))
    for k,key in zip([M,E,C],['medic_carbine','engineer_smg','commander_rifle']):
        visuals[key]=dict(actor=k,clip='fire',reuseFx='fx/muzzle-flash.png')
    return objs,fx,visuals
def index():
    people={k:actorIndex(k) for k in crew};enemies={k:actorIndex(k) for k in foes}
    common=dict(version=1,assetRoot='art/v3',defaultScale=1,directions=directions)
    hud={file:atlas(file,keys.split()) for file,keys in ui.items()}
    objects,fx,visuals=supportIndex()
    jwrite(dict(**common,actorCell=cell,actorAnchor=anchor,classes={k:people[k] for k in [M,E,C]},objects=objects,fx=fx,hud=hud['support-class-icons'],skillVisuals=visuals),'support-classes-art.json')
    jwrite(dict(**common,enemyCell=cell,enemyAnchor=anchor,enemies=enemies,hud=hud['wave-survival-icons']),'wave-survival-art.json')
    hud['skill-icons']=atlas('skill-icons',skillorder);hud['skill-icons']['optional']=True
    fx.update(muzzle=strip('fx/muzzle-flash.png',32,24,4,12,frames=[0,1],frameMs=[35,45],direction='+X'),
              swipe=strip('fx/claw-swipe.png',64,48,12,24,frames=[0,1],frameMs=[60,100],direction='+X'))
    decor={}
    for p in sorted((ROOT/'scene').glob('*.png')):
        k=p.stem
        if any(v['path']=='scene/'+p.name for v in objects.values()):continue
        a=asset('scene/'+p.name)
        if k in decals:a.update(space='screen',anchor=[96,48],rotation=0,layer='ground-before-fog',interactive=False)
        elif k in ['asphalt','pavement','garage-floor','metal-roof']:
            a.update(space='world',tile=[96,64 if k=='metal-roof' else 96],origin=[0,0])
        elif k.endswith('-crate'):a.update(space='screen',anchor=[16,26])
        elif k.endswith('-threshold'):a.update(space='world',anchor=[16,0],extent=[104,64],axis='-X' if k=='warm-threshold' else '+X')
        elif k in ['concrete','metal-wall']:a.update(space='facade',alignment='base',repeat=96)
        elif k.endswith('-front'):a.update(space='facade',alignment='base',face='south',repeat=False,height=118)
        else:a.update(space='gate',alignment='base',height=60,transparentPassage=k!='west-shutter-closed')
        decor[k]=a
    actors={**people,**enemies};skills={}
    for k in cast:
        cfg=jread(REPO/'shared/config'/('classes' if k in crew else 'enemies')/(k+'.json'))
        for skill in cfg['skillIds']:
            data=jread(REPO/'shared/config/skills'/(skill+'.json'))
            assert data['id']==skill
            v=skills.setdefault(skill,{'actors':[],'name':data['name'],'icon':hud['skill-icons']['icons'][skill]})
            v['actors'].append(k)
            if skill in visuals:v.update(visuals[skill]);v['icon']=hud['skill-icons']['icons'][skill]
            elif skill=='zombie_pursuit':v['clip']='walk'
            elif skill=='zombie_swipe':v['clips']=['windup','swipe']
            elif skill=='zombie_runner_charge':v['clips']=['windup','charge']
            elif skill=='zombie_runner_swipe':v.update(clip='windup',fx='swipe')
            elif skill=='zombie_brute_smash':v['clips']=['windup','slam']
            elif data['kind']=='passive':v['program']=data['effectType']
            else:v.update(clip='fire',fx='muzzle')
    assert set(skills)==set(skillorder)=={p.stem for p in (REPO/'shared/config/skills').glob('*.json')}
    geo=jread(REPO/'shared/config/maps/garage-district.json')
    entry=dict(**common,artVersion=3,designSize=[1624,750],actorCell=cell,actorAnchor=anchor,classes=people,
               enemies=enemies,objects=objects,fx=fx,hud=hud,skillIconSheet='skill-icons',skillVisuals=skills,scene=decor,
               mapId=geo['id'],grid=geo['grid'],mapSource='../../shared/config/maps/garage-district.json',
               storefronts={'store-block':'store-front','pharmacy-block':'pharmacy-front','warehouse':'warehouse-front','north-block':'north-front'},
               supportIndex='support-classes-art.json',waveIndex='wave-survival-art.json')
    jwrite(entry,'art-index.json')
    return entry

def links(o):
    if isinstance(o,dict):
        if 'path' in o:yield o
        for v in o.values():yield from links(v)
    elif isinstance(o,list):
        for v in o:yield from links(v)
def audit(meta):
    allfiles={str(p.relative_to(ROOT)) for folder in ['scene','ui','sprites','fx'] for p in (ROOT/folder).rglob('*.png')}
    refs={item['path'] for item in links(meta)}
    assert allfiles==refs,(allfiles-refs,refs-allfiles)
    legacy={str(p.relative_to(ROOT.parent/'v2')) for d in ['scene','ui','sprites','fx'] for p in (ROOT.parent/'v2'/d).rglob('*.png')}
    assert legacy<=allfiles
    for name in legacy:
        newer=read(name);older=Image.open(ROOT.parent/'v2'/name).convert('RGBA')
        assert newer.size==older.size and newer.tobytes()!=older.tobytes(),name
    for child in ['support-classes-art.json','wave-survival-art.json']:
        data=jread(ROOT/child)
        assert data['version']==1 and data['assetRoot']=='art/v3'
        for item in links(data):assert item['path'] in refs and list(read(item['path']).size)==item['size']
    expected=Counter();sizes={};out={};minimum=999
    for item in links(meta):
        file=item['path'];fp=ROOT/file
        assert re.fullmatch(r'(sprites(/anim)?|fx|ui|scene)/[a-z_-]+\.png',file)
        image=Image.open(fp)
        assert image.format=='PNG' and image.mode=='RGBA' and list(image.size)==item['size'],file
        if file.startswith('scene/') and 'states' not in item and 'crate' not in file:
            if fp.stem in decals:
                assert image.size==(192,96) and item['anchor']==[96,48]
                a,b,c,d=image.getbbox();assert min(a,b,192-c,96-d)>=2
                assert image.getextrema()[3][0]==0 and image.getextrema()[3][1]>128
                expected['decals']+=1
            elif 'threshold' in file:assert 0<image.getextrema()[3][1]<255
            elif file.endswith(('open.png','passage.png')):assert image.getchannel('A').crop((12,9,52,32)).getbbox() is None
            else:assert image.getextrema()[3]==(255,255),file
        else:
            w,h=item.get('cell',image.size);assert image.width%w==image.height%h==0
            cols=image.width//w;rows=image.height//h
            if 'frames' in item:assert item['frames']==list(range(cols)),file
            if 'icons' in item:assert list(item['icons'].values())==list(range(cols))
            if 'states' in item:assert list(item['states'].values())==list(range(cols))
            frames=set()
            for y in range(rows):
                for x in range(cols):
                    single=image.crop((w*x,h*y,w*(x+1),h*(y+1)))
                    box=single.getbbox();assert box and min(box[0],box[1],w-box[2],h-box[3])>=2,(file,x,y,box)
                    minimum=min(minimum,box[0],box[1],w-box[2],h-box[3])
                    assert single.tobytes() not in frames,(file,x,y)
                    frames.add(single.tobytes())
                    if file.startswith('sprites/anim/'):
                        assert item['anchor']==[64,64] and item['cell']==[128,80]
                        assert rows==(1 if 'downed' in file and not 'zombie' in file else 2)
                        assert single.getchannel('A').getextrema()==(0,255)
                        assert set(single.getchannel('A').getdata())=={0,255}
                        if file.endswith('-walk.png'):
                            assert box[3]==64,(file,x,y,box)
                            if x==0 and y==0:
                                assert 44<=box[3]-box[1]<=47,(file,box)
                                sizes[fp.stem[:-5]]=box[3]-box[1]
                        if file.endswith('-fire.png') and x==0:
                            xx,yy=item['muzzleFirstFrame']['BL' if y else 'FL']
                            assert single.getpixel((xx,yy))[-1]==255 and xx==box[0],file
                    expected['actorFrames' if file.startswith('sprites/anim') else 'icons' if 'icons' in item else 'fx' if file.startswith('fx/') else 'statics' if file.startswith('sprites/') else 'props']+=1
        out[file]=sha256(fp.read_bytes()).hexdigest()
    for k in cast:
        a=meta['classes' if k in crew else 'enemies'][k];s=a['static'];assert s['anchor']==[256,700]
        x=s['frame']*128;pose=read(a[s['source']]['path']).crop((x,0,x+128,80))
        if k in foes:pose=ImageOps.mirror(pose)
        still=empty(512,768);still.alpha_composite(zoom(pose,5),(-64,380))
        assert still.tobytes()==read(s['path']).tobytes()
    assert expected['actorFrames']==164
    log=jread(ROOT/'proof/chrome-audit.json')
    seen={v.replace('/art/v3/','') for v in log['images'] if '/menu/' not in v}
    assert seen==refs,(refs-seen,seen-refs)
    modes={item.split()[0]:json.loads(item.split(' OK ')[1]) for item in log['logs']}
    assert modes['west']==modes['clean'] and modes['west']['players']==['self']
    assert modes['east']['enemies']==['z','b'] and modes['east']['support']==['a1','s1']
    assert modes['open']['enemies']==['z','b'] and modes['closed']['enemies']==[]
    assert modes['sniper']['supplies']==['loading-ammo'] and modes['engineer']['supplies']==[]
    assert modes['depth']['players']==modes['front']['players']==['self','e']
    a,b,c=[read('proof/vision-'+n+'.png').convert('RGB') for n in ('east','west','west-control')]
    assert a.size==b.size==(1624,750) and ImageChops.difference(b,c).getbbox() is None
    assert read('longnight-gameplay-1624x750-v3.png').size==(1624,750)
    assert read('proof/half-scale.png').size==(812,375)
    samples=[]
    for x,y,lit,dim in [(942,555,a,b),(1193,510,a,b),(555,134,b,a),(651,242,b,a),(548,195,b,a),(628,276,b,a),(1097,586,a,b)]:
        base=lit.getpixel((x,y));mask=dim.getpixel((x,y));err=max(abs(u-2*v) for u,v in zip(base,mask))
        assert err<=1,(x,y,base,mask)
        samples.append(dict(x=x,y=y,lit=base,fog=mask))
    for doc in ['README.md','CHANGES.md']:
        for link in re.findall(r'\]\(([^)]+)\)',(ROOT/doc).read_text()):
            assert (ROOT/link).exists(),(doc,link)
    assert Image.open(ROOT/'proof/motion.gif').n_frames==48
    report=dict(status='PASS',fixture='Synthetic snapshots with the real CityScene in Chrome. No connected match.',artFiles=len(refs),loadedByBrowser=len(seen),compatibleFiles=len(legacy),additional=sorted(refs-legacy),minimumPaddingPx=minimum,counts=expected,standHeights=sizes,muzzlePointsChecked=12,fog50=samples,hiddenControlDifferentPixels=0,visible=modes,sha256=out)
    jwrite(report,'proof/checks.json')
    print(json.dumps({k:v for k,v in report.items() if k not in ['sha256','visible']},ensure_ascii=False,indent=2))
if __name__=='__main__':
    import sys
    meta=index()
    if '--index-only' not in sys.argv:audit(meta)
