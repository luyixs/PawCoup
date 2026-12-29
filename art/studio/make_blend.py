"""Build an editable weighted Blender maquette from PawCoup's posed volume controls.
Tested with Blender 5.2.5. No add-ons, downloaded models or textures are used.
"""
import bpy,sys,math,json,tempfile,subprocess
from mathutils import Matrix, Vector, Quaternion
from pathlib import Path
import numpy as np
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
sys.path.insert(0,str(HERE))
import forms
from surface import union,bind,detail,rgba,diffuse_weights

def local(p):
    x,y,z=p
    return Vector((x,-z,y))*.025

def control_rig(src,collection,origin):
    arm=bpy.data.armatures.new(src['id']+' anatomy')
    rig=bpy.data.objects.new(src['id']+' · '+src['name'],arm)
    collection.objects.link(rig)
    rig.location=origin
    rig.show_in_front=True
    arm.display_type='OCTAHEDRAL'
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for item in src['bones']:
        b=arm.edit_bones.new(item['name'])
        b.head=local(item['head']); b.tail=local(item['tail'])
        if b.length<.002:b.tail=b.head+Vector((0,0,.04))
        if item['parent']:b.parent=arm.edit_bones[item['parent']]
        b.use_deform=True
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.select_set(False)
    rig['pose']=src['action']
    rig['phase']=src['time']
    return rig

def skin_material():
    mat=bpy.data.materials.new('PawCoup • painted coat')
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    data=nodes.new('ShaderNodeVertexColor');data.layer_name='Fur'
    data.location=(-440,170)
    shader=nodes.get('Principled BSDF')
    mat.node_tree.links.new(data.outputs['Color'],shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value=.82
    return mat

def mesh(name,collection,rig,material,coords,faces,colors,bones,weights):
    me=bpy.data.meshes.new(name)
    obj=bpy.data.objects.new(name,me)
    collection.objects.link(obj)
    v=coords[:,[0,2,1]]*np.array([.025,-.025,.025])
    if isinstance(faces,np.ndarray):
        me.vertices.add(len(v))
        me.vertices.foreach_set('co',v.astype('f').ravel())
        me.loops.add(faces.size)
        me.loops.foreach_set('vertex_index',faces.ravel())
        me.polygons.add(len(faces))
        me.polygons.foreach_set('loop_start',np.arange(0,faces.size,4,dtype='i'))
        me.update(calc_edges=True)
    else:me.from_pydata(v.tolist(),[],faces)
    me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),dtype=np.bool_))
    attr=me.color_attributes.new(name='Fur',type='FLOAT_COLOR',domain='POINT')
    attr.data.foreach_set('color',colors.astype('f').ravel())
    me.color_attributes.active_color=attr
    me.materials.append(material)
    obj.parent=rig
    for i,bone in enumerate(bones):
        vg=obj.vertex_groups.new(name=bone)
        quant=np.rint(weights[:,i]*511).astype(np.int32)
        for value in np.unique(quant):
            if value>0:vg.add(np.nonzero(quant==value)[0].tolist(),float(value)/511,'REPLACE')
    sub=obj.modifiers.new('Polish • smooth creases','SMOOTH')
    sub.factor=.53
    sub.iterations=2 if isinstance(faces,np.ndarray) else 0
    arm=obj.modifiers.new('PawCoup • rig','ARMATURE')
    arm.object=rig
    arm.use_deform_preserve_volume=True
    me.update()
    obj['bound']=True
    return obj

def build(src,scene,parent,origin,material,fine):
    name=src['id']
    coll=bpy.data.collections.new(src['name']+' • '+name)
    parent.children.link(coll)
    rig=control_rig(src,coll,origin)
    detail_parts=[]
    fields=src['parts']
    main=sorted({p['family'] for p in fields if p['family']>0})
    for index in main:
        parts=[p for p in fields if p['family']==index]
        paint=[p for p in fields if p['family']==-index]
        eps=(.72 if index==1 else .48 if index==2 else .466)/fine
        v,q=union(parts,eps)
        bone_names,weights,colors=bind(v,parts,paint)
        weights=diffuse_weights(v,q,weights,22 if index==1 else 17)
        label={1:'Fused body + limbs',2:'Face + ears',3:'Tail',4:{'panda':'Bamboo','hamster':'Seed','duck':'Phone','beaver':'Heart'}.get(name,'Prop'),5:'Curl',6:'Floppy ears',9:'Hooves'}.get(index,'Sculpt '+str(index))
        obj=mesh(name+' • '+label,coll,rig,material,v,q,colors,bone_names,weights)
        print(label,len(v),'verts',len(q),'quads', flush=True)
    for part in fields:
        if part['family']!=0: continue
        detail_parts.append(part)
        if part['mat']==1:
            c=np.array(part['o']);axes=np.array(part['A'])
            r=min(np.linalg.norm(axes,axis=1))
            for u,v,s in [(-.33,.43,.226),(.30,.05,.098)]:
                delta=axes[0]*u+axes[1]*v+axes[2]*math.sqrt(1-u*u-v*v)
                detail_parts.append(dict(o=c+delta,A=np.diag([r*s]*3),col=0xffffff,mat=2,bone=part['bone']))
    if detail_parts:
        vertices=[];faces=[];colors=[];influences=[]
        names=list(dict.fromkeys(part['bone'] for part in detail_parts))
        idx=0
        for part in detail_parts:
            v,q=detail(part)
            vertices.append(v)
            faces.extend([tuple(idx+j for j in f) for f in q])
            colors.append(np.tile(rgba(part['col']),(len(v),1)))
            w=np.zeros((len(v),len(names)),np.float32)
            w[:,names.index(part['bone'])]=1
            influences.append(w)
            idx+=len(v)
        mesh(name+' • expression',coll,rig,material,np.concatenate(vertices),faces,np.concatenate(colors),names,np.concatenate(influences))
    return rig,coll

def head_axes(axes):
    # Local camera units use Y up. Orient the whole face, including its twist.
    return Matrix([local(axis).normalized() for axis in axes]).transposed()

def animate(rig, src):
    """Fit the control endpoints in armature space, then key them relative
    to their parents. Bones retain their rest length, so the fused skin never
    receives a discontinuous scale when a wrist changes direction.
    """
    rest={bone.name:bone.matrix_local.copy() for bone in rig.data.bones}
    basis=head_axes(src['face']).transposed()
    previous={}
    name=src['id']
    for key in src['keys']:
        target={}
        face=(head_axes(key['face'])@basis).to_quaternion()
        for sample in key['bones']:
            part=sample['name']
            b=rig.pose.bones[part]
            ref=rig.data.bones[part]
            pos=local(sample['head'])
            direction=local(sample['tail'])-pos
            direction0=ref.tail_local-ref.head_local
            if part=='Head':
                rot=face
            elif part.startswith(('Ear.', 'Tip.')) or part in ('Seed','Bamboo'):
                # Transfer the residual after the head movement, avoiding roll flips.
                rot=(face@direction0).rotation_difference(direction)@face
            elif direction.length > 1e-6:
                rot=direction0.rotation_difference(direction)
            else:
                rot=Quaternion()
            # In the held pose the two feet stay planted. Soft tissue carries
            # the motion of the pelvis without dragging the contact patch.
            if part.startswith('Foot.'):
                pos=ref.head_local.copy()
                rot=Quaternion()
            target[part]=Matrix.Translation(pos) @ rot.to_matrix().to_4x4() @ Matrix.Translation(-ref.head_local) @ rest[part]
            parent=sample['parent']
            relative=rest[part].inverted()
            if parent:
                relative=relative @ rest[parent] @ target[parent].inverted()
            local_pose=relative @ target[part]
            rotation=local_pose.to_quaternion()
            if part in previous and previous[part].dot(rotation)<0:
                rotation.negate()
            previous[part]=rotation.copy()
            b.rotation_mode='QUATERNION'
            b.location=local_pose.to_translation()
            b.rotation_quaternion=rotation
            if part=='Root':continue
            for channel in ('location','rotation_quaternion'):
                b.keyframe_insert(data_path=channel,frame=key['frame'],group=part)
    action=rig.animation_data.action
    action.name=name+' • '+src['name']+' / '+src['action']
    action.use_cyclic=True

def main():
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    output=Path(args[0]).resolve() if args else ROOT/'art'/'PawCoup.blend'
    modes={'--reactions':'Reactions','--affection':'Affection'}
    flags=[v for v in args[1:] if v in modes]
    if len(flags)>1:
        raise ValueError("Choose one set of poses per Blender file")
    ids=[v for v in args[1:] if v not in modes] or list(forms.DESIGNS)
    output.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.name='PawCoup • '+(modes[flags[0]] if flags else 'Workshop')
    scene.frame_start=1;scene.frame_end=48;scene.render.fps=24
    with tempfile.TemporaryDirectory() as work:
        capture=Path(work)/'forms.json'
        subprocess.run(['node',str(HERE/'capture.cjs'),str(capture),*ids,*flags],cwd=str(ROOT),check=True)
        src=json.loads(capture.read_text(encoding='utf8'))
    material=skin_material()
    guides=bpy.data.collections.new('Measurements • export controls')
    scene.collection.children.link(guides)
    guides.hide_render=True;guides.hide_viewport=True
    models=bpy.data.collections.new('Animals • pose the armatures')
    scene.collection.children.link(models)
    rigs=[]
    cols=min(3,len(src));rows=math.ceil(len(src)/cols)
    for i,item in enumerate(src):
        name=item['id']
        forms.make_guides(guides,name,item['measurements'])
        loc=Vector(((i%cols-(cols-1)/2)*3.52,0,((rows-1)/2-i//cols)*3.38))
        rig,coll=build(item,scene,models,loc,material,1)
        animate(rig,item)
        rigs.append(rig)
    scene.frame_set(1)
    camera_data=bpy.data.cameras.new('Portrait')
    cam=bpy.data.objects.new('Portrait',camera_data);scene.collection.objects.link(cam)
    target=Vector((0,0,1.12))
    cam.location=target+Vector((0,-17,3.7))
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    camera_data.type='ORTHO';camera_data.ortho_scale=max(3.63*cols,3.45*rows)
    scene.camera=cam
    scene.world=bpy.data.worlds.new('Softbox')
    scene.world.color=(.82,.82,.82)
    scene.render.engine='BLENDER_WORKBENCH'
    shading=scene.display.shading
    shading.light='FLAT';shading.color_type='VERTEX'
    shading.show_shadows=False;shading.show_cavity=True;shading.cavity_type='WORLD'
    shading.curvature_ridge_factor=.38;shading.curvature_valley_factor=.64
    shading.show_specular_highlight=False
    scene.view_settings.view_transform='Standard'
    scene.view_settings.exposure=0
    scene.render.film_transparent=False
    scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
    scene.render.resolution_x=850 if len(src)==1 else 1700
    scene.render.resolution_y=scene.render.resolution_x
    scene.render.resolution_percentage=100
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type!='VIEW_3D': continue
            space=area.spaces.active
            space.shading.type='SOLID';space.shading.color_type='VERTEX'
            space.shading.light='FLAT';space.shading.show_specular_highlight=False
            space.overlay.show_overlays=False
            space.region_3d.view_perspective='ORTHO'
            space.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
            space.region_3d.view_distance=camera_data.ortho_scale*1.04
            space.region_3d.view_location=target
    cam.hide_set(True)
    bpy.context.view_layer.objects.active=rigs[0]
    rigs[0].select_set(True)
    scene.render.filepath='//'+output.stem+'.png'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(output),compress=True)
    bpy.ops.render.render(write_still=True)
    print('Saved',output,len(rigs),'rigs',flush=True)
if __name__=='__main__':main()

