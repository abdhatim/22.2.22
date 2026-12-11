"""Cuts one of her drawings out of its paper, for the app.
Run from the repo:  python3 art/source/cut.py art/source/couple-beret.jpg beret
Makes art/couple-<name>.webp (day) and art/couple-<name>-night.webp (arms in chalk for the dark theme).
Add --faces to also make art/lime.webp and art/clementine.webp (the round seals, arms left out).
Needs Pillow and numpy."""
import sys
import numpy as np
from PIL import Image, ImageDraw
OUT='art/'
CREAM=np.array([236,226,210],np.float32)
GRAPHITE=np.array([128,122,118],np.float32)

def shift(a,dy,dx):
    out=np.zeros_like(a); H,W=a.shape[:2]
    ys=slice(max(dy,0),H+min(dy,0)); yd=slice(max(-dy,0),H+min(-dy,0))
    xs=slice(max(dx,0),W+min(dx,0)); xd=slice(max(-dx,0),W+min(-dx,0))
    out[ys,xs]=a[yd,xd]; return out
def dilate(m,r):
    o=m.copy()
    for _ in range(r):
        o=o|shift(o,1,0)|shift(o,-1,0)|shift(o,0,1)|shift(o,0,-1)
    return o
def fill_holes(m):
    im=Image.fromarray((m*255).astype(np.uint8)).convert('L')
    im2=Image.new('L',(im.width+2,im.height+2),0); im2.paste(im,(1,1))
    ImageDraw.floodfill(im2,(0,0),128)
    a=np.asarray(im2)[1:-1,1:-1]
    return a!=128

def blobs(m,keep_if):
    """Keeps the connected parts of mask m for which keep_if(part) is true."""
    im=Image.fromarray((m*255).astype(np.uint8)).convert('L'); keep=np.zeros_like(m)
    while True:
        a=np.asarray(im); left=np.argwhere(a==255)
        if not len(left): return keep
        y,x=left[0]; ImageDraw.floodfill(im,(int(x),int(y)),128)
        blob=np.asarray(im)==128
        if keep_if(blob): keep|=blob
        im.paste(0,mask=Image.fromarray((blob*255).astype(np.uint8)))

def process(name):
    a=np.asarray(Image.open(name).convert('RGB')).astype(np.float32)
    bg=np.array([242,242,242],np.float32)
    d=np.sqrt(((a-bg)**2).sum(2))
    al=np.clip((d-8)/(40-8),0,1)
    sat=a.max(2)-a.min(2)
    # the fruit, leaf and stem: the coloured parts, with the face inside them filled in
    col=(al>0.5)&(sat>35)
    col=dilate(col,2)
    body=fill_holes(col)
    # colour bleed: soft edge pixels take the colour of the solid drawing next to them (no light halo)
    solid=~dilate(~(al>0.5),3)   # 3px inside the drawing's edge
    rgb=a.copy(); known=solid.copy()
    for _ in range(14):
        acc=np.zeros_like(rgb); n=np.zeros(al.shape,np.float32)
        for dy,dx in [(1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)]:
            k=shift(known,dy,dx); acc+=shift(rgb,dy,dx)*k[...,None]; n+=k
        grow=(~known)&(n>0)
        rgb[grow]=acc[grow]/n[grow][:,None]; known|=grow
    # inside the fruit nothing is see-through: her white shine is nearly the colour of the paper,
    # so it would come out as holes, and the dark theme would show through them
    inside=~dilate(~body,4)
    rgb[inside]=a[inside]; al=np.where(inside,1.0,al)
    # things they hold (a notepad, a remote) are thick; arms are thin strokes. Only the arms turn to chalk at night.
    fruit=dilate(blobs(body,lambda b:b.sum()>=600),3)       # small coloured dots (a remote's buttons) are not fruit
    out=(al>0.5)&~fruit
    out|=blobs(fill_holes(out)&~out,lambda b:b.sum()>100 and al[b].mean()>0.12)   # a notepad's pages, inside its outline
    thick=~dilate(~out,7)
    lum=a.mean(2)
    # a held thing has a thick middle that is not black: a remote is grey, a notepad is paper. Arms are black right through
    near=dilate(blobs(thick,lambda b:b.sum()>=120 and lum[b].mean()>55),30)
    held=blobs(dilate(~dilate(~out,4),5)&out,lambda b:(b&near).any())   # thin arm strokes drop out here
    held_core=held&dilate(thick,11)                          # and an arm drawn thicker stops at the object's edge
    held=dilate(held_core,5)
    dark=rgb.mean(2)<150
    arms=(al>0.05)&~fruit&~held&dilate(dark,1)
    arms=blobs(arms,lambda b:b.sum()>=150)                   # a real stroke, not the crayon specks round a leaf
    # the two of them, as against small coloured things they hold (a pencil, a pickle)
    big=blobs(body,lambda b:b.sum()>=20000)
    rows=np.arange(body.shape[0])[:,None]
    mid=rows[big.any(1)].mean() if big.any() else 0
    # things they hold sit low, at their hands; a leaf sits up top and is never one of them
    props=blobs(body&~big,lambda b:np.where(b)[0].mean()>mid)
    small=dilate(props,2)
    leaves=dilate(body&~big&~props,2)
    # where an arm is drawn over the edge of the fruit, or up to the thing it holds, follow its black in,
    # so no black stub is left
    ink=(((lum<120)&(sat<45))|((lum<60)&(sat<85)))&(al>0.05)&~held&dilate(~body,24)&~small
    ink|=held&~held_core&(lum<50)&(sat<45)&~small
    ink|=held&(lum<40)&(sat<40)&(al>0.05)                         # the hand's near-black, where it is drawn onto what it holds
    ink|=small&(lum<70)&(sat<55)&(al>0.05)                        # on a coloured thing (a pencil) its grey shows plainly too
    ink&=~leaves
    for _ in range(26):
        arms|=dilate(arms,1)&ink
    # an arm reaches one of them; a dark bit that does not (a pencil's tip) belongs to what it is on
    arms=blobs(arms,lambda b:(b&dilate(big,8)).any())
    # fingers drawn across a coloured thing they hold: marks much darker than it, right by the hand
    by_hand=dilate(arms,34)
    found=[np.zeros_like(arms)]
    def fingers(b):
        m=np.median(lum[b]); zone=dilate(b,2)&by_hand&(al>0.05)
        f=zone&(lum<0.6*m)
        for _ in range(2): f|=dilate(f,1)&zone&(lum<0.8*m)   # the whole mark, not just its darkest middle
        found[0]|=f
        return False
    blobs(props,lambda b:b.sum()>200 and fingers(b))
    arms|=found[0]
    # a dark tip on a coloured thing (a pencil's lead) would vanish on the dark theme: at night it is soft grey
    lead=(lum<90)&(al>0.05)&~arms&~body&~held&dilate(props,26)
    stubs=(al>0.05)&~body&(sat<70)
    # crayon leaves little gaps in a stroke; on paper they vanish, on the dark theme they show as dark specks.
    # So at night the arms are filled in solid (their outer edge stays soft)
    core=arms&(al>0.5)
    gaps=blobs(fill_holes(core)&~core,lambda b:b.sum()<=40)   # only the little enclosed gaps, not the space between fingers
    gaps|=dilate(core,1)&~dilate(~core,1)&~core&~fruit        # and pinholes a pixel wide
    arms|=gaps
    al_night=np.where(gaps,1.0,al)
    return rgb,al,body,arms,stubs,al_night,lead

def save(rgb,al,box,fn,size=None):
    im=Image.fromarray(np.dstack([np.clip(rgb,0,255),al*255]).astype(np.uint8)).crop(box)
    # shrink with the colour weighted by its opacity, so no colour hidden under clear pixels leaks into the edges
    if size: im=im.convert('RGBa').resize(size,Image.LANCZOS).convert('RGBA')
    im.save(OUT+fn+'.webp',quality=88,method=6)
    return im

if __name__ == '__main__':
    name, tag = sys.argv[1], sys.argv[2]
    rgb,al,body,arms,stubs,al_night,lead=process(name)
    ys,xs=np.where(al>0.5); p=14
    box=(xs.min()-p,ys.min()-p,xs.max()+p,ys.max()+p)
    h=box[3]-box[1]; scale=440/h; size=(round((box[2]-box[0])*scale),440)
    save(rgb,al,box,f'couple-{tag}',size)
    night=rgb.copy(); night[arms]=CREAM; night[lead]=GRAPHITE
    save(night,al_night,box,f'couple-{tag}-night',size)
    if '--faces' in sys.argv:
        # where an arm joined the fruit, paint the fruit's own colour back in from around it
        patch=dilate(arms&body,2)&body
        face=rgb.copy(); known=body&~patch&(al>0.5)
        for _ in range(30):
            acc=np.zeros_like(face); n=np.zeros(al.shape,np.float32)
            for dy,dx in [(1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)]:
                k=shift(known,dy,dx); acc+=shift(face,dy,dx)*k[...,None]; n+=k
            grow=patch&(~known)&(n>0)
            face[grow]=acc[grow]/n[grow][:,None]; known|=grow
        al2=al*~((arms|stubs)&~patch)
        rgb=face
        cols=(body&(al>0.5)).sum(0); xsb=np.where(cols>60)[0]
        gaps=np.where(np.diff(xsb)>20)[0]
        for (c0,c1),who in [((xsb[0],xsb[gaps[0]]),'lime'),((xsb[gaps[0]+1],xsb[-1]),'clementine')]:
            m=body.copy(); m[:,:c0]=False; m[:,c1+1:]=False
            yy,xx=np.where(m&(al2>0.5))
            top,bot,l,r=yy.min(),yy.max(),xx.min(),xx.max()
            s=int(max(bot-top,r-l)*1.1); cx=(l+r)//2; cy=(top+bot)//2
            a3=al2.copy(); a3[:,:c0-40]=0; a3[:,c1+41:]=0
            save(rgb,a3,(cx-s//2,cy-s//2,cx-s//2+s,cy-s//2+s),who,(256,256))
