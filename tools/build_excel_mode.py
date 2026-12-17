#!/usr/bin/env python3
"""엑셀 파일판(excel/signature-nine.xlsx) 만들기.

매크로 없이 수식과 드롭다운만으로 진행한다. 데스크톱 Excel·모바일 Excel·매크로 차단 환경에서도 열린다.
- 실적_2026: 9회 한 경기(당사=내 팀이 말 공격, 거래처 A=CPU 초 공격). '구분' 칸에서 작전을 고르면 한 타석씩 진행.
- 인사평가: 선수키우기 간이판. 연차마다 '개발 영역'을 고르면 능력치·기록·연봉이 쌓인다.
- 코드표: 진행 방법, 코드 뜻, 작전별 확률(파란 글씨는 바꿔도 됨).
난수는 RAND 대신 '시드'와 행 번호로 계산해서, 다시 계산해도 결과가 바뀌지 않는다.
실행: python3 tools/build_excel_mode.py  (이후 LibreOffice로 수식 값 저장: xlsx 스킬 recalc.py)
"""
import os
import sys

from openpyxl import Workbook
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'excel', 'signature-nine.xlsx')

FONT = '맑은 고딕'
F = Font(name=FONT, size=10)
FB = Font(name=FONT, size=10, bold=True)
FT = Font(name=FONT, size=13, bold=True)
FS = Font(name=FONT, size=9, color='666666')
FBLUE = Font(name=FONT, size=10, color='0000FF')
HEAD = PatternFill('solid', fgColor='DDEBF7')
INPUT = PatternFill('solid', fgColor='FFF2CC')
TOTAL = PatternFill('solid', fgColor='F2F2F2')
THIN = Side(style='thin', color='BFBFBF')
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
CENTER = Alignment(horizontal='center', vertical='center')
LEFT = Alignment(horizontal='left', vertical='center')

# 작전(입력값) → 뜻. 화면에는 업무 용어만 보이게.
CHOICES = [('증액', '강공'), ('유지', '밀어치기'), ('조정', '번트'), ('보류', '기다리기')]
# 결과 코드 → 뜻
RESULTS = [('S4', '홈런'), ('S2', '2루타'), ('S1', '안타'), ('F1', '볼넷'), ('R0', '삼진'),
           ('T1', '희생번트(주자 한 베이스씩 진루, 타자 아웃)'), ('R1', '범타 아웃(주자 그대로)')]
# 작전별 확률: S4 S2 S1 F1 R0 T1 (나머지는 R1). 추정값, 코드표에서 바꿀 수 있음.
PROBS = {'증액': (0.06, 0.07, 0.14, 0.07, 0.26, 0.0),
         '유지': (0.02, 0.06, 0.21, 0.08, 0.13, 0.0),
         '조정': (0.0, 0.0, 0.10, 0.0, 0.05, 0.70),
         '보류': (0.0, 0.0, 0.04, 0.32, 0.34, 0.0)}
CODES = ['S4', 'S2', 'S1', 'F1', 'R0', 'T1']
FOCUS = [('정확도', '컨택'), ('생산성', '파워'), ('기동성', '주력'), ('품질', '수비'), ('휴가', '휴식(부상 없음, 전 능력 +1)')]

FIRST, LAST = 10, 129          # 경기 타석 행
SEASONS = 15
P_ROW0 = 26                    # 코드표 확률 표 첫 행


def rnd(seed, n, salt=0):
    """시드·행 번호로 만드는 0~1 난수(엑셀 수식). 정수 계산이라 Excel과 LibreOffice 값이 같다."""
    x = 'MOD(((%s+%s*7919+%d)^2*31+%s*977+%s*13),99991)' % (seed, n, salt, n, seed)
    return 'MOD(%s^2*17+%s*1013+%s*7,99989)/99989' % (x, x, n)


def style_range(ws, ref, font=F, fill=None, align=CENTER, border=BOX):
    for row in ws[ref]:
        for c in row:
            c.font = font
            if fill:
                c.fill = fill
            c.alignment = align
            if border:
                c.border = border


def legend(wb):
    ws = wb.create_sheet('코드표')
    ws.sheet_properties.tabColor = '808080'
    ws['A1'] = '코드표 및 작성 기준'
    ws['A1'].font = FT
    lines = [
        ('실적_2026 시트 (경기)', ''),
        ('1', '노란 칸 B3(시드)에 아무 숫자(0~999999)를 넣으면 새 경기예요. 상대 득점과 타석 결과가 시드로 정해져요.'),
        ('2', '표의 노란 줄 E열(구분)에서 작전을 고르면 그 타석 결과가 나오고 다음 줄이 노란색이 돼요.'),
        ('3', '9회까지 하거나 9회 말에 앞서면 마감(경기 끝)이에요. 위쪽 표가 점수판(M01~M09 = 1~9회)이에요.'),
        ('4', '다시 하려면 E10:E129를 지우고(Delete) 시드를 바꾸세요. 같은 시드·같은 선택이면 결과도 같아요.'),
        ('인사평가 시트 (선수키우기 간이판)', ''),
        ('5', '노란 칸 C7부터 연차마다 개발 영역을 고르면 능력치·기록·보상(연봉)이 계산돼요. 시드는 C3.'),
        ('6', '나이에 따라 성장이 달라요(26세까지 크게, 31세부터 하락). 휴가 외에는 연차마다 8% 확률로 부상.'),
    ]
    r = 3
    for a, b in lines:
        ws.cell(r, 1, a).font = FB if not b else F
        ws.cell(r, 2, b).font = F
        r += 1
    r += 1
    ws.cell(r, 1, '구분(작전)').font = FB
    ws.cell(r, 2, '뜻').font = FB
    style_range(ws, 'A%d:B%d' % (r, r), FB, HEAD)
    for k, v in CHOICES + FOCUS:
        r += 1
        ws.cell(r, 1, k)
        ws.cell(r, 2, v)
        style_range(ws, 'A%d:B%d' % (r, r), F, None, LEFT)
    # 결과 코드는 오른쪽에
    ws['D12'] = '결과 코드'
    ws['E12'] = '뜻'
    style_range(ws, 'D12:E12', FB, HEAD)
    for i, (k, v) in enumerate(RESULTS):
        ws.cell(13 + i, 4, k)
        ws.cell(13 + i, 5, v)
        style_range(ws, 'D%d:E%d' % (13 + i, 13 + i), F, None, LEFT)

    # 확률 표(수식이 참조). 파란 글씨는 바꿔도 되는 값.
    h = P_ROW0 - 1
    ws.cell(h - 1, 1, '작전별 결과 확률 (파란 글씨는 수정 가능, 자비스 추정값)').font = FB
    heads = ['구분'] + CODES + ['R1(나머지)'] + ['누적 ' + c for c in CODES]
    for j, t in enumerate(heads):
        ws.cell(h, 1 + j, t)
    style_range(ws, 'A%d:%s%d' % (h, get_column_letter(len(heads)), h), FB, HEAD)
    for i, (k, _) in enumerate(CHOICES):
        row = P_ROW0 + i
        ws.cell(row, 1, k)
        for j, p in enumerate(PROBS[k]):
            ws.cell(row, 2 + j, p)
        ws.cell(row, 8, '=1-SUM(B%d:G%d)' % (row, row))
        for j in range(6):                       # 누적 임계값 I~N
            col = get_column_letter(9 + j)
            ws['%s%d' % (col, row)] = '=SUM($B%d:%s%d)' % (row, get_column_letter(2 + j), row)
        style_range(ws, 'A%d:N%d' % (row, row))
        for j in range(6):
            ws.cell(row, 2 + j).font = FBLUE
        for j in range(2, 15):
            ws.cell(row, j).number_format = '0%'
    r = P_ROW0 + len(CHOICES) + 1
    ws.cell(r, 1, '상대(거래처 A) 회당 득점 확률: 0점 68%, 1점 18%, 2점 8%, 3점 4%, 4점 2% (자비스 추정값)').font = FS
    ws.cell(r + 1, 1, '엑셀판에 없는 것: 3D 화면, 투구·타격 조작, 특성, 드래프트, 온라인 대전, 주식, 계정 저장. 본게임 저장과 연결되지 않아요.').font = FS
    ws.column_dimensions['A'].width = 16
    ws.column_dimensions['B'].width = 14
    for c in 'CDEFGHIJKLMN':
        ws.column_dimensions[c].width = 10
    ws.column_dimensions['E'].width = 12
    return ws


def game(wb):
    ws = wb.active
    ws.title = '실적_2026'
    ws.sheet_properties.tabColor = '217346'
    ws['A1'] = '2026년 거래처별 월간 실적 집계'
    ws['A1'].font = FT
    ws['A2'] = '작성: 영업관리팀 · 단위: 건 · 노란 칸만 입력'
    ws['A2'].font = FS
    ws['A3'] = '시드'
    ws['B3'] = 2026
    ws['D3'] = '상태'
    style_range(ws, 'A3:A3', FB, HEAD)
    style_range(ws, 'B3:B3', FBLUE, INPUT)
    style_range(ws, 'D3:D3', FB, HEAD)
    ws.merge_cells('E3:M3')
    ws['E3'].font = FB
    ws['E3'].alignment = LEFT

    # 진행 보조값(숨김 열 T): 입력 수, 다음 행 상태
    ws['T3'] = '=COUNTA($E$%d:$E$%d)' % (FIRST, LAST)                                  # 입력한 타석 수
    ws['T4'] = '=IF($T$3>=%d,TRUE,INDEX($R$%d:$R$%d,$T$3+1)<>1)' % (LAST - FIRST + 1, FIRST, LAST)  # 마감 여부
    ws['T5'] = '=IF($T$4,10,INDEX($B$%d:$B$%d,$T$3+1))' % (FIRST, LAST)                 # 점수판 표시 회
    ws['T6'] = '=IF($T$4,"",INDEX($C$%d:$C$%d,$T$3+1))' % (FIRST, LAST)                 # 다음 타석 아웃
    ws['T7'] = '=IF($T$4,"",INDEX($D$%d:$D$%d,$T$3+1))' % (FIRST, LAST)                 # 다음 타석 주자
    ws['E3'] = ('=IF($T$4,"마감 | 거래처 A "&$K$5&" : "&$K$6&" 당사 | "&IF($K$6>$K$5,"목표 달성",IF($K$6<$K$5,"목표 미달","동률")),'
                '"진행 M"&TEXT($T$5,"00")&" | 차감 "&$T$6&" | 대기 "&$T$7&" | 현황 "&$K$5&" : "&$K$6)')

    # 점수판
    ws['A4'] = '구분'
    for n in range(1, 10):
        ws.cell(4, 1 + n, 'M%02d' % n)
    ws['K4'] = '합계'
    ws['A5'] = '거래처 A'
    ws['A6'] = '당사'
    ws['A7'] = '(배정)'
    for n in range(1, 10):
        col = get_column_letter(1 + n)
        r = rnd('$B$3', n, 5003)
        ws['%s7' % col] = '=IF(%s<0.68,0,IF(%s<0.86,1,IF(%s<0.94,2,IF(%s<0.98,3,4))))' % (r, r, r, r)
        ws['%s5' % col] = '=IF($T$5>=%d,%s7,"")' % (n, col)
        ws['%s6' % col] = '=IF($T$5>=%d,SUMIF($B$%d:$B$%d,%d,$H$%d:$H$%d),"")' % (n, FIRST, LAST, n, FIRST, LAST)
    ws['K5'] = '=SUM(B7:J7)'          # 상대 9회 총점(끝내기 판정에 씀)
    ws['K6'] = '=SUM(B6:J6)'
    style_range(ws, 'A4:K4', FB, HEAD)
    style_range(ws, 'A5:K6')
    style_range(ws, 'K5:K6', FB, TOTAL)
    style_range(ws, 'A7:K7', FS, None, CENTER, None)
    ws.row_dimensions[7].hidden = True
    ws['K5'] = '=IF($T$4,SUM(B7:J7),SUM(B5:J5))'   # 진행 중에는 공개된 회만
    ws['K7'] = '=SUM(B7:J7)'

    # 타석 표
    heads = ['No.', '월', '차감', '대기', '구분', '검증', '코드', '실적', '차감후', '', '', '', '대기후', '', '', '', '누계', '유효', '원코드']
    for j, t in enumerate(heads):
        ws.cell(9, 1 + j, t)
    style_range(ws, 'A9:M9', FB, HEAD)
    style_range(ws, 'Q9:Q9', FB, HEAD)
    th = lambda col, row: 'INDEX(코드표!$%s$%d:$%s$%d,MATCH($E%d,코드표!$A$%d:$A$%d,0))' % (
        col, P_ROW0, col, P_ROW0 + 3, row, P_ROW0, P_ROW0 + 3)
    for row in range(FIRST, LAST + 1):
        p = row - 1
        ws['A%d' % row] = row - FIRST + 1
        if row == FIRST:
            ws['B%d' % row] = 1
            ws['C%d' % row] = 0
            for c in 'NOP':
                ws['%s%d' % (c, row)] = 0
            ws['R%d' % row] = 1
        else:
            ok = 'AND($E%d<>"",$R%d=1)' % (p, p)
            ws['B%d' % row] = '=IF(%s,IF($I%d>=3,$B%d+1,$B%d),"")' % (ok, p, p, p)
            ws['C%d' % row] = '=IF(%s,IF($I%d>=3,0,$I%d),"")' % (ok, p, p)
            for c, src in zip('NOP', 'JKL'):
                ws['%s%d' % (c, row)] = '=IF(%s,IF($I%d>=3,0,$%s%d),"")' % (ok, p, src, p)
            # 9회를 넘기거나 9회 말 시작 전/도중에 앞서면 마감
            ws['R%d' % row] = '=IF($B%d="",0,IF(OR($B%d>9,AND($B%d=9,$Q%d>$K$7)),0,1))' % (row, row, row, p)
        ws['D%d' % row] = '=IF($B%d="","",IF($N%d+$O%d+$P%d=0,"-",IF($N%d=1,"1","")&IF($O%d=1,"2","")&IF($P%d=1,"3","")))' % (
            (row,) * 7)
        ws['F%d' % row] = '=IF($R%d=1,%s,"")' % (row, rnd('$B$3', '$A%d' % row))
        ws['S%d' % row] = ('=IF(OR($R%d<>1,$E%d=""),"",IF($F%d<%s,"S4",IF($F%d<%s,"S2",IF($F%d<%s,"S1",'
                           'IF($F%d<%s,"F1",IF($F%d<%s,"R0",IF($F%d<%s,"T1","R1")))))))') % (
            row, row, row, th('I', row), row, th('J', row), row, th('K', row), row, th('L', row),
            row, th('M', row), row, th('N', row))
        ws['G%d' % row] = '=IF($S%d="","",IF(AND($S%d="T1",$N%d+$O%d+$P%d=0),"R1",$S%d))' % ((row,) * 6)
        g, n1, n2, n3 = '$G%d' % row, '$N%d' % row, '$O%d' % row, '$P%d' % row
        ws['I%d' % row] = '=IF(%s="","",$C%d+IF(OR(%s="R0",%s="R1",%s="T1"),1,0))' % (g, row, g, g, g)
        ws['H%d' % row] = ('=IF(%s="","",IF($I%d>=3,0,IF(%s="S4",1+%s+%s+%s,IF(%s="S2",%s+%s,IF(OR(%s="S1",%s="T1"),%s,'
                           'IF(%s="F1",%s*%s*%s,0))))))') % (g, row, g, n1, n2, n3, g, n2, n3, g, g, n3, g, n1, n2, n3)
        # 주자 이동
        ws['J%d' % row] = '=IF(%s="","",IF(OR(%s="S1",%s="F1"),1,IF(OR(%s="S4",%s="S2",%s="T1"),0,%s)))' % (g, g, g, g, g, g, n1)
        ws['K%d' % row] = ('=IF(%s="","",IF(%s="S2",1,IF(OR(%s="S1",%s="T1"),%s,IF(%s="F1",IF(%s=1,1,%s),'
                           'IF(%s="S4",0,%s)))))') % (g, g, g, g, n1, g, n1, n2, g, n2)
        ws['L%d' % row] = ('=IF(%s="","",IF(%s="S2",%s,IF(OR(%s="S1",%s="T1"),%s,IF(%s="F1",IF(AND(%s=1,%s=1),1,%s),'
                           'IF(%s="S4",0,%s)))))') % (g, g, n1, g, g, n2, g, n1, n2, n3, g, n3)
        ws['M%d' % row] = '=IF(%s="","",IF($I%d>=3,"-",IF($J%d+$K%d+$L%d=0,"-",IF($J%d=1,"1","")&IF($K%d=1,"2","")&IF($L%d=1,"3",""))))' % (
            g, row, row, row, row, row, row, row)
        ws['Q%d' % row] = '=IF(%s="","",%s$H%d)' % (g, '' if row == FIRST else 'IF($Q%d="",0,$Q%d)+' % (p, p), row)
        style_range(ws, 'A%d:M%d' % (row, row))
        style_range(ws, 'Q%d:Q%d' % (row, row))
        ws['E%d' % row].fill = INPUT
        ws['F%d' % row].number_format = '0.000'
    for c in 'FJKLNOPRST':
        ws.column_dimensions[c].hidden = True
    widths = {'A': 7, 'B': 6, 'C': 6, 'D': 7, 'E': 9, 'G': 7, 'H': 7, 'I': 7, 'M': 8, 'Q': 7}
    for c, w in widths.items():
        ws.column_dimensions[c].width = w
    for n in range(2, 12):
        col = get_column_letter(n)
        if col not in widths:
            ws.column_dimensions[col].width = max(ws.column_dimensions[col].width or 0, 7)

    dv = DataValidation(type='list', formula1='"%s"' % ','.join(k for k, _ in CHOICES), allow_blank=True,
                        showErrorMessage=True, errorTitle='입력 오류', error='목록에서 고르세요.')
    ws.add_data_validation(dv)
    dv.add('E%d:E%d' % (FIRST, LAST))
    seed_dv = DataValidation(type='whole', operator='between', formula1='0', formula2='999999',
                             showErrorMessage=True, error='0~999999 사이 정수')
    ws.add_data_validation(seed_dv)
    seed_dv.add('B3')
    # 다음에 입력할 줄 강조
    ws.conditional_formatting.add('A%d:M%d' % (FIRST, LAST), FormulaRule(
        formula=['AND(ROW()=%d+$T$3,$R%d=1)' % (FIRST, FIRST)], fill=PatternFill('solid', fgColor='FFE699')))
    ws.freeze_panes = 'A10'
    return ws


def career(wb):
    ws = wb.create_sheet('인사평가')
    ws.sheet_properties.tabColor = '2F5597'
    ws['A1'] = '2026 인사평가 · 역량 개발 추적표'
    ws['A1'].font = FT
    ws['A2'] = '노란 칸만 입력 · 개발 영역은 목록에서 선택'
    ws['A2'].font = FS
    ws['A3'], ws['C3'] = '시드', 77
    ws['E3'], ws['G3'] = '평가 등급', '=IF(MAX(H7:H21)=0,"",IF(MAX(H7:H21)>=90,"S",IF(MAX(H7:H21)>=80,"A",IF(MAX(H7:H21)>=70,"B","C"))))'
    ws['A4'], ws['C4'] = '누적 수주', '=SUM(J7:J21)'
    ws['E4'], ws['G4'] = '누적 신규', '=SUM(K7:K21)'
    ws['I4'], ws['K4'] = '누적 보상', '=SUM(L7:L21)'
    ws['I3'], ws['K3'] = '최고 종합', '=MAX(H5:H21)'
    for ref in ('A3:B3', 'E3:F3', 'A4:B4', 'E4:F4', 'I4:J4', 'I3:J3'):
        ws.merge_cells(ref)
        style_range(ws, ref, FB, HEAD)
    style_range(ws, 'C3:C3', FBLUE, INPUT)
    for ref in ('G3', 'C4', 'G4', 'K4', 'K3'):
        style_range(ws, '%s:%s' % (ref, ref), FB, TOTAL)
    ws['K4'].number_format = '#,##0'
    heads = ['연차', '나이', '개발 영역', '정확도', '생산성', '기동성', '품질', '종합', '달성률', '수주', '신규', '보상(만원)', '비고', '부상']
    for j, t in enumerate(heads):
        ws.cell(6, 1 + j, t)
    style_range(ws, 'A6:M6', FB, HEAD)
    # 입사 시(5행)
    ws['A5'], ws['B5'], ws['C5'] = '입사', 19, '-'
    for j, c in enumerate('DEFG'):
        ws['%s5' % c] = '=35+INT(%s*15)' % rnd('$C$3', 0, 101 + j)
    ws['H5'] = '=ROUND(AVERAGE(D5:G5),0)'
    style_range(ws, 'A5:M5')
    keys = [k for k, _ in FOCUS]
    for i in range(SEASONS):
        row, p = 7 + i, 6 + i if i else 5
        a = i + 1
        ws['A%d' % row] = a
        ws['B%d' % row] = 19 + a
        live = 'AND($C%d<>"",$D%d<>"")' % (row, p)
        ws['N%d' % row] = '=IF(%s,AND($C%d<>"휴가",%s<0.08),"")' % (live, row, rnd('$C$3', a, 211))
        age = '$B%d' % row
        curve = 'IF(%s<=26,4,IF(%s<=30,1,IF(%s<=33,-1,-3)))' % (age, age, age)
        for j, c in enumerate('DEFG'):
            ws['%s%d' % (c, row)] = ('=IF(%s,MAX(20,MIN(99,%s%d+%s+IF($C%d="%s",5,0)+IF($C%d="휴가",1,0)+INT(%s*5)-2-IF($N%d,3,0))),"")') % (
                live, c, p, curve, row, keys[j], row, rnd('$C$3', a, 307 + j * 11), row)
        ws['H%d' % row] = '=IF($D%d="","",ROUND(AVERAGE(D%d:G%d),0))' % (row, row, row)
        ws['I%d' % row] = '=IF($D%d="","",ROUND(0.2+($D%d-40)*0.0023+%s*0.02,3))' % (row, row, rnd('$C$3', a, 401))
        ws['J%d' % row] = '=IF($D%d="","",MAX(0,ROUND(($E%d-35)*0.75*IF($N%d,0.6,1)+%s*4,0)))' % (row, row, row, rnd('$C$3', a, 503))
        ws['K%d' % row] = '=IF($D%d="","",MAX(0,ROUND(($F%d-40)*0.6*IF($N%d,0.6,1)+%s*3,0)))' % (row, row, row, rnd('$C$3', a, 601))
        ws['L%d' % row] = '=IF($D%d="","",ROUND(MAX(3000,($H%d-40)^2*40),-2))' % (row, row)
        ws['M%d' % row] = '=IF($D%d="","",IF($N%d,"부상",IF($H%d=MAX($H$5:$H$21),"최고","")))' % (row, row, row)
        style_range(ws, 'A%d:M%d' % (row, row))
        ws['C%d' % row].fill = INPUT
        ws['I%d' % row].number_format = '0.000'
        ws['L%d' % row].number_format = '#,##0'
    ws.column_dimensions['N'].hidden = True
    for c, w in {'A': 6, 'B': 6, 'C': 10, 'L': 11, 'M': 7}.items():
        ws.column_dimensions[c].width = w
    dv = DataValidation(type='list', formula1='"%s"' % ','.join(keys), allow_blank=True,
                        showErrorMessage=True, errorTitle='입력 오류', error='목록에서 고르세요.')
    ws.add_data_validation(dv)
    dv.add('C7:C%d' % (6 + SEASONS))
    seed_dv = DataValidation(type='whole', operator='between', formula1='0', formula2='999999', showErrorMessage=True)
    ws.add_data_validation(seed_dv)
    seed_dv.add('C3')
    ws.freeze_panes = 'A7'
    return ws


def main():
    wb = Workbook()
    game(wb)
    career(wb)
    legend(wb)
    wb.active = 0
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    wb.save(sys.argv[1] if len(sys.argv) > 1 else OUT)


if __name__ == '__main__':
    main()
