"""Read the nine editable guide collections in an open PawCoup .blend.
Without an argument, print a summary and leave the project untouched.
Pass -- path/to/forms.js to write measured proportions and colours.
"""
from pathlib import Path
import math, sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import forms

profiles = {key:forms.from_guides(key) for key in forms.DESIGNS}
for key,record in profiles.items():
    for field in forms.KEYS:
        dims=record[field]
        if len(dims)!=3 or not all(math.isfinite(d) for d in dims):
            raise ValueError((key,field,dims))
        if field!='ear' and min(dims)<=0:
            raise ValueError((key,field,'Use positive dimensions'))
    print(key,record['head'],record['body'],record['ear'],record['fur'])
if '--' in sys.argv:
    path=Path(sys.argv[sys.argv.index('--')+1]).resolve()
    if path.suffix.lower()!='.js':raise ValueError('Expected a .js output path')
    forms.export(path,profiles)
    print('Exported',path)
