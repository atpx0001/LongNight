from cels import *
def first():
    bg=Image.new("RGB",(1060,480),"#0d1621")
    d=ImageDraw.Draw(bg)
    d.text((34,20),"LONGNIGHT     /     NIGHT WATCH",font=font(33),fill='#e9e4d5')
    d.text((1026,30),"ACTORS     04     +     IDLE   /   FL  &  BL",font=font(19),fill="#78d2c1",anchor='ra')
    for i,k in enumerate(IDS[:3]):
        panel=32+334*i
        d.rectangle((panel,79,panel+323,455),fill='#172736')
        d.rectangle((panel,79,panel+323,81),fill=['#ff9557','#c1beee','#efbd6e'][i])
        d.text((panel+15,97),NAMES[i],font=font(20,True),fill="#ecddc3")
        d.text((panel+307,99),k.upper(),font=font(21),fill="#9fb1bc",anchor='ra')
        for y in (307,425):d.line((panel+16,y,panel+307,y),fill="#354755")
        s=Image.open(ANIM/f'{k}-idle.png')
        for col in range(2):
            pos=s.crop((0,col*H,W,(col+1)*H))
            put(bg,pos,panel+88+col*157,307)
            put(bg,pos,panel+115+col*93,425,.5)
        d.text((panel+15,320),'1:1',font=font(15),fill="#a2b7bd",anchor='la')
        d.text((panel+15,432),'1:2',font=font(15),fill="#a2b7bd",anchor='la')
    bg.save(PROOF/'first-frames.png')
if __name__=='__main__':
    for i in range(3):
        k=IDS[i]
        s=Image.new('RGBA',(W,H*2))
        for r,c in enumerate(((.51,.53),(.53,.49),(.6,.58))[i]):
            frame=stamp(k,14+r,SIZES[i],c)
            s.paste(frame,(0,H*r))
            if r==0:frame.save(OUT/f'{k}.png')
        s.save(ANIM/f'{k}-idle.png')
    first()
