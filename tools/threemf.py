"""Read a 3MF file's meshes, for overlays of printed parts. Needs only numpy and the standard library.

    read(path) -> [(name, vertices, triangles), ...]    every mesh the file's build places, in millimetres

A 3MF is a zip holding 3D/3dmodel.model: objects with vertices and triangles, objects built from other objects
(components, which may live in another .model file in the same zip), and build items with transforms.
"""
import os, posixpath, zipfile
from xml.etree import ElementTree as ET
import numpy as np

UNITS = {'micron': 0.001, 'millimeter': 1.0, 'centimeter': 10.0, 'inch': 25.4, 'foot': 304.8, 'meter': 1000.0}
PATH_ATTR = '{http://schemas.microsoft.com/3dmanufacturing/production/2015/06}path'


def _matrix(text):
    """A 3MF transform ("m00 m01 m02 m10 ... m32", for row vectors) as a 4 x 4 that multiplies [x y z 1] from the right."""
    m = np.eye(4)
    if text: m[:, :3] = np.array(text.split(), float).reshape(4, 3)
    return m


def _root_model(z):
    try:
        for r in ET.fromstring(z.read('_rels/.rels')):
            if r.get('Type', '').endswith('/3dmodel'): return r.get('Target').lstrip('/')
    except KeyError:
        pass
    return '3D/3dmodel.model'


def _parse(z, part, cache):
    """One .model part: its unit, its objects {id: {name, v, t, c}}, and its build items."""
    if part in cache: return cache[part]
    objects, build, cur, unit = {}, [], None, 1.0
    with z.open(part) as f:
        for event, el in ET.iterparse(f, events=('start', 'end')):
            tag = el.tag.rsplit('}', 1)[-1]
            if event == 'start':
                if tag == 'model': unit = UNITS.get(el.get('unit', 'millimeter'), 1.0)
                elif tag == 'object': cur = objects[el.get('id')] = {'name': el.get('name'), 'v': [], 't': [], 'c': []}
                continue
            if tag == 'vertex': cur['v'].append((float(el.get('x')), float(el.get('y')), float(el.get('z'))))
            elif tag == 'triangle': cur['t'].append((int(el.get('v1')), int(el.get('v2')), int(el.get('v3'))))
            elif tag == 'component': cur['c'].append(((el.get(PATH_ATTR) or '').lstrip('/') or part, el.get('objectid'), _matrix(el.get('transform'))))
            elif tag == 'item': build.append((el.get(PATH_ATTR, '').lstrip('/') or part, el.get('objectid'), _matrix(el.get('transform'))))
            el.clear() if tag in ('vertex', 'triangle') else None
    cache[part] = (unit, objects, build); return cache[part]


def read(path):
    """Every mesh the file's build places, as (name, vertices in millimetres, triangles)."""
    out, cache = [], {}
    stem = os.path.splitext(os.path.basename(path))[0]
    with zipfile.ZipFile(path) as z:
        root = _root_model(z); unit, _, build = _parse(z, root, cache)

        def place(part, oid, M, name, depth=0):
            if depth > 16: raise ValueError('components nest too deep')
            u, objects, _ = _parse(z, posixpath.normpath(part), cache); o = objects[oid]; name = o['name'] or name
            if o['v']:
                v = np.c_[np.array(o['v']) * u, np.ones(len(o['v']))] @ M
                out.append((name, v[:, :3], np.array(o['t'], int)))
            for p, cid, C in o['c']: place(p, cid, C @ M, name, depth + 1)

        for part, oid, M in build:
            M = M.copy(); M[3, :3] *= unit                                   # a build item's offset is in the root model's unit
            place(part, oid, M, stem)
    return out


if __name__ == '__main__':
    import sys
    for n, v, t in read(sys.argv[1]): print(f'{n}: {len(v)} vertices, {len(t)} triangles, from {v.min(0).round(2)} to {v.max(0).round(2)} mm')
