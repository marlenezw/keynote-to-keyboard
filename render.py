import json, struct, numpy as np, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
from matplotlib.colors import to_rgb

R, ZC = 22.0, 9.0+22.0-0.9
def load(p):
    with open(p,'rb') as f:
        f.read(80); n=struct.unpack('<I',f.read(4))[0]
        t=np.zeros((n,3,3),dtype=np.float32)
        for i in range(n):
            f.read(12)
            for j in range(3): t[i,j]=struct.unpack('<3f',f.read(12))
            f.read(2)
    return t

def shade(tris, base, legend):
    c=tris.mean(axis=1)
    surf=ZC-np.sqrt(np.clip(R*R-c[:,0]**2-c[:,1]**2,0,None))
    inface=(np.abs(c[:,0])<5.5)&(np.abs(c[:,1])<5.5)
    is_leg=(c[:,2]>surf+0.12)&inface
    n=np.cross(tris[:,1]-tris[:,0], tris[:,2]-tris[:,0])
    ln=np.linalg.norm(n,axis=1); ln[ln==0]=1; n=n/ln[:,None]
    L=np.array([0.35,-0.55,0.76]); L=L/np.linalg.norm(L)
    lam=np.clip(n@L,0,1)*0.62+0.38
    out=np.zeros((len(tris),3))
    for i,leg in enumerate(is_leg):
        out[i]=np.array(to_rgb(legend if leg else base))*lam[i]
    return np.clip(out,0,1)

with open("out/manifest.json", encoding="utf-8") as f:
    manifest = json.load(f)

TH = [
    (key, theme["label"], theme["capColor"], theme["legendColor"],
     theme["blurb"], theme["file"])
    for key, theme in manifest["themes"].items()
]

fig=plt.figure(figsize=(15.5,5.8),facecolor='white')
for k,(key,label,cap,leg,blurb,file) in enumerate(TH):
    t=load(f"out/{file}")
    ax=fig.add_subplot(1,3,k+1,projection='3d')
    ax.add_collection3d(Poly3DCollection(t,facecolors=shade(t,cap,leg),edgecolors='none'))
    ax.set_xlim(-9.5,9.5); ax.set_ylim(-9.5,9.5); ax.set_zlim(0,14)
    ax.set_box_aspect((1,1,0.8)); ax.view_init(elev=52,azim=-60); ax.set_axis_off()
    ax.set_title(f"{label}\n{blurb}",fontsize=12,fontweight='bold',pad=0,linespacing=1.5)
plt.tight_layout()
plt.savefig("out/preview.png",dpi=115,facecolor='white',bbox_inches='tight')
print(f"ok: out/preview.png for {manifest['owner']}")
