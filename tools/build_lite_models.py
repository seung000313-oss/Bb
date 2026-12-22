#!/usr/bin/env python3
"""engine/models/body_*.vrm 원본에서 게임용 가벼운 모델(engine/models/lite/)을 만든다.

뼈대·메시 형태는 그대로 두고, 게임이 쓰지 않는 자료(표정 모프, 머리카락, 썸네일, 노멀맵 등)를 빼고
그림을 줄이고 정점 자료를 압축한다. 원본은 바꾸지 않는다. 필요: numpy, Pillow
사용: python3 tools/build_lite_models.py
"""
import io, json, struct
from pathlib import Path
import numpy as np
from PIL import Image

SRC = Path(__file__).resolve().parents[1] / 'engine/models'
DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
SIZE = 512


def convert(path, out):
    raw = path.read_bytes(); n = struct.unpack('<I', raw[12:16])[0]
    g = json.loads(raw[20:20 + n]); blob = raw[28 + n:]; views = g['bufferViews']; accs = g['accessors']

    def view(i):
        v = views[i]; o = v.get('byteOffset', 0); return blob[o:o + v['byteLength']]

    def read(i):
        a = accs[i]; assert 'sparse' not in a and 'byteStride' not in views[a['bufferView']], path
        t = DT[a['componentType']]; c = NC[a['type']]
        return np.frombuffer(view(a['bufferView']), t, a['count'] * c, a.get('byteOffset', 0)).reshape(a['count'], c)

    data = bytearray(); nv, na = [], []

    def put(b, target=None):
        data.extend(b'\0' * (-len(data) % 4)); v = {'buffer': 0, 'byteOffset': len(data), 'byteLength': len(b)}
        if target: v['target'] = target
        data.extend(b); nv.append(v); return len(nv) - 1

    def acc(arr, ctype, kind, target=None, norm=False, bounds=False):
        a = {'bufferView': put(arr.tobytes(), target), 'componentType': ctype, 'count': len(arr), 'type': kind}
        if norm: a['normalized'] = True
        if bounds: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        na.append(a); return len(na) - 1

    for m in g['meshes']:
        m['primitives'] = [p for p in m['primitives'] if 'HAIR' not in g['materials'][p['material']]['name']]
        m.pop('weights', None); m.pop('extras', None)
        base = m['primitives'][0]['attributes']; assert all(p['attributes'] == base for p in m['primitives'])
        idx = [read(p['indices']).ravel() for p in m['primitives']]
        keep = np.unique(np.concatenate(idx)); remap = np.zeros(accs[base['POSITION']]['count'], np.uint16); assert len(keep) < 65536
        remap[keep] = np.arange(len(keep)); get = lambda k: read(base[k])[keep]
        nrm = np.zeros((len(keep), 4), np.int8); nrm[:, :3] = np.round(np.clip(get('NORMAL'), -1, 1) * 127)
        w = get('WEIGHTS_0').astype(np.float64); w = w / w.sum(1, keepdims=True); q = np.floor(w * 255).astype(np.int32)
        q[np.arange(len(q)), w.argmax(1)] += 255 - q.sum(1)   # 합이 정확히 1이 되게
        j = get('JOINTS_0').copy(); j[q == 0] = 0; assert j.max() < 256
        a = {'POSITION': acc(get('POSITION').astype(np.float32), 5126, 'VEC3', 34962, bounds=True), 'TEXCOORD_0': acc(get('TEXCOORD_0').astype(np.float32), 5126, 'VEC2', 34962),
             'JOINTS_0': acc(j.astype(np.uint8), 5121, 'VEC4', 34962), 'WEIGHTS_0': acc(q.astype(np.uint8), 5121, 'VEC4', 34962, norm=True)}
        na.append({'bufferView': put(nrm.tobytes(), 34962), 'componentType': 5120, 'count': len(keep), 'type': 'VEC3', 'normalized': True}); nv[-1]['byteStride'] = 4
        a['NORMAL'] = len(na) - 1
        for p, i in zip(m['primitives'], idx):
            p['attributes'] = dict(a); p['indices'] = acc(remap[i].reshape(-1, 1), 5123, 'SCALAR', 34963); p.pop('targets', None); p.pop('extras', None)
    for s in g['skins']: s['inverseBindMatrices'] = acc(read(s['inverseBindMatrices']), 5126, 'MAT4')

    # 재질: 색·그늘색 그림만 남긴다. 쓰지 않는 재질은 자리를 지키되 그림을 뗀다
    used = {p['material'] for m in g['meshes'] for p in m['primitives']}; tex, ntex, nimg = {}, [], []

    def texture(info, alpha):
        t = g['textures'][info['index']]; key = (t['source'], alpha)
        if key not in tex:
            im = Image.open(io.BytesIO(view(g['images'][t['source']]['bufferView']))); im.thumbnail((SIZE, SIZE), Image.LANCZOS); f = io.BytesIO()
            if alpha: im.convert('RGBA').quantize(128, method=Image.Quantize.FASTOCTREE).save(f, 'PNG', optimize=True)
            else: im.convert('RGB').save(f, 'JPEG', quality=84, optimize=True)
            nimg.append({'bufferView': put(f.getvalue()), 'mimeType': 'image/png' if alpha else 'image/jpeg'})
            ntex.append({'source': len(nimg) - 1, **({'sampler': t['sampler']} if 'sampler' in t else {})}); tex[key] = len(ntex) - 1
        return {'index': tex[key], 'texCoord': 0}

    for i, m in enumerate(g['materials']):
        alpha = m.get('alphaMode', 'OPAQUE') != 'OPAQUE'
        pbr = m.get('pbrMetallicRoughness', {}); mt = m.get('extensions', {}).get('VRMC_materials_mtoon', {})
        for k in ('normalTexture', 'emissiveTexture', 'occlusionTexture'): m.pop(k, None)
        for k in [k for k in mt if k.endswith('Texture') and k != 'shadeMultiplyTexture']: mt.pop(k)
        for d, k in ((pbr, 'baseColorTexture'), (mt, 'shadeMultiplyTexture')):
            if k in d:
                if i in used: d[k] = texture(d[k], alpha)
                else: d.pop(k)
    ext = g['extensions']; ext['VRMC_vrm']['meta'].pop('thumbnailImage', None)
    for k in ('expressions', 'firstPerson'): ext['VRMC_vrm'].pop(k, None)
    ext.pop('VRMC_springBone', None)   # 머리카락·옷 흔들림(머리카락을 숨기므로 쓰지 않는다)
    g['extensionsUsed'] = [e for e in g['extensionsUsed'] if e not in ('VRMC_springBone', 'KHR_texture_transform')] + ['KHR_mesh_quantization']
    g['extensionsRequired'] = ['KHR_mesh_quantization']
    g.update(bufferViews=nv, accessors=na, images=nimg, textures=ntex); data.extend(b'\0' * (-len(data) % 4)); g['buffers'] = [{'byteLength': len(data)}]
    js = json.dumps(g, ensure_ascii=False, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    out.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(data)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(data), b'BIN\0') + bytes(data))
    print(f'{path.name}: {len(raw) / 1e6:.1f}MB -> {out.stat().st_size / 1e6:.2f}MB')


if __name__ == '__main__':
    (SRC / 'lite').mkdir(exist_ok=True)
    for f in sorted(SRC.glob('body_*.vrm')): convert(f, SRC / 'lite' / f.name)
