#!/usr/bin/env python3
"""Extract fixture facts from the official NBA PDF (pdftotext -layout) and PL article HTML.
No final scores or protected media are carried into the game. Release dates may change.
"""
from html.parser import HTMLParser
import collections,datetime as dt,json,re,sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
NBA=dict(zip('Boston|Philadelphia|Oklahoma City|Atlanta|Milwaukee|Charlotte|Minnesota|Chicago|Utah|Indiana|Dallas|Golden State|Phoenix|Sacramento|Cleveland|Denver|New York|Toronto|Detroit|Houston|New Orleans|Memphis|LA Clippers|Portland|Miami|Brooklyn|Washington|San Antonio|LA Lakers|Orlando'.split('|'),'BOS PHI OKC ATL MIL CHA MIN CHI UTA IND DAL GSW PHX SAC CLE DEN NYK TOR DET HOU NOP MEM LAC POR MIA BKN WAS SAS LAL ORL'.split()))
PL={'Arsenal':'ARS','Manchester City':'MCI','Man City':'MCI','AFC Bournemouth':'BOU','Bournemouth':'BOU','Aston Villa':'AVL','Brentford':'BRE','Brighton & Hove Albion':'BHA','Brighton':'BHA','Chelsea':'CHE','Coventry City':'COV','Coventry':'COV','Crystal Palace':'CRY','Everton':'EVE','Fulham':'FUL','Hull City':'HUL','Hull':'HUL','Ipswich Town':'IPS','Ipswich':'IPS','Leeds United':'LEE','Leeds':'LEE','Liverpool':'LIV','Manchester United':'MUN','Man Utd':'MUN','Newcastle United':'NEW','Newcastle':'NEW','Nottingham Forest':'NFO',"Nott'm Forest":'NFO','Sunderland':'SUN','Tottenham Hotspur':'TOT','Spurs':'TOT'}
def verify(rows,teams,per):
    for ix in (1,2):
        assert collections.Counter(r[ix] for r in rows)==collections.Counter({t:per for t in set(teams.values())})
    assert all(r[1]!=r[2] for r in rows)
def nba_parser(path):
    rows=[]; ids=set()
    for l in Path(path).read_text().splitlines():
        m=re.match(r'\s*(\d+)\s+\w+\.\s+(\d+/\d+/\d+)\s+(.+?)\s+(at|vs\.?)\s+(.+?)\s+\d{1,2}:\d{2}\s+(?:AM|PM)',l)
        if not m:continue
        gid,date,away,typ,home=m.groups(); assert gid not in ids;ids.add(gid)
        rows.append([dt.datetime.strptime(date,'%m/%d/%y').date().isoformat(),NBA[home],NBA[away],typ!='at'])
    assert len(rows)==1200 and len(ids)==1200
    verify(rows,NBA,40)
    assert sum(r[3] for r in rows)==3
    return {'season':'2026/27','source':'https://cdn.nba.com/manage/2026/08/2026-27-NBA-Regular-Season-Schedule-By-Date-1.pdf','asOf':'2026-08-13','note':'80 official assigned games per team; two additional regular-season games per team depend on NBA Cup placement. The Cup placement games are not represented here. Neutral flags reflect the PDF vs notation.','fixtures':rows}
class HTML(HTMLParser):
    def __init__(self): super().__init__();self.rows=[]
    def handle_data(self,d):self.rows.append(d.strip().replace('\u00a0',' '))
def pl_parser(path):
    p=HTML();p.feed(Path(path).read_text());rows={};date=None;revisions=[]
    for d in p.rows:
        m=re.fullmatch(r'(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) (\d{1,2}) ([A-Z][a-z]+)(?: (20\d\d))?',d)
        if m:
            month=dt.datetime.strptime(m.group(3),'%B').month;date=dt.date(int(m.group(4) or (2026 if month>=8 else 2027)),month,int(m.group(2))).isoformat()
        if not date or ' v ' not in d:continue
        s=re.sub(r'^\d{1,2}:\d{2}\s+(?:GMT\s+)?','',d);s=re.sub(r'\s*\(.*?\).*','',s).strip(' *†');a,b=s.split(' v ',1)
        if a not in PL or b not in PL:continue
        pair=(PL[a],PL[b]); row=[date,*pair]
        if pair in rows:
            # Official list includes both old and amended date; later explicit TV date wins.
            assert pair==('LIV','BHA') and date=='2026-10-25'
            revisions.append({'old':rows[pair],'new':row})
        rows[pair]=row
    rows=sorted(rows.values(),key=lambda r:r[0])
    assert len(rows)==380
    verify(rows,PL,19)
    return {'season':'2026/27','source':'https://www.premierleague.com/en/news/4675097/all-380-fixtures-2026-27','asOf':'2026-12-29','note':'Official published dates and pairings; subject to later changes. Duplicate Liverpool–Brighton old Oct 24 date reconciled to explicit Oct 25 TV amendment.','revisions':revisions,'fixtures':rows}
if __name__=='__main__':
    for name,data in [('five/nba-fixtures.json',nba_parser(sys.argv[1])),('eleven/pl-fixtures.json',pl_parser(sys.argv[2]))]:
        path=ROOT/'data'/name;path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n');print(name,len(data['fixtures']))
