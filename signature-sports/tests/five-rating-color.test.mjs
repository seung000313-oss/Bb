import test from 'node:test';
import assert from 'node:assert/strict';
import {ratingTier,ratingColor,ratingProps,ratingNumber} from '../app/screens/common.mjs';
const five={id:'five'},eleven={id:'eleven'};
test('Five uses the exact Nine semantic colors at every tier and rounded display boundary',()=>{
 const expected=[[99,90,'#76e4c9'],[90,90,'#76e4c9'],[89,80,'#80d27b'],[80,80,'#80d27b'],[79,70,'#f0d26a'],[70,70,'#f0d26a'],[69,60,'#f3a064'],[60,60,'#f3a064'],[59,0,'#ff7777'],[35,0,'#ff7777'],[89.5,90,'#76e4c9']];
 for(const [v,t,c] of expected){assert.equal(ratingTier(v),t);assert.equal(ratingColor(v),c);assert.equal(ratingProps(five,v)['data-rating-tier'],t);assert.equal(ratingProps(five,v).style['--rating-color'],c);}
});
test('Eleven retains previous neutral ability style and original numeric display',()=>{
 assert.deepEqual(ratingProps(eleven,90,{'--team':'#000'}),{style:{'--team':'#000'}});
 assert.equal(ratingNumber(eleven,89.8),90);
});
