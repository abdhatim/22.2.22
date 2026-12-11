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
    # things they hold (a notepad, a remote) are thick; arms are thin strokes. Only the arms turn to chalk at night.
    fruit=dilate(blobs(body,lambda b:b.sum()>=600),3)       # small coloured dots (a remote's buttons) are not fruit
    out=(al>0.5)&~fruit
    thick=~dilate(~out,7)
    near=dilate(blobs(thick,lambda b:b.sum()>=120),30)      # hands crossing make only small cores
    held=blobs(dilate(~dilate(~out,4),5)&out,lambda b:(b&near).any())   # thin arm strokes drop out here
    held=dilate(held&dilate(thick,17),5)                    # and an arm drawn thicker stops at the object's edge
    dark=rgb.mean(2)<150
    arms=(al>0.05)&~fruit&~held&dilate(dark,1)
    stubs=(al>0.05)&~body&(sat<70)
    return rgb,al,body,arms,stubs

def save(rgb,al,box,fn,size=None):
    im=Image.fromarray(np.dstack([np.clip(rgb,0,255),al*255]).astype(np.uint8)).crop(box)
    if size: im=im.resize(size,Image.LANCZOS)
    im.save(OUT+fn+'.webp',quality=88,method=6)
    return im

if __name__ == '__main__':
    name, tag = sys.argv[1], sys.argv[2]
    rgb,al,body,arms,stubs=process(name)
    ys,xs=np.where(al>0.5); p=14
    box=(xs.min()-p,ys.min()-p,xs.max()+p,ys.max()+p)
    h=box[3]-box[1]; scale=440/h; size=(round((box[2]-box[0])*scale),440)
    save(rgb,al,box,f'couple-{tag}',size)
    night=rgb.copy(); night[arms]=CREAM
    save(night,al,box,f'couple-{tag}-night',size)
    if '--faces' in sys.argv:
        al2=al*~(arms|stubs)
        cols=(body&(al>0.5)).sum(0); xsb=np.where(cols>60)[0]
        gaps=np.where(np.diff(xsb)>20)[0]
        for (c0,c1),who in [((xsb[0],xsb[gaps[0]]),'lime'),((xsb[gaps[0]+1],xsb[-1]),'clementine')]:
            m=body.copy(); m[:,:c0]=False; m[:,c1+1:]=False
            yy,xx=np.where(m&(al2>0.5))
            top,bot,l,r=yy.min(),yy.max(),xx.min(),xx.max()
            s=int(max(bot-top,r-l)*1.1); cx=(l+r)//2; cy=(top+bot)//2
            a3=al2.copy(); a3[:,:c0-40]=0; a3[:,c1+41:]=0
            save(rgb,a3,(cx-s//2,cy-s//2,cx-s//2+s,cy-s//2+s),who,(256,256))
