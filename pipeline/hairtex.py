import numpy as np, cairocffi as c, cv2, random
random.seed(4); N=4; W,H=1024,1024
surf=c.ImageSurface(c.FORMAT_ARGB32,W,H); x=c.Context(surf)
hs=c.ImageSurface(c.FORMAT_ARGB32,W,H); hx=c.Context(hs)
for k in range(N):
    x0=k*W/N; w=W/N
    for i in range(330):
        t=random.random(); u=.5+(t-.5)*.94; e=abs(t-.5)*2
        a=random.uniform(-.02,.0); b=random.uniform(.80,1.02)-e*e*random.uniform(.05,.45)
        g=random.choice([.05,.07,.09,.12,.17,.22])*random.uniform(.7,1.3); warm=random.uniform(1.12,1.5)
        pts=[]; ph=random.uniform(0,6);am=random.uniform(0,.012)
        for s in range(9):
            q=s/8; yy=a+(b-a)*q; conv=1-.55*q**2*(.4+.6*random.random()*.3)
            pts.append((x0+w*(.5+(u-.5)*conv+am*np.sin(ph+q*7)),yy*H))
        for ctx,col in((x,(min(1,g*warm*1.15),g*.98,g*.86,1)),(hx,(h:=random.random(),h,h,1))):
            ctx.set_source_rgba(*col); ctx.set_line_width(random.uniform(1.6,4.4)); ctx.set_line_cap(c.LINE_CAP_ROUND)
            ctx.move_to(*pts[0])
            for p in pts[1:]: ctx.line_to(*p)
            ctx.stroke()
A=np.ndarray((H,W,4),np.uint8,surf.get_data()).copy(); hh=np.ndarray((H,W,4),np.uint8,hs.get_data()).copy()[...,0].astype(np.float32)
# bleed colour into transparent texels
al=A[...,3]; rgb=A[...,:3].copy(); m=(al<200).astype(np.uint8); rgb=cv2.inpaint(cv2.resize(rgb,(512,512)),cv2.resize(m,(512,512)),3,cv2.INPAINT_TELEA); rgb=cv2.resize(rgb,(W,H)); keep=al>=200; rgb[keep]=A[...,:3][keep]
cv2.imwrite('tex/hair.png',np.dstack([rgb,al]))
hh=cv2.GaussianBlur(hh,(0,0),1.2); dx=cv2.Sobel(hh,cv2.CV_32F,1,0,ksize=3)/255; n=np.dstack([np.full_like(dx,1.),0*dx,-dx*1.1]); n/=np.linalg.norm(n,axis=2,keepdims=True)
cv2.imwrite('tex/hair_n.png',((n*.5+.5)*255).astype(np.uint8))
