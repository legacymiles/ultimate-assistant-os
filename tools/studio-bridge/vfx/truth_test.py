"""Does the camera tracker really track? A made-up room is filmed by a camera
whose path is known exactly, the solver is asked for that path, and the two are
compared. Knowing the word "3D tracking" is not the same as doing it.

  <WanGP python> tools/studio-bridge/vfx/truth_test.py     about a minute, exit 1 on a miss
"""
import sys,os,math,time
V=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,V)
import numpy as np,cv2; from core import *; import space
LENS=float(os.environ.get("TRUTH_LENS",1.25)); W,H,F=960,540,LENS*960; r=np.random.default_rng(int(os.environ.get("TRUTH_ROOM",1)))
tex=[cv2.GaussianBlur((r.random((512,512,3))*255).astype(np.uint8),(0,0),2.2) for _ in range(5)]
tex=[cv2.normalize(t,None,20,235,cv2.NORM_MINMAX) for t in tex]
def quad(c,u,v): return np.array([c-u-v,c+u-v,c+u+v,c-u+v],float)
quads=[quad(np.array([0,0,9.]),np.array([9,0,0]),np.array([0,5,0])),quad(np.array([0,1.6,5.]),np.array([7,0,0]),np.array([0,0,-4.5])),quad(np.array([-2.2,.6,5.]),np.array([.6,0,.3]),np.array([0,1.,0])),quad(np.array([2.,.7,4.]),np.array([.5,0,-.3]),np.array([0,.9,0])),quad(np.array([.3,.9,6.5]),np.array([.8,0,0]),np.array([0,.7,0]))]
def cam(kind,u):
    if kind=="orbit": a=.35*(u-.5); C=np.array([5*math.sin(a),-.1,5-5*math.cos(a)]); R=rot(0,a,0)
    elif kind=="dolly": C=np.array([.1*u,0,1.6*u]); R=np.eye(3)
    elif kind=="crane": C=np.array([0,.9-1.6*u,.2*u]); R=rot(.16*(u-.5),0,0)
    elif kind=="hand": C=np.array([.35*math.sin(u*5),.12*math.sin(u*9),.4*u]); R=rot(.02*math.sin(u*13),.03*math.sin(u*11),.01*math.sin(u*7))
    else: C=np.zeros(3); R=rot(0,.25*(u-.5),0)
    return R,C
bad=[]
for kind in ("orbit","dolly","crane","hand","pan"):
    fr=[];gt=[]
    for t in range(48):
        R,C=cam(kind,t/47); M=R.T; gt.append((M,C)); im=np.zeros((H,W,3),np.uint8)
        for q,tx in sorted(zip(quads,tex),key=lambda x:-x[0][:,2].mean()):
            c=(q-C)@M.T
            if (c[:,2]<.15).any(): c[:,2]=np.maximum(c[:,2],.15)
            p=(c[:,:2]/c[:,2:]*F+[W/2,H/2]).astype(np.float32); A=cv2.getPerspectiveTransform(np.float32([(0,0),(512,0),(512,512),(0,512)]),p)
            im=np.where(cv2.warpPerspective(np.ones((512,512),np.uint8),A,(W,H))[...,None]>0,cv2.warpPerspective(tx,A,(W,H)),im)
        fr.append(np.clip(im.astype(float)+r.normal(0,3,im.shape),0,255).astype(np.uint8))
    S=Shot(fr,24); t0=time.time(); s=S.space()
    if not s.kind: print(kind,"NOT SOLVED",s.why); bad.append(kind); continue
    # rotation error and path error after the one free similarity
    C0=np.array([c for _,c in gt]); M0,c0=gt[0]; Ct=(C0-c0)@M0.T; Ce=np.array([-r_.T@t_ for r_,t_ in zip(s.R,s.T)])
    k=(Ct*Ce).sum()/max((Ce**2).sum(),1e-9) if s.kind=="solved" else 0
    ra=[math.degrees(math.acos(np.clip((np.trace(r_@(m@M0.T).T)-1)/2,-1,1))) for r_,(m,_) in zip(s.R,gt)]
    # What a viewer would see: something stood in the room, placed from its first and last positions, against where it should be in between.
    slip=0.0
    if s.kind=="solved":
        K=np.array([[F,0,W/2],[0,F,H/2],[0,0,1]]); Ks=np.array([[s.f,0,W/2],[0,s.f,H/2],[0,0,1]])
        for X in ([.9,.3,5.6],[-1.2,.2,4.4],[.2,-.6,7.0]):
            u=np.array([(K@(M@(np.array(X)-C)))[:3] for M,C in gt]); u=u[:,:2]/u[:,2:]
            P=[Ks@np.hstack([s.R[t],np.asarray(s.T[t]).reshape(3,1)]) for t in (0,47)]
            h=cv2.triangulatePoints(P[0],P[1],u[0].reshape(2,1),u[47].reshape(2,1)).ravel(); h=h[:3]/h[3]
            e=np.array([Ks@(np.asarray(r_)@h+np.asarray(t_).ravel()) for r_,t_ in zip(s.R,s.T)]); slip=max(slip,np.linalg.norm(e[:,:2]/e[:,2:]-u,axis=1).max())
    print(f"{kind:6} slip {slip:.1f}px {s.kind:8} conf {s.conf} reproj {s.err:.2f}px lens {s.f/W:.2f} (true {LENS}) turn error {max(ra):.2f} deg, path error {100*np.abs(Ct-Ce*k).max()/max(1e-6,np.ptp(Ct,0).max()):.1f}% of the move, {time.time()-t0:.1f}s",flush=True)
    # Judged by what a viewer sees: under half a percent of the frame, on a path within a tenth. A locked-off pan has no path.
    # A turn traded for a slightly different lens looks the same on screen, so it is printed and only fails past three degrees.
    if max(ra)>3 or slip>.005*W or (s.kind=="solved" and np.abs(Ct-Ce*k).max()>.1*max(1e-6,np.ptp(Ct,0).max())) or (kind=="pan")==(s.kind=="solved"): bad.append(kind)
if bad: print("MISSED:",", ".join(bad)); sys.exit(1)
print("ok: 5 known cameras found")
