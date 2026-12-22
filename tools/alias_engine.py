#!/usr/bin/env python3
"""실명판 index.html에서 경기 엔진 함수만 골라 가명판 빌드에 넘긴다.

복사본을 저장소에 두지 않고, 빌드할 때마다 index.html에서 이름으로 찾아 읽는다.
- 타구 판정(bipJudge)과 물리 계산, 기록 계산(wOBA·wRC+·WAR·ERA+)만 가져온다.
- 구장 목록(PARKS)·특성 코드·선수 데이터는 가져오지 않는다.
- 주석은 모두 지운다(실명이 주석에 남아 있을 수 있어서).
- 구장 함수(fence·wallH 등)는 가명 구장 크기로 계산하는 대체 함수를 쓴다.

python3 tools/alias_engine.py  → 엔진 코드를 표준 출력으로 낸다(Node 검사용).
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "index.html"

# 가져올 이름(정의 순서대로). @로 시작하면 그 글자로 시작하는 한 줄을 가져온다.
NAMES = [
    "D2R", "P", "FP", "BASES", "BAL",
    "nearest", "PHY", "@PHY.A=", "phyCd", "spinForLA", "phyFlight", "phyYAt", "PHY_C",
    "phyCell", "phyBat", "ofGround", "ofPick", "postPath", "bipJudge",
    "wobaOf", "lgOf", "bVals", "pVals",
]

# 구장·경기 상태 대체 함수. 가명 구장 크기(m)를 각도 사이로 잇고, 실명판 setPark처럼 경기 좌표로 줄인다.
SHIM = r"""
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
let PARK=null,G=null,LG=null;
const ENGINE_PARK={dims:[99,115.3,122,115.3,99],wall:3.4};
function enginePark(p){const d=p&&p.dims||{};const n=v=>typeof v==='number'&&v>=60&&v<=160?v:null;
  ENGINE_PARK.dims=[n(d.lf)||99,n(d.lcf)||115.3,n(d.cf)||122,n(d.rcf)||115.3,n(d.rf)||99];
  ENGINE_PARK.wall=typeof(p&&p.wall)==='number'&&p.wall>=1&&p.wall<=15?p.wall:3.4;
  const w=p&&p.walls;ENGINE_PARK.walls=Array.isArray(w)&&w.length===5&&w.every(v=>typeof v==='number'&&v>=1&&v<=20)?w:null}
const fenceOld=th=>95+15*Math.cos(th*2*D2R),refReal=th=>99+23*Math.cos(th*2*D2R);
const fence=th=>{const a=clamp(th,-45,45),f=(a+45)/22.5,i=Math.min(3,Math.floor(f)),t=f-i,D=ENGINE_PARK.dims;return (D[i]+(D[i+1]-D[i])*t)*fenceOld(a)/refReal(a)};
const wallH=th=>{const W=ENGINE_PARK.walls;if(!W)return ENGINE_PARK.wall;const f=(clamp(th||0,-45,45)+45)/22.5,i=Math.min(3,Math.floor(f));return W[i]+(W[i+1]-W[i])*(f-i)};
const bnd=th=>{const a=Math.abs(th);return a<=45?fence(th):fence(45*Math.sign(th))-(a-45)*1.2};
const poleH=()=>26;
const bayRF=()=>false;
const rimAt=th=>({r:bnd(th)+13,h:wallH(th)+7.5});
const dsVal=()=>0;
function loadCareer(){return{bat:{},pit:{}}}
const LG_KBO={woba:0.335,rpa:0.121,era:4.55};
"""


def strip_comments(code):
    """문자열 밖의 // 와 /* */ 주석을 지운다."""
    out = []
    i, n = 0, len(code)
    quote = None
    while i < n:
        c = code[i]
        if quote:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(code[i + 1])
                i += 2
                continue
            if c == quote:
                quote = None
            i += 1
            continue
        if c in "'\"`":
            quote = c
            out.append(c)
            i += 1
            continue
        if code.startswith("//", i):
            j = code.find("\n", i)
            i = n if j < 0 else j
            continue
        if code.startswith("/*", i):
            j = code.find("*/", i + 2)
            i = n if j < 0 else j + 2
            continue
        out.append(c)
        i += 1
    return "".join(out)


def statement_end(code, start, is_function):
    """start부터 한 문장이 끝나는 위치를 찾는다(괄호 깊이·문자열·주석 고려)."""
    depth = 0
    quote = None
    i, n = start, len(code)
    seen_body = False
    while i < n:
        c = code[i]
        if quote:
            if c == "\\":
                i += 2
                continue
            if c == quote:
                quote = None
            i += 1
            continue
        if code.startswith("//", i):
            j = code.find("\n", i)
            i = n if j < 0 else j
            continue
        if code.startswith("/*", i):
            j = code.find("*/", i + 2)
            i = n if j < 0 else j + 2
            continue
        if c in "'\"`":
            quote = c
        elif c in "([{":
            depth += 1
            if c == "{":
                seen_body = True
        elif c in ")]}":
            depth -= 1
            if is_function and seen_body and depth == 0 and c == "}":
                return i + 1
        elif depth == 0 and not is_function and c in ";\n":
            return i + 1
        i += 1
    raise ValueError("문장 끝을 찾지 못함")


def find_definition(code, name):
    m = re.search(r"(?m)(?:^|;)[ \t]*(function[ \t]+%s[ \t]*\(|const[ \t]+%s[ \t]*=)" % (re.escape(name), re.escape(name)), code)
    if not m:
        raise ValueError("엔진 함수 없음: " + name)
    start = m.start(1)
    is_function = m.group(1).startswith("function")
    end = statement_end(code, start, is_function)
    text = strip_comments(code[start:end]).strip()
    if not text.endswith((";", "}")):
        text += ";"
    return text


def engine_source(src_text=None):
    if src_text is None:
        src_text = SRC.read_text(encoding="utf-8")
    m = re.search(r"<script>(.*?)</script>", src_text, re.S)
    scripts = re.findall(r"<script(?:\s[^>]*)?>(.*?)</script>", src_text, re.S)
    code = "\n".join(scripts) if scripts else (m.group(1) if m else src_text)
    # Fast season simulation retains its calibrated statistical ground distribution.
    # Direct-play career situations run the live engine; do not use its global field here.
    parts = [SHIM.strip(), 'const NineGround=undefined;']
    for name in NAMES:
        if name.startswith("@"):
            m = re.search(r"(?m)^[ \t]*(%s[^\n]*)$" % re.escape(name[1:]), code)
            if not m:
                raise ValueError("엔진 문장 없음: " + name[1:])
            parts.append(m.group(1).strip())
            continue
        parts.append(find_definition(code, name))
    body = "\n".join(line.rstrip() for line in "\n".join(parts).splitlines())
    # 리그 환경 변수 이름(두 글자 영문)이 실명 금칙어와 겹쳐 가명판에서는 이름만 바꾼다
    body = re.sub(r"(?<![A-Za-z0-9_$])LG(?![A-Za-z0-9_$])", "LGE", body)
    # 가져온 코드에는 한글이 하나도 없어야 한다(주석·특성 이름·실명이 섞이지 않게)
    if re.search("[\uac00-\ud7a3]", body):
        raise ValueError("엔진 코드에 한글이 남음(주석·이름 확인)")
    if "</script" in body.lower():
        raise ValueError("엔진 코드에 </script가 있음")
    exports = "{BAL,bipJudge,bVals,pVals,lgOf,wobaOf,enginePark,setLG:v=>{LGE=v},LG_KBO}"
    return "(function(){'use strict';\n" + body + "\nreturn " + exports + ";\n})()"


if __name__ == "__main__":
    sys.stdout.write(engine_source())
