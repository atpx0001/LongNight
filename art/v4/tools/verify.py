"""Structural assertions and visual diagnostics. Never writes a game asset."""
from gallery import *
from statistics import median
from hashlib import sha256

def Y(c):
    return round(.2126*c[0]+.7152*c[1]+.0722*c[2])
def middle(pixels):
    return [round(median(c)) for c in zip(*pixels)][:3]
def hexrgb(pixels):
    return '#%02x%02x%02x'%tuple(middle(pixels))

def style(images):
    # Look only at the outside silhouette on each scanline, not inner folds.
    runs=[]; tops=[]; foot=[]; body=[]; ring=[]
    for s in images:
        x,y,r,b=s.getbbox()
        caps=y+int((b-y)*.40)
        colors=[p for p in s.getdata() if p[3]]
        body.extend(colors)
        foot.extend(p for p in s.crop((x,b-1,r,b)).getdata() if p[3])
        tops.extend(p for p in s.crop((x,y,r,caps)).getdata() if p[3] and Y(p)>=140 and p[0]>p[2]+22 and p[0]>p[1]+5)
        for orient in (s,s.transpose(Image.Transpose.TRANSPOSE)):
            pix=orient.load()
            for v in range(orient.height):
                for scan in (range(orient.width),range(orient.width-1,-1,-1)):
                    n=0
                    for u in scan:
                        p=pix[u,v]
                        if not p[3]:
                            if n:break
                            continue
                        if n==0:ring.append(p)
                        if Y(p)>58:break
                        n+=1
                        if n==6:break
                    if n:runs.append(n)
    body.sort(key=Y)
    samples=body[len(body)//10:len(body)//4]
    return {'shadowP10_25':hexrgb(samples),'bodyP50Y':median(map(Y,body)),
           'darkRimWidthPxAtHalf':median(runs)/2,
           'darkRimCoveragePct':round(len(runs)*100/len(ring),1),
           'warmHeadShoulderPixels':len(tops),'soleMedian':hexrgb(foot),'soleMedianY':median(map(Y,foot))}
def check():
    assert INDEX['cell']==[W,H] and INDEX['anchor']==[AX,AY] and INDEX['scale']==.5
    assert INDEX['idle']==IDS and set(INDEX['muzzle'])==set(IDS[:6])
    v3=ROOT.parent/'v3'/'sprites'/'anim'
    inherited={p.name for p in v3.glob('*.png')}
    expected=inherited|{k+'-idle.png' for k in IDS}
    assert len(inherited)==34 and {p.name for p in ANIM.glob('*.png')}==expected
    assert {p.name for p in OUT.glob('*.png')}=={k+'.png' for k in IDS}
    requests=json.loads((PROOF/'chrome-loads.json').read_text())['images']
    records={v['file'].removeprefix('/art/v4/'):v for v in requests if v['file'].startswith('/art/v4/sprites/') or v['file']=='/art/v4/actors.json'}
    files={}; cells=set();unique=set();shown=set();names=set()
    for p in sorted(OUT.rglob('*.png')):
        name=str(p.relative_to(ROOT))
        names.add(name)
        req=records[name]
        assert req['status']==200 and req['bytes']==p.stat().st_size,name
        with Image.open(p) as im:
            assert im.mode=='RGBA' and im.format=='PNG'
            im.verify()
        files[name]={'size':Image.open(p).size,'sha256':sha256(p.read_bytes()).hexdigest()}
    assert len(files)==52 and names|{'actors.json'}==set(records)
    assert records['actors.json']['bytes']==(ROOT/'actors.json').stat().st_size
    assert records['actors.json']['status']==200
    correction=json.loads((PROOF/'medic-alpha-diff.json').read_text())
    for entry in correction['changed']:
        assert entry['after']==files['sprites/anim/'+entry['file']]['sha256']
    stats={}; specks=[]; extra=[]; heights={};marks=0
    total=0; grounded=0; margin=[W,H,W,H]
    for i,k in enumerate(IDS):
        a=INDEX['actors'][k]
        assert a['static']==f'sprites/{k}.png'
        still=Image.open(ROOT/a['static'])
        assert still.size==(W,H) and still.tobytes()==cut(i).tobytes()
        idle=[cut(i,'idle',r) for r in range(2)]
        stats[k]=style(idle)
        hs=[s.getbbox()[3]-s.getbbox()[1] for s in idle]
        assert hs==[a['height']]*2
        heights[k]=hs[0]
        if i<6:assert 138<=hs[0]<=150
        for mode,spec in a['actions'].items():
            path=ANIM/(k+'-'+mode+'.png')
            assert path==ROOT/spec['path']
            atlas=sheet(i,mode);cols=spec['cols'];rows=spec['rows']
            assert atlas.size==(cols*W,rows*H)
            if mode=='idle':assert (cols,rows)==(1,2)
            else:assert Image.open(v3/path.name).size==(cols*128,rows*80)
            for row in range(rows):
                for col in range(cols):
                    s=cut(i,mode,row,col); key=(k,mode,row,col)
                    digest=sha256(s.tobytes()).hexdigest()
                    assert digest not in unique,key
                    unique.add(digest);cells.add(key);total+=1
                    alpha=s.getchannel('A');assert sum(alpha.histogram()[1:255])==0
                    x,y,right,b=alpha.getbbox()
                    m=[x,y,W-right,H-b]
                    assert min(m)>=2,(key,m)
                    margin=[min(c,v) for c,v in zip(margin,m)]
                    if i==8:assert b-y<=164
                    if mode=='downed':
                        assert x<AX<right and y<AY<b and right-x>b-y
                    elif mode=='charge' and col==1:
                        assert b==AY-9
                    else:
                        assert b==AY and x<AX<right,(key,s.getbbox())
                        grounded+=1
                    groups=components(alpha)
                    for count,u,v,u1,v1,_ in groups[1:]:
                        if count<4:specks.append([key,u,v,count])
                        else:
                            assert key==('engineer','support',1,2),(key,count)
                            extra.append([key,u,v,u1,v1,count])
                    if mode=='fire' and col==0:
                        mx,my=INDEX['muzzle'][k][['FL','BL'][row]]
                        assert s.getpixel((mx,my))[3]==255 and s.getpixel((mx-1,my))[3]==0
                        assert s.crop((0,110,W,AY)).tobytes()==cut(i,mode,row,1).crop((0,110,W,AY)).tobytes()
                        marks+=1
        for row in range(2):
            for mode,col in sequence(i):
                rr=0 if a['actions'][mode]['rows']==1 else row
                shown.add((k,mode,rr,col))
    assert not specks and len(extra)==1
    assert total==len(cells)==len(unique)==182 and marks==12
    assert cells==shown
    with Image.open(PROOF/'motion.gif') as gif:
        assert gif.n_frames==44
        for j in range(gif.n_frames):
            gif.seek(j);gif.load()
    for name,wh in [('demo-1624x750.png',(1624,750)),('demo-812x375.png',(812,375)),('anchors.png',(1624,750))]:
        assert Image.open(PROOF/name).size==wh
    prompts=json.loads((DIR/'prompts.json').read_text())
    assert set(prompts['sheets'])=={p.name for p in DIR.glob('*.png')}
    for p in DIR.glob('*.png'):
        assert len(prompts['sheets'][p.name]['prompt'])>300
    result={
      'status':'PASS — structural checks. Style values are observations, not a palette change.',
      'counts':{'runtimePng':len(files),'static':9,'originalActions':len(inherited),'idle':len(expected-inherited),'atlasCels':total,
                'distinctAtlasCels':len(unique),'groundedCels':grounded,'airborneChargeCels':2,'proneCels':10,
                'registeredFirstFirePoints':marks,'gifCoverage':len(shown),'gifFrames':44,'sourceSheets':len(prompts['sheets']),
                'demoChrome200':len(names),'demoActorIndex200':True},
      'cell':[W,H],'anchor':[AX,AY],'minClearLtrb':margin,'idleHeights':heights,
      'medicCleanup':correction,'isolatedPixelsActionRowColumnXYCount':specks,'separateDevice':extra,
      'styleGuides':{'runtimeScale':.5,'shadowReference':'#101729','darkRimDesignPx':'approximately 1',
                     'light':'retain warm highlights at the head and shoulders and a dark boot sole',
                     'measurement':'Both idle rows. RGB medians for Y p10 to p25, one-pixel contact row at bottom. Y = 0.2126R + 0.7152G + 0.0722B. Rim width is median of outer dark runs from four directions, Y <= 58, 1–6 source px, scaled by 0.5. Warm pixels in top 40% of visible height have Y >= 140, R > B+22 and R > G+5. No color conversion.'},
      'idleDiagnostics':stats,'runtimeFiles':files}
    (PROOF/'checks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    print(result['counts'],'clear LTRB',margin,'islands',specks,extra)
    print('id / shadow p10–25 / body Y / rim px / rim coverage / warm / sole / sole Y')
    for k,v in stats.items():print(k,*v.values())
if __name__=='__main__':check()
