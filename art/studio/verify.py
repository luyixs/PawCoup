"""Check the saved workshop, not just the source rig or the current in-memory scene.
Run after loading the .blend with --background --python-exit-code 10 --python verify.py.
"""
import bpy, sys, json
import numpy as np
from pathlib import Path
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import forms

def inspect_topology(obj):
    mesh=obj.data
    v=len(mesh.vertices)
    edges=np.empty(2*len(mesh.edges),np.int32)
    mesh.edges.foreach_get('vertices',edges)
    edges=edges.reshape((-1,2))
    parent=np.arange(v,dtype=np.int32)
    while True:
        a,b=parent[edges[:,0]],parent[edges[:,1]]
        hi,lo=np.maximum(a,b),np.minimum(a,b)
        if np.array_equal(hi,lo): break
        np.minimum.at(parent,hi,lo)
        parent=parent[parent]
    components=int(len(np.unique(parent)))
    refs=np.empty(len(mesh.loops),np.int32)
    mesh.loops.foreach_get('edge_index',refs)
    bad=int(np.count_nonzero(np.bincount(refs,minlength=len(edges))!=2))
    return components,bad

def inspect_skin(obj,arm):
    m=obj.data
    assert 'Fur' in m.color_attributes and len(m.color_attributes['Fur'].data)==len(m.vertices),obj.name
    assert any(mod.type=='ARMATURE' and mod.object==arm for mod in obj.modifiers),obj.name
    assert all(vg.name in arm.pose.bones for vg in obj.vertex_groups),obj.name
    counts=np.zeros(len(m.vertices),np.int32)
    for v in m.vertices:
        weights=[g.weight for g in v.groups]
        if not weights or abs(sum(weights)-1)>.016:
            raise ValueError((obj.name,v.index,weights))
        counts[v.index]=len(weights)
    return int(np.count_nonzero(counts>1))

def main():
    workshop=bpy.context.scene
    rigs=[r for r in workshop.objects if r.type=='ARMATURE']
    assert len(rigs)==len(forms.DESIGNS),(len(rigs),'skeletons')
    report={}
    total=failed=0
    for arm in rigs:
        id=arm.name.split()[0]
        names={b.name for b in arm.pose.bones}
        assert {'Head','Root','Spine','Chest','Foot.L','Foot.R','Shin.L','Shin.R','Tail','TailTip'}<=names,id
        for side in ('.L','.R'):
            if id in ('chick','duck'):
                assert all(f+side in names for f in ('Wing','Carpal','Feather')),id
            else:
                assert all(f+side in names for f in ('Arm','Forearm','Hand','Ear','Tip')),id
        props={('panda','signature'):'Bamboo', ('hamster','signature'):'Seed',
               ('duck','reaction'):'Phone', ('beaver','affection'):'Heart', ('hamster','affection'):'Seed'}
        prop=props.get((id,arm['pose']))
        if prop:
            assert prop in names,(id,prop)
            assert any(ob.type=='MESH' and prop in ob.vertex_groups for ob in arm.children),(id,prop)
        assert arm.animation_data and arm.animation_data.action,id
        entry={'bones':len(names),'bodyParts':0,'vertices':0,'weighted':0,'badEdges':0}
        for obj in arm.children:
            if obj.type!='MESH':continue
            entry['vertices']+=len(obj.data.vertices)
            entry['weighted']+=inspect_skin(obj,arm)
            components,bad=inspect_topology(obj)
            entry['badEdges']+=bad
            if bad: print('Edge defect',obj.name,bad)
            if 'Fused body' in obj.name:
                entry['bodyParts']=components
                assert all(len(face.vertices)==4 for face in obj.data.polygons),obj.name
            if 'Face + ears' in obj.name:
                entry['headParts']=components
        assert entry['weighted']>1000,(id,entry)
        if entry['bodyParts']!=1 or entry['headParts']!=1 or entry['badEdges']:failed+=1
        total+=entry['vertices']
        print(id,entry,flush=True)
        report[id]=entry
    assert set(report)==set(forms.DESIGNS)
    reference={}
    ratios=[1.0,1.0]
    for frame in range(1,50):
        workshop.frame_set(frame)
        graph=bpy.context.evaluated_depsgraph_get()
        for arm in rigs:
            id=arm.name.split()[0]
            model=report[id]
            for o in arm.children:
                if o.type!='MESH':continue
                me=o.evaluated_get(graph).data
                coords=np.empty(len(me.vertices)*3,np.float32)
                me.vertices.foreach_get('co',coords)
                assert np.isfinite(coords).all() and np.abs(coords).max()<5,(o.name,frame)
                v=coords.reshape((-1,3))
                if frame==1:
                    edges=np.empty(2*len(me.edges),np.int32)
                    me.edges.foreach_get('vertices',edges)
                    edges=edges.reshape((-1,2))
                    lengths=np.linalg.norm(v[edges[:,0]]-v[edges[:,1]],axis=1)
                    # Very short edges at near-tangent cell crossings are
                    # unstable denominators. Measure the substantial edges.
                    keep=lengths>.005
                    reference[o.name]=(v,edges[keep],lengths[keep])
                else:
                    start,edges,base=reference[o.name]
                    delta=float(np.max(np.abs(v-start)))
                    model['movement']=max(model.get('movement',0),delta)
                    if frame==49:
                        assert delta<.0001,(o.name,'open loop',delta)
                    if len(edges):
                        ratio=np.linalg.norm(v[edges[:,0]]-v[edges[:,1]],axis=1)/base
                        low,high=float(ratio.min()),float(ratio.max())
                        ratios[0]=min(low,ratios[0])
                        ratios[1]=max(high,ratios[1])
                        assert .30<low and high<1.85,(o.name,frame,low,high)
    assert all(model['movement']>.02 for model in report.values()),'Static gesture'
    print('PASS 9 closed gesture loops, frames 1-49, evaluated edge length ratios',*[round(x,4) for x in ratios])
    assert not failed,'Mesh defects in '+str(failed)+' character(s)'
    print('PASS',len(report),'skeletons',sum(r['bones'] for r in report.values()),'bones',total,'vertices, closed meshes and continuous primary skins')
if __name__=='__main__':main()
