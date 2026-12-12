"""Review spreads assembled from saved runtime PNG cells, no alternate illustrations."""
from pixel import *
from actors import actions
def label(p,txt,x,y,size,color=milk,f='cn',anchor='lm'):
    fonts={'cn':('/System/Library/Fonts/Hiragino Sans GB.ttc',2),'din':('/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf',0),'mono':('/System/Library/Fonts/Menlo.ttc',1)}
    path,index=fonts[f];face=ImageFont.truetype(path,size,index=index)
    p.d.text((p.x+x,p.y+y),txt,font=face,fill=rgba(color),anchor=anchor)
def title(p,w,name,tag,ident):
    p.b('0b122d',0,0,w-1,104)
    p.b('43f5cb',42,28,48,77)
    p.o('ffc770',68,28,115,75);p.o('0b122d',82,19,120,61);badge(p.at(105,41),0,0,'fff5bb')
    for i in range(3):p.b('0b122d',62,60+6*i,115,61+6*i)
    label(p,'LONGNIGHT',136,58,53,'fff8e9','din');p.b('2f446b',358,34,359,71)
    label(p,name,394,52,31,'e5f7ff')
    label(p,tag,w-158,53,17,'88abbf','mono','rm')
    p.cut('f2ae59',w-125,32,w-44,72,4);label(p,ident,w-85,56,30,'161a34','din','mm')
def cell(k,act='walk',row=0,i=0):
    return read('sprites/anim/'+k+'-'+act+'.png').crop((128*i,80*row,128*(i+1),80*(row+1)))
def stamp(p,im,x,y,s=1):
    p.over(zoom(im,s),x-64*s,y-64*s)
def lineup():
    im=empty(1712,1016,'0b122d');p=Pen(im);title(p,1712,'停电街区  /  角色图鉴','06  OPERATORS    03  INFECTED','V.03')
    for i,k in enumerate(cast):
        v=p.at(42+548*(i%3),108+288*(i//3))
        c=pal[k][2] if k in crew else ('c1ed79' if k==Z else 'ff755d' if k==R else 'e6acde')
        v.b('192343' if k in crew else '291e3d',0,0,531,270)
        v.b('202e51' if k in crew else '362444',0,171,531,270)
        v.b('334366' if k in crew else '4a3052',0,172,531,173)
        v.b(c,0,0,4,44)
        for j in range(8):
            v.l('314366' if k in crew else '4b3054',j*20+21,22,j*20+10,34,w=3)
        v.b('111b37',317,0,531,270)
        v.p('111b37',284,270,317,0,319,0,319,270)
        x=200 if k==S else 161 if k in (G,C,B) else 150
        y=223
        v.o('0b122a',x-91,y-16,x+72,y+17);v.b(c,x-79,y+21,x+46,y+22)
        v.b(c,x+53,y+21,x+62,y+22)
        stamp(v,cell(k),x,y,4)
        label(v,'0'+str(i+1),330,35,20,c,'mono')
        label(v,names[k],330,77,29,'fff5de')
        label(v,k.upper(),330,114,17,c,'mono')
        v.b('314363',330,143,510,144)
        for j in range(2):
            x=375+j*92
            v.o('080e23',x-26,208,x+21,218)
            act='windup' if k in foes else 'support' if k in (M,E,C) else 'fire'
            stamp(v,cell(k,act,0,1 if act!='fire' else 0) if j else cell(k,'walk',1),x,212)
            label(v,('前摇' if k in foes else '支援' if k in (M,E,C) else '射击') if j else '背面',x,243,15,'b3c6de','cn','mm')
        label(v,'4×',21,243,17,'9daed5','mono')
        label(v,'1×',509,33,17,'b2c8e6','mono','rm')
        v.b(c,513,264,531,270)
    save(im,'longnight-character-lineup-v3.png')


def floorTile(name,w,h):
    tex=read('scene/'+name+'.png');out=empty(w,h);dst=out.load();src=tex.load()
    for y in range(h):
        for x in range(w):
            dst[x,y]=src[int((x*.70710678+y)//2)%48,int((y-x*.70710678)//2)%48]
    return out
def groundproof():
    from decals import decals
    im=empty(1280,740,'0b122d');p=Pen(im);title(p,1280,'街面细节','192 x 96    SCREEN SPACE','V.03')
    for i,k in enumerate(decals):
        v=p.at(42+600*(i%2),115+304*(i//2))
        v.b('172747',0,0,582,282);v.b('446085',0,0,582,1)
        label(v,['橘灯积水','薄荷灯影','草缝与废纸','油膜车辙'][i],20,32,22)
        label(v,k+'.png',558,32,16,'82dcca','mono','rm')
        tile=floorTile('pavement' if i in (1,2) else 'asphalt',280,164)
        tile.alpha_composite(read('scene/'+k+'.png'),(44,34))
        v.over(tile,7,63);tile.alpha_composite(empty(280,164,(0,0,0,128)));v.over(tile,294,63)
        label(v,'1×    可见区',146,254,16,'bcddec','cn','mm')
        label(v,'1×    50% 黑雾',436,254,16,'bcddec','cn','mm')
    save(im,'proof/decorations.png')
def kit():
    from items import ui,skillorder
    im=empty(1520,1060,'0b122d');p=Pen(im);title(p,1520,'场景与支援','FIELD KIT    /    ATLAS','V.03')
    def block(x,y,w,h,text):
        p.b('1b2849',x,y,x+w-1,y+h-1);label(p,text,x+18,y+25,18,'8fded8')
        return p.at(x,y)
    for i,(n,cap) in enumerate(zip(['store-front','pharmacy-front','warehouse-front','north-front'],['商店','药店','装卸仓库','北侧住宅'])):
        v=block(42+i*362,111,348,171,cap+'    3×');v.over(zoom(read('scene/'+n+'.png'),3),78,53)
    for i,(n,cap) in enumerate(zip(['west-shutter-closed','west-shutter-open','east-passage'],['西门关闭','西门破开','东侧常开'])):
        v=block(42+i*255,294,243,168,cap);v.over(zoom(read('scene/'+n+'.png'),3),25,52)
    v=block(807,294,669,168,'地面与墙体    2×')
    for j,n in enumerate(['asphalt','pavement','garage-floor','metal-roof','metal-wall','concrete']):
        v.over(zoom(read('scene/'+n+'.png'),2),18+j*108,53)
    for i,(n,cap) in enumerate(zip(['commander-ammo','commander-supplies','engineer-device'],['弹药箱','物资箱','减速装置'])):
        v=block(42+i*362,474,348,190,cap+'    2×')
        a=read('scene/'+n+'.png')
        for j in range(3):
            v.over(zoom(a.crop((j*40,0,j*40+40,40)),2),18+j*116,56)
            label(v,(['等待','可领取','已领取'] if i<2 else ['等待','运行','熄灭'])[j],58+j*116,155,15,'f6e3c4','cn','mm')
    v=block(1128,474,348,190,'地图搜点与工程范围')
    for j,n in enumerate(['ammo-crate','medical-crate','../fx/engineer-range']):
        a=read('scene/'+n+'.png')
        v.over(zoom(a,2 if j<2 else 1),27+j*116,62)
        label(v,['弹药','医疗','范围'][j],58+j*116,155,15,'f6e3c4','cn','mm')
    v=block(42,676,1434,125,'命中反馈    2×')
    for n,x,y in [('muzzle-flash',124,50),('claw-swipe',496,22),('medic-heal',987,20)]:
        v.over(zoom(read('fx/'+n+'.png'),2),x,y)
    v=block(42,813,1434,215,'HUD    /    搜索与成长    /    主动技能与补给券')
    for n,x in zip(ui,[20,402,866]):v.over(zoom(read('ui/'+n+'.png'),2),x,40)
    label(v,'技能索引    18 枚',18,132,17,'92c7ec')
    v.over(zoom(read('ui/skill-icons.png'),2),235,132)
    save(im,'proof/scene-and-ui.png')
def poses():
    groups=[(crew[:3]+[Z],'demo-action-preview','基础职业与游荡者'),(crew[3:],'support-classes-preview','支援职业'),([R,B],'wave-survival-preview','疾行与重击')]
    for group,out,heading in groups:
        rows=max(sum(1 if k in crew and a=='downed' else 2 for a in actions(k)) for k in group)
        w=1304 if len(group)==2 else 1900 if len(group)==3 else 1304
        cols=3 if len(group)==3 else 2
        im=empty(w,142+((len(group)+cols-1)//cols)*(rows*84+76),'0b122d');p=Pen(im)
        title(p,w,heading,'1x    /    ALL FRAMES','V.03')
        for j,k in enumerate(group):
            x=28+j%cols*((w-40)//cols);y=114+j//cols*(rows*84+76)
            v=p.at(x,y);label(v,names[k],4,25,22,pal[k][3]);label(v,k.upper(),580,25,15,'91abc7','mono','rm')
            n=0
            for act,m in actions(k).items():
                for row in range(1 if act=='downed' and k in crew else 2):
                    slot=v.at(0,54+n*84);n+=1
                    label(slot,act.upper(),4,28,18,'d5edee','din')
                    label(slot,'BL' if row else 'FL',4,53,14,'90abc8','mono')
                    for i in range(m):
                        origin=79+130*i
                        slot.b('1d2b49' if row else '223554',origin,0,origin+127,79)
                        slot.b('485f7a',origin+8,64,origin+120,64);slot.b('7daeb8',origin+64,64,origin+64,67)
                        slot.over(cell(k,act,row,i),origin,0)
        save(im,out+'.png')
def motion():
    # Quick choreography for art review, intentionally slower than gameplay.
    template=empty(1050,690,'09132d');p=Pen(template)
    for i,k in enumerate(cast):
        v=p.at(i%3*350,230*(i//3))
        v.b('192948' if k in crew else '2a2242',6,6,343,223)
        v.b(pal[k][2],6,6,9,42)
        label(v,names[k],26,28,19,'fff0cd')
        label(v,k.upper(),322,28,13,pal[k][3],'mono','rm')
        v.o('0c1530',103,173,254,206)
    frames=[];palette=None
    for step in range(48):
        im=template.copy();p=Pen(im)
        for j,k in enumerate(cast):
            n=step%24;back=step>=24
            if n<8:act,i='walk',n%4
            elif k in crew:
                if n<12:act,i='fire',(n-8)%2
                elif n<18 and k in (M,E,C):act,i='support',(n-12)//2
                elif n<18:act,i='walk',(n-12)%4
                else:act,i='downed',0
            elif n<13:act,i='windup',int(n>=10)
            elif n<17:act,i=('charge' if k==R else 'slam' if k==B else 'swipe'),(n-13)//(2 if k==Z else 1)
            elif k==Z:act,i='walk',(n-17)%4
            elif n<20:act,i='hit',int(n>=18)
            else:act,i='downed',0
            row=0 if act=='downed' and k in crew else int(back)
            v=p.at(j%3*350,j//3*230);stamp(v,cell(k,act,row,i),187,190,3)
            if act=='fire' and i==0:
                x,y=muzzles[k][row]
                flash=ImageOps.mirror(read('fx/muzzle-flash.png').crop((0,0,32,24)))
                v.over(zoom(flash,2),187+(x-64)*3-56,190+(y-64)*3-24)
        frames.append(im.convert('RGB'))
    frames[0].save(ROOT/'proof'/'motion.gif',save_all=True,append_images=frames[1:],duration=130,loop=0,optimize=True,disposal=1)
if __name__=='__main__':
    lineup();groundproof();kit();poses();motion()
