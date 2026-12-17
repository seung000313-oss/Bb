#!/usr/bin/env python3
"""엑셀 단독 경기판(excel/signature-nine-arcade.xlsm) 만들기.

본게임·선수키우기와 따로 노는 한 경기짜리 엑셀 야구. 저장 기능 없음.
- 겉모습은 '거래처별 실적 분석' 보고서. 투구·타구는 분산형 차트의 계열(입력 추이·결과 추이)로 그려진다.
- 투구: 시나리오 단추(기본안=직구, 변동안=커브, 보수안=체인지업) 고르고 5x5 매트릭스 셀 클릭.
- 타격: 반영률이 100%가 되는 순간 스페이스바(Windows Excel, GetAsyncKeyState).
- VBA 원본: excel/arcade/*.bas|*.cls. 한글 문자열은 U("16진수") 호출로 바꿔 ASCII로만 저장한다
  (시스템 코드 페이지가 달라도 깨지지 않게).
- vbaProject.bin은 Excel 없이 직접 만든다(MS-OVBA 압축 + MS-CFB). 성능 캐시 없이 소스만 넣어서
  Excel이 열 때 다시 컴파일한다.

실행: python3 tools/build_excel_arcade.py
"""
import math
import os
import random
import re
import struct
import sys
import uuid

import xlsxwriter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'excel', 'arcade')
OUT = os.path.join(ROOT, 'excel', 'signature-nine-arcade.xlsm')
BIN = os.path.join(SRC, 'build', 'vbaProject.bin')
BAS_OUT = os.path.join(SRC, 'build', 'Game_import.bas')

MAIN_SHEET = '실적분석'
HELP_SHEET = '작성요령'
DATA_SHEET = '원자료'
SUMMARY_SHEET = '요약'

# --------------------------------------------------------------------------- VBA source

LIT = re.compile(r'"((?:[^"]|"")*)"')


def to_ascii_vba(text):
    """한글이 든 문자열 리터럴을 U("hex")로 바꾸고, 결과가 ASCII인지 확인한다."""
    out = []
    for ln, line in enumerate(text.splitlines(), 1):
        # 주석 앞부분만 문자열 처리(주석은 ASCII여야 함)
        res, i = [], 0
        in_str = False
        code_end = len(line)
        while i < len(line):
            ch = line[i]
            if ch == '"':
                in_str = not in_str
            elif ch == "'" and not in_str:
                code_end = i
                break
            i += 1
        code, comment = line[:code_end], line[code_end:]

        def rep(m):
            raw = m.group(1).replace('""', '"')
            if all(ord(c) < 128 for c in raw):
                return m.group(0)
            hexs = ''.join('%04X' % ord(c) for c in raw)
            return 'U("%s")' % hexs

        code = LIT.sub(rep, code)
        new = code + comment
        bad = [c for c in new if ord(c) > 127]
        if bad:
            sys.exit('non-ASCII left in VBA line %d: %r' % (ln, line))
        out.append(new)
    return '\r\n'.join(out) + '\r\n'


DOC_ATTR = ('Attribute VB_Name = "{name}"\r\n'
            'Attribute VB_Base = "0{{{base}}}"\r\n'
            'Attribute VB_GlobalNameSpace = False\r\n'
            'Attribute VB_Creatable = False\r\n'
            'Attribute VB_PredeclaredId = True\r\n'
            'Attribute VB_Exposed = True\r\n'
            'Attribute VB_TemplateDerived = False\r\n'
            'Attribute VB_Customizable = True\r\n')
WB_BASE = '00020819-0000-0000-C000-000000000046'
WS_BASE = '00020820-0000-0000-C000-000000000046'


def load_modules():
    def read(name):
        with open(os.path.join(SRC, name), encoding='utf-8') as fh:
            return fh.read()
    mods = []
    mods.append(('ThisWorkbook', 'doc', DOC_ATTR.format(name='ThisWorkbook', base=WB_BASE)
                 + to_ascii_vba(read('ThisWorkbook.cls'))))
    for n in (1, 2, 3, 4):
        body = read('Sheet%d.cls' % n)
        mods.append(('Sheet%d' % n, 'doc', DOC_ATTR.format(name='Sheet%d' % n, base=WS_BASE)
                     + (to_ascii_vba(body) if body.strip() else '')))
    game = to_ascii_vba(read('Game.bas'))
    mods.append(('Game', 'std', 'Attribute VB_Name = "Game"\r\n' + game))
    return mods


# --------------------------------------------------------------------------- MS-OVBA compression

def _copy_token_help(diff):
    bit_count = max((diff - 1).bit_length(), 4)
    length_mask = 0xFFFF >> bit_count
    max_len = length_mask + 3
    return bit_count, max_len


def _compress_chunk(data, start, end):
    body = bytearray()
    pos = start
    index = {}   # 3-byte key -> list of positions (within this chunk)

    def remember(p):
        if p + 3 <= end:
            index.setdefault(bytes(data[p:p + 3]), []).append(p)

    while pos < end:
        flag_at = len(body)
        body.append(0)
        flags = 0
        for bit in range(8):
            if pos >= end:
                break
            best_len, best_off = 0, 0
            if pos + 3 <= end:
                _, max_len = _copy_token_help(pos - start) if pos > start else (4, 0)
                cands = index.get(bytes(data[pos:pos + 3]), [])
                for cand in reversed(cands[-256:]):
                    ln = 0
                    while pos + ln < end and data[cand + ln] == data[pos + ln] and ln < max_len:
                        ln += 1
                    if ln > best_len:
                        best_len, best_off = ln, pos - cand
                        if ln >= max_len:
                            break
            if best_len >= 3:
                bit_count, _ = _copy_token_help(pos - start)
                token = ((best_off - 1) << (16 - bit_count)) | (best_len - 3)
                body += struct.pack('<H', token)
                flags |= 1 << bit
                for p in range(pos, pos + best_len):
                    remember(p)
                pos += best_len
            else:
                body.append(data[pos])
                remember(pos)
                pos += 1
        body[flag_at] = flags
    if len(body) > 4096:
        raise ValueError('chunk did not compress')
    header = 0xB000 | ((len(body) + 2 - 3) & 0x0FFF)
    return struct.pack('<H', header) + bytes(body)


def ovba_compress(data):
    out = bytearray(b'\x01')
    pos = 0
    while pos < len(data):
        end = min(pos + 4096, len(data))
        out += _compress_chunk(data, pos, end)
        pos = end
    return bytes(out)


# --------------------------------------------------------------------------- PROJECT stream

def ovba_encrypt(data, project_id, rnd):
    seed = rnd.randrange(256)
    version = 2
    proj_key = sum(project_id.encode('ascii')) & 0xFF
    out = bytearray([seed, seed ^ version, seed ^ proj_key])
    unenc1 = proj_key
    enc1 = seed ^ proj_key
    enc2 = seed ^ version

    def push(b):
        nonlocal unenc1, enc1, enc2
        e = b ^ ((enc2 + unenc1) & 0xFF)
        out.append(e)
        enc2, enc1, unenc1 = enc1, e, b

    for _ in range((seed & 6) // 2):
        push(rnd.randrange(256))
    for b in struct.pack('<I', len(data)):
        push(b)
    for b in data:
        push(b)
    return out.hex().upper()


def ovba_decrypt(hexstr):
    data = bytes.fromhex(hexstr)
    seed, version_enc, proj_key_enc = data[0], data[1], data[2]
    version = seed ^ version_enc
    proj_key = seed ^ proj_key_enc
    unenc1, enc1, enc2 = proj_key, proj_key_enc, version_enc
    pos = 3

    def pull():
        nonlocal unenc1, enc1, enc2, pos
        e = data[pos]
        pos += 1
        b = e ^ ((enc2 + unenc1) & 0xFF)
        enc2, enc1, unenc1 = enc1, e, b
        return b

    for _ in range((seed & 6) // 2):
        pull()
    ln = struct.unpack('<I', bytes(pull() for _ in range(4)))[0]
    return version, bytes(pull() for _ in range(ln))


def project_stream(mods, project_id, rnd):
    lines = ['ID="%s"' % project_id]
    for name, kind, _ in mods:
        if kind == 'doc':
            lines.append('Document=%s/&H00000000' % name)
    for name, kind, _ in mods:
        if kind == 'std':
            lines.append('Module=%s' % name)
    lines += ['Name="VBAProject"', 'HelpContextID="0"', 'VersionCompatible32="393222000"',
              'CMG="%s"' % ovba_encrypt(b'\x00\x00\x00\x00', project_id, rnd),
              'DPB="%s"' % ovba_encrypt(b'\x00', project_id, rnd),
              'GC="%s"' % ovba_encrypt(b'\xff', project_id, rnd),
              '', '[Host Extender Info]',
              '&H00000001={3832D640-CF90-11CF-8E43-00A0C911005A};VBE;&H00000000',
              '', '[Workspace]']
    for name, _, _ in mods:
        lines.append('%s=0, 0, 0, 0, C' % name)
    return ('\r\n'.join(lines) + '\r\n').encode('ascii')


def projectwm_stream(mods):
    out = bytearray()
    for name, _, _ in mods:
        out += name.encode('ascii') + b'\x00' + name.encode('utf-16-le') + b'\x00\x00'
    out += b'\x00\x00'
    return bytes(out)


# --------------------------------------------------------------------------- dir stream

def _rec(rid, payload):
    return struct.pack('<HI', rid, len(payload)) + payload


# Excel adds these itself in every new project; paths are only hints (Excel looks them up by GUID).
REFERENCES = [
    ('VBA', r'*\G{000204EF-0000-0000-C000-000000000046}#4.2#9#'
            r'C:\Program Files\Common Files\Microsoft Shared\VBA\VBA7.1\VBE7.DLL#Visual Basic For Applications'),
    ('Excel', r'*\G{00020813-0000-0000-C000-000000000046}#1.9#0#'
              r'C:\Program Files\Microsoft Office\root\Office16\EXCEL.EXE#Microsoft Excel 16.0 Object Library'),
    ('stdole', r'*\G{00020430-0000-0000-C000-000000000046}#2.0#0#'
               r'C:\Windows\System32\stdole2.tlb#OLE Automation'),
]


def dir_stream(mods, codepage=1252):
    name = b'VBAProject'
    d = bytearray()
    d += _rec(0x0001, struct.pack('<I', 1))            # SYSKIND win32
    d += _rec(0x0002, struct.pack('<I', 0x0409))       # LCID
    d += _rec(0x0014, struct.pack('<I', 0x0409))       # LCIDINVOKE
    d += _rec(0x0003, struct.pack('<H', codepage))     # CODEPAGE
    d += _rec(0x0004, name)                            # NAME
    d += _rec(0x0005, b'') + _rec(0x0040, b'')         # DOCSTRING (+unicode)
    d += _rec(0x0006, b'') + _rec(0x003D, b'')         # HELPFILEPATH 1/2
    d += _rec(0x0007, struct.pack('<I', 0))            # HELPCONTEXT
    d += _rec(0x0008, struct.pack('<I', 0))            # LIBFLAGS
    d += struct.pack('<HIIH', 0x0009, 4, 1, 0)         # VERSION (reserved=4, major, minor)
    d += _rec(0x000C, b'') + _rec(0x003C, b'')         # CONSTANTS (+unicode)
    for rname, libid in REFERENCES:
        d += _rec(0x0016, rname.encode('ascii'))
        d += struct.pack('<HI', 0x003E, len(rname) * 2) + rname.encode('utf-16-le')
        lb = libid.encode('ascii')
        d += struct.pack('<HII', 0x000D, 4 + len(lb) + 6, len(lb)) + lb + struct.pack('<IH', 0, 0)
    d += struct.pack('<HIH', 0x000F, 2, len(mods))     # MODULES count
    d += struct.pack('<HIH', 0x0013, 2, 0xFFFF)        # PROJECTCOOKIE
    for mname, kind, _ in mods:
        a = mname.encode('ascii')
        w = mname.encode('utf-16-le')
        d += _rec(0x0019, a)
        d += _rec(0x0047, w)
        d += _rec(0x001A, a) + _rec(0x0032, w)
        d += _rec(0x001C, b'') + _rec(0x0048, b'')
        d += _rec(0x0031, struct.pack('<I', 0))        # MODULEOFFSET: source starts at 0
        d += _rec(0x001E, struct.pack('<I', 0))
        d += struct.pack('<HIH', 0x002C, 2, 0xFFFF)    # MODULECOOKIE
        d += struct.pack('<HI', 0x0021 if kind == 'std' else 0x0022, 0)
        d += struct.pack('<HI', 0x002B, 0)             # module terminator
    d += struct.pack('<HI', 0x0010, 0)                 # dir terminator
    return bytes(d)


# --------------------------------------------------------------------------- MS-CFB writer (v3)

FREESECT, ENDOFCHAIN, FATSECT, NOSTREAM = 0xFFFFFFFF, 0xFFFFFFFE, 0xFFFFFFFD, 0xFFFFFFFF
SECT = 512
MINI = 64
CUTOFF = 4096


class Node:
    def __init__(self, name, kind, data=b'', children=None):
        self.name, self.kind, self.data = name, kind, data
        self.children = children or []
        self.sid = None
        self.left = self.right = self.child = NOSTREAM
        self.start, self.size = ENDOFCHAIN, 0


def _cfb_key(n):
    return (len(n.name), n.name.upper())


def _bst(nodes):
    if not nodes:
        return NOSTREAM
    nodes = sorted(nodes, key=_cfb_key)
    mid = len(nodes) // 2
    root = nodes[mid]
    root.left = _bst(nodes[:mid])
    root.right = _bst(nodes[mid + 1:])
    return root.sid


def cfb_write(root):
    order = []

    def walk(n):
        n.sid = len(order)
        order.append(n)
        for ch in n.children:
            walk(ch)
    walk(root)
    for n in order:
        if n.kind in (1, 5):
            n.child = _bst(n.children)

    streams = [n for n in order if n.kind == 2]
    big = [n for n in streams if len(n.data) >= CUTOFF]
    small = [n for n in streams if len(n.data) < CUTOFF]

    # mini stream
    mini = bytearray()
    minifat = []
    for n in small:
        n.size = len(n.data)
        if not n.data:
            n.start = ENDOFCHAIN
            continue
        cnt = (len(n.data) + MINI - 1) // MINI
        first = len(mini) // MINI
        n.start = first
        mini += n.data + b'\x00' * (cnt * MINI - len(n.data))
        for k in range(cnt):
            minifat.append(first + k + 1 if k < cnt - 1 else ENDOFCHAIN)

    sectors = []      # list of 512-byte blocks
    fat = []

    def alloc(data):
        cnt = max(1, (len(data) + SECT - 1) // SECT)
        first = len(sectors)
        padded = data + b'\x00' * (cnt * SECT - len(data))
        for k in range(cnt):
            sectors.append(padded[k * SECT:(k + 1) * SECT])
            fat.append(first + k + 1 if k < cnt - 1 else ENDOFCHAIN)
        return first

    for n in big:
        n.size = len(n.data)
        n.start = alloc(n.data)
    if mini:
        root.start = alloc(bytes(mini))
        root.size = len(mini)
    else:
        root.start, root.size = ENDOFCHAIN, 0
    if minifat:
        mf = b''.join(struct.pack('<I', v) for v in minifat)
        mf += struct.pack('<I', FREESECT) * ((-len(minifat)) % 128)
        minifat_first = alloc(mf)
        minifat_count = len(mf) // SECT
    else:
        minifat_first, minifat_count = ENDOFCHAIN, 0

    # directory
    entries = bytearray()
    for n in order:
        nm = n.name.encode('utf-16-le')
        assert len(nm) <= 62
        e = nm + b'\x00' * (64 - len(nm))
        e += struct.pack('<HBB', len(nm) + 2, n.kind, 1)
        e += struct.pack('<III', n.left, n.right, n.child)
        e += b'\x00' * 16 + struct.pack('<I', 0) + b'\x00' * 16
        start = n.start if n.kind != 1 else 0
        size = n.size if n.kind != 1 else 0
        e += struct.pack('<IQ', start, size)
        assert len(e) == 128
        entries += e
    while len(entries) % SECT:
        e = b'\x00' * 64 + struct.pack('<HBB', 0, 0, 0) + struct.pack('<III', NOSTREAM, NOSTREAM, NOSTREAM)
        e += b'\x00' * (128 - len(e))
        entries += e
    dir_first = alloc(bytes(entries))

    # FAT sectors
    n_fat = 1
    while True:
        total = len(sectors) + n_fat
        if (total + 127) // 128 <= n_fat:
            break
        n_fat += 1
    fat_first = len(sectors)
    fat_ids = list(range(fat_first, fat_first + n_fat))
    fat += [FATSECT] * n_fat
    fat += [FREESECT] * (n_fat * 128 - len(fat))
    fat_bytes = b''.join(struct.pack('<I', v) for v in fat)
    for k in range(n_fat):
        sectors.append(fat_bytes[k * SECT:(k + 1) * SECT])
    assert n_fat <= 109

    hdr = bytearray()
    hdr += bytes.fromhex('D0CF11E0A1B11AE1') + b'\x00' * 16
    hdr += struct.pack('<HHHHH', 0x003E, 0x0003, 0xFFFE, 9, 6)
    hdr += b'\x00' * 6
    hdr += struct.pack('<IIIIIIIII', 0, n_fat, dir_first, 0, CUTOFF,
                       minifat_first, minifat_count, ENDOFCHAIN, 0)
    difat = fat_ids + [FREESECT] * (109 - len(fat_ids))
    hdr += b''.join(struct.pack('<I', v) for v in difat)
    assert len(hdr) == 512
    return bytes(hdr) + b''.join(sectors)


def build_vba_project(mods):
    rnd = random.Random(20261217)
    project_id = '{%s}' % str(uuid.UUID(int=rnd.getrandbits(128))).upper()
    vba_children = [Node('_VBA_PROJECT', 2, bytes([0xCC, 0x61, 0xFF, 0xFF, 0x00, 0x00, 0x00])),
                    Node('dir', 2, ovba_compress(dir_stream(mods)))]
    for name, _, src in mods:
        vba_children.append(Node(name, 2, ovba_compress(src.encode('ascii'))))
    root = Node('Root Entry', 5, children=[
        Node('VBA', 1, children=vba_children),
        Node('PROJECT', 2, project_stream(mods, project_id, rnd)),
        Node('PROJECTwm', 2, projectwm_stream(mods)),
    ])
    return cfb_write(root), project_id


# --------------------------------------------------------------------------- workbook

def field_data():
    # 담장(목표선): 홈에서 250pt 반원 호. 파울선은 기준선 계열에 함께 넣는다.
    fence = []
    for deg in range(135, 44, -5):
        a = math.radians(deg)
        fence.append((round(250 * math.cos(a), 2), round(250 * math.sin(a), 2)))
    diamond = [(-176.78, 176.78), (0, 0), (176.78, 176.78), None,
               (0, 0), (80, 80), (0, 160), (-80, 80), (0, 0)]
    # 투수 자리(0,55)는 막대 사람이 대신한다
    fielders = [(0, -12), (75, 105), (35, 145), (-35, 145), (-75, 105),
                (-115, 200), (0, 235), (115, 200)]
    a = math.radians(165)
    bat = [(-9, 3), (round(-9 + 24 * math.cos(a), 2), round(3 + 24 * math.sin(a), 2))]
    return fence, diamond, fielders, bat


def figure_data():
    """막대 사람(타자 왼쪽, 투수 위쪽). 빈칸(None)으로 선을 끊는다. 마지막 점은 투수 손(VBA가 움직임)."""
    pts = [(-28, 13), (-28, -2), None,                 # 타자 몸통
           (-33, -17), (-28, -2), (-23, -17), None,    # 타자 다리
           (-28, 9), (-9, 3), None,                    # 타자 팔 → 방망이 손잡이
           (5, 71), (5, 54), None,                     # 투수 몸통
           (0, 40), (5, 54), (10, 40), None,           # 투수 다리
           (5, 67), (12, 59)]                          # 투수 팔 (W20:X21)
    heads = [(-28, 17), (5, 76)]
    return pts, heads


def stands_data(boost=1.0):
    """담장 밖 관중석: 굵은 짧은 선 19개(밑점, 윗점, 빈칸). VBA Stands와 같은 식."""
    pts = []
    for i in range(19):
        a = math.radians(135 - 5 * i)
        h = (6 + ((i * 7) % 5) * 3) * boost
        pts += [(round(258 * math.cos(a), 2), round(258 * math.sin(a), 2)),
                (round((258 + h) * math.cos(a), 2), round((258 + h) * math.sin(a), 2)), None]
    return pts


def build_workbook(bin_path):
    wb = xlsxwriter.Workbook(OUT, {'default_format_properties': {'font_name': '맑은 고딕', 'font_size': 10}})
    wb.set_vba_name('ThisWorkbook')
    wb.add_vba_project(bin_path)
    wb.set_properties({'title': '2026년 4분기 거래처별 실적 분석', 'author': '영업기획팀',
                       'company': '', 'comments': '내부 검토용'})

    f = lambda **k: wb.add_format(dict({'font_name': '맑은 고딕', 'font_size': 10, 'valign': 'vcenter'}, **k))
    title = f(bold=True, font_size=15)
    sub = f(font_size=9, font_color='#7F7F7F')
    head = f(bold=True, bg_color='#DDEBF7', border=1, border_color='#BFBFBF', align='center')
    headl = f(bold=True, bg_color='#DDEBF7', border=1, border_color='#BFBFBF', align='left')
    cell = f(border=1, border_color='#BFBFBF', align='center')
    total = f(border=1, border_color='#BFBFBF', align='center', bold=True, bg_color='#F2F2F2')
    label = f(bold=True, align='left')
    kpi = f(border=1, border_color='#BFBFBF', align='center', bold=True)
    kpi_g = f(border=1, border_color='#BFBFBF', align='center', bold=True, font_color='#00B050', font_size=12)
    kpi_a = f(border=1, border_color='#BFBFBF', align='center', bold=True, font_color='#C65911', font_size=12)
    kpi_r = f(border=1, border_color='#BFBFBF', align='center', bold=True, font_color='#C00000', font_size=12)
    pct = f(border=1, border_color='#BFBFBF', align='center', bold=True, num_format='0%')
    inp = f(border=1, border_color='#BFBFBF', align='center', bg_color='#FFF2CC', font_color='#0000FF')
    m_in = f(border=1, border_color='#BFBFBF', align='center', bg_color='#DDEBF7', num_format='0.0')
    m_out = f(border=1, border_color='#BFBFBF', align='center', bg_color='#F2F2F2', num_format='0.0')
    note = f(font_size=8.5, font_color='#7F7F7F', text_wrap=True, valign='top')
    comment = f(bold=True, font_size=12, font_color='#1F3864', bg_color='#F2F2F2', border=1,
                border_color='#BFBFBF', text_wrap=True, align='left')
    hint = f(font_size=9.5, text_wrap=True, border=1, border_color='#BFBFBF', align='left')

    # ---- main sheet
    ws = wb.add_worksheet(MAIN_SHEET)
    ws.set_vba_name('Sheet1')
    ws.hide_gridlines(2)
    ws.set_zoom(90)
    ws.set_column('A:A', 2)
    ws.set_column('B:B', 11)
    ws.set_column('C:N', 4.6)
    ws.set_column('O:P', 6)
    ws.set_column('Q:Q', 2)
    ws.set_column('R:R', 10)
    ws.set_column('S:W', 7.5)
    ws.set_column('X:X', 2)
    ws.set_column('Y:Y', 7)
    ws.set_column('Z:Z', 8)
    ws.set_column('AA:AA', 7)
    ws.set_column('AB:AB', 5)
    ws.set_column('AC:AC', 24)
    ws.set_column('AD:AD', 6)
    ws.set_row(0, 24)
    ws.set_landscape()
    ws.set_paper(9)
    ws.fit_to_pages(1, 1)
    ws.print_area('A1:AD34')

    ws.write('B1', '2026년 4분기 거래처별 실적 분석', title)
    ws.write('B2', '영업기획팀 · 내부 검토용 · 단위: 건', sub)
    ws.write('R2', '분석 차수', label)
    ws.write_number('S2', 3, inp)
    ws.write('T2', '차 (1~9)', sub)
    ws.data_validation('S2', {'validate': 'integer', 'criteria': 'between', 'minimum': 1, 'maximum': 9,
                              'error_message': '1~9 사이 정수를 넣으세요.'})

    ws.write('B4', '구분', headl)
    for i in range(12):
        ws.write(3, 2 + i, '%d차' % (i + 1), head)
    ws.write('O4', '실적', head)
    ws.write('P4', '건수', head)
    ws.write('B5', '거래처 A', headl)
    ws.write('B6', '당사', headl)
    for r in (4, 5):
        for c in range(2, 14):
            ws.write_blank(r, c, None, cell)
        ws.write_number(r, 14, 0, total)
        ws.write_number(r, 15, 0, total)

    ws.write('R4', '진행 차수', label)
    ws.merge_range('S4:T4', '1차 상반기', kpi)
    ws.write('R5', '보류', label)
    ws.merge_range('S5:T5', '○○○', kpi_g)
    ws.write('R6', '경고', label)
    ws.merge_range('S6:T6', '○○', kpi_a)
    ws.write('R7', '마감', label)
    ws.merge_range('S7:T7', '○○', kpi_r)
    ws.write('U4', '반영률', label)
    ws.merge_range('V4:W4', 0, pct)
    ws.write('U5', '시나리오', label)
    ws.merge_range('V5:W5', '기본안', kpi)
    ws.write('U6', '방식', label)
    ws.merge_range('V6:W6', '단독 (당사 = 나)', kpi)

    ws.merge_range('R9:W9', '권역별 주간 달성률(%) · 셀 선택 시 시나리오 반영', label)
    ws.write('R10', '권역', headl)
    for i in range(5):
        ws.write(9, 18 + i, '%d주' % (i + 1), head)
    regions = ['수도권', '강원', '충청', '영남', '호남']
    vals = random.Random(4).sample(range(612, 1040), 25)
    for r in range(5):
        ws.write(10 + r, 17, regions[r], headl)
        for c in range(5):
            inner = 1 <= r <= 3 and 1 <= c <= 3
            ws.write_number(10 + r, 18 + c, vals[r * 5 + c] / 10, m_in if inner else m_out)

    ws.write('R17', '시나리오', label)
    ws.insert_button('S17', {'macro': 'PickPitch1', 'caption': '기본안', 'width': 88, 'height': 24})
    ws.insert_button('S17', {'macro': 'PickPitch2', 'caption': '변동안', 'width': 88, 'height': 24, 'x_offset': 98})
    ws.insert_button('S17', {'macro': 'PickPitch3', 'caption': '보수안', 'width': 88, 'height': 24, 'x_offset': 196})
    ws.write('R20', '새 분석', label)
    ws.insert_button('S20', {'macro': 'NewGame1', 'caption': '새 분석 · 단독', 'width': 138, 'height': 24})
    ws.insert_button('S20', {'macro': 'NewGame2', 'caption': '새 분석 · 2인', 'width': 138, 'height': 24,
                             'x_offset': 146})

    ws.write('R23', '분석 코멘트', label)
    ws.merge_range('R24:W26', "매크로를 사용하면 바로 시작합니다. 안 되면 '새 분석' 단추를 누르세요.", comment)
    ws.write('R28', '진행 안내', label)
    ws.merge_range('R29:W30', '당사(나) 입력 차례 · 시나리오를 고르고 매트릭스 셀을 클릭하세요.', hint)
    ws.merge_range('R32:W34', "※ 매트릭스 셀을 선택하면 선택한 시나리오가 반영됩니다. 반영률이 100%가 되는 "
                   "시점에 Space 키로 확정합니다. Esc는 요약 화면 전환. 코드 설명은 '작성요령' 시트를 참고하세요.", note)

    # 처리 이력(타석 기록): 매크로가 맨 위에 새 줄을 넣는다
    ws.write('Y3', '처리 이력 (최근 20건)', label)
    for col, h in zip(['Y', 'Z', 'AA', 'AB', 'AC', 'AD'], ['차수', '구분', '시나리오', '코드', '내용', '지수']):
        ws.write(col + '4', h, head)
    logc = f(border=1, border_color='#BFBFBF', align='center', font_size=9)
    logl = f(border=1, border_color='#BFBFBF', align='left', font_size=9)
    for r in range(4, 24):
        for c in range(24, 30):
            ws.write_blank(r, c, None, logl if c == 28 else logc)

    # ---- help sheet
    hs = wb.add_worksheet(HELP_SHEET)
    hs.set_vba_name('Sheet2')
    hs.hide_gridlines(2)
    hs.set_column('A:A', 2)
    hs.set_column('B:B', 12)
    hs.set_column('C:C', 26)
    hs.set_column('D:D', 54)
    wrap = f(text_wrap=True, valign='top', border=1, border_color='#BFBFBF')
    hs.write('B1', '작성요령 및 코드표', title)
    steps = [
        ('1. 시작', "파일을 열고 위쪽 노란 줄의 '콘텐츠 사용'을 누르면 바로 시작합니다. 빨간 줄로 매크로가 "
                   "차단됐다고 나오면 파일을 닫고, 파일 오른쪽 클릭 → 속성 → '차단 해제' 체크 → 확인 뒤 다시 엽니다."),
        ('2. 단독(1인)', '당사 = 나. 상반기(초)에는 내가 입력(투구)하고, 하반기(말)에는 거래처 자료가 자동으로 '
                       '들어오며(CPU 투구) 나는 Space로 확정(타격)합니다.'),
        ('3. 2인', '입력하는 사람은 마우스로 매트릭스 셀을 클릭하고, 확정하는 사람은 Space를 누릅니다.'),
        ('4. 입력(투구)', "'시나리오'(기본안=직구, 변동안=커브, 보수안=체인지업)를 고른 뒤 5×5 매트릭스 셀을 "
                        '클릭합니다. 가운데 3×3이 스트라이크, 바깥 칸은 볼입니다.'),
        ('5. 확정(타격)', "차트의 파란 '입력 추이' 선이 0점(홈)에 닿아 반영률이 100%가 되는 순간 Space. 빠르면 "
                        '좌측(당겨치기), 늦으면 우측(밀어치기)으로 갑니다. 안 누르면 3×3 안은 경고(스트라이크), '
                        '바깥은 보류(볼)입니다.'),
        ('6. 차수', "'실적분석' 시트 S2 칸에서 이닝 수(1~9)를 정하고 '새 분석'을 누르면 반영됩니다. "
                   '동률이면 12차까지 연장합니다.'),
        ('7. 숨기기', "Esc를 누르면 '요약' 시트로 바뀌고, 다시 Esc를 누르면 돌아옵니다. 숨긴 동안 거래처 자료는 "
                    '들어오지 않습니다.'),
        ('8. 참고', '경기 내용은 저장하지 않습니다. Windows용 Excel 전용입니다(Mac Excel은 Space 확정이 안 됩니다).'),
    ]
    hs.write('B3', '항목', headl)
    hs.merge_range('C3:D3', '내용', headl)
    for i, (k, v) in enumerate(steps):
        hs.set_row(3 + i, 44)
        hs.write(3 + i, 1, k, wrap)
        hs.merge_range(3 + i, 2, 3 + i, 3, v, wrap)
    r0 = 13
    hs.write(r0, 1, '코드', headl)
    hs.write(r0, 2, '표시', headl)
    hs.write(r0, 3, '뜻', headl)
    codes = [('H', '보류', '볼'), ('W', '경고', '스트라이크'), ('FL', '재검토', '파울'),
             ('F1', '보류 4회, 1단계로 이관', '볼넷'), ('R0', '경고 3회, 마감', '삼진'),
             ('R1', '반려', '범타 아웃(땅볼·뜬공·직선타)'), ('R2', '일괄 반려', '병살'),
             ('S1', '1단계 승인', '안타'), ('S2', '2단계 승인', '2루타'), ('S3', '3단계 승인', '3루타'),
             ('S4', '최종 승인', '홈런'),
             ('N차 상반기/하반기', '진행 차수', 'N회 초/말'), ('마감 ●', '마감', '아웃'),
             ('대기 건', '차트 주황 마름모', '주자'), ('실적 / 건수', '표 합계', '득점 / 안타'),
             ('입력 추이 / 결과 추이', '차트 파란 선 / 빨간 선', '투구 / 타구'), ('변동폭', '차트 검은 선', '방망이'),
             ('담당 배치', '차트 회색 막대 사람', '타자 / 투수'), ('목표선', '차트 빨간 점선', '홈런 담장'),
             ('권역 참고', '차트 연한 막대', '관중석 (최종 승인 때 출렁임)'),
             ('처리 이력', '실적분석 오른쪽 표', '타석 기록 (지수 = 타구 거리)')]
    for i, (a, b, c) in enumerate(codes):
        hs.write(r0 + 1 + i, 1, a, cell)
        hs.write(r0 + 1 + i, 2, b, wrap)
        hs.write(r0 + 1 + i, 3, c, wrap)

    # ---- data sheet (chart source, written by the macro)
    ds = wb.add_worksheet(DATA_SHEET)
    ds.set_vba_name('Sheet3')
    ds.write('A1', '차트 원자료 (자동 갱신 · 수정 금지)', label)
    heads = [('B', '목표선 X'), ('C', '목표선 Y'), ('E', '기준선 X'), ('F', '기준선 Y'),
             ('H', '전년 X'), ('I', '전년 Y'), ('K', '대기 X'), ('L', '대기 Y'),
             ('N', '입력 X'), ('O', '입력 Y'), ('Q', '결과 X'), ('R', '결과 Y'),
             ('T', '변동 X'), ('U', '변동 Y'), ('W', '배치 X'), ('X', '배치 Y'),
             ('Z', '담당 X'), ('AA', '담당 Y'), ('AC', '권역 X'), ('AD', '권역 Y')]
    for col, h in heads:
        ds.write(col + '2', h, head)
    fence, diamond, fielders, bat = field_data()
    figure, heads = figure_data()
    stands = stands_data()

    def put(points, col):
        for i, pt in enumerate(points):
            if pt is not None:
                ds.write_number(2 + i, col, pt[0])
                ds.write_number(2 + i, col + 1, pt[1])

    put(fence, 1)
    put(diamond, 4)
    put(fielders, 7)
    put(bat, 19)
    put(figure, 22)
    put(heads, 25)
    put(stands, 28)
    assert len(figure) == 19 and len(stands) == 57   # W3:X21, AC3:AD59 (VBA 상수와 맞춤)

    q = "='%s'!" % DATA_SHEET

    def rng(c1, r1, r2):
        return "%s$%s$%d:$%s$%d" % (q, c1, r1, c1, r2)

    chart = wb.add_chart({'type': 'scatter', 'subtype': 'straight_with_markers'})
    nf = len(fence)

    def series(name, xc, yc, r1, r2, line=None, marker=None):
        s = {'name': name, 'categories': rng(xc, r1, r2), 'values': rng(yc, r1, r2)}
        s['line'] = line or {'none': True}
        s['marker'] = marker or {'type': 'none'}
        chart.add_series(s)

    series('권역 참고', 'AC', 'AD', 3, 59, line={'color': '#D6DCE4', 'width': 13})
    labels = [{'delete': True}] * nf
    labels[nf // 2] = {'value': '목표 250'}
    chart.add_series({'name': '목표선', 'categories': rng('B', 3, 2 + nf), 'values': rng('C', 3, 2 + nf),
                      'line': {'color': '#E04B4B', 'width': 1.5, 'dash_type': 'dash'}, 'marker': {'type': 'none'},
                      'data_labels': {'value': True, 'custom': labels, 'position': 'above',
                                      'font': {'size': 8, 'color': '#C00000', 'bold': True}}})
    series('기준선', 'E', 'F', 3, 11, line={'color': '#BFBFBF', 'width': 1})
    series('전년 평균', 'H', 'I', 3, 10, marker={'type': 'circle', 'size': 5,
                                               'fill': {'color': '#A5A5A5'}, 'border': {'color': '#7F7F7F'}})
    series('대기 건', 'K', 'L', 3, 5, marker={'type': 'diamond', 'size': 9,
                                            'fill': {'color': '#ED7D31'}, 'border': {'color': '#C55A11'}})
    series('입력 추이', 'N', 'O', 3, 22, line={'color': '#4472C4', 'width': 1.75},
           marker={'type': 'circle', 'size': 4, 'fill': {'color': '#4472C4'}, 'border': {'color': '#2F5597'}})
    series('결과 추이', 'Q', 'R', 3, 26, line={'color': '#C00000', 'width': 2},
           marker={'type': 'circle', 'size': 4, 'fill': {'color': '#C00000'}, 'border': {'color': '#C00000'}})
    series('변동폭', 'T', 'U', 3, 4, line={'color': '#404040', 'width': 2.75})
    series('담당 배치', 'W', 'X', 3, 21, line={'color': '#595959', 'width': 2})
    series('담당', 'Z', 'AA', 3, 4, marker={'type': 'circle', 'size': 9,
                                         'fill': {'color': '#595959'}, 'border': {'color': '#404040'}})
    chart.set_title({'name': '주간 추이 분석 (권역 통합)', 'name_font': {'size': 12, 'bold': True}})
    grid = {'visible': True, 'line': {'color': '#E7E6E6'}}
    chart.set_x_axis({'min': -215, 'max': 215, 'major_unit': 50, 'name': '편차(pt)', 'crossing': 'min',
                      'major_gridlines': grid, 'num_font': {'size': 8}, 'name_font': {'size': 9}})
    chart.set_y_axis({'min': -20, 'max': 300, 'major_unit': 50, 'name': '누적 지수', 'crossing': 'min',
                      'major_gridlines': grid, 'num_font': {'size': 8}, 'name_font': {'size': 9}})
    # 막대 사람·관중석은 범례에서 뺀다 (계열 순서: 0 권역 참고 … 8 담당 배치, 9 담당)
    chart.set_legend({'position': 'bottom', 'font': {'size': 8}, 'delete_series': [0, 8, 9]})
    chart.show_blanks_as('gap')
    chart.set_size({'width': 610, 'height': 470})
    ws.insert_chart('B8', chart, {'x_offset': 0, 'y_offset': 6})

    # ---- summary sheet (Esc로 바꾸는 평범한 보고 화면)
    ss = wb.add_worksheet(SUMMARY_SHEET)
    ss.set_vba_name('Sheet4')
    ss.hide_gridlines(2)
    ss.fit_to_pages(1, 1)
    ss.set_column('A:A', 2)
    ss.set_column('B:B', 12)
    ss.set_column('C:G', 12)
    num = f(border=1, border_color='#BFBFBF', num_format='#,##0')
    numt = f(border=1, border_color='#BFBFBF', num_format='#,##0', bold=True, bg_color='#F2F2F2')
    pc = f(border=1, border_color='#BFBFBF', num_format='0.0%')
    ss.write('B1', '2026년 4분기 권역별 실적 요약', title)
    ss.write('B2', '영업기획팀 · 단위: 백만 원 · 10~12월 마감 기준', sub)
    for i, h in enumerate(['권역', '10월', '11월', '12월', '합계', '전년 대비']):
        ss.write(3, 1 + i, h, head)
    rr = random.Random(11)
    for r, name in enumerate(['수도권', '강원', '충청', '영남', '호남', '제주']):
        row = 4 + r
        ss.write(row, 1, name, headl)
        for c in range(3):
            ss.write_number(row, 2 + c, rr.randint(180, 940), num)
        ss.write_formula(row, 5, '=SUM(C%d:E%d)' % (row + 1, row + 1), numt)
        ss.write_number(row, 6, round(rr.uniform(-0.06, 0.14), 3), pc)
    ss.write(10, 1, '합계', headl)
    for c in range(2, 6):
        col = chr(ord('A') + c)
        ss.write_formula(10, c, '=SUM(%s5:%s10)' % (col, col), numt)
    ss.write_blank(10, 6, None, pc)
    ss.write('B13', '※ 12월은 가마감 수치이며 1월 둘째 주에 확정됩니다.', sub)

    ws.activate()
    ws.set_first_sheet()
    wb.close()


def main():
    os.makedirs(os.path.dirname(BIN), exist_ok=True)
    mods = load_modules()
    data, pid = build_vba_project(mods)
    with open(BIN, 'wb') as fh:
        fh.write(data)
    # fallback: the same module as a plain .bas (ASCII) for manual import
    with open(BAS_OUT, 'w', encoding='ascii', newline='') as fh:
        fh.write(dict((m[0], m[2]) for m in mods)['Game'])
    build_workbook(BIN)
    print('wrote', os.path.relpath(OUT, ROOT), 'vbaProject.bin', len(data), 'bytes', pid)


if __name__ == '__main__':
    main()
