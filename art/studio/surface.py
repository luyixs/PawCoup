"""Smooth unions and indexed dual grids for the editable Blender skins.
Only numpy (bundled with Blender) is required.
"""
import itertools
import numpy as np

class RevolvedSkin:
    """Continuous, transported elliptic sections exported directly by the cursor rig."""
    def __init__(self,rings):
        from mathutils.bvhtree import BVHTree
        from mathutils import Vector
        sides=36
        direction=np.arange(sides)*2*np.pi/sides
        circle=np.stack([np.cos(direction),np.sin(direction)],axis=1)
        centers=np.asarray([r['p'] for r in rings])
        axes=np.asarray([[r['x'],r['z']] for r in rings])
        points=centers[:,None,:] + circle @ axes
        self.origin=(points.min((0,1))+points.max((0,1)))*.5
        self.radius=points.max((0,1))-self.origin
        point_list=[]
        faces=[]
        self.index=[]
        for i,pts in enumerate(points-self.origin):
            row=[]
            if np.max(np.abs(axes[i]))<.002:
                row=[len(point_list)]*sides
                point_list.append((centers[i]-self.origin).tolist())
            else:
                row=list(range(len(point_list),len(point_list)+sides))
                point_list.extend(pts.tolist())
            if i:
                for j in range(sides):
                    k=(j+1)%sides
                    face=tuple(dict.fromkeys((before[j],row[j],row[k],before[k])))
                    if len(face)<3:continue
                    faces.append(face)
                    self.index.append(i)
            before=row
        self.index=np.asarray(self.index,np.int32)
        self.tree=BVHTree.FromPolygons(point_list,faces)
        self.color=np.asarray([rgba(r['color']) for r in rings])
        self.lining = None
        if 'lining' in rings[0]:
            self.lining = rgba(rings[0]['lining'])
            self.edge = np.array([r['edge'] for r in rings])
            self.centers, self.z = centers, axes[:,1]
        self.links=list(dict.fromkeys(r['bone'] for r in rings))
        length=np.concatenate(([0],np.cumsum(np.linalg.norm(np.diff(centers,axis=0),axis=1))))
        blur=np.exp(-np.square((length[:,None]-length[None,:])/4.56))
        names=np.asarray([r['bone'] for r in rings])
        self.weights=np.stack([np.sum(blur[:,names==b],1) for b in self.links],axis=1)
        self.weights/=self.weights.sum(1)[:,None]
        self.vector=Vector

    def pigment(self, pts, idx):
        color = self.color[idx]
        if self.lining is None:
            return color
        # Follow the same material coordinates as the live cursor. Use the
        # nearest band on the ear, independent of its current orientation.
        lo = np.maximum(idx - 1, 0)
        tangent = self.centers[idx] - self.centers[lo]
        local = pts - self.centers[lo]
        along = (tangent * local).sum(1) / np.maximum((tangent*tangent).sum(1), 1e-7)
        t = np.clip(along, 0, 1)
        axis = self.z[lo] + (self.z[idx]-self.z[lo])*t[:,None]
        side = ((local-t[:,None]*tangent)*axis).sum(1)/np.maximum((axis*axis).sum(1),1e-6)
        edge = self.edge[lo]+(self.edge[idx]-self.edge[lo])*t
        f = np.clip(.5+(side-edge)*8.9, 0, 1)[:,None]
        return color*(1-f)+self.lining*f

    def inside(self,pts,shape,spacing):
        # A folded tip can have an ambiguous closest normal. Use even/odd
        # crossings of the closed surface to classify a whole grid row.
        ray=self.tree.ray_cast
        start=self.vector(pts[0])
        direction=self.vector((1,0,0))
        counts=np.zeros(shape,dtype=np.uint8)
        for j in range(shape[1]):
            for k in range(shape[2]):
                p=self.vector((start.x-.001,start.y+j*spacing+.000173,start.z+k*spacing+.000231))
                crossed=[]
                while True:
                    hit,normal,polygon,d=ray(p,direction)
                    if hit is None:break
                    crossed.append(hit.x)
                    p=hit+direction*.001
                    if len(crossed)>128:raise ValueError('Unexpectedly folded loft')
                if not crossed or len(crossed)%2:continue
                for x in crossed:
                    index=int(np.ceil((x-start.x)/spacing))
                    if 0<=index<shape[0]:counts[index,j,k]^=1
        return (np.cumsum(counts,axis=0,dtype=np.int32)%2)==1

    def sample(self,pts):
        query=self.tree.find_nearest
        vec=self.vector
        d=np.empty(len(pts),np.float32)
        index=np.empty(len(pts),np.int32)
        for i,p in enumerate(pts.tolist()):
            v=vec(p)
            loc,normal,polygon,dist=query(v)
            d[i]=dist if (v-loc).dot(normal)>=0 else -dist
            index[i]=polygon
        return d,self.index[index]

def unpack(part):
    if 'rings' in part:
        if '_shape' not in part:part['_shape']=RevolvedSkin(part['rings'])
        obj=part['_shape']
        return obj.origin,obj,obj.radius
    if 'r0' in part:
        a=np.asarray(part['a'],np.float32)
        b=np.asarray(part['b'],np.float32)
        r0,r1=part['r0'],part['r1']
        mid=(a+b)*.5
        return mid,(b-a,r0,r1),np.abs(b-a)*.5+max(r0,r1)
    origin = np.asarray(part['o'], np.float32)
    matrix = np.asarray(part['A'], np.float32)
    # Columns of the inverse map model points onto the unit ball.
    return origin, np.linalg.inv(matrix), np.linalg.norm(matrix, axis=0)

def distance(pts, inv):
    if isinstance(inv,RevolvedSkin):
        return inv.sample(pts)[0]
    if isinstance(inv,tuple):
        axis,r0,r1=inv
        dr=r1-r0
        l2=float(axis@axis)
        d=pts+axis*.5
        if l2<=dr*dr+1.e-7:
            return np.linalg.norm(d-(axis if dr>0 else 0),axis=1)-max(r0,r1)
        along=d@axis
        side=np.maximum(0,np.sum(d*d,axis=1)-along*along/l2)
        t=np.clip(along/l2+(dr/np.sqrt(l2*(l2-dr*dr)))*np.sqrt(side),0,1).astype(np.float32)
        return np.linalg.norm(d-t[:,None]*axis,axis=1)-r0-dr*t
    unit = pts @ inv
    r2 = np.sum(unit*unit, axis=-1)
    slope = unit @ inv.T
    gradient = np.sqrt(np.maximum(np.sum(slope*slope, axis=-1), 1e-12))
    return (r2-np.sqrt(np.maximum(r2, 1e-6)))/gradient

def union(parts, spacing):
    boxes = [unpack(part) for part in parts]
    low = np.floor(np.min([o-r for o,_,r in boxes], axis=0)/spacing)*spacing-8
    high = np.max([o+r for o,_,r in boxes], axis=0)+8
    dims = np.ceil((high-low)/spacing).astype(np.int32)
    grid = np.full(tuple(dims), 100., np.float32)
    for (o,inv,bounds),part in zip(boxes,parts):
        width = max(part['k']*.78, .001)
        a = np.maximum(0,np.floor((o-bounds-width-3-low)/spacing).astype(int))
        b = np.minimum(dims,np.ceil((o+bounds+width+3-low)/spacing).astype(int)+1)
        sel = tuple(slice(i,j) for i,j in zip(a,b))
        old = grid[sel]
        pts = np.indices(old.shape,dtype=np.float32).reshape(3,-1).T*spacing
        pts += (low+a*spacing-o)
        sdf = distance(pts,inv).reshape(old.shape)
        if isinstance(inv,RevolvedSkin):
            inside=inv.inside(pts,old.shape,spacing)
            sdf=np.where(inside,-np.abs(sdf),np.abs(sdf))
        delta = np.maximum(0, width-np.abs(sdf-old))
        grid[sel] = np.minimum(old,sdf) - delta*delta/(4*width)
    # Seal internal air pockets between touching folds. Exterior indentations stay.
    space=grid>=0
    visible=np.zeros_like(space)
    for axis in (0,1,2):
        visible|=np.logical_and.accumulate(space,axis=axis)
        visible|=np.flip(np.logical_and.accumulate(np.flip(space,axis=axis),axis=axis),axis=axis)
    for _ in range(max(dims)):
        more=visible.copy()
        for axis in (0,1,2):
            s=np.moveaxis(visible,axis,0)
            q=np.moveaxis(more,axis,0)
            q[:-1]|=s[1:]
            q[1:]|=s[:-1]
        more&=space
        if np.array_equal(visible,more):break
        visible=more
    grid[space&~visible]=-.47*spacing
    resolve_ambiguities(grid,spacing)
    v,q = surface_nets(grid)
    return v*spacing+low,q

def resolve_ambiguities(field,spacing):
    """Make each dual edge and vertex manifold before emitting any quads.

    A checkerboard sign pattern on a grid face would put four quads on one
    edge. Fill the closer of the two outside samples. If opposite corners
    meet only at a vertex, grow a one-voxel bridge there, too. Additions are
    monotone. No mesh vertices or loops are welded after skinning.
    """
    shape=tuple(s-1 for s in field.shape)
    offsets=list(itertools.product((0,1),repeat=3))
    bad=np.zeros(256,dtype=bool)
    for i in range(4):
        tag=(1<<i)|(1<<(7-i))
        bad[tag]=bad[255-tag]=True
    for _ in range(32):
        changed=False
        for axis in range(3):
            f=np.moveaxis(field,axis,0)
            s=f<0
            a,b,c,d=s[:,:-1,:-1],s[:,1:,:-1],s[:,:-1,1:],s[:,1:,1:]
            trouble=(a==d)&(b==c)&(a!=b)
            if not trouble.any():continue
            for x,y,z in np.argwhere(trouble):
                slab=f[x,y:y+2,z:z+2]
                if (slab<0).sum()!=2:continue
                ij=np.unravel_index(np.where(slab>=0,slab,np.inf).argmin(),(2,2))
                slab[ij]=-.18*spacing
                changed=True
        if changed:continue
        inside=field<0
        mask=np.zeros(shape,dtype=np.uint8)
        for bit,(i,j,k) in enumerate(offsets):
            mask |= inside[i:i+shape[0],j:j+shape[1],k:k+shape[2]].astype(np.uint8)<<bit
        special=np.argwhere(bad[mask])
        if len(special)==0:return
        for pt in special:
            block=field[tuple(slice(i,i+2) for i in pt)]
            idx=np.unravel_index(np.where(block>=0,block,np.inf).argmin(),(2,2,2))
            block[idx]=-.18*spacing
    raise ValueError('Unresolved ambiguous sampling. Try a finer lattice.')

def surface_nets(field):
    inside = field<0
    shape=np.array(inside.shape)-1
    dense=np.zeros(tuple(shape),np.uint8)
    for i,j,k in itertools.product((0,1),repeat=3):
        dense+=inside[i:i+shape[0],j:j+shape[1],k:k+shape[2]]
    coords=np.stack(np.where((dense>0)&(dense<8)),axis=-1)
    indices=np.full(tuple(shape),-1,np.int32)
    indices[tuple(coords.T)] = np.arange(len(coords))
    v=np.zeros((len(coords),3),np.float32)
    counts=np.zeros(len(coords),np.float32)
    quads=[]
    vec=np.eye(3,dtype=np.int32)
    def at(array,p):return array[tuple(p.T)]
    for i in range(3):
        x,y,z=vec[i],vec[(i+1)%3],vec[(i+2)%3]
        for j,k in itertools.product((0,1),repeat=2):
            start=coords+y*j+z*k
            a=at(field,start)
            b=at(field,start+x)
            cut=(a<0)!=(b<0)
            t=a[cut]/(a[cut]-b[cut])
            v[cut]+=start[cut]+t[:,None]*x
            counts[cut]+=1
        # The four dual vertices incident to a sign change form one quad.
        change=at(inside,coords)!=at(inside,coords+x)
        base=coords[change]
        quad=np.stack([at(indices,base-o) for o in (0,y,y+z,z)],axis=1)
        reverse=~at(inside,base)
        quad[reverse]=quad[reverse,::-1]
        assert np.all(quad>=0), 'Surface not enclosed by the lattice'
        quads.append(quad)
    v /= counts[:,None]
    return v,np.concatenate(quads).astype(np.int32)

def rgba(code):
    return np.array([((code>>shift & 255)/255)**2.2 for shift in (16,8,0)]+[1.0],np.float32)

def bind(vertices,parts,paint):
    bones=list(dict.fromkeys(r['bone'] for p in parts for r in p.get('rings',[p])))
    weights = np.zeros((len(vertices),len(bones)),np.float32)
    closest = np.full(len(vertices),1e6,np.float32)
    colors = np.ones((len(vertices),4),np.float32)
    # Apply paint in model order. A mask colours the skin already present at
    # that point. A later sleeve can overlap it without inheriting the bib.
    for p in sorted(parts+paint,key=lambda p:p['order']):
        o,inv,extent=unpack(p)
        if isinstance(inv,RevolvedSkin):
            delta=vertices-o
            outside=np.maximum(0,np.abs(delta)-extent)
            lower=np.linalg.norm(outside,axis=1).astype('f')
            near=lower<(1.9 if p['family']<0 else 13.1)
            d=lower.copy()
            idx=np.zeros(len(d),np.int32)
            d[near],idx[near]=inv.sample(delta[near])
            d[lower>0]=np.abs(d[lower>0])
            color=inv.pigment(vertices,idx)
        else:
            d = distance(vertices-o,inv)
            color=rgba(p['col'])
        if p['family']<0:
            alpha=np.clip(.48-d/max(.7,p['k']*1.12),0,1)[:,None]
            colors=colors*(1-alpha)+color*alpha
            continue
        t = np.clip(.5+(closest-d)*.51,0,1)[:,None]
        colors = colors*(1-t)+color*t
        closest=np.minimum(closest,d)
        power=np.exp(-np.clip(d,-4,65)/2.0)
        if isinstance(inv,RevolvedSkin):
            for i,link in enumerate(inv.links):
                slot=bones.index(link)
                weights[:,slot]=np.maximum(weights[:,slot],inv.weights[idx,i]*power)
        else:
            slot=bones.index(p['bone'])
            weights[:,slot]=np.maximum(weights[:,slot],power)
    weights /= np.maximum(weights.sum(1)[:,None],1e-9)
    weights[weights<.025] = 0
    weights /= np.maximum(weights.sum(1)[:,None],1e-9)
    return bones,weights,colors

def diffuse_weights(vertices, quads, weights, steps):
    """Diffuse on the quad surface only. Nearby but separate paws must not
    inherit one another's weights. The inverse-length stencil also softens
    short edges created by nearly tangential voxel crossings.
    """
    if weights.shape[1] <= 1:
        return weights
    count = len(vertices)
    src = quads.ravel()
    dst = np.roll(quads,-1,axis=1).ravel()
    order = np.argsort(src,kind='stable')
    src,dst = src[order],dst[order]
    degree = np.bincount(src,minlength=count)
    col = np.arange(len(src))-(np.cumsum(degree)-degree)[src]
    adj = np.zeros((count,degree.max()),np.int32)
    coeff = np.zeros_like(adj,dtype=np.float32)
    adj[src,col] = dst
    length = np.linalg.norm(vertices[src]-vertices[dst],axis=1)
    coeff[src,col]=1.0/np.maximum(.12,length)
    coeff *= .81 / np.maximum(coeff.sum(1,keepdims=True),1e-9)
    for _ in range(steps):
        result = weights*.19
        for i in range(adj.shape[1]):
            result += weights[adj[:,i]]*coeff[:,i,None]
        weights=result
    weights[weights<.0021] = 0
    weights /= np.maximum(weights.sum(1)[:,None],1e-9)
    return weights

def detail(part):
    # Closed UV ellipsoid with shared poles. Reflection is handled when transforming the faces.
    segs,rings=(24,14) if part['mat'] in (1,3) else (12,8)
    u=np.arange(segs)*2*np.pi/segs
    v=np.arange(1,rings)*np.pi/rings
    pts=np.stack((np.sin(v[:,None])*np.cos(u),np.sin(v[:,None])*np.sin(u),
                  np.cos(v[:,None])*np.ones(segs)),axis=-1).reshape(-1,3)
    pts=np.concatenate(([[0.,0.,1.]],pts,[[0.,0.,-1.]]))
    faces=[]
    for i in range(segs):
        j=(i+1)%segs
        faces.append((0,i+1,j+1))
        for k in range(rings-2):
            off=1+k*segs
            faces.append((off+i,off+i+segs,off+j+segs,off+j))
        base=1+(rings-2)*segs
        faces.append((len(pts)-1,base+j,base+i))
    A=np.asarray(part['A'])
    if np.linalg.det(A)<0: faces=[tuple(reversed(f)) for f in faces]
    return pts@A+np.asarray(part['o']),faces

