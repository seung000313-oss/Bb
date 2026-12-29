// Narrow IFAB Law 12 DOGSO classifier: a controlled ball, near goal, forward travel,
// central goal view, no other covering outfield defender. Borderline cases stay ordinary.
import {ahead,far,goalOf,hyp} from './pitch.mjs';
import {isKeeper} from './keeper.mjs';
export function obviousGoalOpportunity(s,offender,attacker){
 if(!attacker||!offender||attacker.team===offender.team||attacker.dismissed||offender.dismissed||s.ball.owner!==attacker.id)return false;
 const depth=ahead(attacker.team,attacker.y),g=goalOf(attacker.team),l=far(attacker,g)||1;
 if(depth<2||depth>23||Math.abs(attacker.x)>11||l>25)return false;
 const forward=((g.x-attacker.x)*attacker.dir.x+(g.y-attacker.y)*attacker.dir.y)/l;
 if(forward<.60)return false;
 const cover=s.p.some(p=>!p.dismissed&&p.team===offender.team&&p!==offender&&!isKeeper(p)&&ahead(attacker.team,p.y)<depth+1&&Math.abs(p.x-attacker.x)<9&&far(p,attacker)<12);
 return !cover;
}
export function dogsoCard(s,offender,attacker,inside,card,playingBall=true){
 if(card==='red'||!obviousGoalOpportunity(s,offender,attacker))return card;
 return inside&&playingBall?'yellow':'red';
}
